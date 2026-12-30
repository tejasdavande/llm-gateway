import { IsInt, Max, Min } from 'class-validator';

export class ActivatePromptVersionDto {
  @IsInt()
  @Min(1)
  @Max(2_147_483_647)
  version: number;
}
