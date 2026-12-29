import { Injectable } from '@nestjs/common';
import { ModelPrice, Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class ModelPriceRepository {
  constructor(private readonly prisma: PrismaService) {}

  async upsert({ model, ...prices }: Prisma.ModelPriceCreateInput): Promise<ModelPrice> {
    return await this.prisma.modelPrice.upsert({
      where: { model },
      create: { model, ...prices },
      update: prices,
    });
  }

  async findAll(): Promise<ModelPrice[]> {
    return await this.prisma.modelPrice.findMany({ orderBy: { model: 'asc' } });
  }

  async find(model: string): Promise<ModelPrice | null> {
    return await this.prisma.modelPrice.findUnique({ where: { model } });
  }

  async delete(model: string): Promise<boolean> {
    const { count } = await this.prisma.modelPrice.deleteMany({ where: { model } });
    return count > 0;
  }
}
