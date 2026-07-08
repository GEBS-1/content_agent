import type { FastifyInstance } from 'fastify';
import {
  chatCompletionSchema,
  loginSchema,
  refreshSchema,
  registerSchema,
} from '@prepromo/shared';
import { AppError, ErrorCodes } from '@prepromo/shared';
import type {
  GetCurrentUserUseCase,
  LoginUserUseCase,
  RefreshTokenUseCase,
  RegisterUserUseCase,
} from '../../application/use-cases/auth.js';

export function registerAuthRoutes(
  app: FastifyInstance,
  useCases: {
    register: RegisterUserUseCase;
    login: LoginUserUseCase;
    refresh: RefreshTokenUseCase;
    getCurrentUser: GetCurrentUserUseCase;
  },
  authMiddleware: (request: import('fastify').FastifyRequest, reply: import('fastify').FastifyReply) => Promise<void>,
) {
  app.post('/auth/register', async (request, reply) => {
    const parsed = registerSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new AppError(ErrorCodes.VALIDATION_ERROR, 'Invalid request body', 400, parsed.error.errors);
    }

    const result = await useCases.register.execute(parsed.data);
    return reply.status(201).send({
      user: result.user,
      tokens: {
        accessToken: result.accessToken,
        refreshToken: result.refreshToken,
        expiresIn: result.expiresIn,
      },
    });
  });

  app.post('/auth/login', async (request, reply) => {
    const parsed = loginSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new AppError(ErrorCodes.VALIDATION_ERROR, 'Invalid request body', 400, parsed.error.errors);
    }

    const result = await useCases.login.execute(parsed.data);
    return reply.send({
      user: result.user,
      tokens: {
        accessToken: result.accessToken,
        refreshToken: result.refreshToken,
        expiresIn: result.expiresIn,
      },
    });
  });

  app.post('/auth/refresh', async (request, reply) => {
    const parsed = refreshSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new AppError(ErrorCodes.VALIDATION_ERROR, 'Invalid request body', 400, parsed.error.errors);
    }

    const tokens = await useCases.refresh.execute(parsed.data.refreshToken);
    return reply.send({ tokens });
  });

  app.get('/auth/me', { preHandler: authMiddleware }, async (request, reply) => {
    const user = await useCases.getCurrentUser.execute(request.user!.sub);
    return reply.send({ user });
  });
}
