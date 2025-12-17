import type { Observable } from 'rxjs';

import type { UserRole } from '@app/common/enums/user-role.enum';

export const AUTH_SERVICE_NAME = 'AuthService';
export const AUTH_PAKAGE = 'auth';

export interface UserInfo {
  id: string;
  name: string;
  email: string;
  roles: UserRole;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface RegisterRequest {
  email: string;
  password: string;
  name: string;
  role?: UserRole;
}

export interface AuthResponse {
  accessToken: string;
  user: UserInfo;
}

export interface AuthServiceGrpc {
  Login(data: LoginRequest): Observable<AuthResponse>;
  Register(data: RegisterRequest): Observable<AuthResponse>;
}
export interface VerifyEmailRequest {
  code: string;
}

export interface VerifyEmailResponse {
  success: boolean;
  message?: string;
}

export interface AuthServiceGrpc {
  Login(data: LoginRequest): Observable<AuthResponse>;
  Register(data: RegisterRequest): Observable<AuthResponse>;
  VerifyEmail(
    data: VerifyEmailRequest,
  ): Observable<VerifyEmailResponse>;
}
