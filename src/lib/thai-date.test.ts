import { describe, expect, it } from 'vitest';
import { forecastDayLabel, thaiDateTime, thaiShortDate } from './thai-date.ts';

describe('thai-date', () => {
	it('writes an instant as Asia/Bangkok wall-clock time in the Buddhist era', () => {
		expect(thaiDateTime(new Date('2026-12-12T23:01:00Z'))).toBe('13 ธ.ค. 2569 06:01 น.');
		expect(thaiDateTime(new Date('2026-12-31T17:00:00Z'))).toBe('1 ม.ค. 2570 00:00 น.');
	});

	it('writes a calendar day with the short month name', () => {
		expect(thaiShortDate('2027-04-05')).toBe('5 เม.ย.');
	});

	it('heads the forecast days: tomorrow by name, later days by date alone', () => {
		const dates = ['2026-12-14', '2026-12-15', '2026-12-16'];
		expect(dates.map((date, index) => forecastDayLabel(index + 1, date))).toEqual([
			'พรุ่งนี้ 14 ธ.ค.',
			'15 ธ.ค.',
			'16 ธ.ค.'
		]);
	});
});
