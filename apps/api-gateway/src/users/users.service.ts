import {
  Inject,
  Injectable,
  Logger,
  OnModuleInit,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import type { ClientGrpc } from '@nestjs/microservices';
import { lastValueFrom } from 'rxjs';
import { status as GrpcStatus } from '@grpc/grpc-js';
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
  USERS_SERVICE_NAME,
  GetProfileRequest,
} from '@app/common/types/user.pb';

interface GrpcError {
  code?: number;
  details?: string;
  message?: string;
}

@Injectable()
export class UsersService implements OnModuleInit {
  private readonly logger = new Logger(UsersService.name);
  private usersService: UsersServiceGrpc;

  constructor(
    @Inject('USERS_PACKAGE') private readonly usersClient: ClientGrpc,
  ) {}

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
  ): Promise<{ addresses: Address[] }> {
    try {
      return await lastValueFrom(
        this.usersService.GetAddressesByUserId(data),
      );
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

  private handleGrpcError(error: GrpcError): never {
    const code = error?.code;
    const message = error?.details || error?.message || 'Unknown error';

    this.logger.error(`gRPC error: ${code} - ${message}`);

    switch (code) {
      case GrpcStatus.NOT_FOUND:
        throw new NotFoundException(message);
      case GrpcStatus.INVALID_ARGUMENT:
        throw new BadRequestException(message);
      case GrpcStatus.PERMISSION_DENIED:
        throw new ForbiddenException(message);
      case GrpcStatus.ALREADY_EXISTS:
        throw new BadRequestException(message);
      case GrpcStatus.FAILED_PRECONDITION:
        throw new BadRequestException(message);
      default:
        throw new BadRequestException(message);
    }
  }
}

