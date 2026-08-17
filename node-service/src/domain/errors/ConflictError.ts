export class ConflictError extends Error {
  constructor(
    message: string,
    public readonly code: string = 'CONFLICT'
  ) {
    super(message);
    this.name = 'ConflictError';
    Object.setPrototypeOf(this, ConflictError.prototype);
  }
}
