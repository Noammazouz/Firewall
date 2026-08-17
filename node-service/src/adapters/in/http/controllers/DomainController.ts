import { Request, Response, NextFunction } from 'express';
import { AddRulesPort } from '../../../../application/ports/in/AddRulesPort';
import { RuleMode } from '../../../../domain/enums/RuleMode';
import { addDomainSchema } from '../validation/schemas';
import { ValidationError } from '../../../../domain/errors/ValidationError';
import { sendAddRulesResponse } from '../utils/responseHelpers';
import { extractUserId } from '../utils/requestHelpers';

export class DomainController {
  constructor(private readonly addDomainRules: AddRulesPort) {}

  async addDomains(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const parsed = addDomainSchema.safeParse(req.body);

      if (!parsed.success) {
        throw new ValidationError(
          parsed.error.issues[0]?.message || 'Invalid request payload',
          'VALIDATION_ERROR'
        );
      }

      const { values, mode } = parsed.data;
      const userId = extractUserId(req);

      const rules = await this.addDomainRules.execute(values, mode as RuleMode, userId);

      sendAddRulesResponse(res, 'domain', mode, rules, values.length);
    } catch (error) {
      next(error);
    }
  }
}
