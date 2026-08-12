import { DomainError } from '../../src/common/errors/domain-error';

/**
 * Asserts Promise.allSettled booking races: exactly one fulfilled winner;
 * every rejection is a DomainError (optionally with an expected code).
 */
export function assertSingleWinner(
  results: PromiseSettledResult<unknown>[],
  expectedLoserCode?: string,
): { winner: unknown; losers: DomainError[] } {
  const fulfilled = results.filter(
    (r): r is PromiseFulfilledResult<unknown> => r.status === 'fulfilled',
  );
  const rejected = results.filter(
    (r): r is PromiseRejectedResult => r.status === 'rejected',
  );

  expect(fulfilled).toHaveLength(1);
  expect(rejected).toHaveLength(results.length - 1);

  const losers = rejected.map((r) => {
    const err = r.reason as DomainError;
    expect(err).toBeInstanceOf(DomainError);
    if (expectedLoserCode !== undefined) {
      expect(err.code).toBe(expectedLoserCode);
    }
    return err;
  });

  return { winner: fulfilled[0].value, losers };
}
