import { Controller } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';

import { AuthService } from './auth.service';
import type { RegisterDto } from './dto/register.dto';
import type { LoginDto } from './dto/login.dto';
import { AUTH_SERVICE_NAME, type RegisterRequest } from '@app/common';

@Controller()
export class AuthGrpcController {
  constructor(private readonly authService: AuthService) {}

  @GrpcMethod(AUTH_SERVICE_NAME, 'Register')
  async Register(data: RegisterRequest) {
    return this.authService.register(data);
  }

  @GrpcMethod(AUTH_SERVICE_NAME, 'Login')
  async Login(data: LoginDto) {
    return this.authService.login(data);
  }

  @GrpcMethod(AUTH_SERVICE_NAME, 'Me')
  async Me(data: { userId: string }) {
    return this.authService.me(data);
  }
}
