import { IsIn, IsISO8601, IsOptional, IsString } from 'class-validator';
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
  @IsString()
  lostReason?: string;
}
