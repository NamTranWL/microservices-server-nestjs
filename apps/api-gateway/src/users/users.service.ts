import {
  Inject,
  Injectable,
  OnModuleInit,
} from '@nestjs/common';
import type { ClientGrpc } from '@nestjs/microservices';
import { lastValueFrom } from 'rxjs';
import {
  type UsersServiceGrpc,
  type RegisterShopRequest,
  type UpdateShopRequest,
  type GetShopByUserIdRequest,
  type ReviewShopRequest,
  type UpdateProfileRequest,
  type Shop,
  type User,
  type Address,
  type CreateAddressRequest,
  type UpdateAddressRequest,
  type GetAddressByIdRequest,
  type GetAddressesByUserIdRequest,
  type DeleteAddressRequest,
  type GetAddressesByUserIdResponse,
  type ListShopsRequest,
  type ListShopsResponse,
  USERS_SERVICE_NAME,
  GetProfileRequest,
} from '@app/common/types/user.pb';
import { BaseGatewayService, type GrpcError } from '@app/common';

@Injectable()
export class UsersService
  extends BaseGatewayService
  implements OnModuleInit
{
  private usersService: UsersServiceGrpc;

  constructor(
    @Inject('USERS_PACKAGE') private readonly usersClient: ClientGrpc,
  ) {
    super(UsersService.name);
  }

  onModuleInit(): void {
    this.usersService =
      this.usersClient.getService<UsersServiceGrpc>(USERS_SERVICE_NAME);
  }

  async registerShop(data: RegisterShopRequest): Promise<Shop> {
    try {
      return await lastValueFrom(this.usersService.RegisterShop(data));
    } catch (error) {
      this.handleGrpcError(error as GrpcError);
    }
  }

  async getShopByUserId(data: GetShopByUserIdRequest): Promise<Shop> {
    try {
      return await lastValueFrom(this.usersService.GetShop(data));
    } catch (error) {
      this.handleGrpcError(error as GrpcError);
    }
  }

  async updateShop(data: UpdateShopRequest): Promise<Shop> {
    try {
      return await lastValueFrom(this.usersService.UpdateShop(data));
    } catch (error) {
      this.handleGrpcError(error as GrpcError);
    }
  }

  async reviewShop(data: ReviewShopRequest): Promise<Shop> {
    try {
      return await lastValueFrom(this.usersService.ReviewShop(data));
    } catch (error) {
      this.handleGrpcError(error as GrpcError);
    }
  }

  async updateProfile(data: UpdateProfileRequest): Promise<User> {
    try {
      return await lastValueFrom(this.usersService.UpdateProfile(data));
    } catch (error) {
      this.handleGrpcError(error as GrpcError);
    }
  }

  async getProfile(data: GetProfileRequest): Promise<User> {
    try {
      return await lastValueFrom(this.usersService.GetProfile(data));
    } catch (error) {
      this.handleGrpcError(error as GrpcError);
    }
  }

  async createAddress(data: CreateAddressRequest): Promise<Address> {
    try {
      return await lastValueFrom(this.usersService.CreateAddress(data));
    } catch (error) {
      this.handleGrpcError(error as GrpcError);
    }
  }

  async getAddressById(data: GetAddressByIdRequest): Promise<Address> {
    try {
      return await lastValueFrom(this.usersService.GetAddressById(data));
    } catch (error) {
      this.handleGrpcError(error as GrpcError);
    }
  }

  async getAddressesByUserId(
    data: GetAddressesByUserIdRequest,
  ): Promise<GetAddressesByUserIdResponse> {
    try {
      const addresses = await lastValueFrom(
        this.usersService.GetAddressesByUserId(data),
      );
      return addresses;
    } catch (error) {
      this.handleGrpcError(error as GrpcError);
    }
  }

  async updateAddress(data: UpdateAddressRequest): Promise<Address> {
    try {
      return await lastValueFrom(this.usersService.UpdateAddress(data));
    } catch (error) {
      this.handleGrpcError(error as GrpcError);
    }
  }

  async deleteAddress(
    data: DeleteAddressRequest,
  ): Promise<{ success: boolean; message: string }> {
    try {
      return await lastValueFrom(this.usersService.DeleteAddress(data));
    } catch (error) {
      this.handleGrpcError(error as GrpcError);
    }
  }

  async listShops(
    page: number = 1,
    limit: number = 10,
    status?: string,
  ): Promise<ListShopsResponse> {
    try {
      const request: ListShopsRequest = {
        page,
        limit,
        status,
      };
      return await lastValueFrom(this.usersService.ListShops(request));
    } catch (error) {
      this.handleGrpcError(error as GrpcError);
    }
  }
}

