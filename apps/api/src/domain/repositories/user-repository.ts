import type { CreateUserInput, RefreshTokenRecord, User } from '../entities/user.js';

export interface UserRepository {
  findByEmail(email: string): Promise<User | null>;
  findById(id: string): Promise<User | null>;
  create(input: CreateUserInput): Promise<User>;
}

export interface RefreshTokenRepository {
  create(userId: string, tokenHash: string, expiresAt: Date): Promise<RefreshTokenRecord>;
  findByHash(tokenHash: string): Promise<RefreshTokenRecord | null>;
  deleteByHash(tokenHash: string): Promise<void>;
  deleteByUserId(userId: string): Promise<void>;
}
