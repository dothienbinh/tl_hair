import { IsDefined, IsString, MaxLength } from 'class-validator';

export class UpdateLeadNoteDto {
  @IsDefined({ message: 'Ghi chú là bắt buộc' })
  @IsString({ message: 'Ghi chú phải là văn bản' })
  @MaxLength(5000, { message: 'Ghi chú tối đa 5000 ký tự' })
  note: string;
}
