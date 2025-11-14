import { Controller } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';

import { AuthService } from './auth.service';

interface RegisterRequest {
  name: string;
  email: string;
  password: string;
}

interface LoginRequest {
  email: string;
  password: string;
}

interface MeRequest {
  userId: string;
}

@Controller()
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @GrpcMethod('AuthService', 'Register')
  register(data: RegisterRequest) {
    return this.authService.register(data.name, data.email, data.password);
  }

  @GrpcMethod('AuthService', 'Login')
  login(data: LoginRequest) {
    return this.authService.login(data.email, data.password);
  }

  @GrpcMethod('AuthService', 'Me')
  me(data: MeRequest) {
    return this.authService.me(data.userId);
  }
}
