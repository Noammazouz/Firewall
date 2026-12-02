import { Request, Response, NextFunction } from 'express';
import { PublishPortRulesPort } from '../../../../application/ports/in/PublishPortRulesPort';
import { RuleMode } from '../../../../domain/enums/RuleMode';
import { addPortSchema } from '../validation/schemas';
import { ValidationError } from '../../../../domain/errors/ValidationError';
import { extractUserId } from '../utils/requestHelpers';
import { sendAcceptedResponse } from '../utils/responseHelpers';

export class PortController {
  constructor(private readonly publishPortRules: PublishPortRulesPort) {}

  async addPorts(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const parsed = addPortSchema.safeParse(req.body);

      if (!parsed.success) {
        throw new ValidationError(
          parsed.error.issues[0]?.message || 'Invalid request payload',
          'VALIDATION_ERROR'
        );
      }

      const { values, mode } = parsed.data;
      const userId = extractUserId(req);

      const operationId = await this.publishPortRules.execute(values, mode as RuleMode, userId);

      sendAcceptedResponse(res, operationId);
    } catch (error) {
      next(error);
    }
  }
}
