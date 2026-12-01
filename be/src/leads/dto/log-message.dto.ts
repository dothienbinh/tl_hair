import { IsIn, IsISO8601, IsOptional, IsString, MaxLength } from 'class-validator';

export class LogMessageDto {
  @IsIn(['sent', 'reply'])
  direction: 'sent' | 'reply';

  @IsIn(['instagram', 'whatsapp', 'email', 'other'])
  channel: 'instagram' | 'whatsapp' | 'email' | 'other';

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  body?: string;

  @IsOptional()
  @IsISO8601()
  occurredAt?: string;
}
