import { useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Button, Dialog, DialogContent, DialogTitle, IconButton, TextField } from '@mui/material';
import {
  daysOf,
  newIterations,
  nextSprint,
  periodOf,
  sprintFormError,
  sprintRange,
} from '../lib/sprintDates.js';
import { addSprints, changeSprint, removeSprint, sprintSelected } from '../store/sprintsSlice.js';
import './SprintDialog.css';

/** Форма одного спринта. key снаружи сбрасывает поля при смене спринта. */
function SprintForm({ initial, editing, branches, saving, onSubmit, onCancel }) {
  const [form, setForm] = useState(initial);
  const [error, setError] = useState(null);
  const change = (field) => (event) => {
    setForm({ ...form, [field]: event.target.value });
    setError(null);
  };
  // Ветку могли удалить после создания спринта: выбор не должен молча поменяться.
  const options = form.branch && !branches.includes(form.branch) ? [form.branch] : [];

  const submit = (event) => {
    event.preventDefault();
    const problem = sprintFormError(form);
    setError(problem);
    if (problem) return;
    onSubmit({
      name: form.name.trim(),
      ...periodOf(form.firstDay, form.lastDay),
      branch: form.branch || null,
    });
  };

  return (
    <form className="sprint-form" onSubmit={submit} noValidate>
      <h3 className="sprint-dialog__subtitle">
        {editing ? `Изменить «${editing.name}»` : 'Новый спринт'}
      </h3>
      <TextField
        label="Название"
        size="small"
        fullWidth
        value={form.name}
        onChange={change('name')}
        slotProps={{ htmlInput: { maxLength: 60 } }}
      />
      <div className="sprint-form__days">
        <TextField
          label="Первый день"
          type="date"
          size="small"
          value={form.firstDay}
          onChange={change('firstDay')}
          slotProps={{ inputLabel: { shrink: true } }}
        />
        <TextField
          label="Последний день"
          type="date"
          size="small"
          value={form.lastDay}
          onChange={change('lastDay')}
          slotProps={{ inputLabel: { shrink: true } }}
        />
      </div>
      <TextField
        label="Куда сливаются задачи"
        select
        size="small"
        fullWidth
        value={form.branch}
        onChange={change('branch')}
        helperText="По этой ветке видно, дошла ли готовая задача до команды"
        slotProps={{ select: { native: true }, inputLabel: { shrink: true } }}
      >
        <option value="">Как в репозитории: develop или основная ветка</option>
        {[...options, ...branches].map((name) => (
          <option key={name} value={name}>
            {name}
          </option>
        ))}
      </TextField>
      {error && (
        <p className="sprint-dialog__error" role="alert">
          {error}
        </p>
      )}
      <div className="sprint-form__actions">
        <Button type="submit" variant="contained" disabled={saving}>
          {editing ? 'Сохранить' : 'Добавить спринт'}
        </Button>
        {editing && (
          <Button variant="outlined" color="inherit" onClick={onCancel}>
            Отмена
          </Button>
        )}
      </div>
    </form>
  );
}

/** Окно «Спринты»: список, форма и импорт итераций из GitHub Projects. */
export default function SprintDialog({ open, onClose, owner, name, branches, suggested = [] }) {
  const dispatch = useDispatch();
  const { items, saving, error } = useSelector((state) => state.sprints);
  const isAuthenticated = useSelector((state) => state.auth.isAuthenticated);
  const [editingId, setEditingId] = useState(null);
  const editing = items.find((item) => item.id === editingId) ?? null;
  const iterations = newIterations(suggested, items);
  const repo = { owner, name };

  const save = async (sprint) => {
    const action = editing
      ? changeSprint({ ...repo, sprint: { ...sprint, id: editing.id } })
      : addSprints({ ...repo, sprints: [sprint] });
    const result = await dispatch(action);
    if (!result.error) setEditingId(null);
  };

  const close = () => {
    setEditingId(null);
    onClose();
  };

  const initial = editing
    ? { name: editing.name, ...daysOf(editing), branch: editing.branch ?? '' }
    : nextSprint(items);

  return (
    <Dialog open={open} onClose={close} fullWidth maxWidth="sm" aria-labelledby="sprints-title">
      <DialogTitle id="sprints-title" className="sprint-dialog__title">
        Спринты {owner}/{name}
        <IconButton aria-label="Закрыть" onClick={close} size="small">
          ✕
        </IconButton>
      </DialogTitle>
      <DialogContent className="sprint-dialog">
        {!isAuthenticated && (
          <p className="sprint-dialog__hint">
            Без входа спринты хранятся только в этом браузере. После входа через GitHub они перейдут
            в ваш аккаунт.
          </p>
        )}

        {iterations.length > 0 && (
          <div className="sprint-dialog__import">
            <p>
              На доске GitHub Projects есть итерации:{' '}
              {iterations.map((item) => item.name).join(', ')}
            </p>
            <Button
              variant="outlined"
              color="inherit"
              disabled={saving}
              onClick={() => dispatch(addSprints({ ...repo, sprints: iterations }))}
            >
              Добавить с доски
            </Button>
          </div>
        )}

        {items.length > 0 && (
          <ul className="sprint-dialog__list" aria-label="Сохранённые спринты">
            {items.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  className="sprint-dialog__open"
                  title="Показать этот спринт"
                  onClick={() => {
                    dispatch(sprintSelected(item.id));
                    close();
                  }}
                >
                  <strong>{item.name}</strong>
                  <span>
                    {sprintRange(item)}
                    {item.branch ? ` · в ${item.branch}` : ''}
                  </span>
                </button>
                <Button
                  size="small"
                  color="inherit"
                  aria-label={`Изменить ${item.name}`}
                  onClick={() => setEditingId(item.id)}
                >
                  Изменить
                </Button>
                <Button
                  size="small"
                  color="error"
                  aria-label={`Удалить ${item.name}`}
                  disabled={saving}
                  onClick={() => dispatch(removeSprint({ ...repo, id: item.id }))}
                >
                  Удалить
                </Button>
              </li>
            ))}
          </ul>
        )}

        {error && (
          <p className="sprint-dialog__error" role="alert">
            {error.message}
          </p>
        )}

        <SprintForm
          key={editing ? `edit-${editing.id}` : `new-${items.length}`}
          initial={initial}
          editing={editing}
          branches={branches}
          saving={saving}
          onSubmit={save}
          onCancel={() => setEditingId(null)}
        />
      </DialogContent>
    </Dialog>
  );
}
