import type { FastifyReply, FastifyRequest } from 'fastify';
import { AppError, ErrorCodes } from '@prepromo/shared';
import type { AuthTokenService } from '../../domain/services/auth.js';

export function createAuthMiddleware(tokens: AuthTokenService) {
  return async function authMiddleware(
    request: FastifyRequest,
    reply: FastifyReply,
  ): Promise<void> {
    const header = request.headers.authorization;
    if (!header?.startsWith('Bearer ')) {
      return reply.status(401).send({
        error: { code: ErrorCodes.UNAUTHORIZED, message: 'Missing or invalid authorization header' },
      });
    }

    const token = header.slice(7);
    try {
      const payload = tokens.verifyAccessToken(token);
      request.user = payload;
    } catch {
      return reply.status(401).send({
        error: { code: ErrorCodes.UNAUTHORIZED, message: 'Invalid or expired access token' },
      });
    }
  };
}

declare module 'fastify' {
  interface FastifyRequest {
    user?: { sub: string; email: string; role: string };
  }
}

export function errorHandler(error: Error, _request: FastifyRequest, reply: FastifyReply) {
  if (error instanceof AppError) {
    return reply.status(error.statusCode).send({
      error: {
        code: error.code,
        message: error.message,
        details: error.details,
      },
    });
  }

  console.error('Unhandled error:', error);
  return reply.status(500).send({
    error: { code: ErrorCodes.INTERNAL_ERROR, message: 'Internal server error' },
  });
}
