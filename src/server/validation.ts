import { z } from 'zod';
import { APP_ICON_KEYS } from '../shared/types.ts';

export function isValidHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export const registerSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, 'Full name must be at least 2 characters')
    .max(80, 'Full name must be 80 characters or fewer'),
  email: z.string().trim().email('Please enter a valid email address').max(160),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128, 'Password must be 128 characters or fewer'),
});

export const loginSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address').max(160),
  password: z.string().min(1, 'Password is required').max(128),
});

export const refreshSchema = z.object({
  refreshToken: z.string().min(1, 'Refresh token is required'),
});

export const appInputSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Application name is required')
    .max(80, 'Application name must be 80 characters or fewer'),
  url: z
    .string()
    .trim()
    .min(1, 'Launch URL is required')
    .max(500, 'URL must be 500 characters or fewer')
    .refine(isValidHttpUrl, 'URL must begin with https:// or http://'),
  category: z
    .string()
    .trim()
    .min(1, 'Category is required')
    .max(40, 'Category must be 40 characters or fewer'),
  description: z
    .string()
    .trim()
    .max(240, 'Description must be 240 characters or fewer')
    .optional()
    .default(''),
  iconKey: z.enum(APP_ICON_KEYS).optional().default('globe'),
});

export const appUpdateSchema = appInputSchema.partial().refine(
  (value) => Object.keys(value).length > 0,
  'At least one field must be provided to update'
);

export const uuidParamSchema = z.string().uuid('Invalid application identifier');
