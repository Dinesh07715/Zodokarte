import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiServiceUnavailableResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Roles, type AuthUser } from '../auth/access.js';
import { ErrorResponse } from '../common/error-response.js';
import { ChoosePlaceDto, PlaceResponse, PlacesStatusResponse, SuggestionResponse, SuggestPlacesDto } from './places.dto.js';
import { PlacesService } from './places.service.js';

/** POST although nothing changes: what people type about where they live must not end up in the logs of proxies. */
@Roles('CUSTOMER')
@ApiTags('places')
@Controller('places')
export class PlacesController {
  constructor(private readonly places: PlacesService) {}

  @Get('status')
  @ApiOkResponse({ type: PlacesStatusResponse })
  status(): PlacesStatusResponse {
    return { isAvailable: this.places.isAvailable };
  }

  @Post('suggestions')
  @HttpCode(200)
  @ApiOperation({ summary: 'Addresses in India that match what has been typed' })
  @ApiOkResponse({ type: [SuggestionResponse] })
  @ApiServiceUnavailableResponse({ type: ErrorResponse })
  suggest(@CurrentUser() user: AuthUser, @Body() { input, session }: SuggestPlacesDto): Promise<SuggestionResponse[]> {
    return this.places.suggest(user.id, input, session);
  }

  @Post('choice')
  @HttpCode(200)
  @ApiOperation({ summary: 'The address parts of the chosen suggestion' })
  @ApiOkResponse({ type: PlaceResponse })
  @ApiServiceUnavailableResponse({ type: ErrorResponse })
  choose(@CurrentUser() user: AuthUser, @Body() { placeId, session }: ChoosePlaceDto): Promise<PlaceResponse> {
    return this.places.choose(user.id, placeId, session);
  }
}
