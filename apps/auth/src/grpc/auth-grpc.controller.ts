import { Controller } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';

import { AuthService } from '../auth.service';
import type { RegisterDto } from '../dto/register.dto';
import type { LoginDto } from '../dto/login.dto';

@Controller()
export class AuthGrpcController {
  constructor(private readonly authService: AuthService) {}

  @GrpcMethod('AuthService', 'Register')
  async Register(data: RegisterDto) {
    return this.authService.register(data);
  }

  @GrpcMethod('AuthService', 'Login')
  async Login(data: LoginDto) {
    return this.authService.login(data);
  }

  @GrpcMethod('AuthService', 'Me')
  async Me(data: { userId: string }) {
    return this.authService.me(data);
  }
}
