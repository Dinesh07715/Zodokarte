import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../auth/access.js';
import { SettingsService } from './settings.service.js';

@Public()
@ApiTags('settings')
@Controller('settings')
export class SettingsController {
  constructor(private readonly settings: SettingsService) {}

  @Get('public')
  @ApiOperation({ summary: 'Business details and booking rules shown to visitors' })
  @ApiOkResponse({
    schema: { type: 'object', additionalProperties: true, example: { 'business.name': 'Three Womens Kitchen', 'catering.minGuests': 10 } },
  })
  getPublic() {
    return this.settings.getPublic();
  }
}
