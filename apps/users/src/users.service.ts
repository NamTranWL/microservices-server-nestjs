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

  async create(data: CreateUserDto): Promise<UserResponseDto> {
    const codeID = randomUUID();
    const codeExpired = dayjs().add(1, 'day').toDate();

    const emailExist = await this.findByEmail(data.email);
    if (emailExist) {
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

    // Hash password
    const hashedPassword = await bcrypt.hash(userData.password, 10);

    const newUser: User = {
      id: uuidv4(),
      email: userData.email,
      password: hashedPassword,
      name: userData.name,
      phone: userData.phone,
      address: userData.address,
      role: 'user' as UserRole,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    this.users.push(newUser);
    return newUser;
  }

  async login(loginData: LoginRequest): Promise<AuthResponse> {
    const user = this.users.find((u) => u.email === loginData.email);
    if (!user) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const isPasswordValid = await bcrypt.compare(
      loginData.password,
      user.password,
    );
    if (!isPasswordValid) {
      throw new UnauthorizedException('Invalid credentials');
    }

    // In a real app, you would generate a JWT token here
    const { password, ...userWithoutPassword } = user;

    return {
      access_token: 'fake-jwt-token', // Replace with real JWT
      user: userWithoutPassword,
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
