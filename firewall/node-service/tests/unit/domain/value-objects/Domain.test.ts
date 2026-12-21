import { Domain } from '../../../../src/domain/value-objects/Domain';
import { ValidationError } from '../../../../src/domain/errors/ValidationError';

describe('Domain', () => {
  describe('Valid domains', () => {
    it('should accept valid domain', () => {
      const domain = new Domain('example.com');
      expect(domain.toString()).toBe('example.com');
    });

    it('should accept subdomain', () => {
      const domain = new Domain('sub.example.com');
      expect(domain.toString()).toBe('sub.example.com');
    });

    it('should accept multi-level subdomain', () => {
      const domain = new Domain('api.v1.example.com');
      expect(domain.toString()).toBe('api.v1.example.com');
    });

    it('should convert to lowercase', () => {
      const domain = new Domain('EXAMPLE.COM');
      expect(domain.toString()).toBe('example.com');
    });

    it('should accept domain with numbers', () => {
      const domain = new Domain('example123.com');
      expect(domain.toString()).toBe('example123.com');
    });

    it('should accept domain with hyphens', () => {
      const domain = new Domain('my-site.com');
      expect(domain.toString()).toBe('my-site.com');
    });
  });

  describe('Invalid domains', () => {
    it('should reject domain with protocol', () => {
      expect(() => new Domain('https://example.com')).toThrow(ValidationError);
      expect(() => new Domain('http://example.com')).toThrow(ValidationError);
    });

    it('should reject domain with path', () => {
      expect(() => new Domain('example.com/path')).toThrow(ValidationError);
    });

    it('should reject domain with port', () => {
      expect(() => new Domain('example.com:8080')).toThrow(ValidationError);
    });

    it('should reject empty string', () => {
      expect(() => new Domain('')).toThrow(ValidationError);
    });

    it('should reject domain starting with hyphen', () => {
      expect(() => new Domain('-example.com')).toThrow(ValidationError);
    });

    it('should reject domain ending with hyphen', () => {
      expect(() => new Domain('example-.com')).toThrow(ValidationError);
    });
  });

  describe('Equality', () => {
    it('should be equal for same domain', () => {
      const domain1 = new Domain('example.com');
      const domain2 = new Domain('example.com');
      expect(domain1.equals(domain2)).toBe(true);
    });

    it('should be equal regardless of case', () => {
      const domain1 = new Domain('EXAMPLE.COM');
      const domain2 = new Domain('example.com');
      expect(domain1.equals(domain2)).toBe(true);
    });

    it('should not be equal for different domains', () => {
      const domain1 = new Domain('example.com');
      const domain2 = new Domain('example.org');
      expect(domain1.equals(domain2)).toBe(false);
    });
  });

  describe('isValid static method', () => {
    it('should return true for valid domains', () => {
      expect(Domain.isValid('example.com')).toBe(true);
      expect(Domain.isValid('sub.example.com')).toBe(true);
      expect(Domain.isValid('my-site.com')).toBe(true);
    });

    it('should return false for invalid domains', () => {
      expect(Domain.isValid('https://example.com')).toBe(false);
      expect(Domain.isValid('example.com/path')).toBe(false);
      expect(Domain.isValid('example.com:8080')).toBe(false);
      expect(Domain.isValid('')).toBe(false);
    });
  });

  describe('Whitespace handling', () => {
    it('should trim leading and trailing whitespace', () => {
      const domain = new Domain('  example.com  ');
      expect(domain.toString()).toBe('example.com');
    });

    it('should trim tabs and newlines', () => {
      const domain = new Domain('\texample.com\n');
      expect(domain.toString()).toBe('example.com');
    });

    it('should reject whitespace-only strings', () => {
      expect(() => new Domain('   ')).toThrow(ValidationError);
      expect(() => new Domain('\t\n')).toThrow(ValidationError);
    });

    it('should validate trimmed domain correctly', () => {
      expect(Domain.isValid('  example.com  ')).toBe(true);
      expect(Domain.isValid('  ')).toBe(false);
    });
  });
});
