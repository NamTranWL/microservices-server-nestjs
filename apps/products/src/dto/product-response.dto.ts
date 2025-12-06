export class ProductResponseDto {
  id: string;
  name: string;
  description: string;
  price: number;
  category: string;
  stock: number;
  images: string[];
  shopOwnerId: string;
  createdAt?: Date;
  updatedAt?: Date;
}

