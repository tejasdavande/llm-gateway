import { Body, Controller, Delete, Get, HttpCode, Put, Query, UseGuards } from '@nestjs/common';
import { AdminGuard } from '../api-keys/admin.guard';
import { ModelPriceQueryDto } from './dto/model-price-query.dto';
import { ModelPriceResponseDto } from './dto/model-price-response.dto';
import { SetModelPriceDto } from './dto/set-model-price.dto';
import { PricingService } from './pricing.service';

@Controller('admin/model-prices')
@UseGuards(AdminGuard)
export class PricingController {
  constructor(private readonly pricing: PricingService) {}

  @Put()
  async set(@Body() dto: SetModelPriceDto): Promise<ModelPriceResponseDto> {
    return ModelPriceResponseDto.fromEntity(await this.pricing.set(dto));
  }

  @Get()
  async list(): Promise<ModelPriceResponseDto[]> {
    const prices = await this.pricing.list();
    return prices.map((price) => ModelPriceResponseDto.fromEntity(price));
  }

  @Delete()
  @HttpCode(204)
  async remove(@Query() { model }: ModelPriceQueryDto): Promise<void> {
    await this.pricing.remove(model);
  }
}
