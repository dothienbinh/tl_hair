import { Type } from 'class-transformer';
import { IsArray, IsDateString, IsIn, IsOptional, IsString, Matches, MaxLength, ValidateNested } from 'class-validator';

export class MessageMediaDto {
  @IsString({ message: 'Thư mục media không hợp lệ' })
  @Matches(/^\d{4}\/\d{2}\/\d{2}$/, { message: 'Thư mục media cần theo dạng YYYY/MM/DD' })
  folder: string;

  @IsString({ message: 'Tên tệp media không hợp lệ' })
  @Matches(/^[^/\\]+$/, { message: 'Tên tệp media không được chứa dấu gạch chéo' })
  filename: string;
}

export class LogMessageDto {
  @IsIn(['sent', 'received', 'reply', 'outbound', 'inbound', 'note'], { message: 'Chiều tin nhắn không hợp lệ' })
  direction: 'sent' | 'received' | 'reply' | 'outbound' | 'inbound' | 'note';

  @IsIn(['instagram', 'whatsapp', 'email', 'other'], { message: 'Kênh tin nhắn không hợp lệ' })
  channel: 'instagram' | 'whatsapp' | 'email' | 'other';

  @IsOptional()
  @IsString({ message: 'Nội dung tin nhắn phải là văn bản' })
  @MaxLength(4000, { message: 'Nội dung tin nhắn tối đa 4.000 ký tự' })
  body?: string;

  @IsOptional()
  @IsString({ message: 'Nội dung tin nhắn phải là văn bản' })
  @MaxLength(4000, { message: 'Nội dung tin nhắn tối đa 4.000 ký tự' })
  text?: string;

  @IsOptional()
  @IsString({ message: 'Nội dung tin nhắn phải là văn bản' })
  @MaxLength(4000, { message: 'Nội dung tin nhắn tối đa 4.000 ký tự' })
  content?: string;

  @IsOptional()
  @IsString({ message: 'Tóm tắt phải là văn bản' })
  @MaxLength(1000, { message: 'Tóm tắt tối đa 1.000 ký tự' })
  summary?: string;

  @IsOptional()
  @IsString({ message: 'Mã mẫu tin phải là văn bản' })
  templateId?: string;

  @IsOptional()
  @IsString({ message: 'Mã mẫu tin phải là văn bản' })
  template_id?: string;

  @IsOptional()
  @IsArray({ message: 'Danh sách media không hợp lệ' })
  @ValidateNested({ each: true })
  @Type(() => MessageMediaDto)
  media?: MessageMediaDto[];

  @IsOptional()
  @IsDateString({}, { message: 'Thời điểm tin nhắn không hợp lệ' })
  occurredAt?: string;
}
