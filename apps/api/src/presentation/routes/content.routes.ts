import type { FastifyInstance } from 'fastify';
import { reviewDraftSchema } from '@prepromo/shared';
import { AppError, ErrorCodes } from '@prepromo/shared';
import type {
  ApproveDraftUseCase,
  GetDraftUseCase,
  ListDraftsUseCase,
  ListTrendsUseCase,
  RejectDraftUseCase,
} from '../../application/use-cases/content.js';
import { toTrendPublic } from '../../domain/mappers/content.js';

export function registerTrendRoutes(
  app: FastifyInstance,
  listTrends: ListTrendsUseCase,
  authMiddleware: (request: import('fastify').FastifyRequest, reply: import('fastify').FastifyReply) => Promise<void>,
) {
  app.get('/trends', { preHandler: authMiddleware }, async (request, reply) => {
    const query = request.query as { status?: string; limit?: string };
    const trends = await listTrends.execute({
      status: query.status,
      limit: query.limit ? parseInt(query.limit, 10) : undefined,
    });
    return reply.send({ trends: trends.map(toTrendPublic) });
  });
}

export function registerDraftRoutes(
  app: FastifyInstance,
  useCases: {
    list: ListDraftsUseCase;
    get: GetDraftUseCase;
    approve: ApproveDraftUseCase;
    reject: RejectDraftUseCase;
  },
  authMiddleware: (request: import('fastify').FastifyRequest, reply: import('fastify').FastifyReply) => Promise<void>,
) {
  app.get('/drafts', { preHandler: authMiddleware }, async (request, reply) => {
    const query = request.query as { status?: string; limit?: string };
    const drafts = await useCases.list.execute({
      status: query.status,
      limit: query.limit ? parseInt(query.limit, 10) : undefined,
    });
    return reply.send({ drafts });
  });

  app.get('/drafts/:id', { preHandler: authMiddleware }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const draft = await useCases.get.execute(id);
    return reply.send({ draft });
  });

  app.post('/drafts/:id/approve', { preHandler: authMiddleware }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const parsed = reviewDraftSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      throw new AppError(ErrorCodes.VALIDATION_ERROR, 'Invalid request body', 400, parsed.error.errors);
    }
    const draft = await useCases.approve.execute(id, request.user!.sub, parsed.data.note);
    return reply.send({ draft });
  });

  app.post('/drafts/:id/reject', { preHandler: authMiddleware }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const parsed = reviewDraftSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      throw new AppError(ErrorCodes.VALIDATION_ERROR, 'Invalid request body', 400, parsed.error.errors);
    }
    const draft = await useCases.reject.execute(id, request.user!.sub, parsed.data.note);
    return reply.send({ draft });
  });
}
