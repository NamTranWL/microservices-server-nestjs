import { Injectable, Inject, Logger, OnModuleInit } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { RpcException } from '@nestjs/microservices';
import { status } from '@grpc/grpc-js';
import type { Model } from 'mongoose';
import type { ClientGrpc } from '@nestjs/microservices';
import { lastValueFrom } from 'rxjs';

import type {
  CreateOrUpdateRatingRequest,
  ListProductRatingsRequest,
  ListProductRatingsResponse,
  ProductRatingSummary,
  Rating as RatingMessage,
} from '@app/common/types/rating.pb';
import type {
  ProductsServiceClient,
  UpdateProductRatingRequest,
} from '@app/common/types/product.pb';
import { PRODUCTS_SERVICE_NAME } from '@app/common/types/product.pb';
import { Rating, RatingDocument } from './schemas/rating.schema';

@Injectable()
export class RatingsService implements OnModuleInit {
  private readonly logger = new Logger(RatingsService.name);
  private productsService: ProductsServiceClient;

  constructor(
    @InjectModel(Rating.name)
    private readonly ratingModel: Model<RatingDocument>,
    @Inject('PRODUCTS_PACKAGE') private readonly productsClient: ClientGrpc,
  ) {}

  onModuleInit(): void {
    this.productsService =
      this.productsClient.getService<ProductsServiceClient>(
        PRODUCTS_SERVICE_NAME,
      );
  }

  private async updateProductRating(
    productId: string,
    rating: number,
  ): Promise<void> {
    try {
      await lastValueFrom(
        this.productsService.UpdateProductRating({
          productId,
          rating,
        } as UpdateProductRatingRequest),
      );
      this.logger.log(
        `Updated product ${productId} rating to ${rating}`,
      );
    } catch (error) {
      this.logger.error(
        `Failed to update product ${productId} rating:`,
        error,
      );
      // Don't throw error, just log it - rating update failure shouldn't break rating creation
    }
  }

  async createOrUpdate(
    data: CreateOrUpdateRatingRequest,
  ): Promise<RatingMessage> {
    if (data.stars < 1 || data.stars > 5) {
      throw new RpcException({
        code: status.INVALID_ARGUMENT,
        message: 'Stars must be between 1 and 5',
      });
    }

    const filter: any = {
      userId: data.userId,
      productId: data.productId,
    };
    if (data.orderId) {
      filter.orderId = data.orderId;
    }

    const doc = await this.ratingModel
      .findOneAndUpdate(
        filter,
        {
          $set: {
            stars: data.stars,
            comment: data.comment,
          },
        },
        { upsert: true, new: true, setDefaultsOnInsert: true },
      )
      .exec();

    // Calculate and update product rating after rating is created/updated
    const summary = await this.getProductSummary(data.productId);
    await this.updateProductRating(data.productId, summary.averageStars);

    return this.toMessage(doc);
  }

  async getProductSummary(
    productId: string,
  ): Promise<ProductRatingSummary> {
    const res = await this.ratingModel
      .aggregate([
        { $match: { productId } },
        {
          $group: {
            _id: null,
            avg: { $avg: '$stars' },
            count: { $sum: 1 },
          },
        },
      ])
      .exec();

    if (!res.length) {
      return { averageStars: 0, ratingCount: 0 };
    }

    return {
      averageStars: res[0].avg,
      ratingCount: res[0].count,
    };
  }

  async listProductRatings(
    query: ListProductRatingsRequest,
  ): Promise<ListProductRatingsResponse> {
    const page = query.page || 1;
    const limit = query.limit || 10;
    const skip = (page - 1) * limit;

    const [ratings, total] = await Promise.all([
      this.ratingModel
        .find({ productId: query.productId })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .exec(),
      this.ratingModel.countDocuments({ productId: query.productId }).exec(),
    ]);

    return {
      ratings: ratings.map((r) => this.toMessage(r)),
      total,
      page,
      limit,
    };
  }

  private toMessage(doc: RatingDocument): RatingMessage {
    return {
      id: (doc as any)._id.toString(),
      userId: doc.userId.toString(),
      productId: doc.productId.toString(),
      orderId: doc.orderId?.toString(),
      stars: doc.stars,
      comment: doc.comment,
      createdAt: (doc as any).createdAt
        ? (doc as any).createdAt.toISOString()
        : '',
    };
  }
}