import { Injectable, Logger } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import { status } from '@grpc/grpc-js';
import { InjectModel } from '@nestjs/mongoose';
import { type FilterQuery, type Model, isValidObjectId } from 'mongoose';
import { escapeRegex } from '@app/common';
import {
  CreateProductRequest,
  UpdateProductRequest,
  Product as ProductInterface,
  ListProductsRequest,
  ListProductsResponse,
  GetProductsByShopResponse,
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
        thumbnailUrl: data.thumbnailUrl,
        shopOwnerId: data.shopOwnerId,
        discount: data.discount || 0,
        rating: 0, // Initial rating is 0
      });

      return this.toProductMessage(created);
    } catch (error) {
      this.logger.error('Failed to create product', error);
      throw new RpcException({
        code: status.INTERNAL,
        message: 'Failed to create product',
      });
    }
  }

  async findById(id: string): Promise<ProductInterface> {
    if (!isValidObjectId(id)) {
      throw new RpcException({
        code: status.INVALID_ARGUMENT,
        message: 'Invalid Product ID format',
      });
    }

    const product = await this.productModel.findById(id).exec();

    if (!product) {
      throw new RpcException({
        code: status.NOT_FOUND,
        message: 'Product not found',
      });
    }
    return this.toProductMessage(product);
  }

  async findByShop(shopOwnerId: string): Promise<GetProductsByShopResponse> {
    const products = await this.productModel
      .find({ shopOwnerId })
      .sort({ createdAt: -1 })
      .exec();

    return {
      products: products.map((product) => this.toProductMessage(product)),
    };
  }

  async update(data: UpdateProductRequest): Promise<ProductInterface> {
    const product = await this.productModel.findById(data.id).exec();

    if (!product) {
      throw new RpcException({
        code: status.NOT_FOUND,
        message: 'Product not found',
      });
    }

    // Ownership validation
    if (product.shopOwnerId.toString() !== data.shopOwnerId) {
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
    if (data.thumbnailUrl !== undefined)
      product.thumbnailUrl = data.thumbnailUrl;
    if (data.discount !== undefined) product.discount = data.discount;

    await product.save();

    return this.toProductMessage(product);
  }

  async delete(
    id: string,
    shopOwnerId: string,
  ): Promise<{ success: boolean; message: string }> {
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

  async list(query: ListProductsRequest): Promise<ListProductsResponse> {
    const page = query.page || 1;
    const limit = query.limit || 10;
    const skip = (page - 1) * limit;

    // Build filter
    const filter: FilterQuery<Product> = {};

    if (query.category) {
      filter.category = query.category;
    }

    if (query.minPrice !== undefined || query.maxPrice !== undefined) {
      const price: { $gte?: number; $lte?: number } = {};
      if (query.minPrice !== undefined) {
        price.$gte = query.minPrice;
      }
      if (query.maxPrice !== undefined) {
        price.$lte = query.maxPrice;
      }
      filter.price = price;
    }

    if (query.search) {
      // Match user input literally, not as a regex.
      const pattern = escapeRegex(query.search);
      filter.$or = [
        { name: { $regex: pattern, $options: 'i' } },
        { description: { $regex: pattern, $options: 'i' } },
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
      products: products.map((product) => this.toProductMessage(product)),
      total,
      page,
      limit,
    };
  }

  async updateRating(
    productId: string,
    rating: number,
  ): Promise<ProductInterface> {
    if (!isValidObjectId(productId)) {
      throw new RpcException({
        code: status.INVALID_ARGUMENT,
        message: 'Invalid Product ID format',
      });
    }

    const product = await this.productModel.findById(productId).exec();

    if (!product) {
      throw new RpcException({
        code: status.NOT_FOUND,
        message: 'Product not found',
      });
    }

    product.rating = rating;
    await product.save();

    return this.toProductMessage(product);
  }

  async decreaseStock(
    productId: string,
    quantity: number,
  ): Promise<ProductInterface> {
    if (!isValidObjectId(productId)) {
      throw new RpcException({
        code: status.INVALID_ARGUMENT,
        message: 'Invalid Product ID format',
      });
    }

    if (quantity <= 0) {
      throw new RpcException({
        code: status.INVALID_ARGUMENT,
        message: 'Quantity must be greater than 0',
      });
    }

    // Use atomic operation to decrease stock
    const product = await this.productModel
      .findByIdAndUpdate(
        productId,
        { $inc: { stock: -quantity } },
        { new: true },
      )
      .exec();

    if (!product) {
      throw new RpcException({
        code: status.NOT_FOUND,
        message: 'Product not found',
      });
    }

    // Check if stock went negative (shouldn't happen if validation was done)
    if (product.stock < 0) {
      // Rollback
      await this.productModel.findByIdAndUpdate(productId, {
        $inc: { stock: quantity },
      });
      throw new RpcException({
        code: status.FAILED_PRECONDITION,
        message: 'Insufficient stock',
      });
    }

    return this.toProductMessage(product);
  }

  async increaseStock(
    productId: string,
    quantity: number,
  ): Promise<ProductInterface> {
    if (!isValidObjectId(productId)) {
      throw new RpcException({
        code: status.INVALID_ARGUMENT,
        message: 'Invalid Product ID format',
      });
    }

    if (quantity <= 0) {
      throw new RpcException({
        code: status.INVALID_ARGUMENT,
        message: 'Quantity must be greater than 0',
      });
    }

    // Use atomic operation to increase stock
    const product = await this.productModel
      .findByIdAndUpdate(
        productId,
        { $inc: { stock: quantity } },
        { new: true },
      )
      .exec();

    if (!product) {
      throw new RpcException({
        code: status.NOT_FOUND,
        message: 'Product not found',
      });
    }

    return this.toProductMessage(product);
  }

  private toProductMessage(product: ProductDocument): ProductInterface {
    return {
      id: product._id.toString(),
      name: product.name,
      description: product.description,
      price: product.price,
      category: product.category,
      stock: product.stock,
      images: product.images,
      thumbnailUrl: product.thumbnailUrl,
      shopOwnerId: product.shopOwnerId.toString(),
      rating: product.rating || 0,
      discount: product.discount || 0,
      createdAt: product.createdAt?.toISOString() ?? '',
      updatedAt: product.updatedAt?.toISOString() ?? '',
    };
  }
}
