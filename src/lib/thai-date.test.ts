import { describe, expect, it } from 'vitest';
import { forecastDayName, thaiDateTime, thaiShortDate } from './thai-date.ts';

describe('thai-date', () => {
	it('writes an instant as Asia/Bangkok wall-clock time in the Buddhist era', () => {
		expect(thaiDateTime(new Date('2026-12-12T23:01:00Z'))).toBe('13 ธ.ค. 2569 06:01 น.');
		expect(thaiDateTime(new Date('2026-12-31T17:00:00Z'))).toBe('1 ม.ค. 2570 00:00 น.');
	});

	it('writes a calendar day with the short month name', () => {
		expect(thaiShortDate('2027-04-05')).toBe('5 เม.ย.');
	});

	it('names the forecast days', () => {
		expect([1, 2, 3].map(forecastDayName)).toEqual(['พรุ่งนี้', 'มะรืนนี้', 'อีก 3 วัน']);
	});
});
