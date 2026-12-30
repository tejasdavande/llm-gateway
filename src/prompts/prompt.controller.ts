import { Body, Controller, Get, HttpCode, Param, Post, Put, UseGuards } from '@nestjs/common';
import { AdminGuard } from '../api-keys/admin.guard';
import { ActivatePromptVersionDto } from './dto/activate-prompt-version.dto';
import { CreatePromptVersionDto } from './dto/create-prompt-version.dto';
import { PromptNameParamDto } from './dto/prompt-name-param.dto';
import {
  PromptDetailResponseDto,
  PromptResponseDto,
  PromptVersionResponseDto,
} from './dto/prompt-response.dto';
import { PromptService } from './prompt.service';

@Controller('admin/prompts')
@UseGuards(AdminGuard)
export class PromptController {
  constructor(private readonly prompts: PromptService) {}

  @Get()
  async list(): Promise<PromptResponseDto[]> {
    const prompts = await this.prompts.list();
    return prompts.map((prompt) => PromptResponseDto.fromEntity(prompt));
  }

  @Get(':name')
  async get(@Param() { name }: PromptNameParamDto): Promise<PromptDetailResponseDto> {
    const prompt = await this.prompts.get(name);
    return {
      ...PromptResponseDto.fromEntity(prompt),
      versions: prompt.versions.map((version) => PromptVersionResponseDto.fromEntity(version)),
    };
  }

  @Post(':name/versions')
  async addVersion(
    @Param() { name }: PromptNameParamDto,
    @Body() { template }: CreatePromptVersionDto
  ): Promise<PromptVersionResponseDto> {
    return PromptVersionResponseDto.fromEntity(await this.prompts.addVersion(name, template));
  }

  @Put(':name/active-version')
  @HttpCode(204)
  async activate(
    @Param() { name }: PromptNameParamDto,
    @Body() { version }: ActivatePromptVersionDto
  ): Promise<void> {
    await this.prompts.activate(name, version);
  }
}
