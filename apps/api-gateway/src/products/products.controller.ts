import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Request,
} from '@nestjs/common';
import { Auth } from '../auth/auth.decorator';
import { UserRole } from '@app/common/enums/user-role.enum';
import { ProductsService } from './products.service';
import { CreateProductDto, UpdateProductDto } from './products.dto';

@Controller('products')
export class ProductsController {
  constructor(
    private readonly ProductsService: ProductsService,
  ) { }

  @Post()
  @Auth(UserRole.SHOP_MANAGER, UserRole.ADMIN)
  async createProduct(
    @Body() body: CreateProductDto,
    @Request() req: any,
  ) {
    const shopOwnerId = req.user.id;
    return this.ProductsService.createProduct({...body, shopOwnerId});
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
  @Auth(UserRole.SHOP_MANAGER, UserRole.ADMIN)
  async getMyShopProducts(@Request() req: any) {
    const shopOwnerId = req.user.userId || req.user.id;
    return this.ProductsService.getProductsByShop(shopOwnerId);
  }

  @Get(':id')
  async getProduct(@Param('id') id: string) {
    return this.ProductsService.getProduct({id});
  }

  @Patch(':id')
  @Auth(UserRole.SHOP_MANAGER, UserRole.ADMIN)
  async updateProduct(
    @Param('id') id: string,
    @Body() body: UpdateProductDto,
    @Request() req: any,
  ) {
    const shopOwnerId = req.user.userId || req.user.id;
    return this.ProductsService.updateProduct(id, body);
  }

  @Delete(':id')
  @Auth(UserRole.SHOP_MANAGER, UserRole.ADMIN)
  async deleteProduct(@Param('id') id: string, @Request() req: any) {
    const shopOwnerId = req.user.userId || req.user.id;
    return this.ProductsService.deleteProduct(id, shopOwnerId);
  }
}

