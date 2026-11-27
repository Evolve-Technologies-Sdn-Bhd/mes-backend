import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma.service';

@Injectable()
export class SettingsService {
  constructor(private prisma: PrismaService) {}

  async get(key: string) {
    const row = await this.prisma.appSetting.findUnique({ where: { key } });
    return { key, value: row?.value ?? null };
  }

  async set(key: string, value: string) {
    const row = await this.prisma.appSetting.upsert({
      where: { key },
      create: { key, value },
      update: { value },
    });
    return { key: row.key, value: row.value };
  }
}
