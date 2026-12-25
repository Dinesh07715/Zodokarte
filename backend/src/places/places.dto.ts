import { ApiProperty } from '@nestjs/swagger';
import { IsUUID, MaxLength, MinLength } from 'class-validator';
import { IsPlaceId, Text } from '../common/validators.js';

export class SuggestPlacesDto {
  @ApiProperty({ example: 'chanda nag' }) @Text() @MinLength(3) @MaxLength(200) input!: string;
  @ApiProperty({ description: 'The same for one search, from the first letter to the choice: the provider bills them together' }) @IsUUID() session!: string;
}
export class ChoosePlaceDto {
  @ApiProperty() @IsPlaceId() placeId!: string;
  @ApiProperty() @IsUUID() session!: string;
}

export class PlacesStatusResponse {
  @ApiProperty({ description: 'false: no provider is connected, so addresses are typed by hand' }) isAvailable!: boolean;
}
export class SuggestionResponse {
  @ApiProperty() placeId!: string;
  @ApiProperty() title!: string;
  @ApiProperty() detail!: string;
  @ApiProperty({ description: 'Whether the title is the name of a building or business, which the address may not contain' }) isNamed!: boolean;
}
export class PlaceResponse {
  @ApiProperty() placeId!: string;
  @ApiProperty({ description: 'As the provider writes it' }) formattedAddress!: string;
  @ApiProperty({ description: 'The part before the city' }) addressLine!: string;
  @ApiProperty({ type: String, nullable: true, description: 'Neighbourhood' }) locality!: string | null;
  @ApiProperty({ type: String, nullable: true }) city!: string | null;
  @ApiProperty({ type: String, nullable: true }) state!: string | null;
  @ApiProperty({ type: String, nullable: true, description: 'null for places larger than one PIN code' }) pincode!: string | null;
}
