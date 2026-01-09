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
  logo?: string;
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
  isActive: boolean;
  passwordHash?: string;
  fullName?: string;
  nickname?: string;
  dob_day?: string;
  dob_month?: string;
  dob_year?: string;
  gender?: string;
  nationality?: string;
  phone?: string;
  avatar?: string;
  defaultAddressId?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface ActivateAccountRequest {
  code: string;
}

export interface ActivateAccountResponse {
  success: boolean;
  message: string;
}

export interface UpdateProfileRequest {
  id: string;
  fullName?: string;
  nickname?: string;
  dob_day?: string;
  dob_month?: string;
  dob_year?: string;
  gender?: string;
  nationality?: string;
  phone?: string;
  avatar?: string;
  defaultAddressId?: string;
}

export interface GetProfileRequest {
  id: string;
}

export interface Address {
  id: string;
  name: string;
  phone: string;
  city: string;
  district: string;
  ward: string;
  street: string;
  type: AddressType;
  userId: string;
}

export interface CreateAddressRequest {
  name: string;
  phone: string;
  city: string;
  district: string;
  ward: string;
  street: string;
  type: AddressType;
  userId: string;
}

export interface UpdateAddressRequest {
  id: string;
  name?: string;
  phone?: string;
  city?: string;
  district?: string;
  ward?: string;
  street?: string;
  type?: AddressType;
  userId: string;
}

export interface GetAddressByIdRequest {
  id: string;
  userId: string;
}

export interface GetAddressesByUserIdRequest {
  userId: string;
}

export interface GetAddressesByUserIdResponse {
  addresses: Address[];
}
export interface DeleteAddressRequest {
  id: string;
  userId: string;
}

export interface DeleteAddressResponse {
  success: boolean;
  message: string;
}

export interface ListShopsRequest {
  page?: number;
  limit?: number;
  status?: string;
}

export interface ListShopsResponse {
  shops: Shop[];
  total: number;
  page: number;
  limit: number;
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
  UpdateProfile(data: UpdateProfileRequest): Observable<User>;
  GetProfile(data: GetProfileRequest): Observable<User>;
  CreateAddress(data: CreateAddressRequest): Observable<Address>;
  GetAddressById(data: GetAddressByIdRequest): Observable<Address>;
  GetAddressesByUserId(data: GetAddressesByUserIdRequest): Observable<GetAddressesByUserIdResponse>;
  UpdateAddress(data: UpdateAddressRequest): Observable<Address>;
  DeleteAddress(data: DeleteAddressRequest): Observable<{ success: boolean; message: string }>;
  ListShops(data: ListShopsRequest): Observable<ListShopsResponse>;
}