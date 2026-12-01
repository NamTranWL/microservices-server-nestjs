import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Put,
  Query,
  Request,
  BadRequestException,
  UseInterceptors,
  UploadedFile,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { AuthenticatedRequest } from '../auth/authenticated-request';
import { Auth } from '../auth/auth.decorator';
import { UserRole } from '@app/common/enums/user-role.enum';
import { UsersService } from './users.service';
import { RegisterShopDto, UpdateShopDto, ReviewShopDto } from './users.dto';
import {
  RegisterShopRequest,
  ShopStatus,
  UpdateShopRequest,
} from '@app/common/types/user.pb';
import { CloudinaryService } from '@app/common';

@Controller('users/shops')
export class UsersShopController {
  constructor(
    private readonly usersService: UsersService,
    private readonly cloudinaryService: CloudinaryService,
  ) {}

  @Post()
  @Auth()
  @UseInterceptors(FileInterceptor('logo'))
  async registerShop(
    @Body() body: RegisterShopDto,
    @Request() req: AuthenticatedRequest,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    const ownerId = req.user.id;
    const updateData: RegisterShopRequest = { ...body, ownerId };

    // Upload logo to Cloudinary if provided
    if (file) {
      const uploadResult = await this.cloudinaryService.uploadImage(
        file,
        'shops-logo',
      );
      updateData.logo = uploadResult.secure_url;
    } else {
      throw new BadRequestException('Logo is required');
    }

    return this.usersService.registerShop(updateData);
  }

  @Get('my-shop')
  @Auth()
  async getMyShop(@Request() req: AuthenticatedRequest) {
    const userId = req.user.id;
    return this.usersService.getShopByUserId({ userId });
  }

  @Get('user/:userId')
  @Auth()
  async getShopByUserId(@Param('userId') userId: string) {
    return this.usersService.getShopByUserId({ userId });
  }

  @Get()
  async listShops(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('status') status?: string,
  ) {
    return this.usersService.listShops(
      page ? parseInt(page, 10) : 1,
      limit ? parseInt(limit, 10) : 10,
      status,
    );
  }

  @Put(':id')
  @Auth()
  @UseInterceptors(FileInterceptor('logo'))
  async updateShop(
    @Param('id') id: string,
    @Body() body: UpdateShopDto,
    @Request() req: AuthenticatedRequest,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    const ownerId = req.user.id;

    const updateData: UpdateShopRequest = { ...body, ownerId, id };
    // Upload logo to Cloudinary if provided
    if (file) {
      const uploadResult = await this.cloudinaryService.uploadImage(
        file,
        'shops-logo',
      );
      updateData.logo = uploadResult.secure_url;
    }

    return this.usersService.updateShop(updateData);
  }

  @Post('review/:id')
  @Auth(UserRole.ADMIN)
  async reviewShop(@Param('id') id: string, @Body() body: ReviewShopDto) {
    // Validate status chỉ cho phép ACTIVE hoặc REJECTED
    if (
      body.status !== ShopStatus.ACTIVE &&
      body.status !== ShopStatus.REJECTED
    ) {
      throw new BadRequestException('Status must be ACTIVE or REJECTED');
    }

    return this.usersService.reviewShop({
      id,
      status: body.status,
    });
  }
}
