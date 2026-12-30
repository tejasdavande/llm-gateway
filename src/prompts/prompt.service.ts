import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prompt, PromptVersion } from '../generated/prisma/client';
import { PromptReferenceDto } from './dto/prompt-reference.dto';
import { fillTemplate, templateVariables } from './prompt-template';
import { PromptRepository } from './prompt.repository';

export interface RenderedPrompt {
  name: string;
  version: number;
  text: string;
}

@Injectable()
export class PromptService {
  constructor(private readonly prompts: PromptRepository) {}

  async addVersion(name: string, template: string): Promise<PromptVersion> {
    return await this.prompts.addVersion(name, template);
  }

  async activate(name: string, version: number): Promise<void> {
    if (!(await this.prompts.activate(name, version))) {
      throw new NotFoundException('prompt version not found');
    }
  }

  async list(): Promise<Prompt[]> {
    return await this.prompts.findAll();
  }

  async get(name: string): Promise<Prompt & { versions: PromptVersion[] }> {
    const prompt = await this.prompts.findWithVersions(name);
    if (!prompt) {
      throw new NotFoundException('prompt not found');
    }

    return prompt;
  }

  async render({ name, version, variables }: PromptReferenceDto): Promise<RenderedPrompt> {
    const wanted = version ?? (await this.prompts.findActiveVersion(name));
    const found = wanted === null ? null : await this.prompts.findVersion(name, wanted);
    if (!found) {
      throw new BadRequestException(
        version ? `prompt "${name}" has no version ${version}` : `unknown prompt "${name}"`
      );
    }

    const values = this.checkVariables(templateVariables(found.template), variables ?? {});
    return { name, version: found.version, text: fillTemplate(found.template, values) };
  }

  private checkVariables(
    expected: string[],
    given: Record<string, unknown>
  ): Record<string, string> {
    const names = Object.keys(given);
    const missing = expected.filter((name) => !names.includes(name));
    if (missing.length > 0) {
      throw new BadRequestException(`missing prompt variables: ${missing.join(', ')}`);
    }

    const unknown = names.filter((name) => !expected.includes(name));
    if (unknown.length > 0) {
      throw new BadRequestException(`unknown prompt variables: ${unknown.join(', ')}`);
    }

    const notText = names.filter((name) => typeof given[name] !== 'string');
    if (notText.length > 0) {
      throw new BadRequestException(`prompt variables must be strings: ${notText.join(', ')}`);
    }

    return given as Record<string, string>;
  }
}
