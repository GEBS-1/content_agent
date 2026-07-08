import { config } from 'dotenv';
import { resolve } from 'node:path';

config({ path: resolve(process.cwd(), '../../.env') });
config({ path: resolve(process.cwd(), '.env') });

function required(key: string): string {
  const value = process.env[key];
  if (!value) throw new Error(`Missing required environment variable: ${key}`);
  return value;
}

function optional(key: string, defaultValue: string): string {
  return process.env[key] ?? defaultValue;
}

export const env = {
  nodeEnv: optional('NODE_ENV', 'development'),
  apiPort: parseInt(optional('API_PORT', '3001'), 10),
  apiHost: optional('API_HOST', '0.0.0.0'),
  corsOrigin: optional('CORS_ORIGIN', 'http://localhost:3000'),
  databaseUrl: required('DATABASE_URL'),
  redisUrl: optional('REDIS_URL', 'redis://localhost:6379'),
  jwtSecret: required('JWT_SECRET'),
  jwtRefreshSecret: required('JWT_REFRESH_SECRET'),
  jwtAccessExpiresIn: optional('JWT_ACCESS_EXPIRES_IN', '15m'),
  routerAiApiKey: required('ROUTERAI_API_KEY'),
  routerAiBaseUrl: optional('ROUTERAI_BASE_URL', 'https://routerai.ru/api/v1'),
  vkAccessToken: process.env.VK_ACCESS_TOKEN ?? '',
  vkGroupId: process.env.VK_GROUP_ID ?? '',
};
