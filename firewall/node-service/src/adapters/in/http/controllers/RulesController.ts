import { Request, Response, NextFunction } from 'express';
import { PublishDeleteRulesPort } from '../../../../application/ports/in/PublishDeleteRulesPort';
import { GetRulesPort } from '../../../../application/ports/in/GetRulesPort';
import { PublishSetRuleStatusPort } from '../../../../application/ports/in/PublishSetRuleStatusPort';
import { RuleType } from '../../../../domain/enums/RuleType';
import { deleteRulesSchema, updateStatusSchema } from '../validation/schemas';
import { ValidationError } from '../../../../domain/errors/ValidationError';
import { extractUserId } from '../utils/requestHelpers';
import { sendAcceptedResponse } from '../utils/responseHelpers';

export class RulesController {
  constructor(
    private readonly publishDeleteRules: PublishDeleteRulesPort,
    private readonly getRulesUseCase: GetRulesPort,
    private readonly publishSetRuleStatus: PublishSetRuleStatusPort
  ) {}

  async deleteRules(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const parsed = deleteRulesSchema.safeParse(req.body);

      if (!parsed.success) {
        throw new ValidationError(
          parsed.error.issues[0]?.message || 'Invalid request payload',
          'VALIDATION_ERROR'
        );
      }

      const { ids } = parsed.data;
      const userId = extractUserId(req);

      const operationId = await this.publishDeleteRules.execute(ids, userId);

      sendAcceptedResponse(res, operationId);
    } catch (error) {
      next(error);
    }
  }

  async getRules(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const typeParam = req.query.type as string | undefined;
      let type: RuleType | undefined;

      if (typeParam) {
        if (!Object.values(RuleType).includes(typeParam as RuleType)) {
          throw new ValidationError(
            `Invalid type parameter. Must be one of: ${Object.values(RuleType).join(', ')}`,
            'INVALID_TYPE'
          );
        }
        type = typeParam as RuleType;
      }

      const userId = extractUserId(req);
      const rules = await this.getRulesUseCase.execute(userId, type);
      res.status(200).json(rules);
    } catch (error) {
      next(error);
    }
  }

  async updateStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const parsed = updateStatusSchema.safeParse(req.body);

      if (!parsed.success) {
        throw new ValidationError(
          parsed.error.issues[0]?.message || 'Invalid request payload',
          'VALIDATION_ERROR'
        );
      }

      const { ids, active } = parsed.data;
      const userId = extractUserId(req);

      const operationId = await this.publishSetRuleStatus.execute(ids, active, userId);

      sendAcceptedResponse(res, operationId);
    } catch (error) {
      next(error);
    }
  }
}
