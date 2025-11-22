// Legacy exports (will be removed)
export interface GetUserByIdPayload {
  id: string;
}
export interface UserDto {
  id: string;
  name: string;
}
export const PATTERN_GET_USER = { cmd: 'users.get_by_id' };

// Export new interfaces
export * from './interfaces/user.interface';
export * from './interfaces/product.interface';
export * from './interfaces/order.interface';
export * from './interfaces/common.interface';

// Export services
export * from './common.module';
export * from './common.service';
