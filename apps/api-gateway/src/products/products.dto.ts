import {
    IsString,
    IsNumber,
    IsArray,
    IsOptional,
    Min,
    MinLength,
    IsNotEmpty,
  } from 'class-validator';
  
  export class CreateProductDto {
    @IsString()
    @IsNotEmpty()
    @MinLength(3)
    name: string;
  
    @IsString()
    @IsNotEmpty()
    description: string;
  
    @IsNumber()
    @Min(0)
    price: number;
  
    @IsString()
    @IsNotEmpty()
    category: string;
  
    @IsNumber()
    @Min(0)
    stock: number;
  
    @IsArray()
    @IsString({ each: true })
    @IsOptional()
    images?: string[];
  }
  
export class UpdateProductDto {
    @IsString()
    @IsOptional()
    @MinLength(3)
    name?: string;
  
    @IsString()
    @IsOptional()
    description?: string;
  
    @IsNumber()
    @IsOptional()
    @Min(0)
    price?: number;
  
    @IsString()
    @IsOptional()
    category?: string;
  
    @IsNumber()
    @IsOptional()
    @Min(0)
    stock?: number;
  
    @IsArray()
    @IsString({ each: true })
    @IsOptional()
    images?: string[];
}
  
  
  
  