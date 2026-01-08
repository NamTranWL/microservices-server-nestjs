import type { Observable } from 'rxjs';

export const RATINGS_SERVICE_NAME = 'RatingsService';
export const RATINGS_PACKAGE = 'ratings';

export interface Rating {
  id: string;
  userId: string;
  productId: string;
  orderId?: string;
  stars: number;
  comment?: string;
  images?: string[];
  createdAt: string;
}

export interface CreateOrUpdateRatingRequest {
  userId: string;
  productId: string;
  orderId?: string;
  stars: number;
  comment?: string;
  images?: string[];
}

export interface ProductRatingSummary {
  averageStars: number;
  ratingCount: number;
}

export interface GetProductRatingSummaryRequest {
  productId: string;
}

export interface ListProductRatingsRequest {
  productId: string;
  page: number;
  limit: number;
}

export interface ListProductRatingsResponse {
  ratings: Rating[];
  total: number;
  page: number;
  limit: number;
}

export interface RatingsServiceClient {
  CreateOrUpdateRating(
    data: CreateOrUpdateRatingRequest,
  ): Observable<Rating>;

  GetProductRatingSummary(
    data: GetProductRatingSummaryRequest,
  ): Observable<ProductRatingSummary>;

  ListProductRatings(
    data: ListProductRatingsRequest,
  ): Observable<ListProductRatingsResponse>;
}