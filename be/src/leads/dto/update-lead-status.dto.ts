import { IsIn, IsISO8601, IsOptional, IsString, MaxLength } from 'class-validator';
import { LEAD_STATUSES } from '../../common/constants';

export class UpdateLeadStatusDto {
  @IsIn(LEAD_STATUSES)
  status: (typeof LEAD_STATUSES)[number];

  @IsOptional()
  @IsString()
  assignedTo?: string;

  @IsOptional()
  @IsISO8601()
  nextFollowUpAt?: string;

  @IsOptional()
  @IsString()
  note?: string;

  @IsOptional()
  @IsIn(['Không phản hồi', 'Không có nhu cầu', 'Giá không phù hợp', 'Đã có nhà cung cấp', 'Sai đối tượng', 'Khác'])
  lostReason?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  lostReasonNote?: string;
}
