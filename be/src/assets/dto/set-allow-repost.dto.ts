import { IsBoolean, Matches, IsString } from 'class-validator';

export class SetAllowRepostDto {
  @IsString() @Matches(/^\d{4}\/\d{2}\/\d{2}$/) folder: string;
  @IsString() @Matches(/^[^/\\]+$/) filename: string;
  @IsBoolean() allowRepost: boolean;
}
