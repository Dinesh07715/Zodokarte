import { ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import type { AuthUser } from '../auth/access.js';
import { newReference, retired, freeSlug } from '../common/reference.js';
import { money } from '../common/response.js';
import type { Prisma, ProductStatus } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { snackPhotoKey } from '../settings/settings.registry.js';
import { SettingsService } from '../settings/settings.service.js';
import { AuditService } from './audit.service.js';
import type { AddImageDto, AdminCategoryResponse, AdminProductResponse, SaveCategoryDto, SaveProductDto, SaveVariantDto } from './products.dto.js';

type Tx = Prisma.TransactionClient;
const PHOTOS = 'website.categoryPhotos';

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

@Injectable()
export class AdminProductsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly settings: SettingsService,
  ) {}

  async listCategories(): Promise<AdminCategoryResponse[]> {
    const [rows, photos] = await Promise.all([
      this.prisma.productCategory.findMany({
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
        include: { _count: { select: { products: { where: { deletedAt: null } } } } },
      }),
      this.settings.get(PHOTOS),
    ]);
    return rows.map(({ id, slug, name, isActive, sortOrder, _count }) => ({ id, name, isActive, sortOrder, photo: photos[snackPhotoKey(slug)] ?? null, productCount: _count.products }));
  }

  /** `id` is null for a new category. */
  async saveCategory(actor: AuthUser, id: string | null, { photo, ...dto }: SaveCategoryDto): Promise<AdminCategoryResponse[]> {
    await this.prisma.$transaction(async (tx) => {
      const before = id ? await tx.productCategory.findUniqueOrThrow({ where: { id } }) : undefined;
      const row = id
        ? await tx.productCategory.update({ where: { id }, data: dto })
        : await tx.productCategory.create({ data: { ...dto, slug: await freeSlug(dto.name, 'category', (slug) => tx.productCategory.findUnique({ where: { slug }, select: { name: true } })) } });
      await this.audit.record(tx, actor, { action: id ? 'category.changed' : 'category.added', entityType: 'category', entityId: row.id, before, after: row });
      if (photo !== undefined) await this.savePhoto(tx, actor, snackPhotoKey(row.slug), photo);
    });
    return this.listCategories();
  }

  /** Its products stay, without a category. */
  async removeCategory(actor: AuthUser, id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const before = await tx.productCategory.delete({ where: { id } });
      await this.savePhoto(tx, actor, snackPhotoKey(before.slug), null);
      await this.audit.record(tx, actor, { action: 'category.deleted', entityType: 'category', entityId: id, before });
    });
  }

  /** Category photos are one setting, so the others in it are kept. */
  private async savePhoto(tx: Tx, actor: AuthUser, key: string, photo: string | null): Promise<void> {
    const before = (await this.settings.getAll(tx))[PHOTOS];
    if ((before[key] ?? null) === photo) return;
    const value = Object.fromEntries(Object.entries({ ...before, [key]: photo }).filter((entry): entry is [string, string] => entry[1] !== null));
    await tx.businessSetting.upsert({ where: { key: PHOTOS }, create: { key: PHOTOS, value }, update: { value } });
    await this.audit.record(tx, actor, { action: 'setting.changed', entityType: 'setting', entityId: PHOTOS, before, after: value });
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
      const row = await tx.product.create({ data: { ...dto, packagingOptions: packaging, slug: await freeSlug(dto.name, 'product', (slug) => tx.product.findUnique({ where: { slug }, select: { name: true } })) } });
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
          ...(before.status === 'DRAFT' && { slug: await freeSlug(dto.name, 'product', (slug) => tx.product.findFirst({ where: { slug, id: { not: id } }, select: { name: true } })) }),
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

  addImage(actor: AuthUser, id: string, { replaces, ...dto }: AddImageDto): Promise<AdminProductResponse> {
    return this.change(actor, id, replaces ? 'product.image_replaced' : 'product.image_added', async (tx, before) => {
      if (replaces) {
        await tx.productImage.update({ where: { id: replaces, productId: id }, data: dto });
        return;
      }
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

  /** Gone for everyone. Orders keep it, and those under way can still be packed or cancelled. */
  async remove(actor: AuthUser, id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const before = await this.load(tx, id);
      await tx.cartItem.deleteMany({ where: { variant: { productId: id } } });
      await tx.product.update({ where: { id }, data: { deletedAt: new Date(), status: 'ARCHIVED', isFeatured: false, slug: retired(before.slug, id) } });
      await this.audit.record(tx, actor, { action: 'product.deleted', entityType: 'product', entityId: id, before: toProduct(before) });
    });
  }

  removeVariant(actor: AuthUser, id: string, variantId: string): Promise<AdminProductResponse> {
    return this.change(actor, id, 'product.pack_deleted', async (tx, before) => {
      const variant = before.variants.find((one) => one.id === variantId);
      if (!variant) throw new NotFoundException();
      await tx.cartItem.deleteMany({ where: { variantId } });
      await tx.productVariant.update({ where: { id: variantId }, data: { deletedAt: new Date(), isActive: false, label: retired(variant.label, variantId) } });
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
