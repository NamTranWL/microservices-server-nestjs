import { Controller } from '@nestjs/common';
import { MessagePattern, Payload, GrpcMethod } from '@nestjs/microservices';
import { UsersService } from './users.service';
import type {
  CreateUserRequest,
  LoginRequest,
  User,
} from '@app/common';

@Controller()
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  // // Message-pattern (internal) handlers
  // @MessagePattern({ cmd: 'users.create' })
  // async createUser(@Payload() data: CreateUserRequest): Promise<User> {
  //   // Message-based callers expect the same DTO shape; bridge to service
  //   const res = await this.usersService.createUser(data as any);
  //   return res as unknown as Promise<User>;
  // }

  // @MessagePattern({ cmd: 'users.login' })
  // async login(@Payload() data: LoginRequest): Promise<AuthResponse> {
  //   return this.usersService.login(
  //     data as any,
  //   ) as unknown as Promise<AuthResponse>;
  // }

  // @MessagePattern({ cmd: 'users.findById' })
  // async findById(@Payload() data: { id: string }): Promise<User | null> {
  //   return this.usersService.findById(
  //     data.id,
  //   ) as unknown as Promise<User | null>;
  // }

  // @MessagePattern({ cmd: 'users.findByEmail' })
  // async findByEmail(@Payload() data: { email: string }): Promise<User | null> {
  //   return this.usersService.findByEmail(
  //     data.email,
  //   ) as unknown as Promise<User | null>;
  // }

  // @MessagePattern({ cmd: 'users.updateProfile' })
  // async updateProfile(
  //   @Payload() data: { id: string; updates: Partial<User> },
  // ): Promise<User> {
  //   return this.usersService.updateProfile(
  //     data.id,
  //     data.updates,
  //   ) as unknown as Promise<User>;
  // }

  // // Legacy endpoint for compatibility with older consumers
  // @MessagePattern(PATTERN_GET_USER)
  // async handleGetUser(
  //   @Payload() data: GetUserByIdPayload,
  // ): Promise<UserDto | null> {
  //   const user = await this.usersService.findById(data.id);
  //   if (!user) {
  //     return null;
  //   }
  //   return { id: user.id, name: user.name } as UserDto;
  // }

  // gRPC method bindings — implement the UsersService RPCs used by Auth and other microservices
  @GrpcMethod('UsersService', 'CreateUser')
  async CreateUser(data: CreateUserRequest): Promise<User> {
    const res = await this.usersService.createUser(data as any);
    return res as unknown as Promise<User>;
  }

  @GrpcMethod('UsersService', 'FindByEmail')
  async FindByEmail(data: { email: string }): Promise<User | null> {
    const res = await this.usersService.findByEmail(data.email);
    return res as unknown as Promise<User | null>;
  }

  @GrpcMethod('UsersService', 'FindById')
  async FindById(data: { id: string }): Promise<User | null> {
    const res = await this.usersService.findById(data.id);
    return res as unknown as Promise<User | null>;
  }

  @GrpcMethod('UsersService', 'ActivateAccount')
  async ActivateAccount(data: {
    code: string;
  }): Promise<{ success: boolean; message: string }> {
    return this.usersService.activateAccount(data.code);
  }
}
