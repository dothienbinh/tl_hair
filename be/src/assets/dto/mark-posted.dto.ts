import { IsBoolean, IsString, Matches } from 'class-validator';

export class MarkPostedDto {
  @IsString()
  @Matches(/^\d{4}\/\d{2}\/\d{2}$/)
  folder: string;

  @IsString()
  @Matches(/^[^/\\]+$/)
  filename: string;

  @IsBoolean()
  posted: boolean;
}
