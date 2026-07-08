import { AppError, ErrorCodes } from '@prepromo/shared';
import type { AuthTokenService, PasswordService } from '../../domain/services/auth.js';
import { toUserPublic } from '../../domain/services/auth.js';
import type { RefreshTokenRepository, UserRepository } from '../../domain/repositories/user-repository.js';

export interface AuthResult {
  user: ReturnType<typeof toUserPublic>;
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

export class RegisterUserUseCase {
  constructor(
    private readonly users: UserRepository,
    private readonly refreshTokens: RefreshTokenRepository,
    private readonly passwords: PasswordService,
    private readonly tokens: AuthTokenService,
  ) {}

  async execute(input: { email: string; password: string; name: string }): Promise<AuthResult> {
    const existing = await this.users.findByEmail(input.email);
    if (existing) {
      throw new AppError(ErrorCodes.CONFLICT, 'Email already registered', 409);
    }

    const passwordHash = await this.passwords.hash(input.password);
    const user = await this.users.create({
      email: input.email,
      passwordHash,
      name: input.name,
    });

    return this.issueTokens(user);
  }

  private async issueTokens(user: {
    id: string;
    email: string;
    name: string;
    role: import('@prepromo/shared').UserRole;
    createdAt: Date;
  }): Promise<AuthResult> {
    const payload = { sub: user.id, email: user.email, role: user.role };
    const accessToken = this.tokens.signAccessToken(payload);
    const refreshToken = this.tokens.signRefreshToken(payload);
    const tokenHash = this.tokens.hashToken(refreshToken);

    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 7);

    await this.refreshTokens.create(user.id, tokenHash, expiresAt);

    return {
      user: toUserPublic(user),
      accessToken,
      refreshToken,
      expiresIn: this.tokens.getAccessExpiresInSeconds(),
    };
  }
}

export class LoginUserUseCase {
  constructor(
    private readonly users: UserRepository,
    private readonly refreshTokens: RefreshTokenRepository,
    private readonly passwords: PasswordService,
    private readonly tokens: AuthTokenService,
  ) {}

  async execute(input: { email: string; password: string }): Promise<AuthResult> {
    const user = await this.users.findByEmail(input.email);
    if (!user) {
      throw new AppError(ErrorCodes.UNAUTHORIZED, 'Invalid email or password', 401);
    }

    const valid = await this.passwords.verify(input.password, user.passwordHash);
    if (!valid) {
      throw new AppError(ErrorCodes.UNAUTHORIZED, 'Invalid email or password', 401);
    }

    const payload = { sub: user.id, email: user.email, role: user.role };
    const accessToken = this.tokens.signAccessToken(payload);
    const refreshToken = this.tokens.signRefreshToken(payload);
    const tokenHash = this.tokens.hashToken(refreshToken);

    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 7);

    await this.refreshTokens.create(user.id, tokenHash, expiresAt);

    return {
      user: toUserPublic(user),
      accessToken,
      refreshToken,
      expiresIn: this.tokens.getAccessExpiresInSeconds(),
    };
  }
}

export class RefreshTokenUseCase {
  constructor(
    private readonly users: UserRepository,
    private readonly refreshTokens: RefreshTokenRepository,
    private readonly tokens: AuthTokenService,
  ) {}

  async execute(refreshToken: string): Promise<Omit<AuthResult, 'user'>> {
    let payload;
    try {
      payload = this.tokens.verifyRefreshToken(refreshToken);
    } catch {
      throw new AppError(ErrorCodes.UNAUTHORIZED, 'Invalid refresh token', 401);
    }

    const tokenHash = this.tokens.hashToken(refreshToken);
    const stored = await this.refreshTokens.findByHash(tokenHash);

    if (!stored || stored.expiresAt < new Date()) {
      throw new AppError(ErrorCodes.UNAUTHORIZED, 'Invalid or expired refresh token', 401);
    }

    const user = await this.users.findById(payload.sub);
    if (!user) {
      throw new AppError(ErrorCodes.UNAUTHORIZED, 'User not found', 401);
    }

    await this.refreshTokens.deleteByHash(tokenHash);

    const newPayload = { sub: user.id, email: user.email, role: user.role };
    const accessToken = this.tokens.signAccessToken(newPayload);
    const newRefreshToken = this.tokens.signRefreshToken(newPayload);
    const newHash = this.tokens.hashToken(newRefreshToken);

    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 7);

    await this.refreshTokens.create(user.id, newHash, expiresAt);

    return {
      accessToken,
      refreshToken: newRefreshToken,
      expiresIn: this.tokens.getAccessExpiresInSeconds(),
    };
  }
}

export class GetCurrentUserUseCase {
  constructor(private readonly users: UserRepository) {}

  async execute(userId: string) {
    const user = await this.users.findById(userId);
    if (!user) {
      throw new AppError(ErrorCodes.NOT_FOUND, 'User not found', 404);
    }
    return toUserPublic(user);
  }
}
