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
import { FilesInterceptor } from '@nestjs/platform-express';
import { Auth } from '../auth/auth.decorator';
import { UserRole } from '@app/common/enums/user-role.enum';
import { ProductsService } from './products.service';
import { CreateProductDto, UpdateProductDto } from './products.dto';
import { CloudinaryService } from '@app/common';

@Controller('products')
export class ProductsController {
  constructor(
    private readonly ProductsService: ProductsService,
    private readonly cloudinaryService: CloudinaryService,
  ) {}

  @Post()
  @Auth(UserRole.USER, UserRole.ADMIN)
  @UseInterceptors(FilesInterceptor('images', 10))
  async createProduct(
    @Body() body: CreateProductDto,
    @Request() req: any,
    @UploadedFiles() files?: Express.Multer.File[],
  ) {
    const shopOwnerId = req.user.id;
    let imageUrls: string[] = [];

    // Upload images to Cloudinary if provided
    if (files && files.length > 0) {
      const uploadResults = await this.cloudinaryService.uploadMultipleImages(
        files,
        'products',
      );
      imageUrls = uploadResults.map((result) => result.secure_url);
    }

    return this.ProductsService.createProduct({
      ...body,
      shopOwnerId,
      images: imageUrls,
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
      minPrice: minPrice ? Number(minPrice) : undefined,
      maxPrice: maxPrice ? Number(maxPrice) : undefined,
      search,
      page: page ? Number(page) : undefined,
      limit: limit ? Number(limit) : undefined,
    });
  }

  @Get('my-shop')
  @Auth(UserRole.USER, UserRole.ADMIN)
  async getMyShopProducts(@Request() req: any) {
    const shopOwnerId = req.user.userId || req.user.id;
    return this.ProductsService.getProductsByShop({ shopOwnerId });
  }

  @Get(':id')
  async getProduct(@Param('id') id: string) {
    return this.ProductsService.getProduct({ id });
  }

  @Put(':id')
  @Auth(UserRole.USER, UserRole.ADMIN)
  @UseInterceptors()
  async updateProduct(
    @Param('id') id: string,
    @Body() body: UpdateProductDto,
    @Request() req: any,
    // @UploadedFiles() files?: Express.Multer.File[],
  ) {
    const shopOwnerId = req.user.id;
    console.log(body)
    return this.ProductsService.updateProduct({ ...body, id, shopOwnerId });
  }

  @Delete(':id')
  @Auth(UserRole.USER, UserRole.ADMIN)
  async deleteProduct(@Param('id') id: string, @Request() req: any) {
    const shopOwnerId = req.user.userId || req.user.id;
    return this.ProductsService.deleteProduct({ id, shopOwnerId });
  }
}
