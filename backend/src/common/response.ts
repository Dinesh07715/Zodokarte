import { ApiProperty } from '@nestjs/swagger';
import type { Prisma } from '../generated/prisma/client.js';

export class Paginated {
  @ApiProperty() page!: number;
  @ApiProperty() pageSize!: number;
  @ApiProperty() total!: number;
}

export class ImageResponse {
  @ApiProperty() url!: string;
  @ApiProperty() alt!: string;
}

/** Money leaves the API as a decimal string: "149.00". */
export const money = (value: Prisma.Decimal) => value.toFixed(2);

export const image = (url: string | null, alt: string): ImageResponse | null => (url ? { url, alt } : null);
