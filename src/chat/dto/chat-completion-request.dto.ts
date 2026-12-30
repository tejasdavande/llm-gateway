import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { PromptReferenceDto } from '../../prompts/dto/prompt-reference.dto';
import { MODEL_ID_PATTERN } from '../model-id';
import { ChatMessageDto } from './chat-message.dto';

export class ChatCompletionRequestDto {
  @IsString()
  @Matches(MODEL_ID_PATTERN, { message: 'model must look like <provider>/<model>' })
  model: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => ChatMessageDto)
  messages: ChatMessageDto[];

  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => PromptReferenceDto)
  prompt?: PromptReferenceDto;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(3)
  @ArrayUnique()
  @IsString({ each: true })
  @Matches(MODEL_ID_PATTERN, {
    each: true,
    message: 'each fallback must look like <provider>/<model>',
  })
  fallbacks?: string[];

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(128_000)
  maxTokens?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(2)
  temperature?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(86_400)
  cacheSeconds?: number;
}
