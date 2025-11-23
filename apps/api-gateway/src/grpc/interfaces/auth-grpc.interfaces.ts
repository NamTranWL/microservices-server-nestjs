import type { Observable } from 'rxjs';

import type { UserRole } from '@app/common/enums/user-role.enum';

export interface GrpcLoginRequest {
  email: string;
  password: string;
}

export interface GrpcRegisterRequest {
  email: string;
  password: string;
  name: string;
  role?: UserRole;
}

export interface GrpcAuthResponse {
  accessToken: string;
  userId: string;
  email: string;
  role: UserRole;
}

export interface AuthServiceGrpc {
  Login(data: GrpcLoginRequest): Observable<GrpcAuthResponse>;
  Register(data: GrpcRegisterRequest): Observable<GrpcAuthResponse>;
}
export interface GrpcVerifyEmailRequest {
  code: string;
}

export interface GrpcVerifyEmailResponse {
  success: boolean;
  message?: string;
}

export interface AuthServiceGrpc {
  Login(data: GrpcLoginRequest): Observable<GrpcAuthResponse>;
  Register(data: GrpcRegisterRequest): Observable<GrpcAuthResponse>;
  VerifyEmail(
    data: GrpcVerifyEmailRequest,
  ): Observable<GrpcVerifyEmailResponse>;
}
