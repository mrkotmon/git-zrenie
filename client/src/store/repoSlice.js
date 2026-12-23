import { createAsyncThunk, createSlice } from '@reduxjs/toolkit';
import {
  getCommitDetails,
  getRateLimit,
  getRepoBranches,
  getRepoCommits,
  getRepoMeta,
} from '../api/github.js';

const DETAILS_CACHE_TTL = 24 * 60 * 60 * 1000;
const REPO_CACHE_TTL = 5 * 60 * 1000;
// Без входа доступно 60 запросов в час: оставляем запас, чтобы открылись и следующие репозитории.
const RATE_LIMIT_RESERVE = 20;

function readStored(key, maxAge) {
  try {
    const storage = globalThis.localStorage;
    if (!storage) return null;
    const raw = storage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || !('data' in parsed)) return null;
    if (maxAge !== null && Date.now() - Number(parsed.savedAt ?? 0) > maxAge) return null;
    return parsed.data;
  } catch {
    return null;
  }
}

function writeStored(key, data) {
  try {
    const storage = globalThis.localStorage;
    if (!storage) return;
    storage.setItem(key, JSON.stringify({ savedAt: Date.now(), data }));
  } catch {
    // localStorage может быть недоступен или переполнен — просто не кэшируем.
  }
}

function detailsCacheKey(owner, name, sha) {
  return `gz-commit-details:${owner}/${name}:${sha}`;
}

function readCachedDetails(owner, name, sha) {
  return readStored(detailsCacheKey(owner, name, sha), DETAILS_CACHE_TTL);
}

function writeCachedDetails(owner, name, sha, details) {
  writeStored(detailsCacheKey(owner, name, sha), details);
}

export const loadCommits = createAsyncThunk(
  'repo/loadCommits',
  async ({ owner, name }, { signal, rejectWithValue }) => {
    const cacheKey = `gz-repo-commits:${owner}/${name}`;
    const cached = readStored(cacheKey, REPO_CACHE_TTL);
    if (cached) return cached;
    try {
      const commits = await getRepoCommits(owner, name, { signal });
      writeStored(cacheKey, commits);
      return commits;
    } catch (error) {
      if (error?.name === 'AbortError') throw error;
      const stale = readStored(cacheKey, null);
      if (stale) return stale;
      return rejectWithValue({ code: error.code ?? 'unknown', message: error.message });
    }
  },
);

export const loadRepoMeta = createAsyncThunk(
  'repo/loadRepoMeta',
  async ({ owner, name }, { signal, rejectWithValue }) => {
    const cacheKey = `gz-repo-meta:${owner}/${name}`;
    const cached = readStored(cacheKey, REPO_CACHE_TTL);
    if (cached) return cached;
    try {
      const [meta, branches] = await Promise.all([
        getRepoMeta(owner, name, { signal }),
        getRepoBranches(owner, name, { signal }),
      ]);
      const data = { defaultBranch: meta.defaultBranch, branches };
      writeStored(cacheKey, data);
      return data;
    } catch (error) {
      if (error?.name === 'AbortError') throw error;
      const stale = readStored(cacheKey, null);
      if (stale) return stale;
      return rejectWithValue({ code: error.code ?? 'unknown', message: error.message });
    }
  },
);

export const loadCommitDetails = createAsyncThunk(
  'repo/loadCommitDetails',
  async ({ owner, name, sha }, { signal, rejectWithValue }) => {
    try {
      const cached = readCachedDetails(owner, name, sha);
      if (cached) return { sha, ...cached };
      const details = await getCommitDetails(owner, name, sha, { signal });
      writeCachedDetails(owner, name, sha, details);
      return { sha, ...details };
    } catch (error) {
      if (error?.name === 'AbortError') throw error;
      return rejectWithValue({ code: error.code ?? 'unknown', message: error.message });
    }
  },
);

const GRAPH_DETAILS_CONCURRENCY = 4;

/** Догружает статистику коммитов и данные голов веток для сцены графа. */
export const loadGraphExtras = createAsyncThunk(
  'repo/loadGraphExtras',
  async ({ owner, name, shas }, { signal }) => {
    const key = `${owner}/${name}`;
    const result = {};
    const queue = [];
    for (const sha of new Set(shas)) {
      const cached = readCachedDetails(owner, name, sha);
      if (cached) result[sha] = cached;
      else queue.push(sha);
    }
    if (queue.length === 0) return { key, details: result };

    let remaining;
    try {
      remaining = await getRateLimit({ signal });
    } catch (error) {
      if (error?.name === 'AbortError') throw error;
      remaining = null;
    }
    if (remaining === null) return { key, details: result };

    const budget = Math.max(0, remaining - RATE_LIMIT_RESERVE);
    const work = queue.slice(0, budget);
    let rateLimited = false;
    const worker = async () => {
      while (!rateLimited && work.length > 0) {
        if (signal.aborted) return;
        const sha = work.shift();
        try {
          const details = await getCommitDetails(owner, name, sha, { signal });
          result[sha] = details;
          writeCachedDetails(owner, name, sha, details);
        } catch (error) {
          if (error?.name === 'AbortError') throw error;
          if (error?.code === 'rate_limit') rateLimited = true;
        }
      }
    };

    const workers = Math.min(GRAPH_DETAILS_CONCURRENCY, work.length);
    if (workers > 0) {
      await Promise.all(Array.from({ length: workers }, worker));
    }
    return { key, details: result };
  },
);

const emptyDetails = {
  sha: null,
  status: 'idle',
  additions: 0,
  deletions: 0,
  files: [],
  message: '',
  author: null,
  date: null,
  htmlUrl: null,
  error: null,
};

const initialState = {
  key: null,
  status: 'idle',
  commits: [],
  error: null,
  selectedSha: null,
  selectionCleared: false,
  selectedBranch: null,
  metaStatus: 'idle',
  defaultBranch: null,
  branches: [],
  metaError: null,
  details: emptyDetails,
  graphDetails: {},
  extrasStatus: 'idle',
};

const repoSlice = createSlice({
  name: 'repo',
  initialState,
  reducers: {
    commitSelected(state, action) {
      state.selectedSha = action.payload;
      state.selectionCleared = action.payload === null;
    },
    branchSelected(state, action) {
      state.selectedBranch = action.payload;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(loadCommits.pending, (state, action) => {
        const { owner, name } = action.meta.arg;
        state.key = `${owner}/${name}`;
        state.status = 'loading';
        state.commits = [];
        state.error = null;
        state.selectedSha = null;
        state.selectionCleared = false;
        state.selectedBranch = null;
        state.metaStatus = 'idle';
        state.defaultBranch = null;
        state.branches = [];
        state.metaError = null;
        state.details = emptyDetails;
        state.graphDetails = {};
        state.extrasStatus = 'idle';
      })
      .addCase(loadCommits.fulfilled, (state, action) => {
        state.status = 'succeeded';
        state.commits = action.payload;
      })
      .addCase(loadCommits.rejected, (state, action) => {
        // Запрос отменён при уходе со страницы — это не ошибка для пользователя.
        if (action.meta.aborted) return;
        state.status = 'failed';
        state.error = action.payload ?? { code: 'unknown', message: action.error.message };
      })
      .addCase(loadRepoMeta.pending, (state) => {
        state.metaStatus = 'loading';
        state.metaError = null;
      })
      .addCase(loadRepoMeta.fulfilled, (state, action) => {
        state.metaStatus = 'succeeded';
        state.defaultBranch = action.payload.defaultBranch;
        state.branches = action.payload.branches;
      })
      .addCase(loadRepoMeta.rejected, (state, action) => {
        if (action.meta.aborted) return;
        state.metaStatus = 'failed';
        state.metaError = action.payload ?? { code: 'unknown', message: action.error.message };
      })
      .addCase(loadCommitDetails.pending, (state, action) => {
        state.details = { ...emptyDetails, sha: action.meta.arg.sha, status: 'loading' };
      })
      .addCase(loadCommitDetails.fulfilled, (state, action) => {
        state.details = {
          sha: action.payload.sha,
          status: 'succeeded',
          additions: action.payload.additions,
          deletions: action.payload.deletions,
          files: action.payload.files,
          deletedFiles: action.payload.deletedFiles,
          message: action.payload.message ?? '',
          author: action.payload.author ?? null,
          date: action.payload.date ?? null,
          htmlUrl: action.payload.htmlUrl ?? null,
          error: null,
        };
      })
      .addCase(loadCommitDetails.rejected, (state, action) => {
        if (action.meta.aborted) return;
        state.details = {
          ...state.details,
          status: 'failed',
          error: action.payload ?? { code: 'unknown', message: action.error.message },
        };
      })
      .addCase(loadGraphExtras.fulfilled, (state, action) => {
        if (state.key !== action.payload.key) return;
        state.graphDetails = { ...state.graphDetails, ...action.payload.details };
        state.extrasStatus = 'succeeded';
      });
  },
});

export const { branchSelected, commitSelected } = repoSlice.actions;
export default repoSlice.reducer;

export const selectSelectedCommit = (state) =>
  state.repo.commits.find((commit) => commit.sha === state.repo.selectedSha) ?? null;
