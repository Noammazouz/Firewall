import { Domain } from '../../../../src/domain/value-objects/Domain';

describe('Domain - ReDoS Security Test', () => {
  it('should not hang on malicious input (ReDoS test)', () => {
    const startTime = Date.now();
    const maliciousInput = 'a.' + 'a.'.repeat(50) + 'x';
    
    try {
      Domain.isValid(maliciousInput);
    } catch {
      // Expected to throw or return false
    }
    
    const elapsed = Date.now() - startTime;
    
    // Should complete in under 100ms (reasonable time for validation)
    // If it takes longer, there's likely a ReDoS vulnerability
    expect(elapsed).toBeLessThan(100);
  });

  it('should handle very long invalid domain efficiently', () => {
    const startTime = Date.now();
    const longInvalidDomain = 'a'.repeat(1000) + '.com';
    
    expect(Domain.isValid(longInvalidDomain)).toBe(false);
    
    const elapsed = Date.now() - startTime;
    expect(elapsed).toBeLessThan(50);
  });
});
