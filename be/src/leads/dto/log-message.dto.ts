import { Type } from 'class-transformer';
import { IsArray, IsIn, IsOptional, IsString, Matches, MaxLength, ValidateNested } from 'class-validator';

export class MessageMediaDto {
  @IsString()
  @Matches(/^\d{4}\/\d{2}\/\d{2}$/)
  folder: string;

  @IsString()
  @Matches(/^[^/\\]+$/)
  filename: string;
}

export class LogMessageDto {
  @IsIn(['sent', 'received', 'reply', 'outbound', 'inbound', 'note'])
  direction: 'sent' | 'received' | 'reply' | 'outbound' | 'inbound' | 'note';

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
  @MaxLength(4000)
  content?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  summary?: string;

  @IsOptional()
  @IsString()
  templateId?: string;

  @IsOptional()
  @IsString()
  template_id?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => MessageMediaDto)
  media?: MessageMediaDto[];
}
