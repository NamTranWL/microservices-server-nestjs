import { Controller } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import { ProductsService } from './products.service';
import type {
  CreateProductRequest,
  UpdateProductRequest,
  UpdateProductRatingRequest,
  DecreaseProductStockRequest,
  IncreaseProductStockRequest,
  Product,
  ListProductsRequest,
  ListProductsResponse,
  DeleteProductRequest,
  GetProductsByShopRequest,
  GetProductsByShopResponse,
  DeleteProductResponse,
} from '@app/common';

import { PRODUCTS_SERVICE_NAME } from '@app/common';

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
  async updateProduct(data: UpdateProductRequest): Promise<Product> {
    return this.productsService.update(data);
  }

  @GrpcMethod(PRODUCTS_SERVICE_NAME, 'DeleteProduct')
  async deleteProduct(
    data: DeleteProductRequest,
  ): Promise<DeleteProductResponse> {
    return this.productsService.delete(data.id, data.shopOwnerId);
  }

  @GrpcMethod(PRODUCTS_SERVICE_NAME, 'ListProducts')
  async listProducts(data: ListProductsRequest): Promise<ListProductsResponse> {
    return this.productsService.list(data);
  }

  @GrpcMethod(PRODUCTS_SERVICE_NAME, 'GetProductsByShop')
  async getProductsByShop(
    data: GetProductsByShopRequest,
  ): Promise<GetProductsByShopResponse> {
    return await this.productsService.findByShop(data.shopOwnerId);
  }

  @GrpcMethod(PRODUCTS_SERVICE_NAME, 'UpdateProductRating')
  async updateProductRating(
    data: UpdateProductRatingRequest,
  ): Promise<Product> {
    return await this.productsService.updateRating(data.productId, data.rating);
  }

  @GrpcMethod(PRODUCTS_SERVICE_NAME, 'DecreaseProductStock')
  async decreaseProductStock(
    data: DecreaseProductStockRequest,
  ): Promise<Product> {
    return await this.productsService.decreaseStock(
      data.productId,
      data.quantity,
    );
  }

  @GrpcMethod(PRODUCTS_SERVICE_NAME, 'IncreaseProductStock')
  async increaseProductStock(
    data: IncreaseProductStockRequest,
  ): Promise<Product> {
    return await this.productsService.increaseStock(
      data.productId,
      data.quantity,
    );
  }
}
