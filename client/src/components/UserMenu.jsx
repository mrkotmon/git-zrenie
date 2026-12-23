import { useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link as RouterLink, useNavigate } from 'react-router-dom';
import { Button, Divider, Menu, MenuItem } from '@mui/material';
import GithubIcon from './icons/GithubIcon.jsx';
import { requestLogout } from '../store/authSlice.js';
import './UserMenu.css';

/** Кнопка входа или меню авторизованного пользователя. */
export default function UserMenu({ className = '' }) {
  const dispatch = useDispatch();
  const navigate = useNavigate();

  const { user, isAuthenticated } = useSelector((state) => state.auth);
  const avatar = useSelector((state) => state.settings.values.custom_avatar_url);
  const [anchor, setAnchor] = useState(null);

  if (!isAuthenticated || !user) {
    return (
      <Button
        className={`user-menu__login ${className}`}
        variant="outlined"
        color="primary"
        component={RouterLink}
        to="/login"
        startIcon={<GithubIcon size={16} />}
      >
        Войти
      </Button>
    );
  }

  const close = () => {
    setAnchor(null);
  };

  const logout = () => {
    close();

    // App выполнит запрос выхода после перехода на главную.
    dispatch(requestLogout());
    navigate('/', { replace: true });
  };

  return (
    <>
      <button
        type="button"
        className={`user-menu__trigger ${className}`}
        aria-haspopup="menu"
        aria-expanded={Boolean(anchor)}
        aria-label={`Меню пользователя @${user.login}`}
        onClick={(event) => setAnchor(event.currentTarget)}
      >
        {avatar || user.avatar_url ? (
          <img
            className="user-menu__avatar"
            src={avatar || user.avatar_url}
            alt=""
            width="32"
            height="32"
          />
        ) : (
          <span className="user-menu__avatar user-menu__avatar--empty" aria-hidden="true">
            {user.login.slice(0, 1).toUpperCase()}
          </span>
        )}

        <span className="user-menu__login-name">{user.login}</span>

        <span className="user-menu__chevron" aria-hidden="true">
          ▾
        </span>
      </button>

      <Menu
        anchorEl={anchor}
        open={Boolean(anchor)}
        onClose={close}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
      >
        <MenuItem component={RouterLink} to="/settings/profile" onClick={close}>
          Настройки
        </MenuItem>
        <MenuItem component={RouterLink} to="/runs" onClick={close}>
          Мои разборы
        </MenuItem>

        <MenuItem
          component="a"
          href={`https://github.com/${user.login}`}
          target="_blank"
          rel="noreferrer"
          onClick={close}
        >
          Профиль на GitHub
        </MenuItem>

        <Divider />

        <MenuItem onClick={logout}>Выйти</MenuItem>
      </Menu>
    </>
  );
}
