import { z } from 'zod';

// Rejects null, undefined, and empty strings before coercion
export const SafeCoercedDateSchema = z.preprocess((val) => (val === '' || val === null ? undefined : val), z.coerce.date());

export const SortOrder = z.enum(['asc', 'desc']);
export type SortOrder = z.infer<typeof SortOrder>;
