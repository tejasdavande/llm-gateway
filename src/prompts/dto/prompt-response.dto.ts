import { Prompt, PromptVersion } from '../../generated/prisma/client';
import { templateVariables } from '../prompt-template';

export class PromptVersionResponseDto {
  version: number;
  template: string;
  variables: string[];
  createdAt: Date;

  static fromEntity({ version, template, createdAt }: PromptVersion): PromptVersionResponseDto {
    return { version, template, variables: templateVariables(template), createdAt };
  }
}

export class PromptResponseDto {
  name: string;
  activeVersion: number;
  latestVersion: number;
  createdAt: Date;

  static fromEntity({ name, activeVersion, latestVersion, createdAt }: Prompt): PromptResponseDto {
    return { name, activeVersion, latestVersion, createdAt };
  }
}

export class PromptDetailResponseDto extends PromptResponseDto {
  versions: PromptVersionResponseDto[];
}
