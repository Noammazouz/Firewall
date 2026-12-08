import {
  BodyParserErrorType,
  isBodyParserError,
} from '../../../../../src/adapters/in/http/middleware/bodyParserErrors';

/**
 * Spec 26: the type guard reads `type` and `status` only, and accepts exactly the two
 * body-parser error types errorHandler answers. Anything else must fall through to the
 * existing branches (and ultimately the generic 500).
 */
describe('isBodyParserError', () => {
  it.each([
    ['a parse failure', { type: BodyParserErrorType.ParseFailed, status: 400 }],
    ['an oversized body', { type: BodyParserErrorType.TooLarge, status: 413 }],
  ])('accepts %s', (_label, err) => {
    expect(isBodyParserError(err)).toBe(true);
  });

  it('accepts a real Error carrying body-parser fields', () => {
    const err = Object.assign(new Error('Unexpected token'), {
      type: BodyParserErrorType.ParseFailed,
      status: 400,
    });
    expect(isBodyParserError(err)).toBe(true);
  });

  it.each([
    ['undefined', undefined],
    ['null', null],
    ['a thrown string', 'entity.parse.failed'],
    ['a plain Error', new Error('boom')],
    ['an object without status', { type: BodyParserErrorType.ParseFailed }],
    ['an object without type', { status: 400 }],
    ['another body-parser type', { type: 'charset.unsupported', status: 415 }],
    ['a non-string type', { type: 400, status: 400 }],
    ['a non-number status', { type: BodyParserErrorType.ParseFailed, status: '400' }],
  ])('rejects %s', (_label, err) => {
    expect(isBodyParserError(err)).toBe(false);
  });
});
