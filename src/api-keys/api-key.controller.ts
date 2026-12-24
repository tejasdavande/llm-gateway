import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { AdminGuard } from './admin.guard';
import { ApiKeyService } from './api-key.service';
import { ApiKeyResponseDto, CreatedApiKeyResponseDto } from './dto/api-key-response.dto';
import { ApiKeyUsageResponseDto } from './dto/api-key-usage-response.dto';
import { CreateApiKeyDto } from './dto/create-api-key.dto';
import { UpdateApiKeyDto } from './dto/update-api-key.dto';

@Controller('admin/api-keys')
@UseGuards(AdminGuard)
export class ApiKeyController {
  constructor(private readonly apiKeyService: ApiKeyService) {}

  @Post()
  async create(@Body() dto: CreateApiKeyDto): Promise<CreatedApiKeyResponseDto> {
    const { apiKey, token } = await this.apiKeyService.create(dto);
    return { ...ApiKeyResponseDto.fromEntity(apiKey), key: token };
  }

  @Get()
  async list(): Promise<ApiKeyResponseDto[]> {
    const apiKeys = await this.apiKeyService.list();
    return apiKeys.map((apiKey) => ApiKeyResponseDto.fromEntity(apiKey));
  }

  @Get(':id/usage')
  async usage(@Param('id', ParseUUIDPipe) id: string): Promise<ApiKeyUsageResponseDto> {
    return await this.apiKeyService.usage(id);
  }

  @Patch(':id')
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateApiKeyDto
  ): Promise<ApiKeyResponseDto> {
    return ApiKeyResponseDto.fromEntity(await this.apiKeyService.update(id, dto));
  }

  @Delete(':id')
  @HttpCode(204)
  async revoke(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.apiKeyService.revoke(id);
  }
}
