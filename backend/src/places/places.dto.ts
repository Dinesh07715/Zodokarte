import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsLatitude, IsLongitude, IsNumber, IsUUID, MaxLength, MinLength } from 'class-validator';
import { IsCoordinate, IsPlaceId, Text } from '../common/validators.js';

export class SuggestPlacesDto {
  @ApiProperty({ example: 'chanda nag' }) @Text() @MinLength(3) @MaxLength(200) input!: string;
  @ApiProperty({ description: 'The same for one search, from the first letter to the choice: the provider bills them together' }) @IsUUID() session!: string;
  @ApiPropertyOptional({ description: "Where the customer's device is. Orders the answers and leaves none out" }) @IsCoordinate(90) latitude?: number;
  @ApiPropertyOptional() @IsCoordinate(180) longitude?: number;
}
export class PointDto {
  @ApiProperty() @IsNumber() @IsLatitude() latitude!: number;
  @ApiProperty() @IsNumber() @IsLongitude() longitude!: number;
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
  @ApiPropertyOptional() latitude?: number;
  @ApiPropertyOptional() longitude?: number;
  @ApiProperty({ description: 'How much of a map to show around it. Below 15 it is an area and no address' }) zoom!: number;
}
export class PlaceAtResponse {
  @ApiProperty({ type: PlaceResponse, description: 'With the point that was asked about, not that of the address' }) place!: PlaceResponse;
  @ApiProperty({ description: 'Metres from the point to the address' }) distance!: number;
}
export class PlaceAtAnswer {
  @ApiProperty({ type: PlaceAtResponse, nullable: true, description: 'null: no address is known there' }) nearest!: PlaceAtResponse | null;
}
