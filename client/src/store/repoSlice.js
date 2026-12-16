import { createAsyncThunk, createSlice } from '@reduxjs/toolkit';
import { getCommitDetails, getRepoBranches, getRepoCommits, getRepoMeta } from '../api/github.js';

export const loadCommits = createAsyncThunk(
  'repo/loadCommits',
  async ({ owner, name }, { signal, rejectWithValue }) => {
    try {
      return await getRepoCommits(owner, name, { signal });
    } catch (error) {
      if (error?.name === 'AbortError') throw error;
      return rejectWithValue({ code: error.code ?? 'unknown', message: error.message });
    }
  },
);

export const loadRepoMeta = createAsyncThunk(
  'repo/loadRepoMeta',
  async ({ owner, name }, { signal, rejectWithValue }) => {
    try {
      const [meta, branches] = await Promise.all([
        getRepoMeta(owner, name, { signal }),
        getRepoBranches(owner, name, { signal }),
      ]);
      return { defaultBranch: meta.defaultBranch, branches };
    } catch (error) {
      if (error?.name === 'AbortError') throw error;
      return rejectWithValue({ code: error.code ?? 'unknown', message: error.message });
    }
  },
);

export const loadCommitDetails = createAsyncThunk(
  'repo/loadCommitDetails',
  async ({ owner, name, sha }, { signal, rejectWithValue }) => {
    try {
      const details = await getCommitDetails(owner, name, sha, { signal });
      return { sha, ...details };
    } catch (error) {
      if (error?.name === 'AbortError') throw error;
      return rejectWithValue({ code: error.code ?? 'unknown', message: error.message });
    }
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
  selectedBranch: null,
  metaStatus: 'idle',
  defaultBranch: null,
  branches: [],
  metaError: null,
  details: emptyDetails,
};

const repoSlice = createSlice({
  name: 'repo',
  initialState,
  reducers: {
    commitSelected(state, action) {
      state.selectedSha = action.payload;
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
        state.selectedBranch = null;
        state.metaStatus = 'idle';
        state.defaultBranch = null;
        state.branches = [];
        state.metaError = null;
        state.details = emptyDetails;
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
      });
  },
});

export const { branchSelected, commitSelected } = repoSlice.actions;
export default repoSlice.reducer;

export const selectSelectedCommit = (state) =>
  state.repo.commits.find((commit) => commit.sha === state.repo.selectedSha) ?? null;
