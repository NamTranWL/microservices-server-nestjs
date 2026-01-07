import {
  IsString,
  IsOptional,
  IsNotEmpty,
  MinLength,
  IsEmail,
  IsEnum,
  Matches,
} from 'class-validator';
import { ShopStatus, AddressType } from '@app/common/types/user.pb';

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
}

export class ReviewShopDto {
  @IsEnum(ShopStatus)
  @IsNotEmpty()
  status: ShopStatus;
}

export class UpdateProfileDto {
  @IsString()
  @IsOptional()
  @MinLength(3)
  fullName?: string;

  @IsString()
  @IsOptional()
  @MinLength(3)
  nickname?: string;

  @IsString()
  @IsOptional()
  @MinLength(3)
  dob_day?: string;

  @IsString()
  @IsOptional()
  @MinLength(3)
  dob_month?: string;

  @IsString()
  @IsOptional()
  @MinLength(3)
  dob_year?: string;

  @IsString()
  @IsOptional()
  @MinLength(3)
  gender?: string;

  @IsString()
  @IsOptional()
  @MinLength(3)
  nationality?: string;

  @IsString()
  @IsOptional()
  @MinLength(3)
  phone?: string;

  @IsString()
  @IsOptional()
  @MinLength(3)
  avatar?: string;

  @IsString()
  @IsOptional()
  defaultAddressId?: string;
}

export class CreateAddressDto {
  @IsString()
  @IsNotEmpty()
  @MinLength(2)
  name: string;

  @IsString()
  @IsNotEmpty()
  @Matches(/^(0|\+84)[0-9]{9,10}$/, {
    message: 'Phone number must be a valid Vietnamese phone number',
  })
  phone: string;

  @IsString()
  @IsNotEmpty()
  @MinLength(2)
  city: string;

  @IsString()
  @IsNotEmpty()
  @MinLength(2)
  district: string;

  @IsString()
  @IsNotEmpty()
  @MinLength(2)
  ward: string;

  @IsString()
  @IsNotEmpty()
  @MinLength(2)
  street: string;

  @IsEnum(AddressType)
  type: AddressType;
}

export class UpdateAddressDto {
  @IsString()
  @IsOptional()
  @MinLength(2)
  name?: string;

  @IsString()
  @IsOptional()
  @Matches(/^(0|\+84)[0-9]{9,10}$/, {
    message: 'Phone number must be a valid Vietnamese phone number',
  })
  phone?: string;

  @IsString()
  @IsOptional()
  @MinLength(2)
  city?: string;

  @IsString()
  @IsOptional()
  @MinLength(2)
  district?: string;

  @IsString()
  @IsOptional()
  @MinLength(2)
  ward?: string;

  @IsString()
  @IsOptional()
  @MinLength(2)
  street?: string;

  @IsEnum(AddressType)
  @IsOptional()
  type?: AddressType;
}
