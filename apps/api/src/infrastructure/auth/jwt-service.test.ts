import { describe, expect, it } from 'vitest';
import { JwtAuthTokenService, BcryptPasswordService } from './jwt-service.js';

describe('JwtAuthTokenService', () => {
  const service = new JwtAuthTokenService('access-secret', 'refresh-secret', '15m');

  it('signs and verifies access token', () => {
    const payload = { sub: 'user-1', email: 'test@example.com', role: 'EDITOR' as const };
    const token = service.signAccessToken(payload);
    const decoded = service.verifyAccessToken(token);
    expect(decoded.sub).toBe('user-1');
    expect(decoded.email).toBe('test@example.com');
  });

  it('hashes tokens consistently', () => {
    const hash1 = service.hashToken('my-token');
    const hash2 = service.hashToken('my-token');
    expect(hash1).toBe(hash2);
    expect(hash1).not.toBe('my-token');
  });

  it('returns access expires in seconds', () => {
    expect(service.getAccessExpiresInSeconds()).toBe(900);
  });
});

describe('BcryptPasswordService', () => {
  const service = new BcryptPasswordService();

  it('hashes and verifies password', async () => {
    const hash = await service.hash('password123');
    expect(await service.verify('password123', hash)).toBe(true);
    expect(await service.verify('wrong', hash)).toBe(false);
  });
});
