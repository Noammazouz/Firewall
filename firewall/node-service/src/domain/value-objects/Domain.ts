import { ValidationError } from '../errors/ValidationError';

export class Domain {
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
    if (!trimmed || trimmed.length === 0) {
      return false;
    }

    if (trimmed.includes('://') || trimmed.includes('/') || trimmed.includes(':')) {
      return false;
    }

    // Must contain at least one dot and have valid labels
    const domainRegex = /^(?!-)[a-zA-Z0-9-]{1,63}(?<!-)(\.[a-zA-Z0-9-]{1,63})+$/;
    return domainRegex.test(trimmed);
  }

  toString(): string {
    return this.value;
  }

  equals(other: Domain): boolean {
    return this.value === other.value;
  }
}
