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
import { Auth } from './auth/auth.decorator';
import { UserRole } from '@app/common/enums/user-role.enum';
import { ProductsGatewayService } from './products-gateway.service';

@Controller('products')
export class ProductsGatewayController {
  constructor(
    private readonly productsGatewayService: ProductsGatewayService,
  ) {}

  @Post()
  @Auth(UserRole.SHOP_MANAGER, UserRole.ADMIN)
  async createProduct(
    @Body()
    body: {
      name: string;
      description: string;
      price: number;
      category: string;
      stock: number;
      images?: string[];
    },
    @Request() req: any,
  ) {
    const shopOwnerId = req.user.userId || req.user.id;
    return this.productsGatewayService.createProduct(body, shopOwnerId);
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
    return this.productsGatewayService.listProducts({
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
    return this.productsGatewayService.getProductsByShop(shopOwnerId);
  }

  @Get(':id')
  async getProduct(@Param('id') id: string) {
    return this.productsGatewayService.getProduct(id);
  }

  @Patch(':id')
  @Auth(UserRole.SHOP_MANAGER, UserRole.ADMIN)
  async updateProduct(
    @Param('id') id: string,
    @Body()
    body: {
      name?: string;
      description?: string;
      price?: number;
      category?: string;
      stock?: number;
      images?: string[];
    },
    @Request() req: any,
  ) {
    const shopOwnerId = req.user.userId || req.user.id;
    return this.productsGatewayService.updateProduct(id, body, shopOwnerId);
  }

  @Delete(':id')
  @Auth(UserRole.SHOP_MANAGER, UserRole.ADMIN)
  async deleteProduct(@Param('id') id: string, @Request() req: any) {
    const shopOwnerId = req.user.userId || req.user.id;
    return this.productsGatewayService.deleteProduct(id, shopOwnerId);
  }
}

