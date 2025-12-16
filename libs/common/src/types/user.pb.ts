import type { Observable } from 'rxjs';

import { UserRole } from '@app/common/enums/user-role.enum';

export const USERS_SERVICE_NAME = 'UsersService';
export const USERS_PAKAGE = 'users';

export interface CreateUserRequest {
  email: string;
  password: string;
  name: string;
  role?: string;
}

export interface FindByEmailRequest {
  email: string;
}

export interface FindByIdRequest {
  id: string;
}

export interface UpdateRoleRequest {
  id: string;
  role: string;
}

export interface User {
  id: string;
  email: string;
  name: string;
  role: string;
  passwordHash?: string;
}

export interface ActivateAccountRequest {
  code: string;
}

export interface ActivateAccountResponse {
  success: boolean;
  message: string;
}

export interface UsersServiceGrpc {
  CreateUser(data: CreateUserRequest): Observable<User>;
  FindByEmail(data: FindByEmailRequest): Observable<User>;
  FindById(data: FindByIdRequest): Observable<User>;
  UpdateRole(data: UpdateRoleRequest): Observable<User>;
  ActivateAccount(
    data: ActivateAccountRequest,
  ): Observable<ActivateAccountResponse>;
}
