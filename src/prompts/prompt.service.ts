import { Injectable, NotFoundException } from '@nestjs/common';
import { Prompt, PromptVersion } from '../generated/prisma/client';
import { PromptRepository } from './prompt.repository';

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
}
