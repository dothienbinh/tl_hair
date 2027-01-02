import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';

export class DoNotContactDto {
  @IsBoolean({ message: 'Trường doNotContact phải là true hoặc false' })
  doNotContact: boolean;

  @IsOptional()
  @IsString({ message: 'Lý do Không liên hệ phải là văn bản' })
  @MaxLength(500, { message: 'Lý do Không liên hệ tối đa 500 ký tự' })
  reason?: string;

  @IsOptional()
  @IsString({ message: 'Ghi chú lý do phải là văn bản' })
  @MaxLength(500, { message: 'Ghi chú lý do tối đa 500 ký tự' })
  note?: string;
}
