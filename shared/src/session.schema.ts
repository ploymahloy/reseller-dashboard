import { z } from 'zod';

export const SessionView = z.object({
  email: z.string(),
  business_name: z.string()
});

export type SessionView = z.infer<typeof SessionView>;
