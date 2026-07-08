import type { FastifyInstance } from 'fastify';
import { prisma } from '@prepromo/database';
import type { Redis } from 'ioredis';

export function registerHealthRoutes(app: FastifyInstance, redis: Redis) {
  app.get('/health', async (_request, reply) => {
    let databaseStatus = 'ok';
    let redisStatus = 'ok';

    try {
      await prisma.$queryRaw`SELECT 1`;
    } catch {
      databaseStatus = 'error';
    }

    try {
      const pong = await redis.ping();
      if (pong !== 'PONG') redisStatus = 'error';
    } catch {
      redisStatus = 'error';
    }

    const allOk = databaseStatus === 'ok' && redisStatus === 'ok';

    return reply.status(allOk ? 200 : 503).send({
      status: allOk ? 'ok' : 'degraded',
      version: '1.0.0',
      timestamp: new Date().toISOString(),
      services: {
        database: databaseStatus,
        redis: redisStatus,
      },
    });
  });
}
