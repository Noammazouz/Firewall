import { Request } from 'express';
import { ValidationError } from '../../../../domain/errors/ValidationError';

export function extractUserId(req: Request): number {
    const userId = Number(req.headers['x-user-id']);
    if (isNaN(userId) || !userId) {
      throw new ValidationError('User ID is required', 'VALIDATION_ERROR');
    }
    return userId;
}