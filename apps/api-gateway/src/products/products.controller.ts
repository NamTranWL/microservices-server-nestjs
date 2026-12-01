import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Put,
  Post,
  Query,
  Request,
  UseInterceptors,
  UploadedFiles,
} from '@nestjs/common';
import { FileFieldsInterceptor } from '@nestjs/platform-express';
import type { AuthenticatedRequest } from '../auth/authenticated-request';
import { Auth } from '../auth/auth.decorator';
import { UserRole } from '@app/common/enums/user-role.enum';
import { ProductsService } from './products.service';
import { CreateProductDto, UpdateProductDto } from './products.dto';
import { CloudinaryService } from '@app/common';
import type { UpdateProductRequest } from '@app/common/types/product.pb';

@Controller('products')
export class ProductsController {
  constructor(
    private readonly ProductsService: ProductsService,
    private readonly cloudinaryService: CloudinaryService,
  ) {}

  @Post()
  @Auth(UserRole.USER, UserRole.ADMIN)
  @UseInterceptors(
    FileFieldsInterceptor([
      { name: 'thumbnail', maxCount: 1 },
      { name: 'images', maxCount: 10 },
    ]),
  )
  async createProduct(
    @Body() body: CreateProductDto,
    @Request() req: AuthenticatedRequest,
    @UploadedFiles()
    files?: {
      thumbnail?: Express.Multer.File[];
      images?: Express.Multer.File[];
    },
  ) {
    const shopOwnerId = req.user.id;
    let imageUrls: string[] = [];
    let thumbnailUrl: string | undefined;

    // Upload thumbnail to Cloudinary if provided
    if (files?.thumbnail && files.thumbnail.length > 0) {
      const uploadResult = await this.cloudinaryService.uploadImage(
        files.thumbnail[0],
        'products',
      );
      thumbnailUrl = uploadResult.secure_url;
    }

    // Upload images to Cloudinary if provided
    if (files?.images && files.images.length > 0) {
      const uploadResults = await this.cloudinaryService.uploadMultipleImages(
        files.images,
        'products',
      );
      imageUrls = uploadResults.map((result) => result.secure_url);
    }

    return this.ProductsService.createProduct({
      ...body,
      shopOwnerId,
      images: imageUrls,
      thumbnailUrl,
    });
  }

  @Get()
  async listProducts(
    @Query('category') category?: string,
    @Query('minPrice') minPrice?: number,
    @Query('maxPrice') maxPrice?: number,
    @Query('search') search?: string,
    @Query('page') page?: number,
    @Query('limit') limit?: number,
  ) {
    return this.ProductsService.listProducts({
      category,
      minPrice: minPrice ? Math.floor(Number(minPrice)) : undefined,
      maxPrice: maxPrice ? Math.ceil(Number(maxPrice)) : undefined,
      search,
      page: page ? Number(page) : undefined,
      limit: limit ? Number(limit) : undefined,
    });
  }

  @Get('my-shop')
  @Auth(UserRole.USER, UserRole.ADMIN)
  async getMyShopProducts(@Request() req: AuthenticatedRequest) {
    const shopOwnerId = req.user.id;
    return this.ProductsService.getProductsByShop({ shopOwnerId });
  }

  @Get(':id')
  async getProduct(@Param('id') id: string) {
    return this.ProductsService.getProduct({ id });
  }

  @Put(':id')
  @Auth(UserRole.USER, UserRole.ADMIN)
  @UseInterceptors(FileFieldsInterceptor([{ name: 'thumbnail', maxCount: 1 }]))
  async updateProduct(
    @Param('id') id: string,
    @Body() body: UpdateProductDto,
    @Request() req: AuthenticatedRequest,
    @UploadedFiles()
    files?: {
      thumbnail?: Express.Multer.File[];
    },
  ) {
    const shopOwnerId = req.user.id;
    const updateData: UpdateProductRequest = { ...body, id, shopOwnerId };

    // Upload thumbnail to Cloudinary if provided
    if (files?.thumbnail && files.thumbnail.length > 0) {
      const uploadResult = await this.cloudinaryService.uploadImage(
        files.thumbnail[0],
        'products',
      );
      updateData.thumbnailUrl = uploadResult.secure_url;
    }

    return this.ProductsService.updateProduct(updateData);
  }

  @Delete(':id')
  @Auth(UserRole.USER, UserRole.ADMIN)
  async deleteProduct(
    @Param('id') id: string,
    @Request() req: AuthenticatedRequest,
  ) {
    const shopOwnerId = req.user.id;
    return this.ProductsService.deleteProduct({ id, shopOwnerId });
  }
}
