import { toErrorMessage } from './error-message';

describe('toErrorMessage', () => {
  it('uses the API error shape when present', () => {
    expect(toErrorMessage({ error: { error: 'unauthorized', message: 'no key' } })).toBe('no key');
  });

  it('falls back to the error string if message is missing', () => {
    expect(toErrorMessage({ error: { error: 'unauthorized' } })).toBe('unauthorized');
  });

  it('explains a network failure (status 0)', () => {
    expect(toErrorMessage({ status: 0 })).toContain('Cannot reach the API');
  });

  it('formats an HTTP status error', () => {
    expect(toErrorMessage({ status: 413, message: 'too big' })).toBe('Error 413: too big');
  });

  it('falls back to the message or a default', () => {
    expect(toErrorMessage({ message: 'boom' })).toBe('boom');
    expect(toErrorMessage({})).toBe('Unexpected error');
  });
});
