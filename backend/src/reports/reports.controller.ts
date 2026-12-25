import { Controller, Get, Query, UnprocessableEntityException } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Roles, StaffOnly, type AuthUser } from '../auth/access.js';
import { AttentionResponse, DashboardResponse, ReportQuery, ReportResponse, SearchHitResponse, SearchQuery } from './reports.dto.js';
import { ReportsService } from './reports.service.js';

const LONGEST_RANGE_DAYS = 366;

@StaffOnly()
@ApiTags('admin')
@Controller('admin')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get('attention')
  @ApiOperation({ summary: 'How much work waits for staff' })
  @ApiOkResponse({ type: AttentionResponse })
  attention(): Promise<AttentionResponse> {
    return this.reports.attention();
  }

  @Get('dashboard')
  @ApiOkResponse({ type: DashboardResponse })
  dashboard(@CurrentUser() user: AuthUser): Promise<DashboardResponse> {
    return this.reports.dashboard(user.role !== 'STAFF');
  }

  @Get('search')
  @ApiOperation({ summary: 'Bookings, orders and customers by number, name or phone' })
  @ApiOkResponse({ type: [SearchHitResponse] })
  search(@Query() { q }: SearchQuery): Promise<SearchHitResponse[]> {
    return this.reports.search(q);
  }

  @Roles('ADMIN', 'SUPER_ADMIN')
  @Get('reports')
  @ApiOkResponse({ type: ReportResponse })
  report(@Query() { from, to }: ReportQuery): Promise<ReportResponse> {
    const days = (Date.parse(to) - Date.parse(from)) / 86_400_000;
    if (days < 0 || days > LONGEST_RANGE_DAYS) throw new UnprocessableEntityException({ code: 'RANGE_INVALID', message: 'Choose an end after the start, at most a year later.' });
    return this.reports.report(from, to);
  }
}
