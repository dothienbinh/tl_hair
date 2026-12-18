import { IsOptional, IsString } from 'class-validator';

export class CheckLeadQueryDto {
  @IsOptional()
  @IsString()
  businessName?: string;
  @IsOptional()
  @IsString()
  phone?: string;

  @IsOptional()
  @IsString()
  instagram?: string;

  @IsOptional()
  @IsString()
  website?: string;

  @IsOptional()
  @IsString()
  placeId?: string;
}
