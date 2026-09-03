import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { UsuarioActual } from '../tipos';

/** `@Usuario() usuario: UsuarioActual` en cualquier handler autenticado. */
export const Usuario = createParamDecorator(
  (_dato: unknown, ctx: ExecutionContext): UsuarioActual =>
    ctx.switchToHttp().getRequest().usuario,
);
