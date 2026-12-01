import { Controller } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';

import { RatingsService } from './ratings.service';
import type {
  CreateOrUpdateRatingRequest,
  GetProductRatingSummaryRequest,
  ListProductRatingsRequest,
  ListProductRatingsResponse,
  ProductRatingSummary,
  Rating,
} from '@app/common/types/rating.pb';
import { RATINGS_SERVICE_NAME } from '@app/common/types/rating.pb';

@Controller()
export class RatingsController {
  constructor(private readonly ratingsService: RatingsService) {}

  @GrpcMethod(RATINGS_SERVICE_NAME, 'CreateOrUpdateRating')
  async CreateOrUpdateRating(
    data: CreateOrUpdateRatingRequest,
  ): Promise<Rating> {
    return this.ratingsService.createOrUpdate(data);
  }

  @GrpcMethod(RATINGS_SERVICE_NAME, 'GetProductRatingSummary')
  async GetProductRatingSummary(
    data: GetProductRatingSummaryRequest,
  ): Promise<ProductRatingSummary> {
    return this.ratingsService.getProductSummary(data.productId);
  }

  @GrpcMethod(RATINGS_SERVICE_NAME, 'ListProductRatings')
  async ListProductRatings(
    data: ListProductRatingsRequest,
  ): Promise<ListProductRatingsResponse> {
    return this.ratingsService.listProductRatings(data);
  }
}
