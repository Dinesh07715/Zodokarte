import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import { Public } from '../auth/access.js';
import { PrismaService } from '../prisma/prisma.service.js';

export class ReviewResponse {
  @ApiProperty() id!: string;
  @ApiProperty() authorName!: string;
  @ApiProperty({ type: Number, nullable: true }) rating!: number | null;
  @ApiProperty() body!: string;
}

@Public()
@ApiTags('reviews')
@Controller('reviews')
export class ReviewsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('featured')
  @ApiOperation({ summary: 'Approved reviews the owner has picked for the homepage' })
  @ApiOkResponse({ type: [ReviewResponse] })
  featured(): Promise<ReviewResponse[]> {
    return this.prisma.review.findMany({
      where: { status: 'APPROVED', isFeatured: true },
      orderBy: { createdAt: 'desc' },
      take: 6,
      select: { id: true, authorName: true, rating: true, body: true },
    });
  }
}
