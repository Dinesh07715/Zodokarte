import { Injectable, Logger } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SETTINGS, type SettingKey, type SettingValue } from './settings.registry.js';

export type AllSettings = { [K in SettingKey]: SettingValue<K> };

const allKeys = Object.keys(SETTINGS) as SettingKey[];
const publicKeys = allKeys.filter((key) => SETTINGS[key].isPublic);

@Injectable()
export class SettingsService {
  private readonly logger = new Logger(SettingsService.name);

  constructor(private readonly prisma: PrismaService) {}

  async get<K extends SettingKey>(key: K): Promise<SettingValue<K>> {
    const row = await this.prisma.businessSetting.findUnique({ where: { key } });
    return this.resolve(key, row?.value);
  }

  /** Every setting in one query, for code that needs several. Inside a transaction pass it, so that it does not wait for a second connection. */
  async getAll(db: Prisma.TransactionClient = this.prisma): Promise<AllSettings> {
    // The table also keeps what is not a setting: see customer-photos.service.ts.
    const rows = await db.businessSetting.findMany({ where: { key: { in: allKeys } } });
    const stored = new Map(rows.map((row) => [row.key, row.value]));
    return Object.fromEntries(allKeys.map((key) => [key, this.resolve(key, stored.get(key))])) as AllSettings;
  }

  async getPublic(): Promise<Record<string, unknown>> {
    const rows = await this.prisma.businessSetting.findMany({ where: { key: { in: publicKeys } } });
    const stored = new Map(rows.map((row) => [row.key, row.value]));
    return Object.fromEntries(publicKeys.map((key) => [key, this.resolve(key, stored.get(key))]));
  }

  /** `undefined` means "never changed". A stored value that no longer fits its schema falls back, loudly. */
  private resolve<K extends SettingKey>(key: K, stored: unknown): SettingValue<K> {
    const { schema, default: fallback } = SETTINGS[key];
    if (stored === undefined) return fallback as SettingValue<K>;
    const parsed = schema.safeParse(stored);
    if (parsed.success) return parsed.data as SettingValue<K>;
    this.logger.error(`Stored value of setting "${key}" is invalid; using the default`);
    return fallback as SettingValue<K>;
  }
}
