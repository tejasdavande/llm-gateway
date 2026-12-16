import { IsIn, IsString, MaxLength } from 'class-validator';
import { ChatRole } from '../../providers/llm-provider';

export class ChatMessageDto {
  @IsIn(['system', 'user', 'assistant'])
  role: ChatRole;

  @IsString()
  @MaxLength(200_000)
  content: string;
}
