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
    const shop = await this.shopModel.findByIdAndUpdate(data.id, data, { new: true }).exec();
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
      passwordHash: includePasswordHash ? user.passwordHash : undefined,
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
}
