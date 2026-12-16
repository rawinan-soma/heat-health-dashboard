import { describe, expect, it } from 'vitest';
import { openDb } from './db/client.ts';
import { forecastHour } from './db/schema.ts';
import { expiredSlots } from './forecast-set.ts';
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

const expiredOf = (rows: ReturnType<typeof forecastRow>[]) => {
	const db = openDb(tempDbPath());
	db.insert(forecastHour).values(rows).run();
	return expiredSlots(db, now)
		.all()
		.map((row) => row.scheduledSlot);
};

describe('expiredSlots', () => {
	it('leaves a set fetched exactly 24 hours ago', () => {
		expect(expiredOf([forecastRow(hoursAgo(24), hoursAgo(24))])).toEqual([]);
	});

	it('takes a whole set once its oldest fetch is over 24 hours old, though a retry is newer', () => {
		const slot = hoursAgo(24.5);
		const rows = [
			forecastRow(slot, new Date(hoursAgo(24).getTime() - 1000), '1001'),
			forecastRow(slot, hoursAgo(23.75), '2001')
		];
		expect(expiredOf(rows)).toEqual([slot]);
	});
});
