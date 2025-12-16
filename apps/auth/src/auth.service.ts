import {
  Inject,
  Injectable,
  UnauthorizedException,
  Logger,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { ClientGrpc } from '@nestjs/microservices';
import { status as GrpcStatus } from '@grpc/grpc-js';
import { RpcException } from '@nestjs/microservices';
import * as bcrypt from 'bcrypt';
import { lastValueFrom } from 'rxjs';

import type { JwtPayload } from './dto/jwt-payload.interface';
import type { LoginDto } from './dto/login.dto';
import type { RegisterDto } from './dto/register.dto';
// import type {
//   User,
// } from './grpc/users-client.interfaces';

import type {
  User,
  UsersServiceGrpc
} from "@app/common/types/user.pb"

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private usersService: UsersServiceGrpc;

  constructor(
    @Inject('USERS_PACKAGE')
    private readonly usersClient: ClientGrpc,
    private readonly jwtService: JwtService,
  ) {}

  onModuleInit(): void {
    this.usersService =
      this.usersClient.getService<UsersServiceGrpc>('UsersService');
  }

  private async getUserByEmail(email: string): Promise<User | null> {
    try {
      const user = await lastValueFrom(
        this.usersService.FindByEmail({ email }),
      );

      console.log("getUserbyEmail", user);
      return user;
    } catch {
      return null;
    }
  }

  async validateUser(email: string, password: string): Promise<User> {
    const user = await this.getUserByEmail(email);
    if (!user || !user.passwordHash) {
      throw new UnauthorizedException(
        'Invalid credentials - Wrong Password or Email',
      );
    }

    const isValid = await bcrypt.compare(password, user.passwordHash);
    if (!isValid) {
      throw new UnauthorizedException(
        'Invalid credentials - Wrong Password or Email',
      );
    }

    return user;
  }

  async login(data: LoginDto): Promise<{ accessToken: string }> {
    try {
      const user = await this.validateUser(data.email, data.password);
      console.log("user: ", user);

      const payload: JwtPayload = {
        sub: user.id,
        email: user.email,
        role: user.role,
      };

      const accessToken = await this.jwtService.signAsync(payload);
      return { accessToken, user } as unknown as { accessToken: string };
    } catch (error: any) {
      // Preserve already-formed RpcException
      if (error instanceof RpcException) {
        throw error;
      }

      // Convert UnauthorizedException to gRPC UNAUTHENTICATED
      if (error instanceof UnauthorizedException) {
        throw new RpcException({
          code: GrpcStatus.UNAUTHENTICATED,
          message: error.message || 'Invalid credentials',
        });
      }

      // Unknown errors → INTERNAL
      this.logger.error(error);
      throw new RpcException({
        code: GrpcStatus.INTERNAL,
        message: 'Internal auth error',
      });
    }
  }

  async register(data: RegisterDto): Promise<{ accessToken: string }> {
    const passwordHash = await bcrypt.hash(data.password, 10);
    const emailExist = await this.getUserByEmail(data.email);
    if (emailExist) {
      throw new RpcException({
        code: GrpcStatus.ALREADY_EXISTS,
        message: `Email ${data.email} already exists`,
      });
    }
    try {
      const user = await lastValueFrom(
        this.usersService.CreateUser({
          email: data.email,
          name: data.name,
          password: passwordHash,
          role: data.role,
        }),
      );

      const payload: JwtPayload = {
        sub: user.id,
        email: user.email,
        role: user.role,
      };

      const accessToken = await this.jwtService.signAsync(payload);

      return { accessToken, user } as unknown as { accessToken: string };
    } catch (error: any) {
      // If downstream users service already signals ALREADY_EXISTS, propagate as RpcException
      const code = error?.code ?? error?.status;
      const details =
        error?.details ?? error?.message ?? 'Internal server error';
      if (code === GrpcStatus.ALREADY_EXISTS) {
        throw new RpcException({
          code: GrpcStatus.ALREADY_EXISTS,
          message: details,
        });
      }

      this.logger.error(error);
      throw new RpcException({
        code: GrpcStatus.UNKNOWN,
        message: 'Internal server error',
      });
    }
  }
  

  async me(data: { userId: string }) {
    try {
      const user = await lastValueFrom(
        this.usersService.FindById({ id: data.userId }),
      );
      return { user };
    } catch {
      return { user: null };
    }
  }
}
