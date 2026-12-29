import { Injectable, NotFoundException } from '@nestjs/common';
import { image, money } from '../common/response.js';
import type { Inventory, Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { snackPhotoKey } from '../settings/settings.registry.js';
import { SettingsService } from '../settings/settings.service.js';
import type { ProductsQuery } from './snacks.controller.js';
import type { ProductResponse, ProductSummaryResponse, SnackCategoryResponse } from './snacks.responses.js';

const onSale = { isActive: true, deletedAt: null };

/** What visitors may see. A hidden category hides its products. */
export const publicProduct = {
  status: 'ACTIVE',
  deletedAt: null,
  variants: { some: onSale },
  OR: [{ categoryId: null }, { category: { isActive: true } }],
} satisfies Prisma.ProductWhereInput;

export const inStock = (inventory: Inventory | null) => (inventory ? inventory.quantity - inventory.reserved : 0);

const include = {
  category: true,
  images: { orderBy: { sortOrder: 'asc' } },
  variants: { where: onSale, orderBy: [{ price: 'asc' }, { sortOrder: 'asc' }], include: { inventory: true } },
} satisfies Prisma.ProductInclude;
type Row = Prisma.ProductGetPayload<{ include: typeof include }>;

function toSummary(product: Row): ProductSummaryResponse {
  const [main] = product.images;
  return {
    slug: product.slug,
    name: product.name,
    description: product.description,
    category: product.category?.name ?? null,
    image: image(main?.url ?? null, main?.alt ?? product.name),
    // publicProduct guarantees a pack on sale.
    fromPrice: money(product.variants[0]!.price),
    packs: product.variants.map((variant) => variant.label),
    inStock: product.variants.some((variant) => inStock(variant.inventory) > 0),
    packaging: product.packagingOptions,
    variants: product.variants.map((v) => ({ id: v.id, label: v.label, price: money(v.price), inStock: inStock(v.inventory) > 0 })),
  };
}

const cheapest = (product: Row) => product.variants[0]!.price;

@Injectable()
export class SnacksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
  ) {}

  async list({ featured, search, category, packaging, inStock: onlyInStock, sort }: ProductsQuery): Promise<ProductSummaryResponse[]> {
    // Every word must appear somewhere, in any order.
    const words = (search ?? '').split(/\s+/).filter(Boolean).slice(0, 10);
    const products = await this.prisma.product.findMany({
      where: {
        ...publicProduct,
        isFeatured: featured,
        ...(category && { category: { slug: category, isActive: true } }),
        ...(packaging && { packagingOptions: { hasSome: packaging } }),
        AND: words.map((word) => {
          const contains = { contains: word.replace(/[\\%_]/g, '\\$&'), mode: 'insensitive' as const };
          return { OR: [{ name: contains }, { description: contains }, { ingredients: contains }, { category: { name: contains } }] };
        }),
      },
      orderBy: sort === 'name' ? { name: 'asc' } : [{ sortOrder: 'asc' }, { name: 'asc' }],
      include,
    });
    if (sort === 'price-low') products.sort((a, b) => cheapest(a).cmp(cheapest(b)));
    if (sort === 'price-high') products.sort((a, b) => cheapest(b).cmp(cheapest(a)));
    return products.map(toSummary).filter((product) => !onlyInStock || product.inStock);
  }

  async get(slug: string): Promise<ProductResponse> {
    const product = await this.prisma.product.findFirst({ where: { ...publicProduct, slug }, include });
    if (!product) throw new NotFoundException({ code: 'PRODUCT_NOT_FOUND', message: 'This snack is not available.' });
    return {
      ...toSummary(product),
      ingredients: product.ingredients,
      images: product.images.map((i) => ({ url: i.url, alt: i.alt ?? product.name })),
    };
  }

  /** Categories with something on sale, and new ones that the owner gave a photo. */
  async listCategories(): Promise<SnackCategoryResponse[]> {
    const [rows, photos] = await Promise.all([
      this.prisma.productCategory.findMany({
        where: { isActive: true },
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
        select: { slug: true, name: true, products: { where: publicProduct, select: { id: true }, take: 1 } },
      }),
      this.settings.get('website.categoryPhotos'),
    ]);
    return rows.filter(({ slug, products }) => products.length > 0 || photos[snackPhotoKey(slug)]).map(({ slug, name }) => ({ slug, name }));
  }
}
