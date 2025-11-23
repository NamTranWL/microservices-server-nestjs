import type { Observable } from 'rxjs';

import { UserRole } from '@app/common/enums/user-role.enum';

export interface UsersGrpcUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  passwordHash?: string;
}

export interface UsersServiceGrpcClient {
  CreateUser(data: {
    email: string;
    password: string;
    name: string;
    role?: UserRole;
  }): Observable<UsersGrpcUser>;

  FindByEmail(data: { email: string }): Observable<UsersGrpcUser>;
  FindById(data: { id: string }): Observable<UsersGrpcUser>;
}
