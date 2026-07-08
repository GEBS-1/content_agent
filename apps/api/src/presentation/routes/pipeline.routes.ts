import type { FastifyInstance } from 'fastify';
import type { TriggerPipelineUseCase } from '../../application/use-cases/pipeline.js';

export function registerPipelineRoutes(
  app: FastifyInstance,
  pipeline: TriggerPipelineUseCase,
  authMiddleware: (request: import('fastify').FastifyRequest, reply: import('fastify').FastifyReply) => Promise<void>,
) {
  app.post('/pipeline/discover-trends', { preHandler: authMiddleware }, async (request, reply) => {
    const result = await pipeline.discoverTrends(request.user!.sub);
    return reply.status(202).send(result);
  });

  app.post('/pipeline/generate-content', { preHandler: authMiddleware }, async (request, reply) => {
    const result = await pipeline.generateContent(request.user!.sub);
    return reply.status(202).send(result);
  });

  app.post('/pipeline/generate-media', { preHandler: authMiddleware }, async (request, reply) => {
    const body = (request.body ?? {}) as { draftId?: string };
    const result = await pipeline.generateMedia(request.user!.sub, body.draftId);
    return reply.status(202).send(result);
  });

  app.post('/pipeline/publish', { preHandler: authMiddleware }, async (request, reply) => {
    const body = (request.body ?? {}) as { draftId?: string };
    const result = await pipeline.publishContent(request.user!.sub, body.draftId);
    return reply.status(202).send(result);
  });

  app.post('/pipeline/run', { preHandler: authMiddleware }, async (request, reply) => {
    const result = await pipeline.runFull(request.user!.sub);
    return reply.status(202).send(result);
  });
}
