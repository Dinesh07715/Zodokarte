import { Controller, Get, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiProperty, ApiServiceUnavailableResponse, ApiTags } from '@nestjs/swagger';
import { Public } from '../auth/access.js';
import { SkipThrottle } from '@nestjs/throttler';
import { ErrorResponse } from '../common/error-response.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { WorkMonitor } from './work-monitor.service.js';

class HealthResponse {
  @ApiProperty({ example: 'ok' }) status!: string;
}

@Public()
@ApiTags('health')
@SkipThrottle()
@Controller('health')
export class HealthController {
  private readonly logger = new Logger(HealthController.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly work: WorkMonitor,
  ) {}

  @Get('live')
  @ApiOperation({ summary: 'The process is running' })
  @ApiOkResponse({ type: HealthResponse })
  live(): HealthResponse {
    return { status: 'ok' };
  }

  @Get('ready')
  @ApiOperation({ summary: 'The process can reach the database' })
  @ApiOkResponse({ type: HealthResponse })
  @ApiServiceUnavailableResponse({ type: ErrorResponse })
  async ready(): Promise<HealthResponse> {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch (error) {
      this.logger.warn(error);
      throw new ServiceUnavailableException({ code: 'DATABASE_UNAVAILABLE', message: 'The database is not reachable.' });
    }
    return { status: 'ok' };
  }

  @Get('work')
  @ApiOperation({ summary: 'Messages and payments are being worked through. For an uptime monitor, not for restarting the API' })
  @ApiOkResponse({ type: HealthResponse })
  @ApiServiceUnavailableResponse({ type: ErrorResponse })
  async background(): Promise<HealthResponse> {
    const late = await this.work.findLate();
    if (late.length > 0) throw new ServiceUnavailableException({ code: 'WORK_LATE', message: `Waiting too long: ${late.join(', ')}.` });
    return { status: 'ok' };
  }
}
