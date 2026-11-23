import { readFileSync } from 'fs';
import { join } from 'path';
import { IPv4Address } from '../../../src/domain/value-objects/IPv4Address';
import { Domain } from '../../../src/domain/value-objects/Domain';
import { Port } from '../../../src/domain/value-objects/Port';

/**
 * Cross-language contract (Project 9, plan ruling 10): the same cases are asserted by
 * python-rule-service/tests/unit/test_value_object_contract.py. If the two services ever
 * disagree about what a valid IP / domain / port is, one of the two tests goes red.
 */
interface ContractCase {
  input: unknown;
  valid: boolean;
  normalized: string | number | null;
  note: string;
}

interface ContractFile {
  ipv4: ContractCase[];
  domain: ContractCase[];
  port: ContractCase[];
}

const contract: ContractFile = JSON.parse(
  readFileSync(join(__dirname, '../../../../contracts/value-object-cases.json'), 'utf-8')
) as ContractFile;

describe('value-object contract (shared with the Python service)', () => {
  it('has at least 15 cases per type', () => {
    expect(contract.ipv4.length).toBeGreaterThanOrEqual(15);
    expect(contract.domain.length).toBeGreaterThanOrEqual(15);
    expect(contract.port.length).toBeGreaterThanOrEqual(15);
  });

  describe('IPv4Address', () => {
    it.each(contract.ipv4.map((c) => [c.note, c] as const))('%s', (_note, c) => {
      const input = c.input as string;
      expect(IPv4Address.isValid(input)).toBe(c.valid);
      if (c.valid) {
        expect(new IPv4Address(input).toString()).toBe(c.normalized);
      } else {
        expect(() => new IPv4Address(input)).toThrow();
      }
    });
  });

  describe('Domain', () => {
    it.each(contract.domain.map((c) => [c.note, c] as const))('%s', (_note, c) => {
      const input = c.input as string;
      expect(Domain.isValid(input)).toBe(c.valid);
      if (c.valid) {
        expect(new Domain(input).toString()).toBe(c.normalized);
      } else {
        expect(() => new Domain(input)).toThrow();
      }
    });
  });

  describe('Port', () => {
    it.each(contract.port.map((c) => [c.note, c] as const))('%s', (_note, c) => {
      const input = c.input as number;
      expect(Port.isValid(input)).toBe(c.valid);
      if (c.valid) {
        expect(new Port(input).toNumber()).toBe(c.normalized);
      } else {
        expect(() => new Port(input)).toThrow();
      }
    });
  });
});
