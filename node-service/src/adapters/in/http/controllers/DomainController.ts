import { Request, Response, NextFunction } from 'express';
import { PublishDomainRulesPort } from '../../../../application/ports/in/PublishDomainRulesPort';
import { RuleMode } from '../../../../domain/enums/RuleMode';
import { addDomainSchema } from '../validation/schemas';
import { ValidationError } from '../../../../domain/errors/ValidationError';
import { extractUserId } from '../utils/requestHelpers';
import { sendAcceptedResponse } from '../utils/responseHelpers';

export class DomainController {
  constructor(private readonly publishDomainRules: PublishDomainRulesPort) {}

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

      const operationId = await this.publishDomainRules.execute(values, mode as RuleMode, userId);

      sendAcceptedResponse(res, operationId);
    } catch (error) {
      next(error);
    }
  }
}
