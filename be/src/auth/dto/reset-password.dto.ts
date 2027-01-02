import { IsBoolean, IsOptional, IsString, MinLength } from 'class-validator';

export class ResetPasswordDto {
  @IsString()
  @MinLength(1)
  newPassword: string;

  @IsOptional()
  @IsBoolean()
  mustChangePassword?: boolean;

  @IsString()
  @MinLength(1)
  currentPassword: string;
}
