import {
  Injectable,
  Logger,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import { status } from '@grpc/grpc-js';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import {
  CreateProductRequest,
  UpdateProductRequest,
  Product as ProductInterface,
  ProductQuery,
  ListProductsResponse,
} from '@app/common/types/product.pb';
import { Product, ProductDocument } from './product.schema';

@Injectable()
export class ProductsService {
  private readonly logger = new Logger(ProductsService.name);

  constructor(
    @InjectModel(Product.name)
    private readonly productModel: Model<ProductDocument>,
  ) {}

  async create(data: CreateProductRequest): Promise<ProductInterface> {
    try {
      const created = await this.productModel.create({
        name: data.name,
        description: data.description,
        price: data.price,
        category: data.category,
        stock: data.stock,
        images: data.images || [],
        shopOwnerId: data.shopOwnerId,
      });

      return this.toResponse(created);
    } catch (error) {
      this.logger.error('Failed to create product', error);
      throw new RpcException({
        code: status.INTERNAL,
        message: 'Failed to create product',
      });
    }
  }

  async findById(id: string): Promise<ProductInterface> {
    const product = await this.productModel.findById(id).exec();
    if (!product) {
      throw new RpcException({
        code: status.NOT_FOUND,
        message: 'Product not found',
      });
    }
    return this.toResponse(product);
  }

  async findByShop(shopOwnerId: string): Promise<ProductInterface[]> {
    const products = await this.productModel
      .find({ shopOwnerId })
      .sort({ createdAt: -1 })
      .exec();

    return products.map((product) => this.toResponse(product));
  }

  async update(
    id: string,
    shopOwnerId: string,
    data: Omit<UpdateProductRequest, 'id'>,
  ): Promise<ProductInterface> {
    const product = await this.productModel.findById(id).exec();

    if (!product) {
      throw new RpcException({
        code: status.NOT_FOUND,
        message: 'Product not found',
      });
    }

    // Ownership validation
    if (product.shopOwnerId.toString() !== shopOwnerId) {
      throw new RpcException({
        code: status.PERMISSION_DENIED,
        message: 'You do not have permission to update this product',
      });
    }

    // Update fields
    if (data.name !== undefined) product.name = data.name;
    if (data.description !== undefined) product.description = data.description;
    if (data.price !== undefined) product.price = data.price;
    if (data.category !== undefined) product.category = data.category;
    if (data.stock !== undefined) product.stock = data.stock;
    if (data.images !== undefined) product.images = data.images;

    await product.save();

    return this.toResponse(product);
  }

  async delete(id: string, shopOwnerId: string): Promise<{ success: boolean; message: string }> {
    const product = await this.productModel.findById(id).exec();

    if (!product) {
      throw new RpcException({
        code: status.NOT_FOUND,
        message: 'Product not found',
      });
    }

    // Ownership validation
    if (product.shopOwnerId.toString() !== shopOwnerId) {
      throw new RpcException({
        code: status.PERMISSION_DENIED,
        message: 'You do not have permission to delete this product',
      });
    }

    await this.productModel.findByIdAndDelete(id).exec();

    return {
      success: true,
      message: 'Product deleted successfully',
    };
  }

  async list(query: ProductQuery): Promise<ListProductsResponse> {
    const page = query.page || 1;
    const limit = query.limit || 10;
    const skip = (page - 1) * limit;

    // Build filter
    const filter: any = {};

    if (query.category) {
      filter.category = query.category;
    }

    if (query.minPrice !== undefined || query.maxPrice !== undefined) {
      filter.price = {};
      if (query.minPrice !== undefined) {
        filter.price.$gte = query.minPrice;
      }
      if (query.maxPrice !== undefined) {
        filter.price.$lte = query.maxPrice;
      }
    }

    if (query.search) {
      filter.$or = [
        { name: { $regex: query.search, $options: 'i' } },
        { description: { $regex: query.search, $options: 'i' } },
      ];
    }

    const [products, total] = await Promise.all([
      this.productModel
        .find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .exec(),
      this.productModel.countDocuments(filter).exec(),
    ]);

    return {
      products: products.map((product) => this.toResponse(product)),
      total,
      page,
      limit,
    };
  }

  private toResponse(product: ProductDocument): ProductInterface {
    return {
      id: product.id,
      name: product.name,
      description: product.description,
      price: product.price,
      category: product.category,
      stock: product.stock,
      images: product.images,
      shopOwnerId: product.shopOwnerId.toString(),
      createdAt: product.createdAt || new Date(),
      updatedAt: product.updatedAt || new Date(),
    };
  }
}
