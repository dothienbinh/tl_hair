import { ArrayNotEmpty, IsArray, IsString, MinLength } from 'class-validator';

export class UpdateCrawlSettingsDto {
  @IsArray()
  @ArrayNotEmpty()
  @IsString({ each: true })
  @MinLength(3, { each: true })
  searchStringsArray: string[];
}
