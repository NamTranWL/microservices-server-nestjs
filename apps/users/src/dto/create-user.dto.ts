import { UserRole } from '@app/common/enums/user-role.enum';

export class CreateUserDto {
  email: string;
  passwordHash: string;
  name: string;
  role?: UserRole;
}
