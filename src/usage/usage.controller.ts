import { Controller, Get, Param, ParseUUIDPipe, Query, UseGuards } from '@nestjs/common';
import { AdminGuard } from '../api-keys/admin.guard';
import {
  CompletionPageResponseDto,
  CompletionRecordResponseDto,
} from './dto/completion-record-response.dto';
import { ListCompletionsQueryDto } from './dto/list-completions-query.dto';
import { UsageService } from './usage.service';

@Controller('admin/api-keys/:id/completions')
@UseGuards(AdminGuard)
export class UsageController {
  constructor(private readonly usage: UsageService) {}

  @Get()
  async list(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() { limit, before }: ListCompletionsQueryDto
  ): Promise<CompletionPageResponseDto> {
    const { records, nextCursor } = await this.usage.list(id, limit, before);
    return {
      completions: records.map((record) => CompletionRecordResponseDto.fromEntity(record)),
      nextCursor,
    };
  }
}
