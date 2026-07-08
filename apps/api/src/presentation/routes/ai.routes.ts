import type { FastifyInstance } from 'fastify';
import { chatCompletionSchema } from '@prepromo/shared';
import { AppError, ErrorCodes } from '@prepromo/shared';
import type { ChatCompletionUseCase } from '../../application/use-cases/chat.js';

export function registerAiRoutes(
  app: FastifyInstance,
  chatUseCase: ChatCompletionUseCase,
  authMiddleware: (request: import('fastify').FastifyRequest, reply: import('fastify').FastifyReply) => Promise<void>,
) {
  app.post('/ai/chat', { preHandler: authMiddleware }, async (request, reply) => {
    const parsed = chatCompletionSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new AppError(ErrorCodes.VALIDATION_ERROR, 'Invalid request body', 400, parsed.error.errors);
    }

    const result = await chatUseCase.execute(parsed.data);
    return reply.send(result);
  });
}
