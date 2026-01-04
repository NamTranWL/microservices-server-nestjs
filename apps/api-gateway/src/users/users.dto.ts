import {
  IsString,
  IsOptional,
  IsNotEmpty,
  MinLength,
  IsEmail,
  IsEnum,
} from 'class-validator';
import { ShopStatus } from '@app/common/types/user.pb';

export class RegisterShopDto {
  @IsString()
  @IsNotEmpty()
  @MinLength(3)
  shopName: string;

  @IsEmail()
  @IsNotEmpty()
  bussinessEmail: string;

  @IsString()
  @IsNotEmpty()
  warehouseAddress: string;

  // Logo will be uploaded as file, not in body
  logo?: string;
}

export class UpdateShopDto {
  @IsString()
  @IsOptional()
  @MinLength(3)
  shopName?: string;

  @IsEmail()
  @IsOptional()
  bussinessEmail?: string;

  @IsString()
  @IsOptional()
  warehouseAddress?: string;

  @IsString()
  @IsOptional()
  logo?: string;
}

export class ReviewShopDto {
  @IsEnum(ShopStatus)
  @IsNotEmpty()
  status: ShopStatus;
}

