import { z } from 'zod';
import { MAX_ITEMS_PER_COMMAND } from '../../../../application/ports/out/CommandPublisherPort';
import { RuleDirection } from '../../../../domain/enums/RuleDirection';

/*
 * The request FORMAT checks of the five write routes (brief Task 3: "formatting failures remain
 * synchronous HTTP errors"). Every Zod failure here is a 400 before anything is published.
 *
 * The array bound (spec 21 review ruling, 2026-12-01) sits on the ARRAY, not its elements, so
 * the list is counted as sent - before any trimming or de-duplication - exactly as Python's
 * `conlist(max_length=MAX_ITEMS_PER_COMMAND)` counts it. The messages are fixed text: nothing
 * from the request is echoed.
 */

/** The largest rule id: `rules.id` is a Postgres `serial` (int4). Plan ruling 6. */
const MAX_RULE_ID = 2_147_483_647;

const TOO_MANY_VALUES_MESSAGE = `values must contain at most ${MAX_ITEMS_PER_COMMAND} items`;
const TOO_MANY_IDS_MESSAGE = `ids must contain at most ${MAX_ITEMS_PER_COMMAND} items`;

/** A rule id as Python's `RuleId` accepts it: an integer in 1..MAX_RULE_ID. */
const ruleIdSchema = z.number().int().min(1).max(MAX_RULE_ID);

/**
 * Domain and port rules have no direction, and dropping a sent one without a word would let the
 * caller believe it applies (plan ruling 19). Any value, `null` included, is refused; other
 * unknown fields are still ignored.
 */
const noDirection = z.never({ error: 'direction is supported only for IP rules' }).optional();

export const addIpSchema = z.object({
  values: z
    .array(z.string())
    .min(1, 'values must contain at least one IP address')
    .max(MAX_ITEMS_PER_COMMAND, TOO_MANY_VALUES_MESSAGE),
  mode: z.enum(['blacklist', 'whitelist']),
  // IP rules only (plan rulings 4, 5): exactly Python's Literal["src","dst","any"]; absent -> any.
  direction: z
    .enum([RuleDirection.SRC, RuleDirection.DST, RuleDirection.ANY])
    .default(RuleDirection.ANY),
});

export const addDomainSchema = z.object({
  values: z
    .array(z.string().trim().min(1, 'domain cannot be empty'))
    .min(1, 'values must contain at least one domain')
    .max(MAX_ITEMS_PER_COMMAND, TOO_MANY_VALUES_MESSAGE),
  mode: z.enum(['blacklist', 'whitelist']),
  direction: noDirection,
});

export const addPortSchema = z.object({
  // Numbers only: the range and integer rules belong to the Port value object, which answers
  // INVALID_PORT (plan ruling 17).
  values: z
    .array(z.number())
    .min(1, 'values must contain at least one port')
    .max(MAX_ITEMS_PER_COMMAND, TOO_MANY_VALUES_MESSAGE),
  mode: z.enum(['blacklist', 'whitelist']),
  direction: noDirection,
});

export const deleteRulesSchema = z.object({
  ids: z
    .array(ruleIdSchema)
    .min(1, 'ids must contain at least one ID')
    .max(MAX_ITEMS_PER_COMMAND, TOO_MANY_IDS_MESSAGE),
});

export const updateStatusSchema = z.object({
  ids: z
    .array(ruleIdSchema)
    .min(1, 'ids must contain at least one ID')
    .max(MAX_ITEMS_PER_COMMAND, TOO_MANY_IDS_MESSAGE),
  active: z.boolean(),
});
