import { ValidationError } from '../errors/ValidationError';

export class Domain {
  /** 1-63 letters, digits or hyphens, neither starting nor ending with a hyphen. */
  private static readonly LABEL = /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?$/;
  private static readonly DIGITS_ONLY = /^[0-9]+$/;

  private readonly value: string;

  constructor(domain: string) {
    const trimmed = domain.trim();
    if (!Domain.isValid(trimmed)) {
      throw new ValidationError(
        `Invalid domain: ${trimmed}. Must not include protocol, path, or port.`,
        'INVALID_DOMAIN'
      );
    }
    this.value = trimmed.toLowerCase();
  }

  static isValid(domain: string): boolean {
    const trimmed = domain.trim();
    // At least one dot, every label valid (which also refuses a scheme, path or port), and a
    // last label that is not only digits, so nothing shaped like an IPv4 address is a domain.
    const labels = trimmed.split('.');
    return (
      labels.length > 1 &&
      labels.every(label => Domain.LABEL.test(label)) &&
      !Domain.DIGITS_ONLY.test(labels[labels.length - 1])
    );
  }

  toString(): string {
    return this.value;
  }

  equals(other: Domain): boolean {
    return this.value === other.value;
  }
}
