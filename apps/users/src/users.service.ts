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
import { UserResponseDto } from './dto/user-response.dto';
import { User, UserDocument } from './schemas/user.schema';
import { UserRole } from '@app/common/enums/user-role.enum';
import type {
  EmailServiceClient,
  SendActivationEmailRequest,
} from './grpc/interfaces/email';

@Injectable()
export class UsersService implements OnModuleInit {
  private readonly logger = new Logger(UsersService.name);
  private emailService: EmailServiceClient;

  constructor(
    @InjectModel(User.name)
    private readonly userModel: Model<UserDocument>,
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

  /**
   * Primary create method used by HTTP/internal callers.
   * Performs uniqueness check and returns UserResponseDto.
   */
  async create(data: CreateUserDto): Promise<UserResponseDto> {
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

    return this.toResponse(created);
  }

  /**
   * Backwards-compatible wrapper used by gRPC controller bindings and message handlers.
   * Auth service calls `CreateUser` (gRPC) and passes `{ password: <hashed> }`.
   * This wrapper enforces the same uniqueness check and throws the same RpcException shape.
   */
  async createUser(data: {
    email: string;
    password: string;
    name: string;
    role?: UserRole;
  }): Promise<UserResponseDto> {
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
    } as CreateUserDto);
  }

  async findByEmail(email: string): Promise<UserResponseDto | null> {
    const user = await this.userModel.findOne({ email }).exec();
    if (!user) return null;
    return this.toResponse(user, true);
  }

  async findById(id: string): Promise<UserResponseDto> {
    const user = await this.userModel.findById(id).exec();
    if (!user) {
      throw new NotFoundException('User not found');
    }
    return this.toResponse(user);
  }

  async updateRole(id: string, role: UserRole): Promise<UserResponseDto> {
    const user = await this.userModel
      .findByIdAndUpdate(id, { role }, { new: true })
      .exec();

    if (!user) {
      throw new NotFoundException('User not found');
    }

    return this.toResponse(user);
  }

  /**
   * Helper used by message-based API for profile updates.
   */
  async updateProfile(
    id: string,
    updates: Partial<User>,
  ): Promise<UserResponseDto> {
    const user = await this.userModel.findById(id).exec();
    if (!user) {
      throw new NotFoundException('User not found');
    }

    Object.assign(user, updates);
    // `updatedAt` is added by mongoose timestamps; cast to any to satisfy TS typings
    (user as any).updatedAt = new Date();
    await user.save();

    return this.toResponse(user);
  }

  /**
   * Minimal login helper for message-based patterns (not used by Auth microservice).
   */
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

    const userCopy: any = this.toResponse(user);
    return { access_token: 'fake-jwt-token', user: userCopy } as any;
  }

  private toResponse(
    user: UserDocument,
    includePasswordHash = false,
  ): UserResponseDto {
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
