import { Request, Response, NextFunction } from 'express';
import { RemoveRulesPort } from '../../../../application/ports/in/RemoveRulesPort';
import { GetRulesPort } from '../../../../application/ports/in/GetRulesPort';
import { UpdateRuleStatusPort } from '../../../../application/ports/in/UpdateRuleStatusPort';
import { RuleType } from '../../../../domain/enums/RuleType';
import { deleteRulesSchema, updateStatusSchema } from '../validation/schemas';
import { ValidationError } from '../../../../domain/errors/ValidationError';
import { NotFoundError } from '../../../../domain/errors/NotFoundError';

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
      const removed = await this.removeRules.execute(ids);

      if (removed.length === 0) {
        throw new NotFoundError(
          `No rules found with the provided IDs: ${ids.join(', ')}`,
          'RULES_NOT_FOUND'
        );
      }

      // Check if some IDs were not found
      if (removed.length < ids.length) {
        const foundIds = removed.map(r => r.id);
        const notFoundIds = ids.filter(id => !foundIds.includes(id));
        
        res.status(207).json({
          removed,
          notFound: notFoundIds,
          status: 'partial_success',
          message: `${removed.length} rule(s) deleted, ${notFoundIds.length} not found`
        });
        return;
      }

      res.status(200).json({
        removed,
        status: 'success',
      });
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

      const rules = await this.getRulesUseCase.execute(type);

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
      const updated = await this.updateRuleStatus.execute(ids, active);

      if (updated.length === 0) {
        throw new NotFoundError(
          `No rules found with the provided IDs: ${ids.join(', ')}`,
          'RULES_NOT_FOUND'
        );
      }

      // Check if some IDs were not found
      if (updated.length < ids.length) {
        const foundIds = updated.map(r => r.id);
        const notFoundIds = ids.filter(id => !foundIds.includes(id));
        
        res.status(207).json({
          updated,
          notFound: notFoundIds,
          status: 'partial_success',
          message: `${updated.length} rule(s) updated, ${notFoundIds.length} not found`
        });
        return;
      }

      res.status(200).json({
        updated,
        status: 'success',
      });
    } catch (error) {
      next(error);
    }
  }
}
