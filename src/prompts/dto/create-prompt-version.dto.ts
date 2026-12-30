import { IsString, Matches, MaxLength } from 'class-validator';

export class CreatePromptVersionDto {
  @IsString()
  @MaxLength(50_000)
  @Matches(/\S/, { message: 'template must not be blank' })
  template: string;
}
