import { describe, expect, it } from 'vitest';
import { openDb } from './db/client.ts';
import { forecastHour } from './db/schema.ts';
import { latestForecastSet } from './forecast-set.ts';
import { tempDbPath } from './testing/temp-db.ts';

const HOUR = 60 * 60 * 1000;
const now = new Date('2026-12-13T11:00:00Z');
const hoursAgo = (hours: number) => new Date(now.getTime() - hours * HOUR);

function forecastRow(scheduledSlot: Date, fetchedAt: Date, pointId = '1001') {
	return {
		pointId,
		timeEpoch: Math.floor(fetchedAt.getTime() / 1000),
		dateBkk: '2026-12-13',
		fetchedAt,
		scheduledSlot,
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

	it('picks the set of the latest scheduled slot', () => {
		const db = openDb(tempDbPath());
		const morning = hoursAgo(5);
		const lastEvening = hoursAgo(17);
		db.insert(forecastHour)
			.values([forecastRow(lastEvening, hoursAgo(1)), forecastRow(morning, hoursAgo(4.5))])
			.run();
		expect(latestForecastSet(db, () => now)).toEqual({
			scheduledSlot: morning,
			fetchedAt: hoursAgo(4.5),
			expiresAt: hoursAgo(4.5 - 24)
		});
	});

	it('counts a retry in the same slot as the same set, dated and expiring by its oldest hours', () => {
		const db = openDb(tempDbPath());
		const slot = hoursAgo(5);
		db.insert(forecastHour)
			.values([forecastRow(slot, hoursAgo(5), '1001'), forecastRow(slot, hoursAgo(4.5), '1002')])
			.run();
		expect(latestForecastSet(db, () => now)).toEqual({
			scheduledSlot: slot,
			fetchedAt: hoursAgo(5),
			expiresAt: hoursAgo(5 - 24)
		});
	});

	it('still shows a set fetched exactly 24 hours ago', () => {
		const db = openDb(tempDbPath());
		db.insert(forecastHour)
			.values(forecastRow(hoursAgo(24), hoursAgo(24)))
			.run();
		expect(latestForecastSet(db, () => now)).toEqual({
			scheduledSlot: hoursAgo(24),
			fetchedAt: hoursAgo(24),
			expiresAt: now
		});
	});

	it('drops a set as a whole once its oldest fetch is over 24 hours old', () => {
		const db = openDb(tempDbPath());
		const slot = hoursAgo(24.5);
		db.insert(forecastHour)
			.values([
				forecastRow(slot, new Date(hoursAgo(24).getTime() - 1000), '1001'),
				forecastRow(slot, hoursAgo(23.75), '1002')
			])
			.run();
		expect(latestForecastSet(db, () => now)).toBeNull();
	});

	it('has no forecast set once every set is older than 24 hours', () => {
		const db = openDb(tempDbPath());
		const expired = new Date(hoursAgo(24).getTime() - 1000);
		db.insert(forecastHour).values(forecastRow(expired, expired)).run();
		expect(latestForecastSet(db, () => now)).toBeNull();
	});
});
