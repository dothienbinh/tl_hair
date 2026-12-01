import { Type } from 'class-transformer';
import { ArrayMinSize, IsArray, IsNumber, IsOptional, IsString, Matches, Min, ValidateNested } from 'class-validator';

export class CommercialLineDto {
  @IsString()
  product: string;

  @IsNumber()
  @Min(0.000001)
  quantity: number;

  @IsNumber()
  @Min(0)
  unitPrice: number;
}

export class CreateCommercialDto {
  @IsString()
  @Matches(/^[A-Za-z]{3}$/)
  currency: string;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CommercialLineDto)
  lines: CommercialLineDto[];

  @IsOptional()
  @IsString()
  note?: string;
}
