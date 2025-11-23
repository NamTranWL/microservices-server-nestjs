import {
  BadRequestException,
  GoneException,
  Inject,
  Injectable,
  InternalServerErrorException,
  Logger,
  OnModuleInit,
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
    // Users service (used for pre-flight checks like duplicate email)
    this.usersService = this.usersClient.getService<any>('UsersService');
  }

  async login(body: LoginDto): Promise<TokenResponseDto> {
    try {
      const result = await lastValueFrom(
        this.authService.Login(body) as unknown as Observable<TokenResponseDto>,
      );
      return result;
    } catch (error: any) {
      this.handleGrpcError(error);
    }
  }

  async register(body: RegisterDto): Promise<TokenResponseDto> {
    // Pre-check: avoid calling auth/register when email already exists in users service.
    try {
      try {
        const existing: any = await lastValueFrom(
          this.usersService.FindByEmail({
            email: body.email,
          }) as unknown as Observable<any>,
        );
        if (existing && existing.id) {
          throw new BadRequestException('Email already exists');
        }
      } catch (err: any) {
        // If the users service responded with a gRPC ALREADY_EXISTS shape, treat as duplicate.
        const maybeMsg = err?.details || err?.message || '';
        if (maybeMsg.toLowerCase().includes('already exists')) {
          throw new BadRequestException('Email already exists');
        }
        // otherwise ignore and proceed to call auth service (users lookup may have failed transiently)
      }

      const result = await lastValueFrom(
        this.authService.Register(
          body,
        ) as unknown as Observable<TokenResponseDto>,
      );

      return result;
    } catch (error: any) {
      if (error instanceof BadRequestException) throw error;
      this.handleGrpcError(error);
    }
  }

  async activate(query: VerifyEmailDto): Promise<void> {
    try {
      await lastValueFrom(this.authService.VerifyEmail({ code: query.code }));

      return;
    } catch (error: any) {
      this.handleGrpcError(error);
    }
  }

  private handleGrpcError(error: any): never {
    // Robust extraction helper: walk nested objects to find numeric gRPC code and message
    const findCode = (obj: any): number | undefined => {
      if (!obj || typeof obj !== 'object') return undefined;
      if (typeof obj.code === 'number') return obj.code;
      if (typeof obj.status === 'number') return obj.status;
      if (obj.metadata && obj.metadata.internalRepr instanceof Map) {
        try {
          const s = obj.metadata.internalRepr.get('grpc-status');
          if (Array.isArray(s) && s.length) return Number(s[0]);
        } catch {
          // ignore malformed metadata
        }
      }
      // dive deeper
      for (const key of Object.keys(obj as Record<string, unknown>)) {
        try {
          const val = (obj as Record<string, unknown>)[key];
          if (val && typeof val === 'object') {
            const c = findCode(val);
            if (typeof c === 'number') return c;
          }
        } catch {
          // ignore errors while traversing
        }
      }
      return undefined;
    };

    const findMessage = (obj: any): string | undefined => {
      if (!obj || typeof obj !== 'object') return undefined;
      if (typeof obj.details === 'string') return obj.details;
      if (typeof obj.message === 'string') return obj.message;
      for (const key of Object.keys(obj as Record<string, unknown>)) {
        try {
          const val = (obj as Record<string, unknown>)[key];
          if (val && typeof val === 'object') {
            const m = findMessage(val);
            if (typeof m === 'string') return m;
          }
        } catch {
          // ignore traversal errors
        }
      }
      return undefined;
    };

    const normalizedCode = findCode(error);
    const details = (findMessage(error) ||
      (error && (error.details || error.message)) ||
      '') as string;

    // Map known gRPC status codes to HTTP exceptions
    if (normalizedCode === GrpcStatus.ALREADY_EXISTS) {
      throw new BadRequestException('Email already exists');
    }

    if (normalizedCode === GrpcStatus.INVALID_ARGUMENT) {
      throw new BadRequestException(details || 'Invalid request');
    }

    if (normalizedCode === GrpcStatus.NOT_FOUND) {
      throw new BadRequestException(details || 'Resource not found');
    }

    if (normalizedCode === GrpcStatus.FAILED_PRECONDITION) {
      throw new GoneException(details || 'Link is no longer valid');
    }

    // Fallback: try to inspect textual details for common cases (expired, invalid, exists)
    const lower = (details || '').toLowerCase();
    if (lower.includes('expired')) {
      throw new GoneException(details || 'Link is no longer valid');
    }
    if (lower.includes('invalid') || lower.includes('bad request')) {
      throw new BadRequestException(details || 'Invalid request');
    }
    if (lower.includes('already exists') || lower.includes('exists')) {
      throw new BadRequestException(details || 'Resource already exists');
    }

    // If we reach here, we couldn't map the error to a known status
    this.logger.error('Unhandled gRPC error', {
      error,
      normalizedCode,
      details,
    });

    throw new InternalServerErrorException('Internal server error');
  }
}
