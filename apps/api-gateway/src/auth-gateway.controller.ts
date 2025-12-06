import { Body, Controller, Get, Post, Query } from '@nestjs/common';

import type { LoginDto } from './auth/dto/login.dto';
import type { RegisterDto } from './auth/dto/register.dto';
import type { TokenResponseDto } from './auth/dto/token-response.dto';
import type { VerifyEmailDto } from './auth/dto/verify-email.dto';
import { AuthGatewayService } from './auth-gateway.service';

@Controller('auth')
export class AuthGatewayController {
  constructor(private readonly authGatewayService: AuthGatewayService) {}

  @Post('login')
  async login(@Body() body: LoginDto): Promise<TokenResponseDto> {
    return this.authGatewayService.login(body);
  }

  @Post('register')
  async register(@Body() body: RegisterDto): Promise<TokenResponseDto> {
    return this.authGatewayService.register(body);
  }

  @Get('activate')
  async activate(
    @Query() query: VerifyEmailDto,
  ): Promise<{ success: boolean; message?: string }> {
    return this.authGatewayService.activate(query);
  }
}
