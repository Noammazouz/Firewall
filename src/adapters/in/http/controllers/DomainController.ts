import { Request, Response, NextFunction } from 'express';
import { AddRulesPort } from '../../../../application/ports/in/AddRulesPort';
import { RuleMode } from '../../../../domain/enums/RuleMode';
import { addDomainSchema } from '../validation/schemas';
import { ValidationError } from '../../../../domain/errors/ValidationError';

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
      const rules = await this.addDomainRules.execute(values, mode as RuleMode);

      if (rules.length === 0) {
        // All duplicates, nothing created
        res.status(200).json({
          type: 'domain',
          mode,
          values: [],
          skipped: values.length,
          status: 'success',
          message: 'All values were duplicates',
        });
      } else if (rules.length < values.length) {
        // Partial success
        res.status(201).json({
          type: 'domain',
          mode,
          values: rules,
          skipped: values.length - rules.length,
          status: 'partial_success',
          message: `${rules.length} created, ${values.length - rules.length} duplicate(s) skipped`,
        });
      } else {
        // All created
        res.status(201).json({
          type: 'domain',
          mode,
          values: rules,
          status: 'success',
        });
      }
    } catch (error) {
      next(error);
    }
  }
}
