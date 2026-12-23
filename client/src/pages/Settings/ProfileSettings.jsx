import { useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import { requestLogout } from '../../store/authSlice.js';
import { updateSettings } from '../../store/settingsSlice.js';
import { Choices } from './Choices.jsx';

const SCREENS = [
  { id: 'graph', label: 'Граф 2.5D' },
  { id: 'onboarding', label: 'Новичку' },
  { id: 'lead', label: 'Тимлиду' },
];

export function readAvatar(file) {
  return new Promise((resolve, reject) => {
    if (!file || !['image/png', 'image/jpeg'].includes(file.type) || file.size > 2 * 1024 * 1024) {
      reject(new Error('Выберите PNG или JPG размером до 2 МБ.'));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Не удалось прочитать фото.'));
    reader.readAsDataURL(file);
  });
}

export default function ProfileSettings() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const user = useSelector((state) => state.auth.user);
  const values = useSelector((state) => state.settings.values);
  const [name, setName] = useState(null);
  const [error, setError] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [busy, setBusy] = useState(false);
  if (!user) return null;
  const update = (patch) => dispatch(updateSettings(patch));
  const avatar = values.custom_avatar_url || user.avatar_url;

  async function upload(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const image = await readAvatar(file);
      setError(null);
      update({ custom_avatar_url: image });
    } catch (err) {
      setError(err.message);
    }
  }

  async function performAction() {
    setBusy(true);
    try {
      const response = await fetch(
        confirm === 'history' ? '/api/settings/history' : '/api/settings/account',
        {
          method: 'DELETE',
          credentials: 'include',
        },
      );
      if (!response.ok) throw new Error();
      setConfirm(null);
      setError(null);
      if (confirm === 'account') {
        dispatch(requestLogout());
        navigate('/', { replace: true });
      }
    } catch {
      setError('Не удалось выполнить действие. Попробуйте ещё раз.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <section className="settings-card">
        <h2>Профиль</h2>
        <p>Здесь можно задать, как вас видят в Git Зрении.</p>
        <div className="settings-avatar-row">
          {avatar ? (
            <img className="settings-avatar" src={avatar} alt="Ваш аватар" />
          ) : (
            <span className="settings-avatar settings-avatar--empty">{user.login[0]}</span>
          )}
          <div>
            <label className="settings-upload">
              Загрузить фото
              <input type="file" accept="image/png,image/jpeg" onChange={upload} />
            </label>
            <button type="button" onClick={() => update({ custom_avatar_url: null })}>
              Взять из GitHub
            </button>
            <small>PNG или JPG, до 2 МБ</small>
          </div>
        </div>
        {error && <p role="alert">{error}</p>}
        <label className="settings-field">
          Отображаемое имя
          <input
            value={name ?? values.display_name ?? user.login}
            maxLength={100}
            onChange={(event) => setName(event.target.value)}
            onBlur={() => {
              if (name === null) return;
              const trimmed = name.trim();
              if (trimmed) update({ display_name: trimmed });
              setName(null);
            }}
          />
        </label>
        <Choices
          label="Какой экран открывать первым"
          value={values.default_screen}
          options={SCREENS}
          onChange={(id) => update({ default_screen: id })}
        />
      </section>
      <section className="settings-card">
        <h2>Аккаунт GitHub</h2>
        <p>@{user.login} · подключён</p>
        <a
          className="settings-action"
          href={`https://github.com/${encodeURIComponent(user.login)}`}
          target="_blank"
          rel="noreferrer"
        >
          Открыть профиль
        </a>
        <a className="settings-action" href="/api/auth/github">
          Переподключить
        </a>
      </section>
      <section className="settings-card">
        <h2>Опасная зона</h2>
        <div className="settings-danger-row">
          <span>Удалить историю разборов</span>
          <button type="button" onClick={() => setConfirm('history')}>
            Очистить историю
          </button>
        </div>
        <div className="settings-danger-row">
          <span>Удалить аккаунт</span>
          <button type="button" onClick={() => setConfirm('account')}>
            Удалить аккаунт
          </button>
        </div>
        {confirm && (
          <div role="alertdialog" aria-label="Подтверждение удаления" className="settings-confirm">
            <p>
              {confirm === 'history'
                ? 'Удалить всю историю разборов?'
                : 'Удалить аккаунт и все связанные данные?'}{' '}
              Это действие нельзя отменить.
            </p>
            <button type="button" disabled={busy} onClick={performAction}>
              Подтвердить
            </button>
            <button type="button" disabled={busy} onClick={() => setConfirm(null)}>
              Отмена
            </button>
          </div>
        )}
      </section>
    </>
  );
}
