import { Navigate, NavLink, Route, Routes } from 'react-router-dom';
import AppHeader from '../../components/AppHeader.jsx';
import ProfileSettings from './ProfileSettings.jsx';
import AppearanceSettings from './AppearanceSettings.jsx';
import { useDispatch, useSelector } from 'react-redux';
import { loadSettings, updateSettings } from '../../store/settingsSlice.js';
import './Settings.css';

export default function Settings() {
  const dispatch = useDispatch();
  const { status, error, saving, values } = useSelector((state) => state.settings);
  return (
    <div className="settings-page">
      <AppHeader />
      <main className="settings-layout">
        <aside className="settings-sidebar">
          <h1>Настройки</h1>
          <nav aria-label="Разделы настроек">
            <NavLink to="/settings/profile">Профиль</NavLink>
            <NavLink to="/settings/appearance">Внешний вид</NavLink>
          </nav>
        </aside>
        <div className="settings-content">
          {status === 'loading' && <p role="status">Загружаем настройки…</p>}
          {error && <p role="alert">{error}</p>}
          {status === 'failed' && (
            <button type="button" onClick={() => dispatch(loadSettings())}>
              Повторить
            </button>
          )}
          {error && status === 'ready' && (
            <button type="button" onClick={() => dispatch(updateSettings(values))}>
              Повторить сохранение
            </button>
          )}
          {status === 'ready' && (
            <Routes>
              <Route path="profile" element={<ProfileSettings />} />
              <Route path="appearance" element={<AppearanceSettings />} />
              <Route path="*" element={<Navigate to="/settings/profile" replace />} />
            </Routes>
          )}
          <p role="status">{saving ? 'Сохраняем…' : 'Изменения сохраняются автоматически'}</p>
        </div>
      </main>
    </div>
  );
}
