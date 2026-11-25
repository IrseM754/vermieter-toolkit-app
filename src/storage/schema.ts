/**
 * Storage-level schemas: a statement draft (billing period + cost items for one property).
 * Everything is validated with zod on write and on read.
 */
import { z } from 'zod';
import {
  costItemSchema,
  dateIntervalSchema,
  idSchema,
  isoDateSchema,
  withUniqueIds,
} from '../core/domain';

export const statementDraftSchema = z.object({
  id: idSchema,
  propertyId: idSchema,
  title: z.string().max(200),
  period: dateIntervalSchema,
  costItems: withUniqueIds(costItemSchema, 'Kostenposition'),
  status: z.enum(['draft', 'final']),
  /** Set when the user finalises the statement (date only, no time; supplied by the UI). */
  finalizedOn: isoDateSchema.optional(),
});

export type StatementDraft = z.output<typeof statementDraftSchema>;
export type StatementDraftInput = z.input<typeof statementDraftSchema>;
