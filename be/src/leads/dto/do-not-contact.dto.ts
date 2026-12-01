import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';

export class DoNotContactDto {
  @IsBoolean()
  doNotContact: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}
