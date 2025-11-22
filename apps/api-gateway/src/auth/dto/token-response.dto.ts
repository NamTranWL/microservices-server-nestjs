import { UserRole } from '@app/common/enums/user-role.enum';

export class TokenResponseDto {
  accessToken: string;
  userId: string;
  email: string;
  role: UserRole;
}
