import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { RpcException } from '@nestjs/microservices';
import { status } from '@grpc/grpc-js';
import type { Model } from 'mongoose';

import type {
  CreateOrUpdateRatingRequest,
  ListProductRatingsRequest,
  ListProductRatingsResponse,
  ProductRatingSummary,
  Rating as RatingMessage,
} from '@app/common/types/rating.pb';
import { Rating, RatingDocument } from './schemas/rating.schema';

@Injectable()
export class RatingsService {
  constructor(
    @InjectModel(Rating.name)
    private readonly ratingModel: Model<RatingDocument>,
  ) {}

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