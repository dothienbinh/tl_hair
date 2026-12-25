import { Type } from 'class-transformer';
import { ArrayMinSize, IsArray, IsNumber, IsObject, IsOptional, IsString, Matches, Min, ValidateNested } from 'class-validator';

export class CommercialLineDto {
  @IsString({ message: 'Tên sản phẩm phải là văn bản' })
  product: string;

  @IsNumber({}, { message: 'Số lượng phải là số' })
  @Min(0.000001, { message: 'Số lượng phải lớn hơn 0' })
  quantity: number;

  @IsNumber({}, { message: 'Đơn giá phải là số' })
  @Min(0.000001, { message: 'Đơn giá phải lớn hơn 0' })
  unitPrice: number;

  @IsOptional()
  @IsString()
  unit?: string;

  @IsOptional()
  @IsNumber({}, { message: 'Thành tiền phải là số' })
  @Min(0, { message: 'Thành tiền không được âm' })
  lineTotal?: number;
}

export class CreateCommercialDto {
  @IsString({ message: 'Tiền tệ phải là mã 3 ký tự' })
  @Matches(/^[A-Za-z]{3}$/, { message: 'Mã tiền tệ cần có 3 chữ cái' })
  currency: string;

  @IsArray({ message: 'Đơn hàng cần có danh sách sản phẩm' })
  @ArrayMinSize(1, { message: 'Đơn hàng cần có ít nhất một sản phẩm' })
  @ValidateNested({ each: true })
  @Type(() => CommercialLineDto)
  lines: CommercialLineDto[];

  @IsOptional()
  @IsString()
  note?: string;

  @IsOptional()
  @IsObject()
  shipping?: { carrier?: string; amountVnd?: number; amountUsd?: number };

  @IsOptional()
  @IsNumber({}, { message: 'Mức giảm giá phải là số' })
  @Min(0, { message: 'Mức giảm giá không được âm' })
  discount?: number;
}
