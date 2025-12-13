import {
  Inject,
  Injectable,
  Logger,
  OnModuleInit,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import type { ClientGrpc } from '@nestjs/microservices';
import { lastValueFrom } from 'rxjs';
import { status as GrpcStatus } from '@grpc/grpc-js';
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

interface GrpcError {
  code?: number;
  details?: string;
  message?: string;
}

@Injectable()
export class ProductsService implements OnModuleInit {
  private readonly logger = new Logger(ProductsService.name);
  private productsService: ProductsServiceClient;

  constructor(
    @Inject('PRODUCTS_PACKAGE') private readonly productsClient: ClientGrpc,
  ) {}

  onModuleInit(): void {
    this.productsService =
      this.productsClient.getService<ProductsServiceClient>(
        PRODUCTS_SERVICE_NAME,
      );
  }

  async createProduct(data: CreateProductRequest): Promise<Product> {
    try {
      return await lastValueFrom(this.productsService.createProduct(data));
    } catch (error) {
      this.handleGrpcError(error as GrpcError);
    }
  }

  async getProduct(data: GetProductRequest): Promise<Product> {
    try {
      return await lastValueFrom(this.productsService.getProduct(data));
    } catch (error) {
      this.handleGrpcError(error as GrpcError);
    }
  }

  async updateProduct(data: UpdateProductRequest): Promise<Product> {
    try {
      return await lastValueFrom(this.productsService.updateProduct(data));
    } catch (error) {
      this.handleGrpcError(error as GrpcError);
    }
  }

  async deleteProduct(
    data: DeleteProductRequest,
  ): Promise<DeleteProductResponse> {
    try {
      return await lastValueFrom(this.productsService.deleteProduct(data));
    } catch (error) {
      this.handleGrpcError(error as GrpcError);
    }
  }

  async listProducts(
    query: ListProductsRequest,
  ): Promise<ListProductsResponse> {
    try {
      return await lastValueFrom(this.productsService.listProducts(query));
    } catch (error) {
      this.handleGrpcError(error as GrpcError);
    }
  }

  async getProductsByShop(
    data: GetProductsByShopRequest,
  ): Promise<GetProductsByShopResponse> {
    try {
      return await lastValueFrom(this.productsService.getProductsByShop(data));
    } catch (error) {
      this.handleGrpcError(error as GrpcError);
    }
  }

  private handleGrpcError(error: GrpcError): never {
    const code = error?.code;
    const message = error?.details || error?.message || 'Unknown error';

    this.logger.error(`gRPC error: ${code} - ${message}`);

    switch (code) {
      case GrpcStatus.NOT_FOUND:
        throw new NotFoundException(message);
      case GrpcStatus.INVALID_ARGUMENT:
        throw new BadRequestException(message);
      case GrpcStatus.PERMISSION_DENIED:
        throw new ForbiddenException(message);
      case GrpcStatus.ALREADY_EXISTS:
        throw new BadRequestException(message);
      default:
        throw new BadRequestException(message);
    }
  }
}
