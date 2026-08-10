import { Request, Response, NextFunction } from 'express';
import { AddRulesPort } from '../../../../application/ports/in/AddRulesPort';
import { RuleMode } from '../../../../domain/enums/RuleMode';
import { addPortSchema } from '../validation/schemas';
import { ValidationError } from '../../../../domain/errors/ValidationError';
import { sendAddRulesResponse } from '../utils/responseHelpers';
import { extractUserId } from '../utils/requestHelpers';

export class PortController {
  constructor(private readonly addPortRules: AddRulesPort) {}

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
      const rules = await this.addPortRules.execute(values, mode as RuleMode, userId);

      sendAddRulesResponse(res, 'port', mode, rules, values.length);
    } catch (error) {
      next(error);
    }
  }
}
