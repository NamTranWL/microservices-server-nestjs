import {
  Inject,
  Injectable,
  OnModuleInit,
} from '@nestjs/common';
import type { ClientGrpc } from '@nestjs/microservices';
import { lastValueFrom } from 'rxjs';
import {
  type ProductsServiceClient,
  type CreateProductRequest,
  type UpdateProductRequest,
  type ListProductsRequest,
  type ListProductsResponse,
  type GetProductsByShopResponse,
  type DeleteProductResponse,
  type Product,
  type GetProductRequest,
  PRODUCTS_SERVICE_NAME,
  DeleteProductRequest,
  GetProductsByShopRequest,
} from '@app/common/types/product.pb';
import { BaseGatewayService, type GrpcError } from '@app/common';

@Injectable()
export class ProductsService
  extends BaseGatewayService
  implements OnModuleInit
{
  private productsService: ProductsServiceClient;

  constructor(
    @Inject('PRODUCTS_PACKAGE') private readonly productsClient: ClientGrpc,
  ) {
    super(ProductsService.name);
  }

  onModuleInit(): void {
    this.productsService =
      this.productsClient.getService<ProductsServiceClient>(
        PRODUCTS_SERVICE_NAME,
      );
  }

  async createProduct(data: CreateProductRequest): Promise<Product> {
    try {
      return await lastValueFrom(this.productsService.CreateProduct(data));
    } catch (error) {
      this.handleGrpcError(error as GrpcError);
    }
  }

  async getProduct(data: GetProductRequest): Promise<Product> {
    try {
      return await lastValueFrom(this.productsService.GetProduct(data));
    } catch (error) {
      this.handleGrpcError(error as GrpcError);
    }
  }

  async updateProduct(data: UpdateProductRequest): Promise<Product> {
    try {
      return await lastValueFrom(this.productsService.UpdateProduct(data));
    } catch (error) {
      this.handleGrpcError(error as GrpcError);
    }
  }

  async deleteProduct(
    data: DeleteProductRequest,
  ): Promise<DeleteProductResponse> {
    try {
      return await lastValueFrom(this.productsService.DeleteProduct(data));
    } catch (error) {
      this.handleGrpcError(error as GrpcError);
    }
  }

  async listProducts(
    query: ListProductsRequest,
  ): Promise<ListProductsResponse> {
    try {
      return await lastValueFrom(this.productsService.ListProducts(query));
    } catch (error) {
      this.handleGrpcError(error as GrpcError);
    }
  }

  async getProductsByShop(
    data: GetProductsByShopRequest,
  ): Promise<GetProductsByShopResponse> {
    try {
      return await lastValueFrom(this.productsService.GetProductsByShop(data));
    } catch (error) {
      this.handleGrpcError(error as GrpcError);
    }
  }
}
