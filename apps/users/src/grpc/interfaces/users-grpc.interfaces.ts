import type { Observable } from 'rxjs';

import { UserRole } from '@app/common/enums/user-role.enum';

export interface GrpcCreateUserRequest {
  email: string;
  password: string;
  name: string;
  role?: UserRole;
}

export interface GrpcFindByEmailRequest {
  email: string;
}

export interface GrpcFindByIdRequest {
  id: string;
}

export interface GrpcUpdateRoleRequest {
  id: string;
  role: UserRole;
}

export interface GrpcUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  passwordHash?: string;
}

export interface GrpcActivateAccountRequest {
  code: string;
}

export interface GrpcActivateAccountResponse {
  success: boolean;
  message: string;
}

export interface UsersServiceGrpc {
  CreateUser(data: GrpcCreateUserRequest): Observable<GrpcUser>;
  FindByEmail(data: GrpcFindByEmailRequest): Observable<GrpcUser>;
  FindById(data: GrpcFindByIdRequest): Observable<GrpcUser>;
  UpdateRole(data: GrpcUpdateRoleRequest): Observable<GrpcUser>;
  ActivateAccount(
    data: GrpcActivateAccountRequest,
  ): Observable<GrpcActivateAccountResponse>;
}
