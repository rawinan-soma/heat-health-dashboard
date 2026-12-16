import { describe, expect, it } from 'vitest';
import { addDays, dateBkk, hourBkk, hourlySlotAt, scheduledSlotAt } from './bangkok-time.ts';

describe('dateBkk', () => {
	it('gives the Asia/Bangkok day, which starts at 17:00 UTC', () => {
		expect(dateBkk(new Date('2026-12-13T16:59:59Z'))).toBe('2026-12-13');
		expect(dateBkk(new Date('2026-12-13T17:00:00Z'))).toBe('2026-12-14');
	});
});

describe('hourBkk', () => {
	it('gives the Asia/Bangkok hour, which is 0 at 17:00 UTC', () => {
		expect(hourBkk(new Date('2026-12-13T03:00:00Z'))).toBe(10);
		expect(hourBkk(new Date('2026-12-13T11:59:59Z'))).toBe(18);
		expect(hourBkk(new Date('2026-12-13T17:00:00Z'))).toBe(0);
	});
});

describe('addDays', () => {
	it('counts calendar days across a month, a year and a leap day', () => {
		expect(addDays('2026-12-13', 0)).toBe('2026-12-13');
		expect(addDays('2026-12-30', 2)).toBe('2027-01-01');
		expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
	});
});

describe('hourlySlotAt', () => {
	it.each([
		['2026-12-13T16:00:00.000Z', '2026-12-13T16:00:00Z'],
		['2026-12-13T16:59:59.999Z', '2026-12-13T16:00:00Z'],
		['2026-12-13T17:00:00.000Z', '2026-12-13T17:00:00Z']
	])('gives the top of the hour: %s belongs to %s', (now, slot) => {
		expect(hourlySlotAt(new Date(now))).toEqual(new Date(slot));
	});
});

describe('scheduledSlotAt', () => {
	it.each([
		['2026-12-13T23:00:00Z', '2026-12-13T23:00:00Z', '06:00 on the dot'],
		['2026-12-14T00:12:34Z', '2026-12-13T23:00:00Z', '07:12, within the 06:00 slot'],
		['2026-12-14T10:59:59Z', '2026-12-13T23:00:00Z', 'just before 18:00'],
		['2026-12-14T11:20:00Z', '2026-12-14T11:00:00Z', '18:20'],
		['2026-12-14T17:30:00Z', '2026-12-14T11:00:00Z', '00:30 the next day']
	])('puts %s in the slot of %s (%s, Asia/Bangkok)', (now, slot) => {
		expect(scheduledSlotAt(new Date(now))).toEqual(new Date(slot));
	});
});
