import { Request, Response, NextFunction } from 'express';
import { RemoveRulesPort } from '../../../../application/ports/in/RemoveRulesPort';
import { GetRulesPort } from '../../../../application/ports/in/GetRulesPort';
import { UpdateRuleStatusPort } from '../../../../application/ports/in/UpdateRuleStatusPort';
import { RuleType } from '../../../../domain/enums/RuleType';
import { deleteRulesSchema, updateStatusSchema } from '../validation/schemas';
import { ValidationError } from '../../../../domain/errors/ValidationError';
import { NotFoundError } from '../../../../domain/errors/NotFoundError';
import { sendBatchOperationResponse } from '../utils/responseHelpers';
import { extractUserId } from '../utils/requestHelpers';

export class RulesController {
  constructor(
    private readonly removeRules: RemoveRulesPort,
    private readonly getRulesUseCase: GetRulesPort,
    private readonly updateRuleStatus: UpdateRuleStatusPort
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
      const removed = await this.removeRules.execute(ids, userId);

      if (removed.length === 0) {
        throw new NotFoundError(
          `No rules found with the provided IDs: ${ids.join(', ')}`,
          'RULES_NOT_FOUND'
        );
      }

      sendBatchOperationResponse(res, removed, ids, 'removed');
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
            `Invalid type parameter: ${typeParam}. Must be one of: ip, domain, port`,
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
      const updated = await this.updateRuleStatus.execute(ids, active, userId);

      if (updated.length === 0) {
        throw new NotFoundError(
          `No rules found with the provided IDs: ${ids.join(', ')}`,
          'RULES_NOT_FOUND'
        );
      }

      sendBatchOperationResponse(res, updated, ids, 'updated');
    } catch (error) {
      next(error);
    }
  }
}
