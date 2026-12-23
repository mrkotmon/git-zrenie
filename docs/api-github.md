# Данные GitHub через сервер

Вошедший пользователь читает GitHub через наш сервер со своим токеном: лимит 5000 запросов в час вместо 60. Без входа и на GitHub Pages клиент обращается к GitHub напрямую — выбор делает `client/src/api/githubTransport.js`.

Маршруты работают по cookie сессии, токен клиенту не отдаётся. Приватные репозитории не поддерживаются: права `repo` мы не просим.

| Маршрут | Что отдаёт |
| --- | --- |
| `GET /api/github/repos/:owner/:name` | ответ GitHub REST как есть |
| `GET /api/github/repos/:owner/:name/commits`, `/branches`, `/commits/:sha` | то же |
| `GET /api/github/rate_limit` | то же |
| `GET /api/github/repos/:owner/:name/snapshot` | снимок репозитория, формат ниже |
| `POST /api/github/repos/:owner/:name/commit-files` | файлы коммитов: `{ "shas": [до 100] }` → `{ "files": { sha: [{ path, additions, deletions, status }] } }` |

Ошибки приходят в виде `{ "error": код, "message": текст }`:

| Код | Статус | Что делать клиенту |
| --- | --- | --- |
| `unauthorized` | 401 | войти |
| `github_token_missing` | 409 | войти заново: токена нет или его отозвали |
| `not_found` | 404 | репозитория нет или он приватный |
| `rate_limit` | 429 | подождать |
| `github_unavailable` | 503 | повторить позже |

## Снимок

Один ответ на все экраны: граф, «Новичку» и «Тимлиду». Хранится на сервере 2 минуты.

- `?since=2026-12-01` — начало периода. Для спринта передавайте дату его начала: история основной ветки, PR и задачи прочитаются от неё. Без `since` приходят последние 300 коммитов и по 100 PR и задач.
- `?fresh=1` — прочитать GitHub заново.

```jsonc
{
  "version": 1,
  "source": "server",
  "fetchedAt": "2026-12-23T10:00:00.000Z",
  "since": null,
  "repository": { "owner", "name", "url", "description", "defaultBranch", "createdAt", "pushedAt" },
  "branches": [{
    "name": "feature/export",
    "isDefault": false,
    "headSha": "…",
    "lastCommitAt": "…",
    "lastAuthor": "login",
    "aheadBy": 3,              // null — ветку не сравнивали с основной
    "behindBy": 1,
    "commits": ["sha"],        // только собственные коммиты, новые первыми; у основной — вся история
    "truncated": false         // true — собственных коммитов больше, чем прислали
  }],
  "commits": [{ "sha", "message", "author": { "login", "name", "avatarUrl" }, "authoredAt", "committedAt", "additions", "deletions", "changedFiles", "parents": ["sha"] }],
  "pullRequests": [{
    "number", "title", "body", "url",
    "state": "open | closed | merged",
    "isDraft", "isFork", "headRef", "headSha", "baseRef", "author",
    "createdAt", "updatedAt", "mergedAt", "closedAt", "mergeSha", "additions", "deletions",
    "reviewDecision": "approved | changes_requested | review_required | null",
    "requestedReviewers": ["login"],
    "reviews": [{ "author", "state", "submittedAt" }],
    "closesIssues": [12]
  }],
  "issues": [{
    "number", "title", "url", "state", "stateReason", "createdAt", "updatedAt", "closedAt",
    "assignees": ["login"], "labels": ["bug"],
    "project": {               // null — задачи нет на доске
      "title", "url", "status": "In progress", "statusChangedAt",
      "iteration": { "title", "startDate", "durationDays" }
    }
  }],
  "projectAccess": "ok | missing_scope | unavailable",
  "releases": [{ "tag", "name", "url", "publishedAt", "isPrerelease" }],
  "tree": [{ "path", "size" }],
  "truncated": { "branches", "commits", "pullRequests", "issues", "tree" }
}
```

Если GitHub не сравнил ветку с основной, сервер читает последние 30 коммитов самой ветки и убирает те, что есть в основной. Не получилось и это — у ветки остаётся последний коммит, поэтому с графа она не пропадает. Каждый такой случай виден в журнале сервера: «GitHub отдал не все ветки», рядом шаг, число веток и ответ GitHub.

## Ограничения

- С основной сравниваются 40 веток с самыми свежими коммитами, из каждой приходит до 30 последних собственных коммитов.
- `issues` — задачи GitHub. Черновики досок Projects, не превращённые в issue, не попадают.
- Список файлов GitHub отдаёт только по одному коммиту, поэтому он читается отдельно через `commit-files` и хранится на сервере час.
