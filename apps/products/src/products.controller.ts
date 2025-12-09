import { Controller } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import { ProductsService } from './products.service';
import type {
  CreateProductRequest,
  UpdateProductRequest,
  Product,
  ListProductsRequest,
  ListProductsResponse,
} from '@app/common/types/product.pb';

@Controller()
export class ProductsController {
  constructor(private readonly productsService: ProductsService) {}

  @GrpcMethod('ProductsService', 'CreateProduct')
  async createProduct(data: CreateProductRequest): Promise<Product> {
    return this.productsService.create(data);
  }

  @GrpcMethod('ProductsService', 'GetProduct')
  async getProduct(data: { id: string }): Promise<Product> {
    return this.productsService.findById(data.id);
  }

  @GrpcMethod('ProductsService', 'UpdateProduct')
  async updateProduct(data: UpdateProductRequest & { shopOwnerId: string }): Promise<Product> {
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
  async listProducts(data: ListProductsRequest): Promise<ListProductsResponse> {
    return this.productsService.list(data);
  }

  @GrpcMethod('ProductsService', 'GetProductsByShop')
  async getProductsByShop(data: {
    shopOwnerId: string;
  }): Promise<{ products: Product[] }> {
    const products = await this.productsService.findByShop(data.shopOwnerId);
    return { products };
  }
}
