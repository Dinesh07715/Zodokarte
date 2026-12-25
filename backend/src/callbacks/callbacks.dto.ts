import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsNotEmpty, IsOptional, IsString, IsUUID, Matches, MaxLength } from 'class-validator';
import { IsDay, IsIndianMobile, OptionalText, Text } from '../common/validators.js';
import { CallbackReason, CallbackStatus } from '../generated/prisma/client.js';

export class RequestCallbackDto {
  @ApiProperty({ description: 'New for each request; repeating it returns the same one' }) @IsUUID() idempotencyKey!: string;
  @ApiProperty() @Text() @IsNotEmpty() @MaxLength(100) name!: string;
  @ApiProperty() @IsIndianMobile() phone!: string;
  @ApiProperty({ enum: CallbackReason }) @IsEnum(CallbackReason) reason!: CallbackReason;
  @ApiProperty({ example: '2026-12-28', description: "Day and time on the kitchen's clock" }) @IsDay() date!: string;
  @ApiProperty({ example: '10:30' }) @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, { message: 'Choose a time.' }) time!: string;
  @ApiPropertyOptional() @OptionalText() @IsOptional() @IsString() @MaxLength(1000) message?: string;
  @ApiPropertyOptional({ description: 'A trap for bots: hidden on the website, so people leave it empty' }) @IsOptional() @IsString() @MaxLength(500) website?: string;
}

export class CallbackResponse {
  @ApiProperty() name!: string;
  @ApiProperty() phone!: string;
  @ApiProperty({ enum: CallbackReason }) reason!: CallbackReason;
  @ApiProperty() preferredAt!: string;
}

export class AdminCallbackSummary extends CallbackResponse {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: CallbackStatus }) status!: CallbackStatus;
  @ApiProperty() requestedAt!: string;
  @ApiProperty({ type: String, nullable: true }) message!: string | null;
}
