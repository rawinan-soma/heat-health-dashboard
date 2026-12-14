import { describe, expect, it } from 'vitest';
import { retryAfterMs } from './weatherapi.ts';

describe('retryAfterMs', () => {
	it('reads whole seconds and nothing else', () => {
		expect(retryAfterMs('2')).toBe(2000);
		expect(retryAfterMs(' 10 ')).toBe(10_000);
		expect(retryAfterMs(null)).toBeNull();
		expect(retryAfterMs('soon')).toBeNull();
		expect(retryAfterMs('Wed, 21 Oct 2026 07:28:00 GMT')).toBeNull();
	});
});
