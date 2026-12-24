import type { Failure } from '../types';

/** Unwraps a result that the test expects to succeed. */
export function ok<T extends object>(result: T): Exclude<T, Failure> {
  if ('error' in result) throw new Error(`Unexpected ${JSON.stringify(result.error)}`);
  return result as Exclude<T, Failure>;
}
