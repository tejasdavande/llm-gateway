import { Module } from '@nestjs/common';
import { ModelPriceRepository } from './model-price.repository';
import { PricingController } from './pricing.controller';
import { PricingService } from './pricing.service';

@Module({
  controllers: [PricingController],
  providers: [PricingService, ModelPriceRepository],
  exports: [PricingService],
})
export class PricingModule {}
