import { z } from 'zod';

export const addIpSchema = z.object({
  values: z.array(z.string()).min(1, 'values must contain at least one IP address'),
  mode: z.enum(['blacklist', 'whitelist']),
});

export const addDomainSchema = z.object({
  values: z
    .array(z.string().trim().min(1, 'domain cannot be empty'))
    .min(1, 'values must contain at least one domain'),
  mode: z.enum(['blacklist', 'whitelist']),
});

export const addPortSchema = z.object({
  values: z
    .array(z.number().int().min(1).max(65535))
    .min(1, 'values must contain at least one port'),
  mode: z.enum(['blacklist', 'whitelist']),
});

export const deleteRulesSchema = z.object({
  ids: z.array(z.number().int()).min(1, 'ids must contain at least one ID'),
});

export const updateStatusSchema = z.object({
  ids: z.array(z.number().int()).min(1, 'ids must contain at least one ID'),
  active: z.boolean(),
});
