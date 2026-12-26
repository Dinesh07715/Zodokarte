import { applyDecorators } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { IsISO8601, IsNumber, IsString, Matches, Max, MaxLength, Min, ValidateIf } from 'class-validator';

/** "98765 43210", "098765-43210" and "+91 98765 43210" all become "+919876543210". */
export function normalizeIndianMobile(value: string): string {
  const digits = value.replace(/[\s()-]/g, '').replace(/^(\+91|0)/, '');
  return /^\d{10}$/.test(digits) ? `+91${digits}` : value;
}

export const IsIndianMobile = () =>
  applyDecorators(
    Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? normalizeIndianMobile(value) : value)),
    Matches(/^\+91[6-9]\d{9}$/, { message: 'Enter a 10-digit Indian mobile number.' }),
  );

/** A real calendar day as YYYY-MM-DD. */
export const IsDay = () =>
  applyDecorators(IsISO8601({ strict: true }), Matches(/^\d{4}-\d{2}-\d{2}$/, { message: '$property must be YYYY-MM-DD' }));

/** Trims before validating, so that blank text counts as empty. */
export const Text = () =>
  applyDecorators(
    Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value)),
    IsString(),
  );

/** As Text, for optional fields: blank becomes "not given". */
export const OptionalText = () =>
  applyDecorators(Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() || undefined : value)));

export const IsPincode = () => Matches(/^[1-9]\d{5}$/, { message: 'Enter a 6-digit PIN code.' });

/** Google's identifier of a place. The pattern keeps it safe to put in a URL path. */
export const IsPlaceId = () => Matches(/^[\w-]{1,300}$/, { message: 'This is not a place identifier.' });

/** One half of a point on the map. Optional, but neither half is any use without the other. */
export const IsCoordinate = (limit: 90 | 180) =>
  applyDecorators(ValidateIf(({ latitude, longitude }: { latitude?: unknown; longitude?: unknown }) => latitude !== undefined || longitude !== undefined), IsNumber(), Min(-limit), Max(limit));

export const IsMoney = () => Matches(/^\d{1,8}(\.\d{1,2})?$/, { message: 'Enter an amount in rupees, such as 15 or 15.50.' });

export const IsPrice = () => Matches(/^(?!0+(\.0+)?$)\d{1,8}(\.\d{1,2})?$/, { message: 'Enter a price in rupees above 0, such as 120 or 120.50.' });

export const IsPhotoUrl = () =>
  applyDecorators(MaxLength(1000), Matches(/^https:\/\/res\.cloudinary\.com\/\S+$/, { message: 'Use a photograph uploaded to Cloudinary (https://res.cloudinary.com/…).' }));
