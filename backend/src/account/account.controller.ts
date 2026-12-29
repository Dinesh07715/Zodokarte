import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import { ApiCreatedResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Roles, type AuthUser } from '../auth/access.js';
import { AddressResponse, PaymentResponse, ProfileResponse, SaveAddressDto, SavePhotoDto, SaveProfileDto } from './account.dto.js';
import { SignedUploadResponse } from '../uploads/uploads.controller.js';
import { AccountService } from './account.service.js';
import { CustomerPhotosService } from './customer-photos.service.js';

/** Every change to the addresses answers with the whole list, default first. */
@Roles('CUSTOMER')
@ApiTags('account')
@Controller('account')
export class AccountController {
  constructor(
    private readonly account: AccountService,
    private readonly photos: CustomerPhotosService,
  ) {}

  @Get('profile')
  @ApiOkResponse({ type: ProfileResponse })
  getProfile(@CurrentUser() user: AuthUser): Promise<ProfileResponse> {
    return this.account.getProfile(user.id);
  }

  @Put('profile')
  @ApiOkResponse({ type: ProfileResponse })
  saveProfile(@CurrentUser() user: AuthUser, @Body() dto: SaveProfileDto): Promise<ProfileResponse> {
    return this.account.saveProfile(user.id, dto);
  }

  @Post('photo/upload')
  @HttpCode(200)
  @ApiOperation({ summary: 'Permission to upload a photo of yourself within the hour. Then save the address it got.' })
  @ApiOkResponse({ type: SignedUploadResponse })
  signPhoto(@CurrentUser() user: AuthUser): SignedUploadResponse {
    return this.photos.sign(user.id);
  }

  @Put('photo')
  @ApiOkResponse({ type: ProfileResponse })
  async savePhoto(@CurrentUser() user: AuthUser, @Body() dto: SavePhotoDto): Promise<ProfileResponse> {
    await this.photos.save(user.id, dto.url);
    return this.account.getProfile(user.id);
  }

  @Delete('photo')
  @HttpCode(200)
  @ApiOkResponse({ type: ProfileResponse })
  async removePhoto(@CurrentUser() user: AuthUser): Promise<ProfileResponse> {
    await this.photos.remove(user.id);
    return this.account.getProfile(user.id);
  }

  @Get('addresses')
  @ApiOkResponse({ type: [AddressResponse] })
  listAddresses(@CurrentUser() user: AuthUser): Promise<AddressResponse[]> {
    return this.account.listAddresses(user.id);
  }

  @Post('addresses')
  @ApiOperation({ summary: 'Save an address. The first becomes the default; one that is already saved is not saved twice.' })
  @ApiCreatedResponse({ type: [AddressResponse] })
  addAddress(@CurrentUser() user: AuthUser, @Body() dto: SaveAddressDto): Promise<AddressResponse[]> {
    return this.account.addAddress(user.id, dto);
  }

  @Put('addresses/:id')
  @ApiOkResponse({ type: [AddressResponse] })
  saveAddress(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SaveAddressDto): Promise<AddressResponse[]> {
    return this.account.saveAddress(user.id, id, dto);
  }

  @Put('addresses/:id/default')
  @ApiOkResponse({ type: [AddressResponse] })
  makeDefault(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<AddressResponse[]> {
    return this.account.makeDefault(user.id, id);
  }

  @Delete('addresses/:id')
  @HttpCode(200)
  @ApiOkResponse({ type: [AddressResponse] })
  removeAddress(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<AddressResponse[]> {
    return this.account.removeAddress(user.id, id);
  }

  @Get('payments')
  @ApiOperation({ summary: 'Payments for bookings and orders. Empty until payments are connected (Phase 6).' })
  @ApiOkResponse({ type: [PaymentResponse] })
  listPayments(@CurrentUser() user: AuthUser): Promise<PaymentResponse[]> {
    return this.account.listPayments(user.id);
  }
}
