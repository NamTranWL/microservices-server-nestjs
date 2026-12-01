export class CreateUserDto {
  email: string;
  passwordHash: string;
  name: string;
  role?: string;
}
