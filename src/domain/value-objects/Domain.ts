import { ValidationError } from '../errors/ValidationError';

export class Domain {
  private readonly value: string;

  constructor(domain: string) {
    if (!Domain.isValid(domain)) {
      throw new ValidationError(
        `Invalid domain: ${domain}. Must not include protocol, path, or port.`,
        'INVALID_DOMAIN'
      );
    }
    this.value = domain.toLowerCase();
  }

  static isValid(domain: string): boolean {
    if (!domain || domain.trim().length === 0) {
      return false;
    }

    if (domain.includes('://') || domain.includes('/') || domain.includes(':')) {
      return false;
    }

    // Must contain at least one dot and have valid labels
    const domainRegex = /^(?!-)[a-zA-Z0-9-]{1,63}(?<!-)(\.[a-zA-Z0-9-]{1,63})+$/;
    return domainRegex.test(domain);
  }

  toString(): string {
    return this.value;
  }

  equals(other: Domain): boolean {
    return this.value === other.value;
  }
}
