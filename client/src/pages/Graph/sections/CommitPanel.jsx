import { useState } from 'react';
import GithubIcon from '../../../components/icons/GithubIcon.jsx';
import { githubFileUrl } from '../../../lib/githubFileUrl.js';
import { SELECTED_COMMIT } from '../graphData.js';

const FILES_SHOWN = 6;

function CommitFiles({ commit, files }) {
  const [all, setAll] = useState(false);
  const shown = all ? files : files.slice(0, FILES_SHOWN);
  return (
    <section className="commit__section" aria-labelledby="commit-files-title">
      <h4 id="commit-files-title">Изменённые файлы</h4>
      <ul className="commit__files">
        {shown.map((file) => {
          const href = githubFileUrl(commit, file);
          return (
            <li key={file} title={file}>
              {href ? (
                <a href={href} target="_blank" rel="noopener noreferrer">
                  {file}
                </a>
              ) : (
                file
              )}
              {commit.deletedFiles?.includes(file) && <small> · удалён</small>}
            </li>
          );
        })}
      </ul>
      {files.length > FILES_SHOWN && (
        <button type="button" className="commit__more" onClick={() => setAll(!all)}>
          {all ? 'Свернуть' : `Показать все: ${files.length}`}
        </button>
      )}
    </section>
  );
}

/** Значение — текст, ссылка { text, url } или список ссылок. */
function FactValue({ value }) {
  if (Array.isArray(value)) {
    return value.map((item) => <FactValue key={item.text} value={item} />);
  }
  if (typeof value === 'object') {
    return (
      <a href={value.url} target="_blank" rel="noreferrer">
        {value.text}
      </a>
    );
  }
  return value;
}

export default function CommitPanel({ showFiles, onToggleFiles, commit = SELECTED_COMMIT }) {
  if (!commit) {
    return (
      <aside className="commit" aria-labelledby="commit-heading">
        <h2 id="commit-heading" className="commit__eyebrow">
          Выбранный коммит
        </h2>
        <p className="commit__meta">Выберите коммит на графе.</p>
      </aside>
    );
  }

  const meta = [commit.sha, commit.date, commit.sprint].filter(Boolean).join(' · ');
  const hasStats = typeof commit.added === 'number' && typeof commit.removed === 'number';
  const facts = [
    ['Задача', commit.task],
    ['Pull request', commit.pullRequest],
    ['Кого спросить', commit.reviewer],
    ['Вклад в ветку', commit.contribution],
  ].filter(([, value]) => value !== undefined && value !== null && value !== '');
  const files = Array.isArray(commit.files) ? commit.files : [];

  return (
    <aside className="commit" aria-labelledby="commit-heading">
      <h2 id="commit-heading" className="commit__eyebrow">
        Выбранный коммит
      </h2>

      {commit.branch && (
        <p className="commit__branch">
          <span
            className="commit__dot"
            style={{ backgroundColor: commit.branchColor ?? 'var(--gz-border-strong)' }}
            aria-hidden="true"
          />
          {commit.branch}
        </p>
      )}

      <h3 className="commit__title">{commit.title}</h3>
      <p className="commit__meta">{meta}</p>

      {commit.author && (
        <div className="commit__author">
          <span className="commit__avatar" aria-hidden="true">
            {commit.authorInitials}
          </span>
          <span className="commit__author-text">
            <strong>{commit.author}</strong>
            <small>автор коммита</small>
          </span>
        </div>
      )}

      {hasStats && (
        <div className="commit__stats">
          <div className="commit__stat commit__stat--added">
            <strong>+{commit.added}</strong>
            <span>строк добавлено</span>
          </div>
          <div className="commit__stat commit__stat--removed">
            <strong>−{commit.removed}</strong>
            <span>строк удалено</span>
          </div>
        </div>
      )}

      {files.length > 0 && <CommitFiles key={commit.sha} commit={commit} files={files} />}

      {facts.length > 0 && (
        <dl className="commit__facts">
          {facts.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>
                <FactValue value={value} />
              </dd>
            </div>
          ))}
        </dl>
      )}

      {commit.note && <p className="commit__note">{commit.note}</p>}

      <div className="commit__actions">
        {commit.githubUrl && (
          <a className="commit__primary" href={commit.githubUrl} target="_blank" rel="noreferrer">
            <GithubIcon size={16} />
            Открыть на GitHub
          </a>
        )}
        <button
          type="button"
          className={`commit__secondary${showFiles ? ' commit__secondary--active' : ''}`}
          aria-pressed={showFiles}
          onClick={onToggleFiles}
        >
          Файлы на карте
        </button>
      </div>
    </aside>
  );
}
