"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const Domain_1 = require("../../../src/domain/value-objects/Domain");
const ValidationError_1 = require("../../../src/domain/errors/ValidationError");
describe('Domain', () => {
    describe('Valid domains', () => {
        it('should accept valid domain', () => {
            const domain = new Domain_1.Domain('example.com');
            expect(domain.toString()).toBe('example.com');
        });
        it('should accept subdomain', () => {
            const domain = new Domain_1.Domain('sub.example.com');
            expect(domain.toString()).toBe('sub.example.com');
        });
        it('should accept multi-level subdomain', () => {
            const domain = new Domain_1.Domain('api.v1.example.com');
            expect(domain.toString()).toBe('api.v1.example.com');
        });
        it('should convert to lowercase', () => {
            const domain = new Domain_1.Domain('EXAMPLE.COM');
            expect(domain.toString()).toBe('example.com');
        });
        it('should accept domain with numbers', () => {
            const domain = new Domain_1.Domain('example123.com');
            expect(domain.toString()).toBe('example123.com');
        });
        it('should accept domain with hyphens', () => {
            const domain = new Domain_1.Domain('my-site.com');
            expect(domain.toString()).toBe('my-site.com');
        });
    });
    describe('Invalid domains', () => {
        it('should reject domain with protocol', () => {
            expect(() => new Domain_1.Domain('https://example.com')).toThrow(ValidationError_1.ValidationError);
            expect(() => new Domain_1.Domain('http://example.com')).toThrow(ValidationError_1.ValidationError);
        });
        it('should reject domain with path', () => {
            expect(() => new Domain_1.Domain('example.com/path')).toThrow(ValidationError_1.ValidationError);
        });
        it('should reject domain with port', () => {
            expect(() => new Domain_1.Domain('example.com:8080')).toThrow(ValidationError_1.ValidationError);
        });
        it('should reject empty string', () => {
            expect(() => new Domain_1.Domain('')).toThrow(ValidationError_1.ValidationError);
        });
        it('should reject domain starting with hyphen', () => {
            expect(() => new Domain_1.Domain('-example.com')).toThrow(ValidationError_1.ValidationError);
        });
        it('should reject domain ending with hyphen', () => {
            expect(() => new Domain_1.Domain('example-.com')).toThrow(ValidationError_1.ValidationError);
        });
    });
    describe('Equality', () => {
        it('should be equal for same domain', () => {
            const domain1 = new Domain_1.Domain('example.com');
            const domain2 = new Domain_1.Domain('example.com');
            expect(domain1.equals(domain2)).toBe(true);
        });
        it('should be equal regardless of case', () => {
            const domain1 = new Domain_1.Domain('EXAMPLE.COM');
            const domain2 = new Domain_1.Domain('example.com');
            expect(domain1.equals(domain2)).toBe(true);
        });
        it('should not be equal for different domains', () => {
            const domain1 = new Domain_1.Domain('example.com');
            const domain2 = new Domain_1.Domain('example.org');
            expect(domain1.equals(domain2)).toBe(false);
        });
    });
    describe('isValid static method', () => {
        it('should return true for valid domains', () => {
            expect(Domain_1.Domain.isValid('example.com')).toBe(true);
            expect(Domain_1.Domain.isValid('sub.example.com')).toBe(true);
            expect(Domain_1.Domain.isValid('my-site.com')).toBe(true);
        });
        it('should return false for invalid domains', () => {
            expect(Domain_1.Domain.isValid('https://example.com')).toBe(false);
            expect(Domain_1.Domain.isValid('example.com/path')).toBe(false);
            expect(Domain_1.Domain.isValid('example.com:8080')).toBe(false);
            expect(Domain_1.Domain.isValid('')).toBe(false);
        });
    });
});
//# sourceMappingURL=Domain.test.js.map