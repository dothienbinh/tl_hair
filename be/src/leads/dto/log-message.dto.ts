import { Type } from 'class-transformer';
import { IsArray, IsIn, IsISO8601, IsOptional, IsString, Matches, MaxLength, ValidateNested } from 'class-validator';

export class MessageMediaDto {
  @IsString()
  @Matches(/^\d{4}\/\d{2}\/\d{2}$/)
  folder: string;

  @IsString()
  @Matches(/^[^/\\]+$/)
  filename: string;
}

export class LogMessageDto {
  @IsIn(['sent', 'reply', 'outbound', 'inbound', 'note'])
  direction: 'sent' | 'reply' | 'outbound' | 'inbound' | 'note';

  @IsIn(['instagram', 'whatsapp', 'email', 'other'])
  channel: 'instagram' | 'whatsapp' | 'email' | 'other';

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  body?: string;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  text?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  summary?: string;

  @IsOptional()
  @IsString()
  templateId?: string;

  @IsOptional()
  @IsISO8601()
  occurredAt?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => MessageMediaDto)
  media?: MessageMediaDto[];
}
