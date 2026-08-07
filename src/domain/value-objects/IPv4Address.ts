import { ValidationError } from '../errors/ValidationError';

export class IPv4Address {
  private readonly value: string;

  constructor(ip: string) {
    if (!IPv4Address.isValid(ip)) {
      throw new ValidationError(`Invalid IPv4 address: ${ip}`, 'INVALID_IPV4');
    }
    this.value = ip;
  }

  static isValid(ip: string): boolean {
    const ipv4Regex =
      /^(25[0-5]|2[0-4][0-9]|1[0-9]{2}|[1-9]?[0-9])\.(25[0-5]|2[0-4][0-9]|1[0-9]{2}|[1-9]?[0-9])\.(25[0-5]|2[0-4][0-9]|1[0-9]{2}|[1-9]?[0-9])\.(25[0-5]|2[0-4][0-9]|1[0-9]{2}|[1-9]?[0-9])$/;
    return ipv4Regex.test(ip);
  }

  toString(): string {
    return this.value;
  }

  equals(other: IPv4Address): boolean {
    return this.value === other.value;
  }
}
