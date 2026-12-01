import { IsEmail, IsIn, IsString, MinLength } from 'class-validator';
import { ROLES, type Role } from '../roles';

export class CreateUserDto {
  @IsEmail()
  email: string;

  @IsString()
  @MinLength(1)
  name: string;

  @IsString()
  @MinLength(8)
  password: string;

  @IsIn(ROLES)
  role: Role;
}
