export class NotFoundError extends Error {
  constructor(
    message: string,
    public readonly code: string = 'NOT_FOUND'
  ) {
    super(message);
    this.name = 'NotFoundError';
    Object.setPrototypeOf(this, NotFoundError.prototype);
  }
}
