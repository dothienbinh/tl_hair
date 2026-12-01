import { IsIn, IsString, Matches } from 'class-validator';

export class RecordDeliveryDto {
  @IsString()
  @Matches(/^\d{4}\/\d{2}\/\d{2}$/)
  folder: string;

  @IsString()
  @Matches(/^[^/\\]+$/)
  filename: string;

  @IsString()
  leadId: string;

  @IsIn(['whatsapp', 'instagram', 'other'])
  channel: 'whatsapp' | 'instagram' | 'other';
}
