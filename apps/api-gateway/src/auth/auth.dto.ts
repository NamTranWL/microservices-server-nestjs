import { LoginRequest } from '@app/common/types/auth.pb';
import {
  IsEmail,
  IsString,
  MinLength,
  IsNotEmpty,
  IsEnum,
  IsOptional,
} from 'class-validator';
import { UserRole } from '@app/common/enums/user-role.enum';

export class LoginDto implements LoginRequest {
  @IsEmail()
  email: string;

  @IsString()
  @MinLength(6)
  password: string;
}

export class RegisterDto {
  @IsNotEmpty()
  name: string;

  @IsEmail()
  email: string;

  @MinLength(6)
  password: string;

  @IsOptional()
  @IsEnum(UserRole)
  role?: UserRole;
}

export class TokenResponseDto {
  accessToken: string;
  userId: string;
  email: string;
  role: UserRole;
}

export class VerifyEmailDto {
  @IsString()
  @IsNotEmpty()
  code: string;
}
