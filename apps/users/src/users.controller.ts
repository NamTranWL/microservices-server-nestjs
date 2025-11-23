import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { UsersService } from './users.service';
import type {
  CreateUserRequest,
  LoginRequest,
  User,
  AuthResponse,
  GetUserByIdPayload,
  UserDto,
} from '@it4409/common';
import { PATTERN_GET_USER } from '@it4409/common';

@Controller()
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @MessagePattern({ cmd: 'users.create' })
  async createUser(@Payload() data: CreateUserRequest): Promise<User> {
    return this.usersService.createUser(data);
  }

  @MessagePattern({ cmd: 'users.login' })
  async login(@Payload() data: LoginRequest): Promise<AuthResponse> {
    return this.usersService.login(data);
  }

  @MessagePattern({ cmd: 'users.findById' })
  async findById(@Payload() data: { id: string }): Promise<User | null> {
    return this.usersService.findById(data.id);
  }

  @MessagePattern({ cmd: 'users.findByEmail' })
  async findByEmail(@Payload() data: { email: string }): Promise<User | null> {
    return this.usersService.findByEmail(data.email);
  }

  @MessagePattern({ cmd: 'users.updateProfile' })
  async updateProfile(
    @Payload() data: { id: string; updates: Partial<User> },
  ): Promise<User> {
    return this.usersService.updateProfile(data.id, data.updates);
  }

  // Legacy endpoint for backward compatibility
  @MessagePattern(PATTERN_GET_USER)
  async handleGetUser(
    @Payload() data: GetUserByIdPayload,
  ): Promise<UserDto | null> {
    const user = await this.usersService.findById(data.id);
    if (!user) {
      return null;
    }
    return { id: user.id, name: user.name } as UserDto;
  }

  @GrpcMethod('UsersService', 'ActivateAccount')
  async activateAccount(data: {
    code: string;
  }): Promise<{ success: boolean; message: string }> {
    const res = await this.usersService.activateAccount(data.code);
    return res;
  }
}
