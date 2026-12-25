import { Body, Controller, Delete, Get, HttpCode, Param, Put, Query, UnprocessableEntityException } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayUnique, IsArray, IsBoolean, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { CurrentUser, StaffOnly, type AuthUser } from '../auth/access.js';
import { addDays, businessDay } from '../common/business-time.js';
import { IsDay, OptionalText } from '../common/validators.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { AuditService } from './audit.service.js';

class ListDailyMenusQuery {
  @ApiPropertyOptional({ description: 'Default: today' }) @IsOptional() @IsDay() from?: string;
  @ApiPropertyOptional() @Type(() => Number) @IsInt() @Min(1) @Max(31) days = 14;
}
class DayParam {
  @ApiProperty() @IsDay() date!: string;
}
class DailyItemDto {
  @ApiProperty() @IsUUID() dishId!: string;
  @ApiProperty({ description: 'false once the kitchen has run out' }) @IsBoolean() isAvailable!: boolean;
}
class SaveDailyMenuDto {
  @ApiProperty({ description: 'false: a draft that only staff see' }) @IsBoolean() isPublished!: boolean;
  @ApiPropertyOptional() @OptionalText() @IsOptional() @IsString() @MaxLength(300) note?: string;
  @ApiProperty({ type: [DailyItemDto] }) @IsArray() @ArrayMaxSize(60) @ArrayUnique((item: DailyItemDto) => item.dishId) @ValidateNested({ each: true }) @Type(() => DailyItemDto) items!: DailyItemDto[];
}
class DailyItemResponse extends DailyItemDto {
  @ApiProperty() name!: string;
  @ApiProperty() course!: string;
}
class AdminDailyMenuResponse {
  @ApiProperty() date!: string;
  @ApiProperty() isPublished!: boolean;
  @ApiPropertyOptional() note?: string;
  @ApiProperty({ type: [DailyItemResponse] }) items!: DailyItemResponse[];
}
class DailyMenusResponse {
  @ApiProperty({ description: 'In the business time zone' }) today!: string;
  @ApiProperty({ type: [AdminDailyMenuResponse], description: 'Only days that have a menu' }) menus!: AdminDailyMenuResponse[];
}

const include = { items: { orderBy: { sortOrder: 'asc' }, include: { dish: { include: { category: true } } } } } satisfies Prisma.DailyMenuInclude;
const toDailyMenu = (row: Prisma.DailyMenuGetPayload<{ include: typeof include }>): AdminDailyMenuResponse => ({
  date: row.date.toISOString().slice(0, 10),
  isPublished: row.status === 'PUBLISHED',
  note: row.note ?? undefined,
  items: row.items.map((i) => ({ dishId: i.dishId, isAvailable: i.isAvailable, name: i.dish.name, course: i.dish.category.name })),
});

/** What the kitchen cooks each day. All staff may change it: they are the ones who know when a pot is empty. */
@StaffOnly()
@ApiTags('admin')
@Controller('admin/daily-menus')
export class AdminDailyMenusController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @ApiOkResponse({ type: DailyMenusResponse })
  async list(@Query() { from, days }: ListDailyMenusQuery): Promise<DailyMenusResponse> {
    const today = await this.today();
    const start = from ?? today;
    const rows = await this.prisma.dailyMenu.findMany({ where: { date: { gte: new Date(start), lt: new Date(addDays(start, days)) } }, orderBy: { date: 'asc' }, include });
    return { today, menus: rows.map(toDailyMenu) };
  }

  @Put(':date')
  @ApiOperation({ summary: 'Write the menu of one day. A future day appears on the site when it comes.' })
  @ApiOkResponse({ type: AdminDailyMenuResponse })
  async save(@CurrentUser() user: AuthUser, @Param() { date }: DayParam, @Body() { isPublished, note, items }: SaveDailyMenuDto): Promise<AdminDailyMenuResponse> {
    if (date < (await this.today())) throw new UnprocessableEntityException({ code: 'DAY_PAST', message: 'This day is over, so its menu can no longer change.' });
    if (isPublished && items.length === 0) throw new UnprocessableEntityException({ code: 'MENU_EMPTY', message: 'Add at least one dish before publishing.' });
    return this.prisma.$transaction(async (tx) => {
      const found = await tx.dish.count({ where: { id: { in: items.map((i) => i.dishId) }, isActive: true, deletedAt: null } });
      if (found !== items.length) throw new UnprocessableEntityException({ code: 'DISH_HIDDEN', message: 'One of these dishes is hidden or no longer exists. Please take it out.' });
      const where = { date: new Date(date) };
      const before = await tx.dailyMenu.findUnique({ where, include });
      const data = { status: isPublished ? ('PUBLISHED' as const) : ('DRAFT' as const), note: note ?? null, publishedAt: isPublished ? (before?.publishedAt ?? new Date()) : null };
      const { id } = await tx.dailyMenu.upsert({ where, create: { ...where, ...data }, update: data });
      await tx.dailyMenuItem.deleteMany({ where: { dailyMenuId: id } });
      await tx.dailyMenuItem.createMany({ data: items.map((item, sortOrder) => ({ ...item, dailyMenuId: id, sortOrder })) });
      const after = toDailyMenu(await tx.dailyMenu.findUniqueOrThrow({ where, include }));
      await this.audit.record(tx, user, { action: 'daily_menu.changed', entityType: 'daily_menu', entityId: date, before: before && toDailyMenu(before), after });
      return after;
    });
  }

  @Delete(':date')
  @HttpCode(204)
  async remove(@CurrentUser() user: AuthUser, @Param() { date }: DayParam): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const before = await tx.dailyMenu.delete({ where: { date: new Date(date) }, include });
      await this.audit.record(tx, user, { action: 'daily_menu.removed', entityType: 'daily_menu', entityId: date, before: toDailyMenu(before) });
    });
  }

  private async today(): Promise<string> {
    return businessDay(await this.settings.get('business.timezone'));
  }
}
