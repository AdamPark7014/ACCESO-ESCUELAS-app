import 'reflect-metadata';
import { THROTTLER_LIMIT, THROTTLER_TTL } from '@nestjs/throttler/dist/throttler.constants';
import { AuthController } from './auth.controller';

describe('AuthController.login', () => {
  it('limita login a 10 req/min (más estricto que el global 120)', () => {
    const login = AuthController.prototype.login;
    expect(Reflect.getMetadata(THROTTLER_LIMIT + 'default', login)).toBe(10);
    expect(Reflect.getMetadata(THROTTLER_TTL + 'default', login)).toBe(60_000);
  });
});
