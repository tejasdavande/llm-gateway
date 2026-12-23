import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { AdminGuard } from './admin.guard';
import { ApiKeyService } from './api-key.service';
import { ApiKeyResponseDto, CreatedApiKeyResponseDto } from './dto/api-key-response.dto';
import { CreateApiKeyDto } from './dto/create-api-key.dto';

@Controller('admin/api-keys')
@UseGuards(AdminGuard)
export class ApiKeyController {
  constructor(private readonly apiKeyService: ApiKeyService) {}

  @Post()
  async create(@Body() dto: CreateApiKeyDto): Promise<CreatedApiKeyResponseDto> {
    const { apiKey, token } = await this.apiKeyService.create(dto.name);
    return { ...ApiKeyResponseDto.fromEntity(apiKey), key: token };
  }

  @Get()
  async list(): Promise<ApiKeyResponseDto[]> {
    const apiKeys = await this.apiKeyService.list();
    return apiKeys.map((apiKey) => ApiKeyResponseDto.fromEntity(apiKey));
  }

  @Delete(':id')
  @HttpCode(204)
  async revoke(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.apiKeyService.revoke(id);
  }
}
