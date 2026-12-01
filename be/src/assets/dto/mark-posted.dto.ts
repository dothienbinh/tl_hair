import { IsBoolean, IsIn, IsISO8601, IsOptional, IsString, Matches } from 'class-validator';

export class MarkPostedDto {
  @IsString()
  @Matches(/^\d{4}\/\d{2}\/\d{2}$/)
  folder: string;

  @IsString()
  @Matches(/^[^/\\]+$/)
  filename: string;

  @IsBoolean()
  posted: boolean;

  @IsOptional()
  @IsString()
  postUrl?: string;

  @IsOptional()
  @IsISO8601()
  postedAt?: string;

  @IsOptional()
  @IsIn(['instagram', 'whatsapp', 'other'])
  channel?: 'instagram' | 'whatsapp' | 'other';
}
