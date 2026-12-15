import { z } from 'zod';

export const RegisterRequest = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()),
  password: z.string().min(8, 'Password must be at least 8 characters.'),
  business_name: z.string().trim().min(1, 'Business name cannot be blank.')
});

export type RegisterRequest = z.infer<typeof RegisterRequest>;

export const RegisteredUser = z.object({
  id: z.number(),
  email: z.string(),
  business_id: z.number(),
  business_name: z.string()
});

export type RegisteredUser = z.infer<typeof RegisteredUser>;

export const LoginRequest = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()),
  password: z.string().min(1)
});

export type LoginRequest = z.infer<typeof LoginRequest>;

export const SessionView = z.object({
  email: z.string(),
  business_name: z.string()
});

export type SessionView = z.infer<typeof SessionView>;

export const ChangePasswordRequest = z.object({
  current_password: z.string().min(1),
  new_password: z.string().min(8, 'Password must be at least 8 characters.')
});

export type ChangePasswordRequest = z.infer<typeof ChangePasswordRequest>;
