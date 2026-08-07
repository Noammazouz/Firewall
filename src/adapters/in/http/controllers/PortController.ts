import { Request, Response, NextFunction } from 'express';
import { AddRulesPort } from '../../../../application/ports/in/AddRulesPort';
import { RuleMode } from '../../../../domain/enums/RuleMode';
import { addPortSchema } from '../validation/schemas';
import { ValidationError } from '../../../../domain/errors/ValidationError';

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
      const rules = await this.addPortRules.execute(values, mode as RuleMode);

      if (rules.length === 0) {
        // All duplicates, nothing created
        res.status(200).json({
          type: 'port',
          mode,
          values: [],
          skipped: values.length,
          status: 'success',
          message: 'All values were duplicates',
        });
      } else if (rules.length < values.length) {
        // Partial success
        res.status(201).json({
          type: 'port',
          mode,
          values: rules,
          skipped: values.length - rules.length,
          status: 'partial_success',
          message: `${rules.length} created, ${values.length - rules.length} duplicate(s) skipped`,
        });
      } else {
        // All created
        res.status(201).json({
          type: 'port',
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
