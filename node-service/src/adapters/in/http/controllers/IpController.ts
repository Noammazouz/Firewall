import { Request, Response, NextFunction } from 'express';
import { PublishIpRulesPort } from '../../../../application/ports/in/PublishIpRulesPort';
import { RuleMode } from '../../../../domain/enums/RuleMode';
import { RuleDirection } from '../../../../domain/enums/RuleDirection';
import { addIpSchema } from '../validation/schemas';
import { ValidationError } from '../../../../domain/errors/ValidationError';
import { extractUserId } from '../utils/requestHelpers';
import { sendAcceptedResponse } from '../utils/responseHelpers';

export class IpController {
  constructor(private readonly publishIpRules: PublishIpRulesPort) {}

  async addIps(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const parsed = addIpSchema.safeParse(req.body);

      if (!parsed.success) {
        throw new ValidationError(
          parsed.error.issues[0]?.message || 'Invalid request payload',
          'VALIDATION_ERROR'
        );
      }

      const { values, mode, direction } = parsed.data;
      const userId = extractUserId(req);

      const operationId = await this.publishIpRules.execute(
        values,
        mode as RuleMode,
        userId,
        direction as RuleDirection
      );

      sendAcceptedResponse(res, operationId);
    } catch (error) {
      next(error);
    }
  }
}
