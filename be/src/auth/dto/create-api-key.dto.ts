import { ArrayNotEmpty, IsArray, IsIn, IsString, MinLength } from 'class-validator';
import { ROLES, SCOPES, type Role, type Scope } from '../roles';

export class CreateApiKeyDto {
  @IsString()
  @MinLength(2)
  name: string;

  @IsIn(ROLES)
  role: Role;

  @IsArray()
  @ArrayNotEmpty()
  @IsIn(SCOPES, { each: true })
  scopes: Scope[];
}
