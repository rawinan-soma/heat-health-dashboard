import { describe, expect, it } from 'vitest';
import { healthOf } from './health.ts';

const HOUR = 60 * 60 * 1000;
const now = new Date('2026-12-13T12:00:00Z');
const fetchedHoursAgo = (hours: number) => new Date(now.getTime() - hours * HOUR);

describe('healthOf', () => {
	it('answers 200 with the set time and the Provinces without data when all is well', () => {
		expect(healthOf({ fetchedAt: fetchedHoursAgo(2), missingProvinces: 1 }, now)).toEqual({
			httpStatus: 200,
			body: {
				status: 'ok',
				problems: [],
				fetchedAt: '2026-12-13T10:00:00.000Z',
				missingProvinces: 1
			}
		});
	});

	it('still answers 200 at exactly 13 hours and exactly 10 Provinces without data', () => {
		const health = healthOf({ fetchedAt: fetchedHoursAgo(13), missingProvinces: 10 }, now);
		expect(health.httpStatus).toBe(200);
	});

	it('answers 503 when the latest set is older than 13 hours', () => {
		const health = healthOf(
			{ fetchedAt: new Date(fetchedHoursAgo(13).getTime() - 1000), missingProvinces: 0 },
			now
		);
		expect(health.httpStatus).toBe(503);
		expect(health.body).toMatchObject({ status: 'unavailable', problems: ['stale'] });
	});

	it('answers 503 when more than 10 Provinces have no data', () => {
		const health = healthOf({ fetchedAt: fetchedHoursAgo(1), missingProvinces: 11 }, now);
		expect(health.httpStatus).toBe(503);
		expect(health.body).toMatchObject({ problems: ['missing-provinces'], missingProvinces: 11 });
	});

	it('names both problems when the set is old and incomplete', () => {
		const health = healthOf({ fetchedAt: fetchedHoursAgo(14), missingProvinces: 30 }, now);
		expect(health.body.problems).toEqual(['stale', 'missing-provinces']);
	});

	it('answers 503 with no forecast set to show', () => {
		expect(healthOf({ fetchedAt: null, missingProvinces: 77 }, now)).toEqual({
			httpStatus: 503,
			body: {
				status: 'unavailable',
				problems: ['no-forecast', 'missing-provinces'],
				fetchedAt: null,
				missingProvinces: 77
			}
		});
	});
});
