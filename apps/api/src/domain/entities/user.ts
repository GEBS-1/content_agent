import type { UserRole } from '@prepromo/shared';

export interface User {
  id: string;
  email: string;
  passwordHash: string;
  name: string;
  role: UserRole;
  createdAt: Date;
}

export interface RefreshTokenRecord {
  id: string;
  tokenHash: string;
  userId: string;
  expiresAt: Date;
}

export interface CreateUserInput {
  email: string;
  passwordHash: string;
  name: string;
}
