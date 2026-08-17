import { IPv4Address } from '../../../../src/domain/value-objects/IPv4Address';
import { ValidationError } from '../../../../src/domain/errors/ValidationError';

describe('IPv4Address', () => {
  describe('Valid IP addresses', () => {
    it('should accept valid IPv4 address', () => {
      const ip = new IPv4Address('192.168.1.1');
      expect(ip.toString()).toBe('192.168.1.1');
    });

    it('should accept 0.0.0.0', () => {
      const ip = new IPv4Address('0.0.0.0');
      expect(ip.toString()).toBe('0.0.0.0');
    });

    it('should accept 255.255.255.255', () => {
      const ip = new IPv4Address('255.255.255.255');
      expect(ip.toString()).toBe('255.255.255.255');
    });

    it('should accept 127.0.0.1', () => {
      const ip = new IPv4Address('127.0.0.1');
      expect(ip.toString()).toBe('127.0.0.1');
    });
  });

  describe('Invalid IP addresses', () => {
    it('should reject IP with value > 255', () => {
      expect(() => new IPv4Address('256.1.1.1')).toThrow(ValidationError);
      expect(() => new IPv4Address('256.1.1.1')).toThrow('Invalid IPv4 address: 256.1.1.1');
    });

    it('should reject IP with negative values', () => {
      expect(() => new IPv4Address('-1.1.1.1')).toThrow(ValidationError);
    });

    it('should reject IP with only 3 octets', () => {
      expect(() => new IPv4Address('192.168.1')).toThrow(ValidationError);
    });

    it('should reject IP with 5 octets', () => {
      expect(() => new IPv4Address('192.168.1.1.1')).toThrow(ValidationError);
    });

    it('should reject empty string', () => {
      expect(() => new IPv4Address('')).toThrow(ValidationError);
    });

    it('should reject non-numeric values', () => {
      expect(() => new IPv4Address('abc.def.ghi.jkl')).toThrow(ValidationError);
    });
  });

  describe('Leading zeros validation (security)', () => {
    it('should reject IP with leading zero in one octet', () => {
      expect(() => new IPv4Address('192.168.01.1')).toThrow(ValidationError);
      expect(() => new IPv4Address('192.168.01.1')).toThrow('Invalid IPv4 address: 192.168.01.1');
    });

    it('should reject IP with leading zeros in multiple octets', () => {
      expect(() => new IPv4Address('192.168.001.001')).toThrow(ValidationError);
    });

    it('should reject IP with leading zeros in all octets', () => {
      expect(() => new IPv4Address('001.002.003.004')).toThrow(ValidationError);
    });

    it('should reject IP with double leading zeros', () => {
      expect(() => new IPv4Address('192.168.001.1')).toThrow(ValidationError);
    });

    it('should accept single zero digit (not a leading zero)', () => {
      const ip = new IPv4Address('192.0.2.0');
      expect(ip.toString()).toBe('192.0.2.0');
    });

    it('should validate leading zeros are rejected via isValid', () => {
      expect(IPv4Address.isValid('192.168.01.1')).toBe(false);
      expect(IPv4Address.isValid('001.002.003.004')).toBe(false);
      expect(IPv4Address.isValid('192.168.001.001')).toBe(false);
    });
  });

  describe('Equality', () => {
    it('should be equal for same IP', () => {
      const ip1 = new IPv4Address('192.168.1.1');
      const ip2 = new IPv4Address('192.168.1.1');
      expect(ip1.equals(ip2)).toBe(true);
    });

    it('should not be equal for different IPs', () => {
      const ip1 = new IPv4Address('192.168.1.1');
      const ip2 = new IPv4Address('192.168.1.2');
      expect(ip1.equals(ip2)).toBe(false);
    });
  });

  describe('isValid static method', () => {
    it('should return true for valid IPs', () => {
      expect(IPv4Address.isValid('192.168.1.1')).toBe(true);
      expect(IPv4Address.isValid('0.0.0.0')).toBe(true);
      expect(IPv4Address.isValid('255.255.255.255')).toBe(true);
    });

    it('should return false for invalid IPs', () => {
      expect(IPv4Address.isValid('256.1.1.1')).toBe(false);
      expect(IPv4Address.isValid('192.168.1')).toBe(false);
      expect(IPv4Address.isValid('abc.def.ghi.jkl')).toBe(false);
    });
  });
});
