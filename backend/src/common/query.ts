import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional } from 'class-validator';

export class FeaturedQuery {
  @ApiPropertyOptional({ description: 'Only items the owner has picked for the homepage' })
  @IsOptional()
  // Anything but true/false is passed on, so that validation reports it.
  @Transform(({ value }: { value: unknown }) => (value === 'true' ? true : value === 'false' ? false : value))
  @IsBoolean()
  featured?: boolean;
}
