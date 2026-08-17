import { Response } from 'express';
import { FirewallRule } from '../../../../domain/entities/FirewallRule';

/**
 * Sends appropriate response for add rules operations based on how many rules were created.
 * - 200 OK: All values were duplicates (nothing created)
 * - 201 Created with partial_success: Some created, some skipped
 * - 201 Created with success: All created
 */
export function sendAddRulesResponse(
  res: Response,
  type: string,
  mode: string,
  rules: FirewallRule[],
  inputCount: number
): void {
  if (rules.length === 0) {
    res.status(200).json({
      type,
      mode,
      values: [],
      skipped: inputCount,
      status: 'success',
      message: 'All values were duplicates',
    });
  } else if (rules.length < inputCount) {
    res.status(201).json({
      type,
      mode,
      values: rules,
      skipped: inputCount - rules.length,
      status: 'partial_success',
      message: `${rules.length} created, ${inputCount - rules.length} duplicate(s) skipped`,
    });
  } else {
    res.status(201).json({
      type,
      mode,
      values: rules,
      status: 'success',
    });
  }
}

/**
 * Sends appropriate response for batch operations (delete/update) based on how many IDs were found.
 * - 207 Multi-Status: Some found, some not found
 * - 200 OK: All found and processed
 */
export function sendBatchOperationResponse(
  res: Response,
  results: FirewallRule[],
  requestedIds: number[],
  operationType: 'removed' | 'updated'
): void {
  if (results.length < requestedIds.length) {
    const foundIds = results.map(r => r.id);
    const notFoundIds = requestedIds.filter(id => !foundIds.includes(id));

    res.status(207).json({
      [operationType]: results,
      notFound: notFoundIds,
      status: 'partial_success',
      message: `${results.length} rule(s) ${operationType === 'removed' ? 'deleted' : 'updated'}, ${notFoundIds.length} not found`,
    });
  } else {
    res.status(200).json({
      [operationType]: results,
      status: 'success',
    });
  }
}
