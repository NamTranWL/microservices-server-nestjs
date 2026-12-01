import {
  Controller,
  Post,
  UseInterceptors,
  UploadedFiles,
  BadRequestException,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { CloudinaryService } from '@app/common';
import { Auth } from '../auth/auth.decorator';
import { UserRole } from '@app/common/enums/user-role.enum';

@Controller('upload')
export class UploadController {
  constructor(private readonly cloudinaryService: CloudinaryService) {}

  @Post('images')
  @UseInterceptors(FilesInterceptor('images', 10)) // Tối đa 10 ảnh
  async uploadImages(@UploadedFiles() files: Express.Multer.File[]) {
    if (!files || files.length === 0) {
      throw new BadRequestException('No files uploaded');
    }

    // Validate file types
    const allowedMimeTypes = [
      'image/jpeg',
      'image/png',
      'image/jpg',
      'image/webp',
    ];
    const invalidFiles = files.filter(
      (file) => !allowedMimeTypes.includes(file.mimetype),
    );

    if (invalidFiles.length > 0) {
      throw new BadRequestException(
        'Invalid file type. Only JPEG, PNG, JPG, and WEBP are allowed.',
      );
    }

    try {
      const uploadResults = await this.cloudinaryService.uploadMultipleImages(
        files,
        'products', // Folder name in Cloudinary
      );

      return {
        success: true,
        images: uploadResults.map((result) => ({
          url: result.secure_url,
          publicId: result.public_id,
          width: result.width,
          height: result.height,
        })),
      };
    } catch (error) {
      throw new BadRequestException('Failed to upload images');
    }
  }
}
