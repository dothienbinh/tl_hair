import { IsString } from 'class-validator';

export class UpdateMessageDraftDto {
  @IsString()
  messageDraft: string;
}
