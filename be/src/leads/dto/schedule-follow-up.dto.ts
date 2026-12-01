import { IsISO8601, IsOptional, ValidateIf } from 'class-validator';

export class ScheduleFollowUpDto {
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsISO8601()
  nextFollowUpAt?: string | null;
}
