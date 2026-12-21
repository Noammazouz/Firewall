import {
  CORS_ORIGIN_DENIED_CODE,
  CORS_ORIGIN_DENIED_MESSAGE,
  CorsOriginDeniedError,
} from '../../../../../src/adapters/in/http/middleware/corsErrors';

/**
 * Spec 35a: the error the CORS origin callback raises. `errorHandler` recognises it with
 * `instanceof`, so the prototype chain must survive the TypeScript `extends Error` compile; its
 * message and code are fixed text, never anything taken from the request.
 */
describe('CorsOriginDeniedError', () => {
  it('is an instance of both CorsOriginDeniedError and Error', () => {
    const err = new CorsOriginDeniedError();

    expect(err).toBeInstanceOf(CorsOriginDeniedError);
    expect(err).toBeInstanceOf(Error);
  });

  it('has its own name, the fixed message and the fixed code', () => {
    const err = new CorsOriginDeniedError();

    expect(err.name).toBe('CorsOriginDeniedError');
    expect(err.message).toBe(CORS_ORIGIN_DENIED_MESSAGE);
    expect(err.code).toBe(CORS_ORIGIN_DENIED_CODE);
  });

  it('pins the client-facing code and message', () => {
    expect(CORS_ORIGIN_DENIED_CODE).toBe('CORS_ORIGIN_DENIED');
    expect(CORS_ORIGIN_DENIED_MESSAGE).toBe('Cross-origin request not allowed');
  });
});
