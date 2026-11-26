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
  nonNegativeCentsSchema,
  propertySchema,
  tenancySchema,
  withUniqueIds,
} from '../core/domain';

export const statementDraftSchema = z.object({
  id: idSchema,
  propertyId: idSchema,
  title: z.string().max(200),
  period: dateIntervalSchema,
  costItems: withUniqueIds(costItemSchema, 'Kostenposition'),
  /**
   * Advances actually received per tenancy in this billing period (cents), if the user entered them.
   * Replaces the scheduled amount for that tenancy (LR-15). Stored with the statement, not the tenancy.
   */
  advancesReceived: z.record(idSchema, nonNegativeCentsSchema).optional(),
  /** Date printed on the statement letter; set by the UI (core has no clock). */
  statementDate: isoDateSchema.optional(),
  /** Editable texts of the statement letter (T-51); defaults are used when absent. */
  letter: z
    .object({
      intro: z.string().max(2000),
      closing: z.string().max(1000),
      /** LR-09: include the § 35a table in the letter. */
      householdServices: z.boolean(),
      /** LR-13: print the tenant's objection period (T-54.10). */
      objectionNote: z.boolean().optional(),
      /** T-54.9: payment paragraph, entered by the user (no legal default for the due date). */
      dueDate: isoDateSchema.optional(),
      bankDetails: z.string().max(300).optional(),
      creditText: z.string().max(500).optional(),
    })
    .optional(),
  status: z.enum(['draft', 'final']),
  /** Set when the user finalises the statement (date only, no time; supplied by the UI). */
  finalizedOn: isoDateSchema.optional(),
  /**
   * Property and tenancies as they were when the statement was finalised (T-49.1). A final
   * statement is always computed from this snapshot, so later edits to the property or tenancies
   * cannot change what was sent. Set by the repository, never by the UI.
   */
  snapshot: z.object({ property: propertySchema, tenancies: z.array(tenancySchema) }).optional(),
});

export type StatementDraft = z.output<typeof statementDraftSchema>;
export type StatementDraftInput = z.input<typeof statementDraftSchema>;
