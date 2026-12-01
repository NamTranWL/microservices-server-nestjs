import { Observable } from 'rxjs';

export const PRODUCTS_SERVICE_NAME = 'ProductsService';
export const PRODUCTS_PAKAGE = 'products';

export interface Product {
  id: string;
  name: string;
  description: string;
  /** VND */
  price: number;
  category: string;
  stock: number;
  images: string[];
  thumbnailUrl: string;
  shopOwnerId: string;
  rating: number;
  discount: number;
  createdAt: string;
  updatedAt: string;
}

export interface CreateProductRequest {
  name: string;
  description: string;
  /** VND */
  price: number;
  category: string;
  stock: number;
  images?: string[];
  thumbnailUrl?: string;
  shopOwnerId: string;
  discount?: number;
}

export interface UpdateProductRequest {
  id: string;
  name?: string;
  description?: string;
  /** VND */
  price?: number;
  category?: string;
  stock?: number;
  images?: string[];
  thumbnailUrl?: string;
  shopOwnerId: string;
  discount?: number;
}

export interface UpdateProductRatingRequest {
  productId: string;
  rating: number;
}

export enum StockReservationStatus {
  /** Internal: items are still being taken. Never returned by the RPCs. */
  RESERVING = 'RESERVING',
  RESERVED = 'RESERVED',
  RELEASED = 'RELEASED',
  COMMITTED = 'COMMITTED',
}

export interface StockItem {
  productId: string;
  quantity: number;
}

export interface ReserveStockRequest {
  orderId: string;
  items: StockItem[];
}

export interface StockReservationRequest {
  orderId: string;
}

export interface StockReservation {
  orderId: string;
  status: StockReservationStatus;
  items: StockItem[];
}

export interface GetProductRequest {
  id: string;
}

export interface DeleteProductRequest {
  id: string;
  shopOwnerId: string;
}

export interface ListProductsRequest {
  category?: string;
  minPrice?: number;
  maxPrice?: number;
  search?: string;
  page?: number;
  limit?: number;
}

export interface ListProductsResponse {
  products: Product[];
  total: number;
  page: number;
  limit: number;
}

export interface GetProductsByShopRequest {
  shopOwnerId: string;
}

export interface GetProductsByShopResponse {
  products: Product[];
}

export interface DeleteProductResponse {
  success: boolean;
  message: string;
}

export interface ProductsServiceClient {
  CreateProduct(data: CreateProductRequest): Observable<Product>;
  GetProduct(data: GetProductRequest): Observable<Product>;
  UpdateProduct(data: UpdateProductRequest): Observable<Product>;
  DeleteProduct(data: DeleteProductRequest): Observable<DeleteProductResponse>;
  ListProducts(data: ListProductsRequest): Observable<ListProductsResponse>;
  GetProductsByShop(
    data: GetProductsByShopRequest,
  ): Observable<GetProductsByShopResponse>;
  UpdateProductRating(
    data: UpdateProductRatingRequest,
  ): Observable<Product>;
  ReserveStock(data: ReserveStockRequest): Observable<StockReservation>;
  ReleaseStock(data: StockReservationRequest): Observable<StockReservation>;
  CommitStock(data: StockReservationRequest): Observable<StockReservation>;
}

