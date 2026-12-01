import { User } from '@app/common/types/user.pb';
import {
  Body,
  Controller,
  Get,
  Put,
  Req,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { UsersService } from './users.service';
import type { AuthenticatedRequest } from '../auth/authenticated-request';
import { Auth } from '../auth/auth.decorator';
import { CloudinaryService } from '@app/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { UpdateProfileDto } from './users.dto';
import { UpdateProfileRequest } from '@app/common/types/user.pb';

@Controller('users/profile')
export class UsersProfileController {
  constructor(
    private readonly usersService: UsersService,
    private readonly cloudinaryService: CloudinaryService,
  ) {}

  @Get('my-profile')
  @Auth()
  async getProfile(@Req() req: AuthenticatedRequest): Promise<User> {
    return this.usersService.getProfile({ id: req.user.id });
  }

  @Put()
  @Auth()
  @UseInterceptors(FileInterceptor('avatar'))
  async updateProfile(
    @Body() body: UpdateProfileDto,
    @Req() req: AuthenticatedRequest,
    @UploadedFile() file?: Express.Multer.File,
  ): Promise<User> {
    const updateData: UpdateProfileRequest = { id: req.user.id, ...body };
    if (file) {
      const uploadResult = await this.cloudinaryService.uploadImage(
        file,
        'users-avatar',
      );
      updateData.avatar = uploadResult.secure_url;
    }
    return this.usersService.updateProfile(updateData);
  }
}
