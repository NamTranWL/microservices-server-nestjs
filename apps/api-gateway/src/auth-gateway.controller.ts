import { Body, Controller, Inject, OnModuleInit, Post } from '@nestjs/common';
import type { ClientGrpc } from '@nestjs/microservices';
import { lastValueFrom } from 'rxjs';

import type { LoginDto } from './auth/dto/login.dto';
import type { RegisterDto } from './auth/dto/register.dto';
import type { TokenResponseDto } from './auth/dto/token-response.dto';
import type { AuthServiceGrpc } from './grpc/interfaces/auth-grpc.interfaces';

@Controller('auth')
export class AuthGatewayController implements OnModuleInit {
  private authService: AuthServiceGrpc;

  constructor(
    @Inject('AUTH_PACKAGE')
    private readonly authClient: ClientGrpc,
  ) {}

  onModuleInit(): void {
    this.authService =
      this.authClient.getService<AuthServiceGrpc>('AuthService');
  }

  @Post('login')
  async login(@Body() body: LoginDto): Promise<TokenResponseDto> {
    const result = await lastValueFrom(
      this.authService.Login({
        email: body.email,
        password: body.password,
      }),
    );

    return result;
  }

  @Post('register')
  async register(@Body() body: RegisterDto): Promise<TokenResponseDto> {
    const result = await lastValueFrom(
      this.authService.Register({
        email: body.email,
        password: body.password,
        name: body.name,
        role: body.role,
      }),
    );

    return result;
  }
}
