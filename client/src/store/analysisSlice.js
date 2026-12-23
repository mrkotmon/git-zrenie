import { createAsyncThunk, createSlice } from '@reduxjs/toolkit';
import { runAnalysis } from '../analysis/client.js';
import { commitsForFiles } from '../analysis/modules.js';
import { time } from '../analysis/common.js';
import { historyStart } from '../analysis/graph.js';
import { assembleSnapshot, getCommitFiles, getSnapshot, splitLines } from '../api/snapshot.js';
import { getRepoJson } from '../api/github.js';
import { isGithubViaServer, sessionKnown } from '../api/githubTransport.js';

const FRESH_MS = 2 * 60 * 1000;

// Снимки большие и нужны только расчётам, поэтому лежат не в Redux, а здесь и в воркере.
const loaded = new Map();

const keyOf = ({ owner, name }) => `${owner}/${name}`.toLowerCase();
const publicKey = (repo) => `${keyOf(repo)}#graph`;
const failure = (error) => ({ code: error.code ?? 'unknown', message: error.message });

function covers(snapshot, since) {
  if (!since) return true;
  const from = historyStart(snapshot);
  return from === null || time(from) <= time(since);
}

/**
 * Загружает снимок в воркер. Одновременные вызовы трёх экранов читают GitHub один раз.
 * since нужен старым спринтам: если история до них не дочитана, снимок берётся заново.
 */
async function ensureLoaded({ owner, name, since = null }) {
  const key = keyOf({ owner, name });
  const entry = loaded.get(key);
  if (entry && Date.now() - entry.at < FRESH_MS) {
    const snapshot = await entry.snapshot.catch(() => null);
    // Без входа более ранней истории всё равно не получить: повторять запрос незачем.
    if (snapshot && (covers(snapshot, since) || snapshot.source === 'public')) return entry;
  }

  const next = { key, at: Date.now(), files: null };
  next.snapshot = getSnapshot(owner, name).then((snapshot) =>
    covers(snapshot, since) || snapshot.source === 'public'
      ? snapshot
      : getSnapshot(owner, name, { since }),
  );
  next.info = next.snapshot.then((snapshot) => runAnalysis('load', { key, snapshot }));
  // Ошибку получит тот, кто ждёт next.info; здесь только убираем запись, чтобы повторить.
  next.info.catch(() => {
    if (loaded.get(key) === next) loaded.delete(key);
  });
  loaded.set(key, next);
  return next;
}

/** Файлы коммитов нужны «Кого спросить» и модулям с одним владельцем; грузятся после остального. */
function ensureFiles(entry, { owner, name }) {
  entry.files ??= (async () => {
    const snapshot = await entry.snapshot;
    const shas = commitsForFiles(snapshot, { limit: 300 });
    const files = await getCommitFiles(owner, name, shas, {
      viaServer: snapshot.source === 'server',
    });
    await runAnalysis('addFiles', { key: entry.key, files });
  })();
  return entry.files;
}

/**
 * Статусы веток и линии графа. С сервером берём полный снимок. Без входа используем то, что граф
 * уже загрузил, и добавляем один запрос — список PR: без него слитую через squash ветку
 * не отличить от заброшенной.
 *
 * since — начало выбранного спринта, если он старше загруженной истории.
 */
export const loadGraph = createAsyncThunk(
  'analysis/loadGraph',
  async ({ owner, name, since = null }, { getState, signal, rejectWithValue }) => {
    try {
      await sessionKnown(signal);
      if (isGithubViaServer()) {
        const entry = await ensureLoaded({ owner, name, since });
        await entry.info;
        return await runAnalysis('graph', { key: entry.key, now: Date.now() });
      }
      const pulls = await getRepoJson(
        owner,
        name,
        '/pulls?state=all&sort=updated&direction=desc&per_page=100',
        { signal },
      );
      const { commits, branches, defaultBranch, graphDetails } = getState().repo;
      const heads = Object.fromEntries(
        branches.filter(({ sha }) => graphDetails[sha]).map(({ sha }) => [sha, graphDetails[sha]]),
      );
      const key = publicKey({ owner, name });
      await runAnalysis('load', {
        key,
        snapshot: assembleSnapshot({ owner, name, defaultBranch, branches, commits, pulls, heads }),
      });
      // Файлы граф уже загрузил вместе с размерами коммитов: по ним узнаём, кого спросить.
      const files = Object.fromEntries(
        Object.entries(graphDetails)
          .filter(([, details]) => details?.files)
          .map(([sha, details]) => [sha, splitLines(details)]),
      );
      await runAnalysis('addFiles', { key, files });
      return await runAnalysis('graph', { key, now: Date.now() });
    } catch (error) {
      if (error?.name === 'AbortError') throw error;
      return rejectWithValue(failure(error));
    }
  },
);

/**
 * Детали выбранного на графе коммита → state.analysis.commit. Вызывать после loadGraph.
 * Файлы сервер читает отдельно, поэтому задача и PR появляются раньше, чем «Кого спросить».
 */
export const loadCommitInsight = createAsyncThunk(
  'analysis/loadCommitInsight',
  async ({ owner, name, ...commit }, { dispatch, getState, requestId, rejectWithValue }) => {
    try {
      const describe = (key) => {
        const { details, graphDetails } = getState().repo;
        const paths = (details.sha === commit.sha ? details : graphDetails[commit.sha])?.files;
        return runAnalysis('commit', { key, now: Date.now(), ...commit, paths });
      };
      if (!isGithubViaServer()) return await describe(publicKey({ owner, name }));
      const entry = await ensureLoaded({ owner, name });
      await entry.info;
      dispatch(insightReady({ requestId, data: await describe(entry.key) }));
      await ensureFiles(entry, { owner, name }).catch(() => {
        entry.files = null;
      });
      return await describe(entry.key);
    } catch (error) {
      return rejectWithValue(failure(error));
    }
  },
);

/** Общий ход экранов: сначала результат без файлов, затем уточнённый. */
function reportThunk(type, command, params) {
  return createAsyncThunk(type, async (arg, { dispatch, requestId, rejectWithValue }) => {
    try {
      const entry = await ensureLoaded({ ...arg, since: arg.sprint?.startAt });
      const { sprints } = await entry.info;
      const { source } = await entry.snapshot;
      const compute = () =>
        runAnalysis(command, { key: entry.key, now: Date.now(), ...params(arg) });

      dispatch(partialReady({ command, requestId, data: await compute(), source, sprints }));
      let filesError = null;
      try {
        await ensureFiles(entry, arg);
      } catch (error) {
        entry.files = null;
        filesError = failure(error);
      }
      return { data: await compute(), source, sprints, filesError };
    } catch (error) {
      return rejectWithValue(failure(error));
    }
  });
}

/** Экран «Новичку»: dispatch(loadOnboarding({ owner, name })) → state.analysis.onboarding */
export const loadOnboarding = reportThunk('analysis/loadOnboarding', 'onboarding', () => ({}));

/**
 * Экран «Тимлиду»: dispatch(loadSprintReport({ owner, name, sprint })) → state.analysis.sprint
 * sprint: { name, startAt, endAt, branch? }, endAt в спринт не входит.
 */
export const loadSprintReport = reportThunk(
  'analysis/loadSprintReport',
  'sprint',
  ({ sprint }) => ({
    sprint,
  }),
);

/** status: idle | loading | partial (без данных о файлах) | succeeded | failed */
const emptyReport = {
  key: null,
  requestId: null,
  status: 'idle',
  data: null,
  source: null,
  suggestedSprints: [],
  error: null,
  filesError: null,
};

const initialState = {
  branches: {
    key: null,
    status: 'idle',
    items: {},
    commits: [],
    // Все загруженные коммиты для фильтра по спринтам; commits — только последние.
    history: [],
    historyFrom: null,
    suggestedSprints: [],
    error: null,
  },
  commit: { requestId: null, data: null },
  onboarding: emptyReport,
  sprint: emptyReport,
};

const analysisSlice = createSlice({
  name: 'analysis',
  initialState,
  reducers: {
    insightReady(state, { payload }) {
      if (state.commit.requestId === payload.requestId) state.commit.data = payload.data;
    },
    partialReady(state, { payload }) {
      const report = state[payload.command];
      // Ответ на прошлый спринт, пока пользователь уже выбрал другой, не показываем.
      if (report.requestId !== payload.requestId) return;
      report.status = 'partial';
      report.data = payload.data;
      report.source = payload.source;
      report.suggestedSprints = payload.sprints;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(loadGraph.pending, (state, { meta }) => {
        const key = keyOf(meta.arg);
        if (state.branches.key !== key) {
          state.branches.items = {};
          state.branches.commits = [];
          state.branches.history = [];
          state.branches.historyFrom = null;
          state.branches.suggestedSprints = [];
        }
        state.branches = { ...state.branches, key, status: 'loading', error: null };
      })
      .addCase(loadGraph.fulfilled, (state, { payload, meta }) => {
        if (state.branches.key !== keyOf(meta.arg)) return;
        state.branches.status = 'succeeded';
        state.branches.items = Object.fromEntries(
          payload.branches.map((branch) => [branch.name, branch]),
        );
        state.branches.commits = payload.commits;
        state.branches.history = payload.history;
        state.branches.historyFrom = payload.historyFrom;
        state.branches.suggestedSprints = payload.sprints;
      })
      .addCase(loadGraph.rejected, (state, { payload, meta }) => {
        if (meta.aborted || state.branches.key !== keyOf(meta.arg)) return;
        state.branches.status = 'failed';
        state.branches.error = payload ?? null;
      });

    builder
      .addCase(loadCommitInsight.pending, (state, { meta }) => {
        // Повторный запрос о том же коммите уточняет данные, поэтому прежние не прячем.
        const data = state.commit.data?.sha === meta.arg.sha ? state.commit.data : null;
        state.commit = { requestId: meta.requestId, data };
      })
      .addCase(loadCommitInsight.fulfilled, (state, { payload, meta }) => {
        if (state.commit.requestId === meta.requestId) state.commit.data = payload;
      });

    for (const [field, thunk] of [
      ['onboarding', loadOnboarding],
      ['sprint', loadSprintReport],
    ]) {
      builder
        .addCase(thunk.pending, (state, { meta }) => {
          const key = keyOf(meta.arg);
          // При смене спринта старые числа не прячем: экран не мигает.
          const previous = state[field].key === key ? state[field] : emptyReport;
          state[field] = {
            ...previous,
            key,
            requestId: meta.requestId,
            status: 'loading',
            error: null,
            filesError: null,
          };
        })
        .addCase(thunk.fulfilled, (state, { payload, meta }) => {
          if (state[field].requestId !== meta.requestId) return;
          Object.assign(state[field], {
            status: 'succeeded',
            data: payload.data,
            source: payload.source,
            suggestedSprints: payload.sprints,
            filesError: payload.filesError,
          });
        })
        .addCase(thunk.rejected, (state, { payload, error, meta }) => {
          if (state[field].requestId !== meta.requestId) return;
          state[field].status = 'failed';
          state[field].error = payload ?? { code: 'unknown', message: error.message };
        });
    }
  },
});

export const { insightReady, partialReady } = analysisSlice.actions;
export default analysisSlice.reducer;

/** Только для тестов. */
export function resetLoadedSnapshots() {
  loaded.clear();
}
