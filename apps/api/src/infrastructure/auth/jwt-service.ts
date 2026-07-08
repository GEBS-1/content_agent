import bcrypt from 'bcryptjs';
import jwt, { type SignOptions } from 'jsonwebtoken';
import { createHash } from 'node:crypto';
import type { AuthTokenService, PasswordService, TokenPayload } from '../../domain/services/auth.js';

const BCRYPT_ROUNDS = 12;

export class BcryptPasswordService implements PasswordService {
  async hash(password: string): Promise<string> {
    return bcrypt.hash(password, BCRYPT_ROUNDS);
  }

  async verify(password: string, hash: string): Promise<boolean> {
    return bcrypt.compare(password, hash);
  }
}

export class JwtAuthTokenService implements AuthTokenService {
  constructor(
    private readonly accessSecret: string,
    private readonly refreshSecret: string,
    private readonly accessExpiresIn: string,
  ) {}

  signAccessToken(payload: TokenPayload): string {
    const options: SignOptions = { expiresIn: this.accessExpiresIn as SignOptions['expiresIn'] };
    return jwt.sign(payload, this.accessSecret, options);
  }

  signRefreshToken(payload: TokenPayload): string {
    return jwt.sign(payload, this.refreshSecret, { expiresIn: '7d' });
  }

  verifyAccessToken(token: string): TokenPayload {
    return jwt.verify(token, this.accessSecret) as TokenPayload;
  }

  verifyRefreshToken(token: string): TokenPayload {
    return jwt.verify(token, this.refreshSecret) as TokenPayload;
  }

  hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  getAccessExpiresInSeconds(): number {
    const match = this.accessExpiresIn.match(/^(\d+)([smhd])$/);
    if (!match) return 900;
    const value = parseInt(match[1]!, 10);
    const unit = match[2];
    const multipliers: Record<string, number> = { s: 1, m: 60, h: 3600, d: 86400 };
    return value * (multipliers[unit!] ?? 60);
  }
}
