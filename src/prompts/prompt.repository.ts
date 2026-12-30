import { Injectable } from '@nestjs/common';
import { Prompt, PromptVersion } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class PromptRepository {
  constructor(private readonly prisma: PrismaService) {}

  async addVersion(name: string, template: string): Promise<PromptVersion> {
    return await this.prisma.$transaction(async (tx) => {
      // Locks the prompt row, so concurrent calls get consecutive numbers.
      const { latestVersion } = await tx.prompt.upsert({
        where: { name },
        create: { name, activeVersion: 1, latestVersion: 1 },
        update: { latestVersion: { increment: 1 } },
      });

      return await tx.promptVersion.create({
        data: { promptName: name, version: latestVersion, template },
      });
    });
  }

  async activate(name: string, version: number): Promise<boolean> {
    const { count } = await this.prisma.prompt.updateMany({
      where: { name, latestVersion: { gte: version } },
      data: { activeVersion: version },
    });
    return count > 0;
  }

  async findActiveVersion(name: string): Promise<number | null> {
    const prompt = await this.prisma.prompt.findUnique({
      where: { name },
      select: { activeVersion: true },
    });
    return prompt?.activeVersion ?? null;
  }

  async findVersion(promptName: string, version: number): Promise<PromptVersion | null> {
    return await this.prisma.promptVersion.findUnique({
      where: { promptName_version: { promptName, version } },
    });
  }

  async findAll(): Promise<Prompt[]> {
    return await this.prisma.prompt.findMany({ orderBy: { name: 'asc' } });
  }

  async findWithVersions(name: string): Promise<(Prompt & { versions: PromptVersion[] }) | null> {
    return await this.prisma.prompt.findUnique({
      where: { name },
      include: { versions: { orderBy: { version: 'desc' } } },
    });
  }
}
