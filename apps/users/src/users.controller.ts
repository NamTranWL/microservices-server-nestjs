import { Controller } from '@nestjs/common';
import { MessagePattern, Payload, GrpcMethod } from '@nestjs/microservices';
import { UsersService } from './users.service';
import type {
  CreateUserRequest,
  FindByEmailRequest,
  FindByIdRequest,
  LoginRequest,
  Shop,
  User,
  RegisterShopRequest,
  UpdateShopRequest,
  GetShopByUserIdRequest,
  ReviewShopRequest,
  UpdateProfileRequest,
  GetProfileRequest,
  Address,
  CreateAddressRequest,
  UpdateAddressRequest,
  GetAddressByIdRequest,
  GetAddressesByUserIdRequest,
  DeleteAddressRequest,
  GetAddressesByUserIdResponse,
  ListShopsRequest,
  ListShopsResponse,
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
    return await this.usersService.createUser(data);
  }

  @GrpcMethod('UsersService', 'RegisterShop')
  async RegisterShop(data: RegisterShopRequest): Promise<Shop> {
    return await this.usersService.registerShop(data);
  }

  @GrpcMethod('UsersService', 'GetShop')
  async GetShop(data: GetShopByUserIdRequest): Promise<Shop> {
    return await this.usersService.getShopByUserId(data.userId);
  }

  @GrpcMethod('UsersService', 'UpdateShop')
  async UpdateShop(data: UpdateShopRequest): Promise<Shop> {
    return await this.usersService.updateShop(data);
  }

  @GrpcMethod('UsersService', 'ReviewShop')
  async ReviewShop(data: ReviewShopRequest): Promise<Shop> {
    return await this.usersService.reviewShop(data);
  }

  @GrpcMethod('UsersService', 'FindByEmail')
  async FindByEmail(data: FindByEmailRequest): Promise<User | null> {
    const res = await this.usersService.findByEmail(data.email);
    return res;
  }

  @GrpcMethod('UsersService', 'FindById')
  async FindById(data: FindByIdRequest): Promise<User | null> {
    return await this.usersService.findById(data.id);
  }

  @GrpcMethod('UsersService', 'ActivateAccount')
  async ActivateAccount(data: {
    code: string;
  }): Promise<{ success: boolean; message: string }> {
    return this.usersService.activateAccount(data.code);
  }

  @GrpcMethod('UsersService', 'GetProfile')
  async GetProfile(data: GetProfileRequest): Promise <User> {
    return await this.usersService.findById(data.id);
  }

  @GrpcMethod('UsersService', 'UpdateProfile')
  async UpdateProfile(data: UpdateProfileRequest): Promise<User> {
    return await this.usersService.updateProfileFromRequest(data);
  }

  @GrpcMethod('UsersService', 'CreateAddress')
  async CreateAddress(data: CreateAddressRequest): Promise<Address> {
    return await this.usersService.createAddress(data);
  }

  @GrpcMethod('UsersService', 'GetAddressById')
  async GetAddressById(data: GetAddressByIdRequest): Promise<Address> {
    return await this.usersService.getAddressById(data);
  }

  @GrpcMethod('UsersService', 'GetAddressesByUserId')
  async GetAddressesByUserId(
    data: GetAddressesByUserIdRequest,
  ): Promise<GetAddressesByUserIdResponse> {

    const addresses = await this.usersService.getAddressesByUserId(data);
    return addresses;
  }

  @GrpcMethod('UsersService', 'UpdateAddress')
  async UpdateAddress(data: UpdateAddressRequest): Promise<Address> {
    return await this.usersService.updateAddress(data);
  }

  @GrpcMethod('UsersService', 'DeleteAddress')
  async DeleteAddress(
    data: DeleteAddressRequest,
  ): Promise<{ success: boolean; message: string }> {
    return await this.usersService.deleteAddress(data);
  }

  @GrpcMethod('UsersService', 'ListShops')
  async ListShops(data: ListShopsRequest): Promise<ListShopsResponse> {
    return await this.usersService.listShops(
      data.page || 1,
      data.limit || 10,
      data.status,
    );
  }
}
