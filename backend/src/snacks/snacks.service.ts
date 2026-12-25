import { Injectable } from '@nestjs/common';
import { image, money } from '../common/response.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { ProductSummaryResponse } from './snacks.controller.js';

const onSale = { isActive: true, deletedAt: null };

@Injectable()
export class SnacksService {
  constructor(private readonly prisma: PrismaService) {}

  async list(featured?: boolean): Promise<ProductSummaryResponse[]> {
    const products = await this.prisma.product.findMany({
      where: { status: 'ACTIVE', deletedAt: null, isFeatured: featured, variants: { some: onSale } },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      include: {
        category: true,
        images: { orderBy: { sortOrder: 'asc' }, take: 1 },
        variants: { where: onSale, orderBy: { price: 'asc' }, include: { inventory: true } },
      },
    });
    return products.flatMap((product) => {
      const [cheapest] = product.variants;
      if (!cheapest) return [];
      const [main] = product.images;
      return {
        slug: product.slug,
        name: product.name,
        description: product.description,
        category: product.category?.name ?? null,
        image: image(main?.url ?? null, main?.alt ?? product.name),
        fromPrice: money(cheapest.price),
        packs: product.variants.map((variant) => variant.label),
        inStock: product.variants.some(({ inventory }) => inventory !== null && inventory.quantity > inventory.reserved),
      };
    });
  }
}
