import { ValidationError } from '../errors/ValidationError';

export class Port {
  private static readonly MIN_PORT = 1;
  private static readonly MAX_PORT = 65535;

  private readonly value: number;

  constructor(port: number) {
    if (!Port.isValid(port)) {
      throw new ValidationError(
        `Invalid port: ${port}. Ports must be integers between ${Port.MIN_PORT} and ${Port.MAX_PORT}.`,
        'INVALID_PORT'
      );
    }
    this.value = port;
  }

  static isValid(port: number): boolean {
    return (
      Number.isInteger(port) &&
      port >= Port.MIN_PORT &&
      port <= Port.MAX_PORT
    );
  }

  toNumber(): number {
    return this.value;
  }

  equals(other: Port): boolean {
    return this.value === other.value;
  }
}
