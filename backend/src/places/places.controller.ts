import { Body, Controller, Get, HttpCode, Post, Req } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiServiceUnavailableResponse, ApiTags } from '@nestjs/swagger';
import { OptionalAuth, type AuthRequest } from '../auth/access.js';
import { ErrorResponse } from '../common/error-response.js';
import { ChoosePlaceDto, PlaceAtAnswer, PlaceResponse, PlacesStatusResponse, PointDto, SuggestionResponse, SuggestPlacesDto } from './places.dto.js';
import { PlacesService } from './places.service.js';

/** Whom a lookup counts for. Visitors book and order before they sign in. */
const visitor = (req: AuthRequest) => req.user?.id ?? req.ip ?? '';

/** POST although nothing changes: what people type about where they live must not end up in the logs of proxies. */
@OptionalAuth()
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
  suggest(@Req() req: AuthRequest, @Body() { input, session, latitude, longitude }: SuggestPlacesDto): Promise<SuggestionResponse[]> {
    return this.places.suggest(visitor(req), input, session, latitude !== undefined && longitude !== undefined ? { latitude, longitude } : undefined);
  }

  @Post('choice')
  @HttpCode(200)
  @ApiOperation({ summary: 'The address parts of the chosen suggestion' })
  @ApiOkResponse({ type: PlaceResponse })
  @ApiServiceUnavailableResponse({ type: ErrorResponse })
  choose(@Req() req: AuthRequest, @Body() { placeId, session }: ChoosePlaceDto): Promise<PlaceResponse> {
    return this.places.choose(visitor(req), placeId, session);
  }

  @Post('at')
  @HttpCode(200)
  @ApiOperation({ summary: 'The address nearest to a point on the map' })
  @ApiOkResponse({ type: PlaceAtAnswer })
  @ApiServiceUnavailableResponse({ type: ErrorResponse })
  async at(@Req() req: AuthRequest, @Body() point: PointDto): Promise<PlaceAtAnswer> {
    return { nearest: await this.places.at(visitor(req), point) };
  }
}
