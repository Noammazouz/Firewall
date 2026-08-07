import { CheckHealthUseCase } from '../../../../src/application/use-cases/CheckHealthUseCase';

describe('CheckHealthUseCase', () => {
  it('should return ok status', () => {
    const useCase = new CheckHealthUseCase();
    const result = useCase.execute();

    expect(result.status).toBe('ok');
    expect(result).toEqual({ status: 'ok' });
  });

  it('should always return ok status', () => {
    const useCase = new CheckHealthUseCase();
    
    // Call multiple times to verify consistency
    for (let i = 0; i < 3; i++) {
      const result = useCase.execute();
      expect(result.status).toBe('ok');
    }
  });
});
