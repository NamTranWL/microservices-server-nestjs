import { Observable } from 'rxjs';

export interface ProductMessage {
  id: string;
  name: string;
  description: string;
  price: number;
  category: string;
  stock: number;
  images: string[];
  shopOwnerId: string;
  createdAt: string;
  updatedAt: string;
}

export interface CreateProductRequest {
  name: string;
  description: string;
  price: number;
  category: string;
  stock: number;
  images?: string[];
  shopOwnerId: string;
}

export interface UpdateProductRequest {
  id: string;
  name?: string;
  description?: string;
  price?: number;
  category?: string;
  stock?: number;
  images?: string[];
  shopOwnerId: string;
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
  products: ProductMessage[];
  total: number;
  page: number;
  limit: number;
}

export interface GetProductsByShopRequest {
  shopOwnerId: string;
}

export interface GetProductsByShopResponse {
  products: ProductMessage[];
}

export interface DeleteProductResponse {
  success: boolean;
  message: string;
}

export interface ProductsServiceClient {
  createProduct(data: CreateProductRequest): Observable<ProductMessage>;
  getProduct(data: GetProductRequest): Observable<ProductMessage>;
  updateProduct(data: UpdateProductRequest): Observable<ProductMessage>;
  deleteProduct(data: DeleteProductRequest): Observable<DeleteProductResponse>;
  listProducts(data: ListProductsRequest): Observable<ListProductsResponse>;
  getProductsByShop(
    data: GetProductsByShopRequest,
  ): Observable<GetProductsByShopResponse>;
}

