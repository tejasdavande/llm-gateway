import { Controller, Get, Param, ParseUUIDPipe, Query, UseGuards } from '@nestjs/common';
import { AdminGuard } from '../api-keys/admin.guard';
import {
  CompletionPageResponseDto,
  CompletionRecordResponseDto,
} from './dto/completion-record-response.dto';
import { ListCompletionsQueryDto } from './dto/list-completions-query.dto';
import { MonthlyCostQueryDto } from './dto/monthly-cost-query.dto';
import { MonthlyCostResponseDto } from './dto/monthly-cost-response.dto';
import { UsageService } from './usage.service';

@Controller('admin/api-keys/:id')
@UseGuards(AdminGuard)
export class UsageController {
  constructor(private readonly usage: UsageService) {}

  @Get('completions')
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

  @Get('costs')
  async monthlyCost(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() { month }: MonthlyCostQueryDto
  ): Promise<MonthlyCostResponseDto> {
    return await this.usage.monthlyCost(id, month);
  }
}
