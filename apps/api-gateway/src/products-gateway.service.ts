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
import type {
  ProductsServiceClient,
  CreateProductRequest,
  UpdateProductRequest,
  ListProductsRequest,
  ProductMessage,
} from './grpc/interfaces/products-grpc.interfaces';
import { UpdateProductDto } from './dto/update-product.dto';
import { CreateProductDto } from './dto/create-product.dto';

@Injectable()
export class ProductsGatewayService implements OnModuleInit {
  private readonly logger = new Logger(ProductsGatewayService.name);
  private productsService: ProductsServiceClient;

  constructor(
    @Inject('PRODUCTS_PACKAGE') private readonly productsClient: ClientGrpc,
  ) {}

  onModuleInit() {
    this.productsService =
      this.productsClient.getService<ProductsServiceClient>('ProductsService');
  }

  async createProduct(
    data: CreateProductDto & { shopOwnerId: string },
  ): Promise<ProductMessage> {
    try {
      return await lastValueFrom(
        this.productsService.createProduct(data),
      );
    } catch (error: any) {
      this.handleGrpcError(error);
    }
  }

  async getProduct(id: string): Promise<any> {
    try {
      return await lastValueFrom(this.productsService.getProduct({ id }));
    } catch (error: any) {
      this.handleGrpcError(error);
    }
  }

  async updateProduct(
    id: string,
    data: UpdateProductDto,
    shopOwnerId: string,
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

