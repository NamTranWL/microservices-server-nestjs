import { Controller, NotFoundException } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';

import { UsersService } from './users.service';
import type {
  GrpcCreateUserRequest,
  GrpcFindByEmailRequest,
  GrpcFindByIdRequest,
  GrpcUpdateRoleRequest,
  GrpcUser,
} from './grpc/interfaces/users-grpc.interfaces';
import { UserRole } from '@app/common/enums/user-role.enum';

@Controller()
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @GrpcMethod('UsersService', 'CreateUser')
  async createUser(data: GrpcCreateUserRequest): Promise<GrpcUser> {
    const created = await this.usersService.create({
      email: data.email,
      name: data.name,
      passwordHash: data.password,
      role: data.role ?? UserRole.USER,
    });

    return created;
  }

  @GrpcMethod('UsersService', 'FindByEmail')
  async findByEmail(data: GrpcFindByEmailRequest): Promise<GrpcUser> {
    const user = await this.usersService.findByEmail(data.email);
    if (!user) {
      throw new NotFoundException('User not found');
    }
    return user;
  }

  @GrpcMethod('UsersService', 'FindById')
  async findById(data: GrpcFindByIdRequest): Promise<GrpcUser> {
    return this.usersService.findById(data.id);
  }

  @GrpcMethod('UsersService', 'UpdateRole')
  async updateRole(data: GrpcUpdateRoleRequest): Promise<GrpcUser> {
    return this.usersService.updateRole(data.id, data.role);
  }
}
