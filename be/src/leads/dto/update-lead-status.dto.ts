import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { LEAD_STATUSES } from '../../common/constants';

export class UpdateLeadStatusDto {
  @IsIn(LEAD_STATUSES, { message: 'Trạng thái khách hàng không hợp lệ' })
  status: (typeof LEAD_STATUSES)[number];

  @IsOptional()
  @IsString({ message: 'Ghi chú phải là văn bản' })
  @MaxLength(5000, { message: 'Ghi chú tối đa 5000 ký tự' })
  note?: string;

  @IsOptional()
  @IsString({ message: 'Lý do Không thành phải là văn bản' })
  @MaxLength(100, { message: 'Lý do Không thành tối đa 100 ký tự' })
  lostReason?: string;

  @IsOptional()
  @IsString({ message: 'Ghi chú lý do phải là văn bản' })
  @MaxLength(500, { message: 'Ghi chú lý do tối đa 500 ký tự' })
  lostReasonNote?: string;

  @IsOptional()
  @IsIn(['IG không tồn tại', 'Whatsapp không tồn tại', 'Khác'], { message: 'Lý do Bỏ qua không hợp lệ' })
  skipReason?: string;

  @IsOptional()
  @IsString({ message: 'Ghi chú lý do phải là văn bản' })
  @MaxLength(500, { message: 'Ghi chú lý do tối đa 500 ký tự' })
  skipReasonNote?: string;
}
