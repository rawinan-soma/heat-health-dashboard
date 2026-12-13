import { describe, expect, it } from 'vitest';
import { openDb } from './db/client.ts';
import { forecastHour } from './db/schema.ts';
import { latestForecastSet } from './forecast-set.ts';
import { tempDbPath } from './testing/temp-db.ts';

const HOUR = 60 * 60 * 1000;
const now = new Date('2026-12-13T11:00:00Z');

function seedForecast(fetchedAt: Date) {
	return {
		pointId: '1001',
		timeEpoch: Math.floor(fetchedAt.getTime() / 1000),
		dateBkk: '2026-12-13',
		fetchedAt,
		scheduledSlot: fetchedAt,
		tempC: 33,
		humidity: 60,
		heatindexC: 38
	};
}

describe('latestForecastSet', () => {
	it('has no forecast set on an empty database', () => {
		const db = openDb(tempDbPath());
		expect(latestForecastSet(db, () => now)).toBeNull();
	});

	it('picks the newest set that is younger than 24 hours', () => {
		const db = openDb(tempDbPath());
		const older = new Date(now.getTime() - 12 * HOUR);
		const newer = new Date(now.getTime() - 1 * HOUR);
		db.insert(forecastHour)
			.values([seedForecast(older), seedForecast(newer)])
			.run();
		expect(latestForecastSet(db, () => now)).toEqual({ fetchedAt: newer });
	});

	it('has no forecast set once every set is older than 24 hours', () => {
		const db = openDb(tempDbPath());
		db.insert(forecastHour)
			.values(seedForecast(new Date(now.getTime() - 24 * HOUR)))
			.run();
		expect(latestForecastSet(db, () => now)).toBeNull();
	});
});
