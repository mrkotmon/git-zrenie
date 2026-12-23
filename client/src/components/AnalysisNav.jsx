import { NavLink } from 'react-router-dom';
import './AnalysisNav.css';

export default function AnalysisNav({ owner, name }) {
  const base = `/repo/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`;
  return (
    <nav className="analysis-nav" aria-label="Разделы разбора">
      <NavLink className="analysis-nav__link" to={`${base}/graph`}>
        Граф 2.5D
      </NavLink>
      <NavLink className="analysis-nav__link" to={`${base}/onboarding`}>
        Новичку
      </NavLink>
      <NavLink className="analysis-nav__link" to={`${base}/lead`}>
        Тимлиду и скрам-мастеру
      </NavLink>
      <NavLink className="analysis-nav__link" to={base} end>
        Обзор
      </NavLink>
    </nav>
  );
}
