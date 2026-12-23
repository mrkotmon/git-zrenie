import { GithubRepositoryError } from './github.js';
import {
  MAX_SPRINTS,
  createSprints,
  deleteSprint,
  findRepository,
  listSprints,
  saveRepository,
  sprintProblem,
  updateSprint,
} from './sprints.js';
import { readToken } from './tokens.js';

const repositoryParams = {
  type: 'object',
  required: ['owner', 'name'],
  properties: {
    owner: { type: 'string', maxLength: 255, pattern: '^[A-Za-z0-9_-]+$' },
    name: { type: 'string', maxLength: 255, pattern: '^(?!\\.{1,2}$)[A-Za-z0-9_.-]+$' },
  },
};

const idParams = {
  type: 'object',
  required: ['id'],
  properties: { id: { type: 'string', pattern: '^[1-9][0-9]{0,17}$' } },
};

const sprintBody = {
  type: 'object',
  required: ['name', 'startAt', 'endAt'],
  additionalProperties: false,
  properties: {
    name: { type: 'string', minLength: 1, maxLength: 60 },
    startAt: { type: 'string', format: 'date-time' },
    endAt: { type: 'string', format: 'date-time' },
    branch: { type: ['string', 'null'], maxLength: 255 },
  },
};

/** Спринты вошедшего пользователя. У каждого свои: команда может делить работу по-разному. */
export function registerSprintRoutes(app, { db, vault, github, currentUser }) {
  const withUser = (handler) => async (request, reply) => {
    const user = await currentUser(request);
    if (!user) return reply.code(401).send({ error: 'unauthorized' });
    return handler({ request, reply, user });
  };
  const invalid = (reply, message) => reply.code(400).send({ error: 'invalid_sprint', message });

  app.get(
    '/api/repos/:owner/:name/sprints',
    { schema: { params: repositoryParams } },
    withUser(async ({ request, user }) => {
      const repositoryId = await findRepository(db, request.params);
      return { sprints: repositoryId ? await listSprints(db, user.id, repositoryId) : [] };
    }),
  );

  app.post(
    '/api/repos/:owner/:name/sprints',
    {
      schema: {
        params: repositoryParams,
        body: {
          type: 'object',
          required: ['sprints'],
          additionalProperties: false,
          properties: {
            sprints: { type: 'array', minItems: 1, maxItems: MAX_SPRINTS, items: sprintBody },
          },
        },
      },
    },
    withUser(async ({ request, reply, user }) => {
      const { sprints } = request.body;
      const problem = sprints.map(sprintProblem).find(Boolean);
      if (problem) return invalid(reply, problem);

      let repositoryId = await findRepository(db, request.params);
      if (!repositoryId) {
        // Репозиторий ещё не разбирали: убеждаемся на GitHub, что он есть и он публичный.
        try {
          const token = await readToken(db, vault, user.id);
          const { owner, name } = request.params;
          const metadata = await github.fetchPublicRepository(owner, name, token);
          repositoryId = await saveRepository(db, metadata);
        } catch (error) {
          if (!(error instanceof GithubRepositoryError)) throw error;
          const status = error.code === 'repository_not_found' ? 404 : 503;
          return reply.code(status).send({ error: error.code, message: error.message });
        }
      }

      const existing = await listSprints(db, user.id, repositoryId);
      if (existing.length + sprints.length > MAX_SPRINTS) {
        return invalid(reply, `В репозитории может быть не больше ${MAX_SPRINTS} спринтов.`);
      }
      await createSprints(db, user.id, repositoryId, sprints);
      return reply.code(201).send({ sprints: await listSprints(db, user.id, repositoryId) });
    }),
  );

  app.put(
    '/api/sprints/:id',
    { schema: { params: idParams, body: sprintBody } },
    withUser(async ({ request, reply, user }) => {
      const problem = sprintProblem(request.body);
      if (problem) return invalid(reply, problem);
      const sprint = await updateSprint(db, user.id, request.params.id, request.body);
      return sprint ?? reply.code(404).send({ error: 'sprint_not_found' });
    }),
  );

  app.delete(
    '/api/sprints/:id',
    { schema: { params: idParams } },
    withUser(async ({ request, reply, user }) => {
      if (!(await deleteSprint(db, user.id, request.params.id))) {
        return reply.code(404).send({ error: 'sprint_not_found' });
      }
      return reply.code(204).send();
    }),
  );
}
