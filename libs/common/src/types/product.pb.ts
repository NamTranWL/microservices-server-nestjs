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

export interface DecreaseProductStockRequest {
  productId: string;
  quantity: number;
}

export interface IncreaseProductStockRequest {
  productId: string;
  quantity: number;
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
  DecreaseProductStock(
    data: DecreaseProductStockRequest,
  ): Observable<Product>;
  IncreaseProductStock(
    data: IncreaseProductStockRequest,
  ): Observable<Product>;
}

