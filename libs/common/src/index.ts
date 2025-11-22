export interface GetUserByIdPayload {
  id: string;
}
export interface UserDto {
  id: string;
  name: string;
}
export const PATTERN_GET_USER = { cmd: 'users.get_by_id' };
export * from './enums/user-role.enum';
