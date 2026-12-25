import { BadRequestException, Body, ConflictException, Controller, Delete, Get, HttpCode, NotFoundException, Param, ParseEnumPipe, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsBoolean, IsEnum, IsInt, IsNotEmpty, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';
import { CurrentUser, Roles, StaffOnly, type AuthUser } from '../auth/access.js';
import { Paginated } from '../common/response.js';
import { OptionalText, Text } from '../common/validators.js';
import { NotificationChannel, NotificationStatus, type Prisma } from '../generated/prisma/client.js';
import { Channels, LOGGED, type ChannelMode, type Message } from '../notifications/channels.js';
import { definitionOf, eventNames, isActiveByDefault, variablesIn, type NotificationEvent } from '../notifications/events.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditService } from './audit.service.js';

const MODES = ['LIVE', 'LOG', 'OFF'] as const satisfies ChannelMode[];

class ListNotificationsQuery {
  @ApiPropertyOptional({ enum: NotificationStatus }) @IsOptional() @IsEnum(NotificationStatus) status?: NotificationStatus;
  @ApiPropertyOptional({ description: 'Booking or order number, phone or email' }) @OptionalText() @IsOptional() @IsString() @MaxLength(100) search?: string;
  @ApiPropertyOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100_000) page = 1;
}
class NotificationResponse {
  @ApiProperty() id!: string;
  @ApiProperty({ description: 'What it was about, in words' }) title!: string;
  @ApiProperty({ enum: NotificationChannel }) channel!: NotificationChannel;
  @ApiProperty() recipient!: string;
  @ApiProperty({ type: String, nullable: true }) reference!: string | null;
  @ApiProperty({ enum: NotificationStatus, description: 'SENT: the provider accepted it. DELIVERED: the provider confirmed that it arrived.' }) status!: NotificationStatus;
  @ApiProperty({ description: 'Only written to the development log; nobody received it' }) isLogged!: boolean;
  @ApiProperty() attempts!: number;
  @ApiProperty({ type: String, nullable: true }) error!: string | null;
  @ApiProperty() text!: string;
  @ApiProperty() at!: string;
}
class NotificationListResponse extends Paginated {
  @ApiProperty({ type: [NotificationResponse] }) notifications!: NotificationResponse[];
}
class SaveTemplateDto {
  @ApiPropertyOptional({ description: 'Email only' }) @OptionalText() @IsOptional() @IsString() @MaxLength(200) subject?: string;
  @ApiProperty({ example: 'Hello {{name}}' }) @Text() @IsNotEmpty() @MaxLength(1000) body!: string;
  @ApiPropertyOptional({ description: 'WhatsApp: the approved template’s name. SMS: the flow id.' }) @OptionalText() @IsOptional() @Matches(/^[\w-]{1,512}$/, { message: 'Letters, digits, - and _ only.' }) providerTemplateId?: string;
  @ApiProperty() @IsBoolean() isActive!: boolean;
}
class TemplateResponse {
  @ApiProperty({ enum: NotificationChannel }) channel!: NotificationChannel;
  @ApiProperty() subject!: string;
  @ApiProperty() body!: string;
  @ApiProperty({ type: String, nullable: true }) providerTemplateId!: string | null;
  @ApiProperty() isActive!: boolean;
  @ApiProperty({ description: 'The owner has changed it' }) isChanged!: boolean;
}
class EventResponse {
  @ApiProperty() event!: string;
  @ApiProperty() title!: string;
  @ApiProperty({ type: [String] }) variables!: readonly string[];
  @ApiProperty({ type: [TemplateResponse] }) templates!: TemplateResponse[];
}
class ChannelResponse {
  @ApiProperty({ enum: NotificationChannel }) channel!: NotificationChannel;
  @ApiProperty({ enum: MODES, description: 'LOG: development only, nothing leaves the server. OFF: no provider connected.' }) mode!: ChannelMode;
}
class TemplatesResponse {
  @ApiProperty({ type: [ChannelResponse] }) channels!: ChannelResponse[];
  @ApiProperty({ type: [EventResponse] }) events!: EventResponse[];
}

const PAGE_SIZE = 25;
const CHANNELS = Object.values(NotificationChannel);
const include = { booking: { select: { bookingNumber: true } }, order: { select: { orderNumber: true } } } satisfies Prisma.NotificationInclude;
const isEvent = (event: string): event is NotificationEvent => (eventNames as string[]).includes(event);

function toResponse(n: Prisma.NotificationGetPayload<{ include: typeof include }>): NotificationResponse {
  return {
    id: n.id,
    title: isEvent(n.event) ? definitionOf(n.event).title : n.event,
    channel: n.channel,
    recipient: n.recipient,
    reference: n.booking?.bookingNumber ?? n.order?.orderNumber ?? null,
    status: n.status,
    isLogged: n.providerMessageId?.startsWith(LOGGED) ?? false,
    attempts: n.attempts,
    error: n.error,
    text: (n.payload as unknown as Message).text,
    at: (n.deliveredAt ?? n.sentAt ?? n.createdAt).toISOString(),
  };
}

@StaffOnly()
@ApiTags('admin')
@Controller('admin/notifications')
export class AdminNotificationsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly channels: Channels,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Messages to customers and staff, newest first, with what became of them' })
  @ApiOkResponse({ type: NotificationListResponse })
  async list(@Query() { status, search, page }: ListNotificationsQuery): Promise<NotificationListResponse> {
    const contains = { contains: search?.replace(/\s/g, ''), mode: 'insensitive' as const };
    const where: Prisma.NotificationWhereInput = {
      status,
      ...(search && { OR: [{ recipient: contains }, { booking: { bookingNumber: contains } }, { order: { orderNumber: contains } }] }),
    };
    const [rows, total] = await Promise.all([
      this.prisma.notification.findMany({ where, include, orderBy: { createdAt: 'desc' }, skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE }),
      this.prisma.notification.count({ where }),
    ]);
    return { page, pageSize: PAGE_SIZE, total, notifications: rows.map(toResponse) };
  }

  @Post(':id/retry')
  @HttpCode(200)
  @ApiOperation({ summary: 'Try a failed message again' })
  @ApiOkResponse({ type: NotificationResponse })
  async retry(@Param('id', ParseUUIDPipe) id: string): Promise<NotificationResponse> {
    const { count } = await this.prisma.notification.updateMany({ where: { id, status: 'FAILED' }, data: { status: 'QUEUED', attempts: 0, nextAttemptAt: new Date(), error: null, providerMessageId: null } });
    if (count === 0) throw new ConflictException({ code: 'NOT_FAILED', message: 'Only failed messages can be sent again.' });
    return toResponse(await this.prisma.notification.findUniqueOrThrow({ where: { id }, include }));
  }

  @Roles('ADMIN', 'SUPER_ADMIN')
  @Get('templates')
  @ApiOperation({ summary: 'The wording of every message, and which channels are connected' })
  @ApiOkResponse({ type: TemplatesResponse })
  async templates(): Promise<TemplatesResponse> {
    const stored = new Map((await this.prisma.notificationTemplate.findMany()).map((t) => [`${t.event} ${t.channel}`, t]));
    return {
      channels: CHANNELS.map((channel) => ({ channel, mode: this.channels.mode(channel) })),
      events: eventNames.map((event) => {
        const { title, variables, subject, body } = definitionOf(event);
        return {
          event,
          title,
          variables,
          templates: CHANNELS.map((channel) => {
            const own = stored.get(`${event} ${channel}`);
            return {
              channel,
              subject: own?.subject ?? subject,
              body: own?.body ?? body,
              providerTemplateId: own?.providerTemplateId ?? null,
              isActive: own?.isActive ?? isActiveByDefault(channel),
              isChanged: !!own,
            };
          }),
        };
      }),
    };
  }

  @Roles('ADMIN', 'SUPER_ADMIN')
  @Put('templates/:event/:channel')
  @ApiOkResponse({ type: TemplatesResponse })
  async save(@CurrentUser() user: AuthUser, @Param('event') event: string, @Param('channel', new ParseEnumPipe(NotificationChannel)) channel: NotificationChannel, @Body() dto: SaveTemplateDto): Promise<TemplatesResponse> {
    if (!isEvent(event)) throw new NotFoundException();
    const { variables } = definitionOf(event);
    const unknown = variablesIn(`${dto.subject ?? ''} ${dto.body}`).filter((name) => !variables.includes(name));
    if (unknown.length > 0) {
      throw new BadRequestException({ code: 'UNKNOWN_VARIABLE', message: `This message cannot use ${unknown.map((name) => `{{${name}}}`).join(', ')}.` });
    }
    const data = { subject: channel === 'EMAIL' ? (dto.subject ?? null) : null, body: dto.body, providerTemplateId: channel === 'EMAIL' ? null : (dto.providerTemplateId ?? null), isActive: dto.isActive };
    await this.prisma.$transaction(async (tx) => {
      const where = { event_channel: { event, channel } };
      const before = await tx.notificationTemplate.findUnique({ where });
      await tx.notificationTemplate.upsert({ where, create: { event, channel, ...data }, update: data });
      await this.audit.record(tx, user, { action: 'template.changed', entityType: 'notification_template', entityId: `${event} ${channel}`, before, after: data });
    });
    return this.templates();
  }

  @Roles('ADMIN', 'SUPER_ADMIN')
  @Delete('templates/:event/:channel')
  @ApiOperation({ summary: 'Back to the standard wording' })
  @ApiOkResponse({ type: TemplatesResponse })
  async restore(@CurrentUser() user: AuthUser, @Param('event') event: string, @Param('channel', new ParseEnumPipe(NotificationChannel)) channel: NotificationChannel): Promise<TemplatesResponse> {
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.notificationTemplate.deleteMany({ where: { event, channel } });
      if (count) await this.audit.record(tx, user, { action: 'template.restored', entityType: 'notification_template', entityId: `${event} ${channel}` });
    });
    return this.templates();
  }
}
