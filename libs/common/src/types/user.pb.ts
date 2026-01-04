import type { Observable } from 'rxjs';
import { UserRole } from '../enums/user-role.enum';

export const USERS_SERVICE_NAME = 'UsersService';
export const USERS_PAKAGE = 'users';

export enum AddressType {
  HOME = 'home',
  OFFICE = 'office',
}

export enum ShopStatus {
  PENDING = 'pending',
  ACTIVE = 'active',
  REJECTED = 'rejected',
}

export interface CreateUserRequest {
  email: string;
  password: string;
  name: string;
  role?: UserRole;
}

export interface FindByEmailRequest {
  email: string;
}

export interface FindByIdRequest {
  id: string;
}

export interface UpdateRoleRequest {
  id: string;
  role: UserRole;
}

export interface Shop {
  id: string;
  shopName: string;
  bussinessEmail: string;
  warehouseAddress: string;
  logo: string;
  ownerId: string;
  status: ShopStatus;
  createdAt?: string;
  updatedAt?: string;
}


export interface RegisterShopRequest {
  shopName: string;
  bussinessEmail: string;
  warehouseAddress: string;
  logo: string;
  ownerId: string;
}

export interface GetShopByUserIdRequest {
  userId: string;
}

export interface UpdateShopRequest {
  id: string;
  shopName?: string;
  bussinessEmail?: string;
  warehouseAddress?: string;
  logo?: string;
  ownerId: string;
}

export interface ReviewShopRequest {
  id: string;
  status: ShopStatus;
}

export interface User {
  id: string;
  email: string;
  name: string;
  role: UserRole;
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
  RegisterShop(data: RegisterShopRequest): Observable<Shop>;
  GetShop(data: GetShopByUserIdRequest): Observable<Shop>;
  UpdateShop(data: UpdateShopRequest): Observable<Shop>;
  ReviewShop(data: ReviewShopRequest): Observable<Shop>;
}