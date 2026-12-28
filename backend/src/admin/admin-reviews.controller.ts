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
  @ApiProperty({ description: 'On the website' }) @IsBoolean() isShown!: boolean;
}
class AdminReviewResponse extends SaveReviewDto {
  @ApiProperty() id!: string;
  @ApiProperty({ type: String, nullable: true, description: 'The booking or order it is about, if the customer wrote it on the website' }) orderNumber!: string | null;
}

/** What customers wrote on the website, and what they told the owner. The words of the first kind are theirs: the owner can only hide or delete them. */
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
    const rows = await this.prisma.review.findMany({ orderBy: { createdAt: 'desc' }, include: { booking: { select: { bookingNumber: true } }, order: { select: { orderNumber: true } } } });
    return rows.map(({ id, authorName, rating, body, isFeatured, booking, order }) => ({ id, authorName, rating, body, isShown: isFeatured, orderNumber: booking?.bookingNumber ?? order?.orderNumber ?? null }));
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
    return this.change(user, 'review.changed', async (tx) => {
      const before = await tx.review.findUniqueOrThrow({ where: { id } });
      return { id, before, after: await tx.review.update({ where: { id }, data: before.isOwnerProvided ? toData(dto) : { isFeatured: dto.isShown } }) };
    });
  }

  @Delete(':id')
  @ApiOkResponse({ type: [AdminReviewResponse] })
  remove(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<AdminReviewResponse[]> {
    return this.change(user, 'review.removed', async (tx) => ({ id, before: await tx.review.delete({ where: { id } }) }));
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
