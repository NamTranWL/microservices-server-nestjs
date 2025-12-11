import { Controller } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import { ProductsService } from './products.service';
import type {
  CreateProductRequest,
  UpdateProductRequest,
  Product,
  ListProductsRequest,
  ListProductsResponse,
} from '@app/common';

import {
  PRODUCTS_SERVICE_NAME
} from '@app/common'

@Controller()
export class ProductsController {
  constructor(private readonly productsService: ProductsService) {}

  @GrpcMethod(PRODUCTS_SERVICE_NAME, 'CreateProduct')
  async createProduct(data: CreateProductRequest): Promise<Product> {
    return this.productsService.create(data);
  }

  @GrpcMethod(PRODUCTS_SERVICE_NAME, 'GetProduct')
  async getProduct(data: { id: string }): Promise<Product> {
    return this.productsService.findById(data.id);
  }

  @GrpcMethod(PRODUCTS_SERVICE_NAME, 'UpdateProduct')
  async updateProduct(data: UpdateProductRequest & { shopOwnerId: string }): Promise<Product> {
    const { id, shopOwnerId, ...updateData } = data;
    return this.productsService.update(id, shopOwnerId, updateData);
  }

  @GrpcMethod(PRODUCTS_SERVICE_NAME, 'DeleteProduct')
  async deleteProduct(data: {
    id: string;
    shopOwnerId: string;
  }): Promise<{ success: boolean; message: string }> {
    return this.productsService.delete(data.id, data.shopOwnerId);
  }

  @GrpcMethod(PRODUCTS_SERVICE_NAME, 'ListProducts')
  async listProducts(data: ListProductsRequest): Promise<ListProductsResponse> {
    return this.productsService.list(data);
  }

  @GrpcMethod(PRODUCTS_SERVICE_NAME, 'GetProductsByShop')
  async getProductsByShop(data: {
    shopOwnerId: string;
  }): Promise<{ products: Product[] }> {
    const products = await this.productsService.findByShop(data.shopOwnerId);
    return { products };
  }
}
