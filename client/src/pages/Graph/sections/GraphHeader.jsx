import { Link } from 'react-router-dom';
import logoUrl from '../../../assets/icons/logo.svg';
import { REPOSITORY } from '../graphData.js';

function plural(count, [one, few, many]) {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

export default function GraphHeader({ repository = REPOSITORY, mode = 'demo' }) {
  const isRepo = mode === 'repo';
  const stats = [
    `${repository.branches} ${plural(repository.branches, ['ветка', 'ветки', 'веток'])}`,
    `${repository.commits} ${plural(repository.commits, ['коммит', 'коммита', 'коммитов'])}`,
    `${repository.members} ${plural(repository.members, ['участник', 'участника', 'участников'])}`,
  ].join(' · ');

  return (
    <header className="graph-header">
      <div className="graph-header__inner">
        <Link className="graph-header__logo" to="/">
          <img src={logoUrl} alt="" width="30" height="30" />
          <span className="graph-header__brand">Git Зрение</span>
        </Link>

        <p className="graph-header__repo">
          <span>{repository.owner}</span>
          <span className="graph-header__slash">/</span>
          <strong>{repository.name}</strong>
        </p>

        <nav className="graph-header__nav" aria-label="Разделы разбора">
          {isRepo ? (
            <>
              <span className="graph-header__link graph-header__link--active" aria-current="page">
                Граф 2.5D
              </span>
              <Link
                className="graph-header__link"
                to={`/repo/${repository.owner}/${repository.name}`}
              >
                Обзор
              </Link>
            </>
          ) : (
            <>
              <Link
                className="graph-header__link graph-header__link--active"
                to="/graph"
                aria-current="page"
              >
                Граф 2.5D
              </Link>
              <a className="graph-header__link" href="#onboarding">
                Новичку
              </a>
              <a className="graph-header__link" href="#lead">
                Тимлиду и скрам-мастеру
              </a>
            </>
          )}
        </nav>

        <p className="graph-header__stats">{stats}</p>

        {!isRepo && (
          <span className="graph-header__avatar" role="img" aria-label="Профиль: Анна Смирнова">
            АС
          </span>
        )}
      </div>
    </header>
  );
}
