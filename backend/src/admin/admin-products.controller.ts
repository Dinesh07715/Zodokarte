import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put } from '@nestjs/common';
import { ApiCreatedResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Roles, StaffOnly, type AuthUser } from '../auth/access.js';
import { AdminProductsService } from './admin-products.service.js';
import { AddImageDto, AdminCategoryResponse, AdminProductResponse, ChangeStockDto, SaveCategoryDto, SaveProductDto, SaveVariantDto, SetStatusDto } from './products.dto.js';

const Id = (name = 'id') => Param(name, ParseUUIDPipe);

/** Staff may look and count stock. Products and prices are the owner's. */
@Roles('ADMIN', 'SUPER_ADMIN')
@ApiTags('admin')
@Controller('admin')
export class AdminProductsController {
  constructor(private readonly products: AdminProductsService) {}

  @StaffOnly()
  @Get('product-categories')
  @ApiOkResponse({ type: [AdminCategoryResponse] })
  listCategories(): Promise<AdminCategoryResponse[]> {
    return this.products.listCategories();
  }

  @Post('product-categories')
  @ApiCreatedResponse({ type: [AdminCategoryResponse] })
  addCategory(@CurrentUser() user: AuthUser, @Body() dto: SaveCategoryDto): Promise<AdminCategoryResponse[]> {
    return this.products.saveCategory(user, null, dto);
  }

  @Put('product-categories/:id')
  @ApiOperation({ summary: 'Hiding a category hides its products' })
  @ApiOkResponse({ type: [AdminCategoryResponse] })
  saveCategory(@CurrentUser() user: AuthUser, @Id() id: string, @Body() dto: SaveCategoryDto): Promise<AdminCategoryResponse[]> {
    return this.products.saveCategory(user, id, dto);
  }

  @Delete('product-categories/:id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete a category. Its products stay.' })
  removeCategory(@CurrentUser() user: AuthUser, @Id() id: string): Promise<void> {
    return this.products.removeCategory(user, id);
  }

  @StaffOnly()
  @Get('products')
  @ApiOkResponse({ type: [AdminProductResponse] })
  list(): Promise<AdminProductResponse[]> {
    return this.products.list();
  }

  @StaffOnly()
  @Get('products/:id')
  @ApiOkResponse({ type: AdminProductResponse })
  get(@Id() id: string): Promise<AdminProductResponse> {
    return this.products.get(id);
  }

  @Post('products')
  @ApiOperation({ summary: 'Add a product as a draft' })
  @ApiCreatedResponse({ type: AdminProductResponse })
  create(@CurrentUser() user: AuthUser, @Body() dto: SaveProductDto): Promise<AdminProductResponse> {
    return this.products.create(user, dto);
  }

  @Put('products/:id')
  @ApiOkResponse({ type: AdminProductResponse })
  save(@CurrentUser() user: AuthUser, @Id() id: string, @Body() dto: SaveProductDto): Promise<AdminProductResponse> {
    return this.products.save(user, id, dto);
  }

  @Delete('products/:id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete a product. Orders of it stay as they are.' })
  remove(@CurrentUser() user: AuthUser, @Id() id: string): Promise<void> {
    return this.products.remove(user, id);
  }

  @Patch('products/:id/status')
  @ApiOperation({ summary: 'Publish, unpublish or archive' })
  @ApiOkResponse({ type: AdminProductResponse })
  setStatus(@CurrentUser() user: AuthUser, @Id() id: string, @Body() dto: SetStatusDto): Promise<AdminProductResponse> {
    return this.products.setStatus(user, id, dto.status);
  }

  @Post('products/:id/variants')
  @ApiCreatedResponse({ type: AdminProductResponse })
  addVariant(@CurrentUser() user: AuthUser, @Id() id: string, @Body() dto: SaveVariantDto): Promise<AdminProductResponse> {
    return this.products.addVariant(user, id, dto);
  }

  @Put('products/:id/variants/:variantId')
  @ApiOkResponse({ type: AdminProductResponse })
  saveVariant(@CurrentUser() user: AuthUser, @Id() id: string, @Id('variantId') variantId: string, @Body() dto: SaveVariantDto): Promise<AdminProductResponse> {
    return this.products.saveVariant(user, id, variantId, dto);
  }

  @Delete('products/:id/variants/:variantId')
  @HttpCode(200)
  @ApiOkResponse({ type: AdminProductResponse })
  removeVariant(@CurrentUser() user: AuthUser, @Id() id: string, @Id('variantId') variantId: string): Promise<AdminProductResponse> {
    return this.products.removeVariant(user, id, variantId);
  }

  @StaffOnly()
  @Post('products/:id/variants/:variantId/stock')
  @HttpCode(200)
  @ApiOperation({ summary: 'Add or take away packs' })
  @ApiOkResponse({ type: AdminProductResponse })
  changeStock(@CurrentUser() user: AuthUser, @Id() id: string, @Id('variantId') variantId: string, @Body() dto: ChangeStockDto): Promise<AdminProductResponse> {
    return this.products.changeStock(user, id, variantId, dto.change);
  }

  @Post('products/:id/images')
  @ApiCreatedResponse({ type: AdminProductResponse })
  addImage(@CurrentUser() user: AuthUser, @Id() id: string, @Body() dto: AddImageDto): Promise<AdminProductResponse> {
    return this.products.addImage(user, id, dto);
  }

  @Delete('products/:id/images/:imageId')
  @HttpCode(200)
  @ApiOkResponse({ type: AdminProductResponse })
  removeImage(@CurrentUser() user: AuthUser, @Id() id: string, @Id('imageId') imageId: string): Promise<AdminProductResponse> {
    return this.products.removeImage(user, id, imageId);
  }
}
