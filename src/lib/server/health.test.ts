import { describe, expect, it } from 'vitest';
import { healthOf } from './health.ts';

const HOUR = 60 * 60 * 1000;
const now = new Date('2026-12-13T12:00:00Z');
const hoursAgo = (hours: number) => new Date(now.getTime() - hours * HOUR);
const well = { dataTime: hoursAgo(2), missingProvinces: 1, fetchFailedBanner: false };

describe('healthOf', () => {
	it('answers 200 with the Data Time and the Provinces without data when all is well', () => {
		expect(healthOf(well, now)).toEqual({
			httpStatus: 200,
			body: {
				status: 'ok',
				problems: [],
				dataTime: '2026-12-13T10:00:00.000Z',
				missingProvinces: 1
			}
		});
	});

	it('still answers 200 at exactly 13 hours and exactly 10 Provinces without data', () => {
		const health = healthOf({ ...well, dataTime: hoursAgo(13), missingProvinces: 10 }, now);
		expect(health.httpStatus).toBe(200);
	});

	it('answers 503 when the Data Time is over 13 hours old', () => {
		const dataTime = new Date(hoursAgo(13).getTime() - 1);
		expect(healthOf({ ...well, dataTime }, now)).toMatchObject({
			httpStatus: 503,
			body: { status: 'unavailable', problems: ['stale'] }
		});
	});

	it('answers 503 when Points are unexpired and no slot has set a Data Time', () => {
		expect(healthOf({ ...well, dataTime: null }, now)).toMatchObject({
			httpStatus: 503,
			body: { problems: ['stale'], dataTime: null }
		});
	});

	it('answers 503 when more than 10 Provinces have no data', () => {
		expect(healthOf({ ...well, missingProvinces: 11 }, now)).toMatchObject({
			httpStatus: 503,
			body: { problems: ['missing-provinces'], missingProvinces: 11 }
		});
	});

	it('names both problems when the data is old and incomplete', () => {
		const health = healthOf({ ...well, dataTime: hoursAgo(14), missingProvinces: 30 }, now);
		expect(health.body.problems).toEqual(['stale', 'missing-provinces']);
	});

	it('answers 503 for no forecast, with the Data Time, when every Point has expired', () => {
		const dashboard = { dataTime: hoursAgo(25), missingProvinces: 77, fetchFailedBanner: true };
		expect(healthOf(dashboard, now)).toEqual({
			httpStatus: 503,
			body: {
				status: 'unavailable',
				problems: ['no-forecast', 'missing-provinces'],
				dataTime: '2026-12-12T11:00:00.000Z',
				missingProvinces: 77
			}
		});
	});
});
