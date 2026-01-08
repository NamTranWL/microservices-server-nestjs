import {
  Inject,
  Injectable,
  OnModuleInit,
} from '@nestjs/common';
import type { ClientGrpc } from '@nestjs/microservices';
import { lastValueFrom } from 'rxjs';
import {
  type RatingsServiceClient,
  type CreateOrUpdateRatingRequest,
  type GetProductRatingSummaryRequest,
  type ListProductRatingsRequest,
  type Rating,
  type ProductRatingSummary,
  type ListProductRatingsResponse,
  RATINGS_SERVICE_NAME,
} from '@app/common/types/rating.pb';
import { BaseGatewayService, type GrpcError } from '@app/common';

@Injectable()
export class RatingsService
  extends BaseGatewayService
  implements OnModuleInit
{
  private ratingsService: RatingsServiceClient;

  constructor(
    @Inject('RATINGS_PACKAGE')
    private readonly ratingsClient: ClientGrpc,
  ) {
    super(RatingsService.name);
  }

  onModuleInit(): void {
    this.ratingsService =
      this.ratingsClient.getService<RatingsServiceClient>(
        RATINGS_SERVICE_NAME,
      );
  }

  async createOrUpdateRating(
    data: CreateOrUpdateRatingRequest,
  ): Promise<Rating> {
    try {
      return await lastValueFrom(
        this.ratingsService.CreateOrUpdateRating(data),
      );
    } catch (error) {
      this.handleGrpcError(error as GrpcError);
    }
  }

  async getProductRatingSummary(
    productId: string,
  ): Promise<ProductRatingSummary> {
    try {
      const request: GetProductRatingSummaryRequest = { productId };
      return await lastValueFrom(
        this.ratingsService.GetProductRatingSummary(request),
      );
    } catch (error) {
      this.handleGrpcError(error as GrpcError);
    }
  }

  async listProductRatings(
    data: ListProductRatingsRequest,
  ): Promise<ListProductRatingsResponse> {
    try {
      return await lastValueFrom(
        this.ratingsService.ListProductRatings(data),
      );
    } catch (error) {
      this.handleGrpcError(error as GrpcError);
    }
  }
}

