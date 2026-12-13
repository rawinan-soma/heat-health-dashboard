import { describe, expect, it } from 'vitest';
import { dateBkk, scheduledSlotAt } from './bangkok-time.ts';

describe('dateBkk', () => {
	it('gives the Asia/Bangkok day, which starts at 17:00 UTC', () => {
		expect(dateBkk(new Date('2026-12-13T16:59:59Z'))).toBe('2026-12-13');
		expect(dateBkk(new Date('2026-12-13T17:00:00Z'))).toBe('2026-12-14');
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
