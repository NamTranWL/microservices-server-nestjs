import type { Request } from 'express';

import type { AuthenticatedUser } from './jwt.strategy';

/** HTTP request after JwtAuthGuard has attached the decoded user. */
export interface AuthenticatedRequest extends Request {
  user: AuthenticatedUser;
}
