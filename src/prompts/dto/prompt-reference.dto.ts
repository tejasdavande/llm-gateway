import { IsInt, IsObject, IsOptional, Matches, Max, Min } from 'class-validator';
import { PROMPT_NAME_PATTERN } from '../prompt-name';

export class PromptReferenceDto {
  @Matches(PROMPT_NAME_PATTERN)
  name: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(2_147_483_647)
  version?: number;

  @IsOptional()
  @IsObject()
  variables?: Record<string, unknown>;
}
