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
  type Product,
  PRODUCTS_SERVICE_NAME,
  GetProductRequest,
} from '@app/common/types/product.pb';
import { CreateProductDto, UpdateProductDto } from './products.dto';

@Injectable()
export class ProductsService implements OnModuleInit {
  private readonly logger = new Logger(ProductsService.name);
  private productsService: ProductsServiceClient;

  constructor(
    @Inject('PRODUCTS_PACKAGE') private readonly productsClient: ClientGrpc,
  ) {}

  onModuleInit() {
    this.productsService =
      this.productsClient.getService<ProductsServiceClient>(PRODUCTS_SERVICE_NAME);
  }

  async createProduct(
    data: CreateProductRequest
  ): Promise<Product> {
    try {
      return await lastValueFrom(
        this.productsService.createProduct(data),
      );
    } catch (error: any) {
      this.handleGrpcError(error);
    }
  }

  async getProduct(data: GetProductRequest): Promise<Product> {
    try {
      return await lastValueFrom(this.productsService.getProduct(data));
    } catch (error: any) {
      this.handleGrpcError(error);
    }
  }

  async updateProduct(
    id: string,
    data: UpdateProductDto,
  ): Promise<any> {
    try {
      return await lastValueFrom(
        this.productsService.updateProduct({
          ...data,
          id,
          shopOwnerId,
        }),
      );
    } catch (error: any) {
      this.handleGrpcError(error);
    }
  }

  async deleteProduct(id: string, shopOwnerId: string): Promise<any> {
    try {
      return await lastValueFrom(
        this.productsService.deleteProduct({ id, shopOwnerId }),
      );
    } catch (error: any) {
      this.handleGrpcError(error);
    }
  }

  async listProducts(query: ListProductsRequest): Promise<any> {
    try {
      return await lastValueFrom(this.productsService.listProducts(query));
    } catch (error: any) {
      this.handleGrpcError(error);
    }
  }

  async getProductsByShop(shopOwnerId: string): Promise<any> {
    try {
      return await lastValueFrom(
        this.productsService.getProductsByShop({ shopOwnerId }),
      );
    } catch (error: any) {
      this.handleGrpcError(error);
    }
  }

  private handleGrpcError(error: any): never {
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

