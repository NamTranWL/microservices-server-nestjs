import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  OnModuleInit,
  NotFoundException,
} from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import { status } from '@grpc/grpc-js';
import type { ClientGrpc } from '@nestjs/microservices';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import dayjs from 'dayjs';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'crypto';
import { lastValueFrom } from 'rxjs';
import { CreateUserDto } from './dto/create-user.dto';
import { User, UserDocument } from './schemas/user.schema';
import { UserRole } from '@app/common/enums/user-role.enum';
import type {
  RegisterShopRequest,
  CreateUserRequest,
  User as UserInterface,
  Shop as ShopInterface,
  UpdateShopRequest,
  ReviewShopRequest,
  UpdateProfileRequest,
  Address as AddressInterface,
  CreateAddressRequest,
  UpdateAddressRequest,
  GetAddressByIdRequest,
  GetAddressesByUserIdRequest,
  DeleteAddressRequest,
  GetAddressesByUserIdResponse,
  ListShopsRequest,
  ListShopsResponse,
} from '@app/common/types/user.pb';
import { ShopStatus } from '@app/common/types/user.pb';
import type {
  EmailServiceClient,
  SendActivationEmailRequest,
} from './grpc/interfaces/email';
import { Shop, ShopDocument } from './schemas/shop.schema';
import { Address, AddressDocument } from './schemas/address.shema';

@Injectable()
export class UsersService implements OnModuleInit {
  private readonly logger = new Logger(UsersService.name);
  private emailService: EmailServiceClient;

  constructor(
    @InjectModel(User.name)
    private readonly userModel: Model<UserDocument>,
    @InjectModel(Shop.name)
    private readonly shopModel: Model<ShopDocument>,
    @InjectModel(Address.name)
    private readonly addressModel: Model<AddressDocument>,
    @Inject('EMAIL_PACKAGE') private readonly emailClient: ClientGrpc,
    private readonly configService: ConfigService,
  ) {}

  onModuleInit() {
    this.emailService =
      this.emailClient.getService<EmailServiceClient>('EmailService');
  }

  private buildActivationLink(code: string) {
    const base =
      this.configService.get<string>('CLIENT_APP_URL') ||
      this.configService.get<string>('API_GATEWAY_URL');
    if (!base) {
      this.logger.error('CLIENT_APP_URL or API_GATEWAY_URL is not defined');
      throw new Error('CLIENT_APP_URL or API_GATEWAY_URL is not defined');
    }

    const url = new URL('/auth/activate', base.replace(/\/?$/, '/'));
    url.searchParams.set('code', code);
    return url.toString();
  }

  async create(data: CreateUserDto): Promise<UserInterface> {
    const codeID = randomUUID();
    const codeExpired = dayjs().add(1, 'day').toDate();

    // uniqueness check
    const emailExist = await this.findByEmail(data.email);
    if (emailExist) {
      // throw gRPC RpcException with numeric gRPC status for ALREADY_EXISTS
      throw new RpcException({
        code: status.ALREADY_EXISTS,
        message: `Email ${data.email} already exists`,
      });
    }

    const created = await this.userModel.create({
      email: data.email,
      name: data.name,
      passwordHash: data.passwordHash,
      role: data.role ?? UserRole.USER,
      isActive: false,
      codeID,
      codeExpired,
    });

    // send activation email (fire-and-forget but log failures)
    try {
      const activationLink = this.buildActivationLink(codeID);
      await lastValueFrom(
        this.emailService.sendActivationEmail({
          email: created.email,
          name: created.name,
          activationCode: codeID,
          activationLink,
        } as SendActivationEmailRequest),
      );
    } catch (err: unknown) {
      this.logger.error('Failed to send activation email', String(err));
    }

    return this.toUserResponse(created);
  }

  async createUser(data: CreateUserRequest): Promise<UserInterface> {
    // `password` is expected to already be the hashed password when called by Auth service
    const emailExist = await this.findByEmail(data.email);
    if (emailExist) {
      throw new RpcException({
        code: status.ALREADY_EXISTS,
        message: `Email ${data.email} already exists`,
      });
    }

    return this.create({
      email: data.email,
      passwordHash: data.password,
      name: data.name,
      role: data.role,
    });
  }

  async findByEmail(email: string): Promise<UserInterface | null> {
    const user = await this.userModel.findOne({ email }).exec();
    if (!user) return null;
    return this.toUserResponse(user, true);
  }

  async findById(id: string): Promise<UserInterface> {
    const user = await this.userModel.findById(id).exec();
    if (!user) {
      throw new NotFoundException('User not found');
    }
    return this.toUserResponse(user);
  }

  async updateRole(id: string, role: UserRole): Promise<UserInterface | null> {
    const user = await this.userModel
      .findByIdAndUpdate(id, { role }, { new: true })
      .exec();

    if (!user) {
      throw new NotFoundException('User not found');
    }

    return this.toUserResponse(user);
  }

  async updateProfile(
    id: string,
    updates: Partial<User>,
  ): Promise<UserInterface> {
    const user = await this.userModel.findById(id).exec();
    if (!user) {
      throw new NotFoundException('User not found');
    }

    Object.assign(user, updates);
    // `updatedAt` is added by mongoose timestamps; cast to any to satisfy TS typings
    (user as any).updatedAt = new Date();
    await user.save();

    return this.toUserResponse(user);
  }

  async updateProfileFromRequest(
    data: UpdateProfileRequest,
  ): Promise<UserInterface> {
    const user = await this.userModel.findById(data.id).exec();
    if (!user) {
      throw new RpcException({
        code: status.NOT_FOUND,
        message: 'User not found',
      });
    }

    // Only update fields that are provided
    if (data.fullName !== undefined) user.fullName = data.fullName;
    if (data.nickname !== undefined) user.nickname = data.nickname;
    if (data.dob_day !== undefined) user.dob_day = data.dob_day;
    if (data.dob_month !== undefined) user.dob_month = data.dob_month;
    if (data.dob_year !== undefined) user.dob_year = data.dob_year;
    if (data.gender !== undefined) user.gender = data.gender;
    if (data.nationality !== undefined) user.nationality = data.nationality;
    if (data.phone !== undefined) user.phone = data.phone;
    if (data.avatar !== undefined) user.avatar = data.avatar;

    // Handle defaultAddressId - validate that address belongs to user
    if (data.defaultAddressId !== undefined) {
      if (data.defaultAddressId) {
        // Validate that the address exists and belongs to the user
        const address = await this.addressModel
          .findOne({ _id: data.defaultAddressId, userId: data.id })
          .exec();
        if (!address) {
          throw new RpcException({
            code: status.NOT_FOUND,
            message: 'Address not found or does not belong to user',
          });
        }
        user.defaultAddressId = data.defaultAddressId;
      } else {
        // Allow clearing the default address
        user.defaultAddressId = undefined;
      }
    }

    await user.save();

    return this.toUserResponse(user);
  }

  async login(data: {
    email: string;
    password: string;
  }): Promise<{ access_token: string; user: any }> {
    const user = await this.userModel.findOne({ email: data.email }).exec();
    if (!user) {
      throw new NotFoundException('Invalid credentials');
    }

    const bcrypt = await import('bcrypt');
    const isValid = await bcrypt.compare(data.password, user.passwordHash);
    if (!isValid) {
      throw new NotFoundException('Invalid credentials');
    }

    const userCopy: any = this.toUserResponse(user);
    return { access_token: 'fake-jwt-token', user: userCopy } as any;
  }

  async registerShop(data: RegisterShopRequest): Promise<ShopInterface> {
    const shop = await this.shopModel.findOne({ ownerId: data.ownerId }).exec();
    if (shop) {
      throw new RpcException({
        code: status.ALREADY_EXISTS,
        message: 'Shop already exists',
      });
    }
    const newShop = await this.shopModel.create({
      shopName: data.shopName,
      bussinessEmail: data.bussinessEmail,
      warehouseAddress: data.warehouseAddress,
      logo: data.logo,
      ownerId: data.ownerId,
      status: ShopStatus.PENDING,
    });
    return this.toShopResponse(newShop);
  }

  async getShopByUserId(userId: string): Promise<ShopInterface> {
    const shop = await this.shopModel.findOne({ ownerId: userId }).exec();
    if (!shop) {
      throw new RpcException({
        code: status.NOT_FOUND,
        message: 'Shop not found for user',
      });
    }
    return this.toShopResponse(shop);
  }

  async updateShop(data: UpdateShopRequest): Promise<ShopInterface> {
    const shop = await this.shopModel
      .findByIdAndUpdate(data.id, data, { new: true })
      .exec();
    if (shop?.ownerId.toString() !== data.ownerId) {
      throw new RpcException({
        code: status.PERMISSION_DENIED,
        message: 'You do not have permission to update this shop',
      });
    }
    if (!shop) {
      throw new RpcException({
        code: status.NOT_FOUND,
        message: 'Shop not found',
      });
    }

    return this.toShopResponse(shop);
  }

  async reviewShop(data: ReviewShopRequest): Promise<ShopInterface> {
    const shop = await this.shopModel.findById(data.id).exec();
    if (!shop) {
      throw new RpcException({
        code: status.NOT_FOUND,
        message: 'Shop not found',
      });
    }

    shop.status = data.status;
    await shop.save();

    return this.toShopResponse(shop);
  }

  async listShops(
    page: number = 1,
    limit: number = 10,
    status?: string,
  ): Promise<{
    shops: ShopInterface[];
    total: number;
    page: number;
    limit: number;
  }> {
    const skip = (page - 1) * limit;
    const query: any = {};

    if (status) {
      query.status = status;
    }

    const [shops, total] = await Promise.all([
      this.shopModel
        .find(query)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .exec(),
      this.shopModel.countDocuments(query).exec(),
    ]);

    return {
      shops: shops.map((shop) => this.toShopResponse(shop)),
      total,
      page,
      limit,
    };
  }

  private toShopResponse(shop: ShopDocument): ShopInterface {
    return {
      id: shop._id.toString(),
      shopName: shop.shopName,
      bussinessEmail: shop.bussinessEmail,
      warehouseAddress: shop.warehouseAddress,
      logo: shop.logo,
      ownerId: shop.ownerId,
      status: shop.status,
      createdAt: shop.createdAt?.toISOString() ?? '',
      updatedAt: shop.updatedAt?.toISOString() ?? '',
    };
  }

  private toUserResponse(
    user: UserDocument,
    includePasswordHash = false,
  ): UserInterface {
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      isActive: user.isActive,
      passwordHash: includePasswordHash ? user.passwordHash : undefined,
      fullName: user.fullName,
      nickname: user.nickname,
      dob_day: user.dob_day,
      dob_month: user.dob_month,
      dob_year: user.dob_year,
      gender: user.gender,
      nationality: user.nationality,
      phone: user.phone,
      avatar: user.avatar,
      defaultAddressId: user.defaultAddressId?.toString(),
      createdAt: user.createdAt?.toISOString() ?? '',
      updatedAt: user.updatedAt?.toISOString() ?? '',
    };
  }

  async activateAccount(
    code: string,
  ): Promise<{ success: boolean; message: string }> {
    const user = await this.userModel.findOne({ codeID: code }).exec();
    if (!user) {
      throw new BadRequestException('Invalid activation code');
    }

    if (user.codeExpired && dayjs().isAfter(dayjs(user.codeExpired))) {
      throw new BadRequestException('Activation code has expired');
    }

    user.isActive = true;
    user.codeID = undefined;
    user.codeExpired = undefined;
    await user.save();

    return { success: true, message: 'Account activated' };
  }

  async createAddress(data: CreateAddressRequest): Promise<AddressInterface> {
    const newAddress = await this.addressModel.create({
      name: data.name,
      phone: data.phone,
      city: data.city,
      district: data.district,
      ward: data.ward,
      street: data.street,
      type: data.type,
      userId: data.userId,
    });
    return this.toAddressResponse(newAddress);
  }

  async getAddressById(data: GetAddressByIdRequest): Promise<AddressInterface> {
    const address = await this.addressModel
      .findOne({ _id: data.id, userId: data.userId })
      .exec();
    if (!address) {
      throw new RpcException({
        code: status.NOT_FOUND,
        message: 'Address not found',
      });
    }
    return this.toAddressResponse(address);
  }

  async getAddressesByUserId(
    data: GetAddressesByUserIdRequest,
  ): Promise<GetAddressesByUserIdResponse> {
    const addresses = await this.addressModel
      .find({ userId: data.userId })
      .exec();
    return {
      addresses: addresses.map((addr) => this.toAddressResponse(addr)),
    };
  }

  async updateAddress(data: UpdateAddressRequest): Promise<AddressInterface> {
    const address = await this.addressModel
      .findOne({ _id: data.id, userId: data.userId })
      .exec();
    if (!address) {
      throw new RpcException({
        code: status.NOT_FOUND,
        message: 'Address not found',
      });
    }

    // Only update fields that are provided
    if (data.name !== undefined) address.name = data.name;
    if (data.phone !== undefined) address.phone = data.phone;
    if (data.city !== undefined) address.city = data.city;
    if (data.district !== undefined) address.district = data.district;
    if (data.ward !== undefined) address.ward = data.ward;
    if (data.street !== undefined) address.street = data.street;
    if (data.type !== undefined) address.type = data.type;

    await address.save();
    return this.toAddressResponse(address);
  }

  async deleteAddress(
    data: DeleteAddressRequest,
  ): Promise<{ success: boolean; message: string }> {
    const address = await this.addressModel
      .findOne({ _id: data.id, userId: data.userId })
      .exec();
    if (!address) {
      throw new RpcException({
        code: status.NOT_FOUND,
        message: 'Address not found',
      });
    }

    const user = await this.userModel.findById(data.userId).exec();
    if (user && user.defaultAddressId?.toString() === data.id) {
      user.defaultAddressId = undefined;
      await user.save();
    }

    await this.addressModel.deleteOne({ _id: data.id }).exec();
    return { success: true, message: 'Address deleted successfully' };
  }

  private toAddressResponse(address: AddressDocument): AddressInterface {
    return {
      id: address._id.toString(),
      name: address.name,
      phone: address.phone,
      city: address.city,
      district: address.district,
      ward: address.ward,
      street: address.street,
      type: address.type,
      userId: address.userId.toString(),
    };
  }
}
