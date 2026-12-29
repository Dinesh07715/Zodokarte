import { Body, ConflictException, Controller, Delete, Get, HttpCode, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsNotEmpty, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { CurrentUser, Roles, StaffOnly, type AuthUser } from '../auth/access.js';
import { NEXT_CALLBACK_STATUSES } from '../callbacks/callback-rules.js';
import { AdminCallbackSummary } from '../callbacks/callbacks.dto.js';
import { toCallback } from '../callbacks/callbacks.service.js';
import { Paginated } from '../common/response.js';
import { OptionalText, Text } from '../common/validators.js';
import { CallbackStatus, type CallbackRequest } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditService } from './audit.service.js';

class ListCallbacksQuery {
  @ApiPropertyOptional({ enum: CallbackStatus }) @IsOptional() @IsEnum(CallbackStatus) status?: CallbackStatus;
  @ApiPropertyOptional({ description: 'Name or phone' }) @OptionalText() @IsOptional() @IsString() @MaxLength(100) search?: string;
  @ApiPropertyOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100_000) page = 1;
}
class UpdateCallbackDto {
  @ApiProperty({ enum: CallbackStatus }) @IsEnum(CallbackStatus) status!: CallbackStatus;
}
class CallbackNoteDto {
  @ApiProperty() @Text() @IsNotEmpty() @MaxLength(2000) body!: string;
}
class CallbackListResponse extends Paginated {
  @ApiProperty({ type: [AdminCallbackSummary] }) callbacks!: AdminCallbackSummary[];
}
class CallbackNoteResponse {
  @ApiProperty() body!: string;
  @ApiProperty({ type: String, nullable: true }) author!: string | null;
  @ApiProperty() at!: string;
}
class AdminCallbackResponse extends AdminCallbackSummary {
  @ApiProperty({ enum: CallbackStatus, isArray: true }) nextStatuses!: CallbackStatus[];
  @ApiProperty({ type: [CallbackNoteResponse] }) notes!: CallbackNoteResponse[];
}

const PAGE_SIZE = 25;
const toSummary = (row: CallbackRequest): AdminCallbackSummary => ({ ...toCallback(row), id: row.id, status: row.status, requestedAt: row.createdAt.toISOString(), message: row.message });

@StaffOnly()
@ApiTags('admin')
@Controller('admin/callbacks')
export class AdminCallbacksController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Callback requests, the next one due first' })
  @ApiOkResponse({ type: CallbackListResponse })
  async list(@Query() { status, search, page }: ListCallbacksQuery): Promise<CallbackListResponse> {
    const where = { status, ...(search && { OR: [{ name: { contains: search, mode: 'insensitive' as const } }, { phone: { contains: search.replace(/\s/g, '') } }] }) };
    const [rows, total] = await Promise.all([
      this.prisma.callbackRequest.findMany({ where, orderBy: { preferredAt: 'asc' }, skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE }),
      this.prisma.callbackRequest.count({ where }),
    ]);
    return { page, pageSize: PAGE_SIZE, total, callbacks: rows.map(toSummary) };
  }

  @Get(':id')
  @ApiOkResponse({ type: AdminCallbackResponse })
  async get(@Param('id', ParseUUIDPipe) id: string): Promise<AdminCallbackResponse> {
    const row = await this.prisma.callbackRequest.findUnique({ where: { id }, include: { notes: { orderBy: { createdAt: 'asc' }, include: { author: true } } } });
    if (!row) throw new NotFoundException({ code: 'CALLBACK_NOT_FOUND', message: 'We could not find this callback request.' });
    return {
      ...toSummary(row),
      nextStatuses: NEXT_CALLBACK_STATUSES[row.status],
      notes: row.notes.map((note) => ({ body: note.body, author: note.author?.email ?? null, at: note.createdAt.toISOString() })),
    };
  }

  @Patch(':id')
  @ApiOkResponse({ type: AdminCallbackResponse })
  async update(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() { status }: UpdateCallbackDto): Promise<AdminCallbackResponse> {
    const before = await this.get(id);
    if (!before.nextStatuses.includes(status)) throw new ConflictException({ code: 'STATUS_NOT_ALLOWED', message: `A request that is ${before.status} cannot become ${status}.` });
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.callbackRequest.updateMany({ where: { id, status: before.status }, data: { status } });
      if (count === 0) throw new ConflictException({ code: 'STATUS_CHANGED', message: 'Someone else has just updated this request. Please reload it.' });
      await this.audit.record(tx, user, { action: 'callback.status_changed', entityType: 'callback', entityId: id, before: { status: before.status }, after: { status } });
    });
    return this.get(id);
  }

  @Roles('ADMIN', 'SUPER_ADMIN')
  @Delete(':id')
  @HttpCode(204)
  async remove(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    const { status, preferredAt } = await this.get(id);
    await this.prisma.$transaction(async (tx) => {
      await tx.callbackRequest.delete({ where: { id } });
      await this.audit.record(tx, user, { action: 'callback.deleted', entityType: 'callback', entityId: id, before: { status, preferredAt } });
    });
  }

  @Post(':id/notes')
  @HttpCode(200)
  @ApiOkResponse({ type: AdminCallbackResponse })
  async addNote(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() { body }: CallbackNoteDto): Promise<AdminCallbackResponse> {
    await this.get(id);
    await this.prisma.callbackNote.create({ data: { callbackId: id, authorId: user.id, body } });
    return this.get(id);
  }
}
