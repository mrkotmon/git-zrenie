import { createAsyncThunk, createSlice } from '@reduxjs/toolkit';
import { deleteRun as deleteRunApi, fetchRuns, saveRun } from '../api/runs.js';

function errorPayload(error) {
  return { code: error.code ?? 'request_failed', message: error.message };
}

export const loadRuns = createAsyncThunk('runs/load', async (_, { rejectWithValue }) => {
  try {
    const response = await fetchRuns();
    return response.runs;
  } catch (error) {
    return rejectWithValue(errorPayload(error));
  }
});

export const registerRun = createAsyncThunk(
  'runs/register',
  async (repository, { rejectWithValue }) => {
    try {
      return await saveRun(repository);
    } catch (error) {
      return rejectWithValue(errorPayload(error));
    }
  },
);

export const deleteRun = createAsyncThunk('runs/delete', async (id, { rejectWithValue }) => {
  try {
    await deleteRunApi(id);
    return id;
  } catch (error) {
    return rejectWithValue(errorPayload(error));
  }
});

const initialState = { items: [], status: 'idle', error: null, saveError: null };

const runsSlice = createSlice({
  name: 'runs',
  initialState,
  reducers: {
    clearSaveError(state) {
      state.saveError = null;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(loadRuns.pending, (state) => {
        state.status = 'loading';
        state.error = null;
      })
      .addCase(loadRuns.fulfilled, (state, action) => {
        state.status = 'succeeded';
        state.items = action.payload;
        state.error = null;
      })
      .addCase(loadRuns.rejected, (state, action) => {
        state.status = 'failed';
        state.error = action.payload ?? {
          code: 'request_failed',
          message: 'Не удалось загрузить историю.',
        };
      })
      .addCase(registerRun.pending, (state) => {
        state.saveError = null;
      })
      .addCase(registerRun.fulfilled, (state) => {
        state.saveError = null;
      })
      .addCase(registerRun.rejected, (state, action) => {
        state.saveError = action.payload ?? {
          code: 'request_failed',
          message: 'Не удалось сохранить разбор.',
        };
      })
      .addCase(deleteRun.pending, (state) => {
        state.error = null;
      })
      .addCase(deleteRun.fulfilled, (state, action) => {
        state.items = state.items.filter((run) => run.id !== action.payload);
      })
      .addCase(deleteRun.rejected, (state, action) => {
        state.error = action.payload ?? {
          code: 'request_failed',
          message: 'Не удалось удалить разбор.',
        };
      });
  },
});

export const { clearSaveError } = runsSlice.actions;
export default runsSlice.reducer;
