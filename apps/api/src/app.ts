import Fastify from 'fastify';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import { RouterAIClient } from '@prepromo/ai-core';
import {
  GetCurrentUserUseCase,
  LoginUserUseCase,
  RefreshTokenUseCase,
  RegisterUserUseCase,
} from './application/use-cases/auth.js';
import { ChatCompletionUseCase } from './application/use-cases/chat.js';
import { BcryptPasswordService, JwtAuthTokenService } from './infrastructure/auth/jwt-service.js';
import { env } from './infrastructure/config/env.js';
import {
  PrismaRefreshTokenRepository,
  PrismaUserRepository,
} from './infrastructure/database/prisma-user-repository.js';
import { createAuthMiddleware, errorHandler } from './presentation/middleware/auth.js';
import { registerAiRoutes } from './presentation/routes/ai.routes.js';
import { registerAuthRoutes } from './presentation/routes/auth.routes.js';
import { registerDraftRoutes, registerTrendRoutes } from './presentation/routes/content.routes.js';
import { registerHealthRoutes } from './presentation/routes/health.routes.js';
import { registerPipelineRoutes } from './presentation/routes/pipeline.routes.js';
import { Redis } from 'ioredis';
import {
  ApproveDraftUseCase,
  GetDraftUseCase,
  ListDraftsUseCase,
  ListTrendsUseCase,
  RejectDraftUseCase,
} from './application/use-cases/content.js';
import { TriggerPipelineUseCase } from './application/use-cases/pipeline.js';
import { createContentPipelineQueue, createRedisConnection } from '@prepromo/queue';

export async function buildApp() {
  const app = Fastify({ logger: true });

  const redis = new Redis(env.redisUrl);
  const queueConnection = createRedisConnection(env.redisUrl);
  const pipelineQueue = createContentPipelineQueue(queueConnection);

  await app.register(cors, { origin: env.corsOrigin });
  await app.register(rateLimit, { max: 100, timeWindow: '1 minute' });

  app.setErrorHandler(errorHandler);

  const userRepo = new PrismaUserRepository();
  const refreshTokenRepo = new PrismaRefreshTokenRepository();
  const passwordService = new BcryptPasswordService();
  const tokenService = new JwtAuthTokenService(
    env.jwtSecret,
    env.jwtRefreshSecret,
    env.jwtAccessExpiresIn,
  );

  const registerUser = new RegisterUserUseCase(userRepo, refreshTokenRepo, passwordService, tokenService);
  const loginUser = new LoginUserUseCase(userRepo, refreshTokenRepo, passwordService, tokenService);
  const refreshToken = new RefreshTokenUseCase(userRepo, refreshTokenRepo, tokenService);
  const getCurrentUser = new GetCurrentUserUseCase(userRepo);

  const routerAI = new RouterAIClient({
    apiKey: env.routerAiApiKey,
    baseUrl: env.routerAiBaseUrl,
  });
  const chatCompletion = new ChatCompletionUseCase(routerAI);

  const triggerPipeline = new TriggerPipelineUseCase(pipelineQueue);
  const listTrends = new ListTrendsUseCase();
  const listDrafts = new ListDraftsUseCase();
  const getDraft = new GetDraftUseCase();
  const approveDraft = new ApproveDraftUseCase();
  const rejectDraft = new RejectDraftUseCase();

  const authMiddleware = createAuthMiddleware(tokenService);

  await app.register(
    async (api) => {
      registerHealthRoutes(api, redis);
      registerAuthRoutes(api, { register: registerUser, login: loginUser, refresh: refreshToken, getCurrentUser }, authMiddleware);
      registerAiRoutes(api, chatCompletion, authMiddleware);
      registerTrendRoutes(api, listTrends, authMiddleware);
      registerDraftRoutes(api, { list: listDrafts, get: getDraft, approve: approveDraft, reject: rejectDraft }, authMiddleware);
      registerPipelineRoutes(api, triggerPipeline, authMiddleware);
    },
    { prefix: '/api/v1' },
  );

  app.addHook('onClose', async () => {
    await pipelineQueue.close();
    await redis.quit();
  });

  return app;
}
