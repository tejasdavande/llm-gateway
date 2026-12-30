import { Matches } from 'class-validator';
import { PROMPT_NAME_PATTERN } from '../prompt-name';

export class PromptNameParamDto {
  @Matches(PROMPT_NAME_PATTERN)
  name: string;
}
