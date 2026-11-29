import { IsOptional, IsString } from 'class-validator';

export class UpdateLeadContactDto {
  @IsOptional()
  @IsString()
  phone?: string;

  @IsOptional()
  @IsString()
  instagramUrl?: string;
}
