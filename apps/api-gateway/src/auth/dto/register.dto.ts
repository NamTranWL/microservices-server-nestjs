import { IsEmail, IsNotEmpty, MinLength } from 'class-validator';
import { UserRole } from '@app/common/enums/user-role.enum';

export class RegisterDto {
  @IsNotEmpty()
  name: string;

  @IsEmail()
  email: string;

  @MinLength(6)
  password: string;

  role?: UserRole;
}
