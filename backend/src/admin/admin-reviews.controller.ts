import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import { ApiCreatedResponse, ApiOkResponse, ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import { IsBoolean, IsInt, IsNotEmpty, Max, MaxLength, Min, ValidateIf } from 'class-validator';
import { CurrentUser, Roles, type AuthUser } from '../auth/access.js';
import { Text } from '../common/validators.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditService } from './audit.service.js';

class SaveReviewDto {
  @ApiProperty() @Text() @IsNotEmpty() @MaxLength(100) authorName!: string;
  @ApiProperty({ type: Number, nullable: true, description: 'Out of 5. null: the customer gave none' }) @ValidateIf((o: SaveReviewDto) => o.rating !== null) @IsInt() @Min(1) @Max(5) rating!: number | null;
  @ApiProperty() @Text() @IsNotEmpty() @MaxLength(1000) body!: string;
  @ApiProperty({ description: 'On the homepage, which shows the newest six' }) @IsBoolean() isShown!: boolean;
}
class AdminReviewResponse extends SaveReviewDto {
  @ApiProperty() id!: string;
}

/** What customers told the owner, passed on by the owner. */
@Roles('ADMIN', 'SUPER_ADMIN')
@ApiTags('admin')
@Controller('admin/reviews')
export class AdminReviewsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @ApiOkResponse({ type: [AdminReviewResponse] })
  async list(): Promise<AdminReviewResponse[]> {
    const rows = await this.prisma.review.findMany({ where: { isOwnerProvided: true }, orderBy: { createdAt: 'desc' } });
    return rows.map(({ id, authorName, rating, body, isFeatured }) => ({ id, authorName, rating, body, isShown: isFeatured }));
  }

  @Post()
  @ApiOperation({ summary: 'Every change answers with the whole list' })
  @ApiCreatedResponse({ type: [AdminReviewResponse] })
  add(@CurrentUser() user: AuthUser, @Body() dto: SaveReviewDto): Promise<AdminReviewResponse[]> {
    return this.change(user, 'review.added', async (tx) => {
      const after = await tx.review.create({ data: { ...toData(dto), isOwnerProvided: true, status: 'APPROVED' } });
      return { id: after.id, after };
    });
  }

  @Put(':id')
  @ApiOkResponse({ type: [AdminReviewResponse] })
  save(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SaveReviewDto): Promise<AdminReviewResponse[]> {
    const where = { id, isOwnerProvided: true };
    return this.change(user, 'review.changed', async (tx) => ({ id, before: await tx.review.findUniqueOrThrow({ where }), after: await tx.review.update({ where, data: toData(dto) }) }));
  }

  @Delete(':id')
  @ApiOkResponse({ type: [AdminReviewResponse] })
  remove(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<AdminReviewResponse[]> {
    return this.change(user, 'review.removed', async (tx) => ({ id, before: await tx.review.delete({ where: { id, isOwnerProvided: true } }) }));
  }

  private async change(user: AuthUser, action: string, apply: (tx: Prisma.TransactionClient) => Promise<{ id: string; before?: object; after?: object }>): Promise<AdminReviewResponse[]> {
    await this.prisma.$transaction(async (tx) => {
      const { id: entityId, ...states } = await apply(tx);
      await this.audit.record(tx, user, { action, entityType: 'review', entityId, ...states });
    });
    return this.list();
  }
}

const toData = ({ isShown, ...rest }: SaveReviewDto) => ({ ...rest, isFeatured: isShown });
