import { Controller } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import { ProductsService } from './products.service';
import { StockReservationService } from './stock/stock-reservation.service';
import type {
  CreateProductRequest,
  UpdateProductRequest,
  UpdateProductRatingRequest,
  ReserveStockRequest,
  StockReservation,
  StockReservationRequest,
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
  constructor(
    private readonly productsService: ProductsService,
    private readonly stockReservations: StockReservationService,
  ) {}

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

  @GrpcMethod(PRODUCTS_SERVICE_NAME, 'ReserveStock')
  reserveStock(data: ReserveStockRequest): Promise<StockReservation> {
    return this.stockReservations.reserve(data);
  }

  @GrpcMethod(PRODUCTS_SERVICE_NAME, 'ReleaseStock')
  releaseStock(data: StockReservationRequest): Promise<StockReservation> {
    return this.stockReservations.release(data.orderId);
  }

  @GrpcMethod(PRODUCTS_SERVICE_NAME, 'CommitStock')
  commitStock(data: StockReservationRequest): Promise<StockReservation> {
    return this.stockReservations.commit(data.orderId);
  }
}
