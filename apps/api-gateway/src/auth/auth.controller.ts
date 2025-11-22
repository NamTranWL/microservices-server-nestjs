import { Body, Controller, Get, Post, Req } from '@nestjs/common';
import { Inject } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { ClientGrpc } from '@nestjs/microservices';

import type { Request } from 'express';

import type { LoginDto } from './dto/login.dto';
import type { RegisterDto } from './dto/register.dto';

interface AuthGrpcService {
  Register(data: RegisterDto): any;
  Login(data: LoginDto): any;
  Me(data: { userId: string }): any;
}

@Controller('auth')
export class AuthHttpController {
  private authService: AuthGrpcService;

  constructor(
    @Inject('AUTH_SERVICE') private readonly client: ClientGrpc,
    private readonly jwtService: JwtService,
  ) {}

  onModuleInit() {
    this.authService = this.client.getService<AuthGrpcService>('AuthService');
  }

  @Post('register')
  register(@Body() dto: RegisterDto) {
    return this.authService.Register(dto);
  }

  @Post('login')
  login(@Body() dto: LoginDto) {
    return this.authService.Login(dto);
  }

  @Get('me')
  me(@Req() req: Request) {
    const authHeader = req.headers.authorization;
    if (!authHeader) {
      return { user: null };
    }

    const [, token] = authHeader.split(' ');
    const payload = this.jwtService.verify(token);

    return this.authService.Me({ userId: payload.sub });
  }
}
