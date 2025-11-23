import { UserRole } from '@app/common/enums/user-role.enum';

export class RegisterDto {
  email: string;
  password: string;
  name: string;
  role?: UserRole;
}
