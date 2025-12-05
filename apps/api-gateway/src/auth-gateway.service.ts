import {
  BadRequestException,
  GoneException,
  Inject,
  Injectable,
  InternalServerErrorException,
  Logger,
  OnModuleInit,
  UnauthorizedException,
} from '@nestjs/common';
import type { ClientGrpc } from '@nestjs/microservices';
import { status as GrpcStatus } from '@grpc/grpc-js';
import type { Observable } from 'rxjs';
import { lastValueFrom } from 'rxjs';

import type { LoginDto } from './auth/dto/login.dto';
import type { RegisterDto } from './auth/dto/register.dto';
import type { TokenResponseDto } from './auth/dto/token-response.dto';
import type { VerifyEmailDto } from './auth/dto/verify-email.dto';
import type { AuthServiceGrpc } from './grpc/interfaces/auth-grpc.interfaces';

const AUTH_SERVICE_NAME = 'AuthService';

@Injectable()
export class AuthGatewayService implements OnModuleInit {
  private readonly logger = new Logger(AuthGatewayService.name);
  private authService: AuthServiceGrpc;
  private usersService: any;

  constructor(
    @Inject('AUTH_PACKAGE')
    private readonly authClient: ClientGrpc,

    @Inject('USERS_PACKAGE')
    private readonly usersClient: ClientGrpc,
  ) {}

  onModuleInit(): void {
    this.authService =
      this.authClient.getService<AuthServiceGrpc>(AUTH_SERVICE_NAME);
    this.usersService = this.usersClient.getService<any>('UsersService');
  }

  async login(body: LoginDto): Promise<TokenResponseDto> {
    try {
      return await lastValueFrom(
        this.authService.Login(body) as unknown as Observable<TokenResponseDto>,
      );
    } catch (error) {
      this.handleGrpcError(error);
    }
  }

  async register(body: RegisterDto): Promise<TokenResponseDto> {
    const existing = await this.safeFindByEmail(body.email);
    if (existing?.id) {
      throw new BadRequestException('Email already exists');
    }

    try {
      return await lastValueFrom(
        this.authService.Register(
          body,
        ) as unknown as Observable<TokenResponseDto>,
      );
    } catch (error: any) {
      const msg = String(error?.message || '').toLowerCase();
      const isTransportError =
        error?.code === GrpcStatus.UNAVAILABLE ||
        msg.includes('econnreset') ||
        msg.includes('connection') ||
        msg.includes('timeout');

      if (isTransportError) {
        const again = await this.safeFindByEmail(body.email);
        if (again?.id) {
          throw new BadRequestException('Email already exists');
        }
      }

      this.handleGrpcError(error);
    }
  }

  async activate(
    query: VerifyEmailDto,
  ): Promise<{ success: boolean; message?: string }> {
    try {
      const res = await lastValueFrom(
        this.usersService.ActivateAccount({
          code: query.code,
        }) as unknown as Observable<{ success: boolean; message?: string }>,
      );
      return res ?? { success: true };
    } catch (error) {
      this.handleGrpcError(error);
    }
  }

  private async safeFindByEmail(email: string): Promise<any | null> {
    try {
      return await lastValueFrom(
        this.usersService.FindByEmail({ email }) as unknown as Observable<any>,
      );
    } catch {
      return null;
    }
  }

  private extractCode(error: any): number | undefined {
    if (!error || typeof error !== 'object') return undefined;
    if (typeof error.code === 'number') return error.code;
    if (typeof error.status === 'number') return error.status;

    if (error.metadata && error.metadata.internalRepr instanceof Map) {
      const s = error.metadata.internalRepr.get('grpc-status');
      if (Array.isArray(s) && s.length) return Number(s[0]);
    }

    for (const key of Object.keys(error)) {
      const v = error[key];
      if (v && typeof v === 'object') {
        const c = this.extractCode(v);
        if (typeof c === 'number') return c;
      }
    }

    return undefined;
  }

  private extractMessage(error: any): string {
    if (!error || typeof error !== 'object') return 'Unknown error';
    if (typeof error.details === 'string') return error.details;
    if (typeof error.message === 'string') return error.message;

    for (const key of Object.keys(error)) {
      const v = error[key];
      if (v && typeof v === 'object') {
        const msg = this.extractMessage(v);
        if (typeof msg === 'string') return msg;
      }
    }

    return 'Unknown error';
  }

  private handleGrpcError(error: any): never {
    const code = this.extractCode(error);
    const details = this.extractMessage(error);
    const lower = details.toLowerCase();

    if (code === GrpcStatus.UNAUTHENTICATED) {
      throw new UnauthorizedException(
        details || 'Invalid credentials - Havent Solved In Auth Service', //send details or log with Auth required
      );
    }

    if (code === GrpcStatus.ALREADY_EXISTS) {
      throw new BadRequestException(
        details || 'Resource already exists - Havent Solved In Auth Service',
      );
    }

    if (code === GrpcStatus.INVALID_ARGUMENT) {
      throw new BadRequestException(
        details || 'Invalid request - Havent Solved In Auth Service',
      );
    }

    if (code === GrpcStatus.NOT_FOUND) {
      throw new BadRequestException(
        details || 'Resource not found - Havent Solved In Auth Service',
      );
    }

    if (code === GrpcStatus.FAILED_PRECONDITION) {
      throw new GoneException(
        details || 'Link is no longer valid - Havent Solved In Auth Service',
      );
    }

    if (lower.includes('expired')) {
      throw new GoneException(
        details || 'Link is no longer valid - Havent Solved In Auth Service',
      );
    }

    if (lower.includes('invalid') || lower.includes('bad request')) {
      throw new BadRequestException(
        details || 'Invalid request - Havent Solved In Auth Service',
      );
    }

    if (lower.includes('exists')) {
      throw new BadRequestException(
        details || 'Resource already exists - Havent Solved In Auth Service',
      );
    }

    this.logger.error('Unhandled gRPC error', { error, code, details });

    throw new InternalServerErrorException('Internal server error');
  }
}
