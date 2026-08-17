import { Port } from '../../../../src/domain/value-objects/Port';
import { ValidationError } from '../../../../src/domain/errors/ValidationError';

describe('Port', () => {
  describe('Valid ports', () => {
    it('should accept port 1', () => {
      const port = new Port(1);
      expect(port.toNumber()).toBe(1);
    });

    it('should accept port 65535', () => {
      const port = new Port(65535);
      expect(port.toNumber()).toBe(65535);
    });

    it('should accept common ports', () => {
      expect(new Port(80).toNumber()).toBe(80);
      expect(new Port(443).toNumber()).toBe(443);
      expect(new Port(22).toNumber()).toBe(22);
      expect(new Port(3000).toNumber()).toBe(3000);
    });
  });

  describe('Invalid ports', () => {
    it('should reject port 0', () => {
      expect(() => new Port(0)).toThrow(ValidationError);
      expect(() => new Port(0)).toThrow('Invalid port: 0');
    });

    it('should reject port > 65535', () => {
      expect(() => new Port(65536)).toThrow(ValidationError);
      expect(() => new Port(70000)).toThrow(ValidationError);
    });

    it('should reject negative ports', () => {
      expect(() => new Port(-1)).toThrow(ValidationError);
      expect(() => new Port(-100)).toThrow(ValidationError);
    });

    it('should reject non-integer ports', () => {
      expect(() => new Port(80.5)).toThrow(ValidationError);
      expect(() => new Port(3.14)).toThrow(ValidationError);
    });
  });

  describe('Equality', () => {
    it('should be equal for same port', () => {
      const port1 = new Port(80);
      const port2 = new Port(80);
      expect(port1.equals(port2)).toBe(true);
    });

    it('should not be equal for different ports', () => {
      const port1 = new Port(80);
      const port2 = new Port(443);
      expect(port1.equals(port2)).toBe(false);
    });
  });

  describe('isValid static method', () => {
    it('should return true for valid ports', () => {
      expect(Port.isValid(1)).toBe(true);
      expect(Port.isValid(80)).toBe(true);
      expect(Port.isValid(65535)).toBe(true);
    });

    it('should return false for invalid ports', () => {
      expect(Port.isValid(0)).toBe(false);
      expect(Port.isValid(65536)).toBe(false);
      expect(Port.isValid(-1)).toBe(false);
      expect(Port.isValid(80.5)).toBe(false);
    });
  });
});
