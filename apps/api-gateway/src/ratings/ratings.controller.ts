import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  Request,
  UseInterceptors,
  UploadedFiles,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import type { AuthenticatedRequest } from '../auth/authenticated-request';
import { Auth } from '../auth/auth.decorator';
import { RatingsService } from './ratings.service';
import {
  CreateOrUpdateRatingDto,
  ListProductRatingsQueryDto,
} from './ratings.dto';
import {
  CreateOrUpdateRatingRequest,
  ListProductRatingsRequest,
  Rating,
  ProductRatingSummary,
  ListProductRatingsResponse,
} from '@app/common/types/rating.pb';
import { CloudinaryService } from '@app/common';

@Controller('ratings')
export class RatingsController {
  constructor(
    private readonly ratingsService: RatingsService,
    private readonly cloudinaryService: CloudinaryService,
  ) {}

  @Post()
  @Auth()
  @UseInterceptors(FilesInterceptor('images', 10)) // Tối đa 10 ảnh
  async createOrUpdateRating(
    @Body() body: CreateOrUpdateRatingDto,
    @Request() req: AuthenticatedRequest,
    @UploadedFiles() files?: Express.Multer.File[],
  ): Promise<Rating> {
    const userId = req.user.id;
    let imageUrls: string[] = [];

    // Upload images to Cloudinary if provided
    if (files && files.length > 0) {
      const uploadResults = await this.cloudinaryService.uploadMultipleImages(
        files,
        'ratings',
      );
      imageUrls = uploadResults.map((result) => result.secure_url);
    }

    const request: CreateOrUpdateRatingRequest = {
      userId,
      productId: body.productId,
      stars: body.stars,
      comment: body.comment,
      orderId: body.orderId,
      images: imageUrls.length > 0 ? imageUrls : undefined,
    };
    return this.ratingsService.createOrUpdateRating(request);
  }

  @Get('product/:productId/summary')
  async getProductRatingSummary(
    @Param('productId') productId: string,
  ): Promise<ProductRatingSummary> {
    return this.ratingsService.getProductRatingSummary(productId);
  }

  @Get('product/:productId')
  async listProductRatings(
    @Param('productId') productId: string,
    @Query() query: ListProductRatingsQueryDto,
  ): Promise<ListProductRatingsResponse> {
    const request: ListProductRatingsRequest = {
      productId,
      page: query.page || 1,
      limit: query.limit || 10,
    };
    return this.ratingsService.listProductRatings(request);
  }
}
