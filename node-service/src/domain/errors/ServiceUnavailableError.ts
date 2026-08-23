export class ServiceUnavailableError extends Error {
  constructor(
    message: string,
    public readonly code: string = 'MESSAGE_BROKER_UNAVAILABLE'
  ) {
    super(message);
    this.name = 'ServiceUnavailableError';
    Object.setPrototypeOf(this, ServiceUnavailableError.prototype);
  }
}
