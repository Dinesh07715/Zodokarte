import { createParamDecorator, SetMetadata, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import type { UserRole } from '../generated/prisma/client.js';

export interface AuthUser {
  id: string;
  role: UserRole;
  phone: string | null;
  email: string | null;
  name: string | null;
}

export type AuthRequest = Request & { user?: AuthUser };

export const ACCESS = 'access';
/** public: no session lookup. optional: the user if signed in. Otherwise: the roles let in. */
export type Access = 'public' | 'optional' | UserRole[];

/** A route without one of these decorators refuses everyone. */
export const Public = () => SetMetadata(ACCESS, 'public' satisfies Access);
export const OptionalAuth = () => SetMetadata(ACCESS, 'optional' satisfies Access);
export const Roles = (...roles: UserRole[]) => SetMetadata(ACCESS, roles satisfies Access);
export const StaffOnly = () => Roles('STAFF', 'ADMIN', 'SUPER_ADMIN');

/** Staff only look: whatever they send that changes something is refused, except on a route with this decorator. */
export const STAFF_MAY_CHANGE = 'staffMayChange';
export const StaffMayChange = () => SetMetadata(STAFF_MAY_CHANGE, true);

export const GUESSABLE = 'guessable';
/** A route where somebody could guess a password or code: it gets a much lower limit per visitor. */
export const Guessable = () => SetMetadata(GUESSABLE, true);

/** The signed-in user. Undefined only on @OptionalAuth routes. */
export const CurrentUser = createParamDecorator((_: unknown, context: ExecutionContext) => context.switchToHttp().getRequest<AuthRequest>().user);
