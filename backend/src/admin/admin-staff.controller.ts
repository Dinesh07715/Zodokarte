import { Body, ConflictException, Controller, Delete, Get, HttpCode, NotFoundException, Param, ParseUUIDPipe, Patch, Post, UnprocessableEntityException } from '@nestjs/common';
import { ApiCreatedResponse, ApiOkResponse, ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsEnum, IsIn, IsNotEmpty, MaxLength } from 'class-validator';
import { CurrentUser, Roles, type AuthUser } from '../auth/access.js';
import { hashPassword, IsNewPassword } from '../auth/password.js';
import { Text } from '../common/validators.js';
import { UserRole, UserStatus, type Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditService } from './audit.service.js';

const STAFF_ROLES = ['STAFF', 'ADMIN', 'SUPER_ADMIN'] as const satisfies UserRole[];

class ChangeStaffDto {
  @ApiProperty({ enum: STAFF_ROLES }) @IsIn(STAFF_ROLES) role!: UserRole;
  @ApiProperty({ enum: UserStatus }) @IsEnum(UserStatus) status!: UserStatus;
}
class SetPasswordDto {
  @ApiProperty() @IsNewPassword() password!: string;
}
class AddStaffDto extends SetPasswordDto {
  @ApiProperty() @Text() @IsNotEmpty() @MaxLength(100) name!: string;
  @ApiProperty() @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toLowerCase() : value)) @IsEmail() @MaxLength(254) email!: string;
  @ApiProperty({ enum: STAFF_ROLES }) @IsIn(STAFF_ROLES) role!: UserRole;
}
class StaffResponse extends ChangeStaffDto {
  @ApiProperty() id!: string;
  @ApiProperty({ type: String, nullable: true }) name!: string | null;
  @ApiProperty({ type: String, nullable: true }) email!: string | null;
  @ApiProperty({ type: String, nullable: true }) lastSignIn!: string | null;
}

/** Who may use these pages. Every change signs the person out everywhere. Answers never contain a password. */
@Roles('SUPER_ADMIN')
@ApiTags('admin')
@Controller('admin/staff')
export class AdminStaffController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @ApiOkResponse({ type: [StaffResponse] })
  async list(): Promise<StaffResponse[]> {
    const rows = await this.prisma.user.findMany({ where: { role: { not: 'CUSTOMER' }, deletedAt: null }, orderBy: { createdAt: 'asc' }, include: { profile: true } });
    return rows.map(({ id, role, status, email, profile, lastLoginAt }) => ({ id, role, status, email, name: profile?.fullName ?? null, lastSignIn: lastLoginAt?.toISOString() ?? null }));
  }

  @Post()
  @ApiCreatedResponse({ type: [StaffResponse] })
  async add(@CurrentUser() actor: AuthUser, @Body() { name, email, role, password }: AddStaffDto): Promise<StaffResponse[]> {
    const known = await this.prisma.user.findUnique({ where: { email } });
    if (known && !known.deletedAt) throw new ConflictException({ code: 'EMAIL_TAKEN', message: 'There is already an account with this email.' });
    const passwordHash = await hashPassword(password);
    await this.prisma.$transaction(async (tx) => {
      const fresh = { role, passwordHash, status: 'ACTIVE' as const, deletedAt: null, failedLoginAttempts: 0, lockedUntil: null };
      // Somebody who was deleted and comes back keeps the notes they wrote.
      const { id } = known
        ? await tx.user.update({ where: { id: known.id }, data: { ...fresh, profile: { upsert: { create: { fullName: name }, update: { fullName: name } } } } })
        : await tx.user.create({ data: { ...fresh, email, profile: { create: { fullName: name } } } });
      await this.audit.record(tx, actor, { action: 'staff.added', entityType: 'user', entityId: id, after: { email, role } });
    });
    return this.list();
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Change what someone may do, or shut them out' })
  @ApiOkResponse({ type: [StaffResponse] })
  async change(@CurrentUser() actor: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() { role, status }: ChangeStaffDto): Promise<StaffResponse[]> {
    await this.update(actor, id, 'staff.changed', { role, status }, { role, status });
    return this.list();
  }

  @Post(':id/password')
  @HttpCode(204)
  @ApiOperation({ summary: 'Give someone a new password when they have lost theirs' })
  async setPassword(@CurrentUser() actor: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() { password }: SetPasswordDto): Promise<void> {
    await this.update(actor, id, 'staff.password_reset', { passwordHash: await hashPassword(password), failedLoginAttempts: 0, lockedUntil: null }, undefined);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete an account. What they did stays on record.' })
  @ApiOkResponse({ type: [StaffResponse] })
  async remove(@CurrentUser() actor: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<StaffResponse[]> {
    await this.update(actor, id, 'staff.deleted', { deletedAt: new Date(), status: 'SUSPENDED' }, undefined);
    return this.list();
  }

  private async update(actor: AuthUser, id: string, action: string, data: Prisma.UserUpdateInput, after: object | undefined): Promise<void> {
    // So there is always someone left who can let others in.
    if (id === actor.id) throw new UnprocessableEntityException({ code: 'OWN_ACCOUNT', message: 'You cannot change your own account here. Ask another super admin, or change your password under My profile.' });
    await this.prisma.$transaction(async (tx) => {
      const before = await tx.user.findFirst({ where: { id, role: { not: 'CUSTOMER' }, deletedAt: null } });
      if (!before) throw new NotFoundException();
      await tx.user.update({ where: { id }, data });
      await tx.session.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
      await this.audit.record(tx, actor, { action, entityType: 'user', entityId: id, before: { role: before.role, status: before.status }, after });
    });
  }
}
