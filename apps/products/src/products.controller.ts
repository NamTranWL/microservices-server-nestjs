import { Controller } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import { ProductsService } from './products.service';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { ProductResponseDto } from './dto/product-response.dto';

@Controller()
export class ProductsController {
  constructor(private readonly productsService: ProductsService) {}

  @GrpcMethod('ProductsService', 'CreateProduct')
  async createProduct(data: CreateProductDto): Promise<ProductResponseDto> {
    return this.productsService.create(data);
  }

  @GrpcMethod('ProductsService', 'GetProduct')
  async getProduct(data: { id: string }): Promise<ProductResponseDto> {
    return this.productsService.findById(data.id);
  }

  @GrpcMethod('ProductsService', 'UpdateProduct')
  async updateProduct(data: {
    id: string;
    shopOwnerId: string;
    name?: string;
    description?: string;
    price?: number;
    category?: string;
    stock?: number;
    images?: string[];
  }): Promise<ProductResponseDto> {
    const { id, shopOwnerId, ...updateData } = data;
    return this.productsService.update(id, shopOwnerId, updateData);
  }

  @GrpcMethod('ProductsService', 'DeleteProduct')
  async deleteProduct(data: {
    id: string;
    shopOwnerId: string;
  }): Promise<{ success: boolean; message: string }> {
    return this.productsService.delete(data.id, data.shopOwnerId);
  }

  @GrpcMethod('ProductsService', 'ListProducts')
  async listProducts(data: {
    category?: string;
    minPrice?: number;
    maxPrice?: number;
    search?: string;
    page?: number;
    limit?: number;
  }): Promise<{
    products: ProductResponseDto[];
    total: number;
    page: number;
    limit: number;
  }> {
    return this.productsService.list(data);
  }

  @GrpcMethod('ProductsService', 'GetProductsByShop')
  async getProductsByShop(data: {
    shopOwnerId: string;
  }): Promise<{ products: ProductResponseDto[] }> {
    const products = await this.productsService.findByShop(data.shopOwnerId);
    return { products };
  }
}
