import { UserRole } from '@app/common/enums/user-role.enum';

export class UserResponseDto {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  passwordHash?: string;
}
