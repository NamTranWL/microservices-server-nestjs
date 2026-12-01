import {
  BadRequestException,
  GoneException,
  Inject,
  Injectable,
  InternalServerErrorException,
  OnModuleInit,
  UnauthorizedException,
} from '@nestjs/common';
import type { ClientGrpc } from '@nestjs/microservices';
import { status as GrpcStatus } from '@grpc/grpc-js';
import type { Observable } from 'rxjs';
import { lastValueFrom } from 'rxjs';

import { LoginDto, RegisterDto, VerifyEmailDto } from './auth.dto';
import type { AuthServiceGrpc } from '@app/common/types/auth.pb';
import { AUTH_SERVICE_NAME, USERS_SERVICE_NAME } from '@app/common';
import type { User, UsersServiceGrpc } from '@app/common/types/user.pb';
import {
  BaseGatewayService,
  extractGrpcCode,
  extractGrpcMessage,
} from '@app/common';

@Injectable()
export class AuthGatewayService
  extends BaseGatewayService
  implements OnModuleInit
{
  private authService: AuthServiceGrpc;
  private usersService: UsersServiceGrpc;

  constructor(
    @Inject('AUTH_PACKAGE')
    private readonly authClient: ClientGrpc,

    @Inject('USERS_PACKAGE')
    private readonly usersClient: ClientGrpc,
  ) {
    super(AuthGatewayService.name);
  }

  onModuleInit(): void {
    this.authService =
      this.authClient.getService<AuthServiceGrpc>(AUTH_SERVICE_NAME);
    this.usersService =
      this.usersClient.getService<UsersServiceGrpc>(USERS_SERVICE_NAME);
  }

  async login(body: LoginDto) {
    try {
      return await lastValueFrom(this.authService.Login(body));
    } catch (error) {
      this.handleGrpcError(error);
    }
  }

  async register(body: RegisterDto) {
    const existing = await this.safeFindByEmail(body.email);
    if (existing?.id) {
      throw new BadRequestException('Email already exists');
    }

    try {
      return await lastValueFrom(this.authService.Register(body));
    } catch (error: unknown) {
      const msg = (extractGrpcMessage(error) ?? '').toLowerCase();
      const isTransportError =
        extractGrpcCode(error) === GrpcStatus.UNAVAILABLE ||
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

  private async safeFindByEmail(email: string): Promise<User | null> {
    try {
      return await lastValueFrom(
        this.usersService.FindByEmail({ email }) as unknown as Observable<User>,
      );
    } catch {
      return null;
    }
  }

  // Auth errors may arrive wrapped, so look for the code/message at any depth
  protected handleGrpcError(error: unknown): never {
    const code = extractGrpcCode(error);
    const details = extractGrpcMessage(error) ?? 'Unknown error';
    const lower = details.toLowerCase();

    if (code === GrpcStatus.UNAUTHENTICATED) {
      throw new UnauthorizedException(details || 'Invalid credentials');
    }

    if (code === GrpcStatus.ALREADY_EXISTS) {
      throw new BadRequestException(details || 'Resource already exists');
    }

    if (code === GrpcStatus.INVALID_ARGUMENT) {
      throw new BadRequestException(details || 'Invalid request');
    }

    if (code === GrpcStatus.NOT_FOUND) {
      throw new BadRequestException(details || 'Resource not found');
    }

    if (code === GrpcStatus.FAILED_PRECONDITION) {
      throw new GoneException(details || 'Link is no longer valid');
    }

    if (lower.includes('expired')) {
      throw new GoneException(details || 'Link is no longer valid');
    }

    if (lower.includes('invalid') || lower.includes('bad request')) {
      throw new BadRequestException(details || 'Invalid request');
    }

    if (lower.includes('exists')) {
      throw new BadRequestException(details || 'Resource already exists');
    }

    this.logger.error('Unhandled gRPC error', { error, code, details });

    throw new InternalServerErrorException('Internal server error');
  }
}
