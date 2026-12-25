import { Body, Controller, Post, Req } from '@nestjs/common';
import { ApiConflictResponse, ApiCreatedResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { Public } from '../auth/access.js';
import { ErrorResponse } from '../common/error-response.js';
import { CallbackResponse, RequestCallbackDto } from './callbacks.dto.js';
import { CallbacksService } from './callbacks.service.js';

@Public()
@ApiTags('callbacks')
@Controller('callbacks')
export class CallbacksController {
  constructor(private readonly callbacks: CallbacksService) {}

  @Post()
  @ApiOperation({ summary: 'Ask staff to phone. Nobody is called automatically.' })
  @ApiCreatedResponse({ type: CallbackResponse })
  @ApiConflictResponse({ type: ErrorResponse })
  request(@Body() dto: RequestCallbackDto, @Req() req: Request): Promise<CallbackResponse> {
    return this.callbacks.request(dto, req.ip);
  }
}
