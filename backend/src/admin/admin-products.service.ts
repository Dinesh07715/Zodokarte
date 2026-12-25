import { ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import type { AuthUser } from '../auth/access.js';
import { newReference, slugify } from '../common/reference.js';
import { money } from '../common/response.js';
import type { Prisma, ProductStatus } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditService } from './audit.service.js';
import type { AddImageDto, AdminCategoryResponse, AdminProductResponse, SaveCategoryDto, SaveProductDto, SaveVariantDto } from './products.dto.js';

type Tx = Prisma.TransactionClient;

const include = {
  variants: { where: { deletedAt: null }, orderBy: [{ price: 'asc' }, { label: 'asc' }], include: { inventory: true } },
  images: { orderBy: { sortOrder: 'asc' } },
} satisfies Prisma.ProductInclude;
type Row = Prisma.ProductGetPayload<{ include: typeof include }>;

const toProduct = (product: Row): AdminProductResponse => ({
  id: product.id,
  slug: product.slug,
  name: product.name,
  description: product.description ?? undefined,
  ingredients: product.ingredients ?? undefined,
  categoryId: product.categoryId,
  status: product.status,
  packaging: product.packagingOptions,
  isFeatured: product.isFeatured,
  sortOrder: product.sortOrder,
  variants: product.variants.map((v) => ({
    id: v.id,
    label: v.label,
    price: money(v.price),
    isActive: v.isActive,
    quantity: v.inventory?.quantity ?? 0,
    reserved: v.inventory?.reserved ?? 0,
  })),
  images: product.images.map((i) => ({ id: i.id, url: i.url, alt: i.alt ?? '' })),
  missing: missingToPublish(product),
});

function missingToPublish(product: Row): string[] {
  const missing: string[] = [];
  if (product.packagingOptions.length === 0) missing.push('PACKAGING');
  if (!product.variants.some((v) => v.isActive)) missing.push('PACK');
  return missing;
}

const slugOf = (name: string) => {
  const slug = slugify(name);
  if (!slug) throw new UnprocessableEntityException({ code: 'NAME_UNUSABLE', message: 'Use at least one English letter or number in the name. It becomes the web address.' });
  return slug;
};

@Injectable()
export class AdminProductsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async listCategories(): Promise<AdminCategoryResponse[]> {
    const rows = await this.prisma.productCategory.findMany({
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      include: { _count: { select: { products: { where: { deletedAt: null } } } } },
    });
    return rows.map(({ id, name, isActive, sortOrder, _count }) => ({ id, name, isActive, sortOrder, productCount: _count.products }));
  }

  /** `id` is null for a new category. */
  async saveCategory(actor: AuthUser, id: string | null, dto: SaveCategoryDto): Promise<AdminCategoryResponse[]> {
    await this.prisma.$transaction(async (tx) => {
      const before = id ? await tx.productCategory.findUniqueOrThrow({ where: { id } }) : undefined;
      const row = id
        ? await tx.productCategory.update({ where: { id }, data: dto })
        : await tx.productCategory.create({ data: { ...dto, slug: slugOf(dto.name) } });
      await this.audit.record(tx, actor, { action: id ? 'category.changed' : 'category.added', entityType: 'category', entityId: row.id, before, after: row });
    });
    return this.listCategories();
  }

  async list(): Promise<AdminProductResponse[]> {
    const rows = await this.prisma.product.findMany({ where: { deletedAt: null }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }], include });
    return rows.map(toProduct);
  }

  async get(id: string): Promise<AdminProductResponse> {
    return toProduct(await this.load(this.prisma, id));
  }

  async create(actor: AuthUser, { packaging, ...dto }: SaveProductDto): Promise<AdminProductResponse> {
    const id = await this.prisma.$transaction(async (tx) => {
      const row = await tx.product.create({ data: { ...dto, packagingOptions: packaging, slug: slugOf(dto.name) } });
      await this.audit.record(tx, actor, { action: 'product.added', entityType: 'product', entityId: row.id, after: row });
      return row.id;
    });
    return this.get(id);
  }

  save(actor: AuthUser, id: string, { packaging, description, ingredients, ...dto }: SaveProductDto): Promise<AdminProductResponse> {
    return this.change(actor, id, 'product.changed', async (tx, before) => {
      await tx.product.update({
        where: { id },
        data: {
          ...dto,
          description: description ?? null,
          ingredients: ingredients ?? null,
          packagingOptions: packaging,
          // Once published, links to the address may exist, so it stays.
          ...(before.status === 'DRAFT' && { slug: slugOf(dto.name) }),
        },
      });
    });
  }

  setStatus(actor: AuthUser, id: string, status: ProductStatus): Promise<AdminProductResponse> {
    return this.change(actor, id, 'product.status_changed', async (tx) => {
      await tx.product.update({ where: { id }, data: { status } });
    });
  }

  addVariant(actor: AuthUser, id: string, dto: SaveVariantDto): Promise<AdminProductResponse> {
    return this.change(actor, id, 'product.pack_added', async (tx) => {
      await tx.productVariant.create({ data: { ...dto, productId: id, sku: newReference('SKU'), inventory: { create: {} } } });
    });
  }

  saveVariant(actor: AuthUser, id: string, variantId: string, dto: SaveVariantDto): Promise<AdminProductResponse> {
    return this.change(actor, id, 'product.pack_changed', async (tx) => {
      await tx.productVariant.update({ where: { id: variantId, productId: id }, data: dto });
    });
  }

  addImage(actor: AuthUser, id: string, dto: AddImageDto): Promise<AdminProductResponse> {
    return this.change(actor, id, 'product.image_added', async (tx, before) => {
      const last = before.images.at(-1);
      await tx.productImage.create({ data: { ...dto, productId: id, sortOrder: last ? last.sortOrder + 1 : 0 } });
    });
  }

  removeImage(actor: AuthUser, id: string, imageId: string): Promise<AdminProductResponse> {
    return this.change(actor, id, 'product.image_removed', async (tx) => {
      await tx.productImage.delete({ where: { id: imageId, productId: id } });
    });
  }

  /** Adds or takes away packs rather than setting a total, so that orders arriving meanwhile are not lost. */
  changeStock(actor: AuthUser, id: string, variantId: string, change: number): Promise<AdminProductResponse> {
    return this.change(actor, id, 'product.stock_changed', async (tx) => {
      await tx.productVariant.findUniqueOrThrow({ where: { id: variantId, productId: id } });
      await tx.inventory.upsert({ where: { variantId }, create: { variantId }, update: {} });
      const changed = await tx.$executeRaw`
        UPDATE inventory SET quantity = quantity + ${change}, updated_at = now()
        WHERE variant_id = ${variantId}::uuid AND quantity + ${change} >= reserved`;
      if (changed === 0) throw new ConflictException({ code: 'STOCK_PROMISED', message: 'That would leave fewer packs than orders are waiting for.' });
    });
  }

  /** Every change to a product: one transaction, still sellable afterwards if it is public, and audited. */
  private async change(actor: AuthUser, id: string, action: string, apply: (tx: Tx, before: Row) => Promise<void>): Promise<AdminProductResponse> {
    return this.prisma.$transaction(async (tx) => {
      const before = await this.load(tx, id);
      await apply(tx, before);
      const row = await this.load(tx, id);
      const after = toProduct(row);
      if (row.status === 'ACTIVE' && after.missing.length > 0) {
        const needs = after.missing.map((m) => (m === 'PACK' ? 'a pack on sale' : 'its packaging, which decides how far it can be sent')).join(' and ');
        throw new UnprocessableEntityException({ code: 'NOT_SELLABLE', message: `A published product needs ${needs}.` });
      }
      await this.audit.record(tx, actor, { action, entityType: 'product', entityId: id, before: toProduct(before), after });
      return after;
    });
  }

  private async load(db: Tx, id: string): Promise<Row> {
    const row = await db.product.findFirst({ where: { id, deletedAt: null }, include });
    if (!row) throw new NotFoundException({ code: 'PRODUCT_NOT_FOUND', message: 'This product does not exist.' });
    return row;
  }
}
