import { describe, expect, it } from 'vitest';
import { dataTimeLine, forecastDayLabel, thaiDateTime, thaiShortDate } from './thai-date.ts';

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

describe('dataTimeLine', () => {
	const line = (today: string, dataTime: string | null, hasReading = true) =>
		dataTimeLine({ today, dataTime: dataTime ? new Date(dataTime) : null, hasReading });

	it('gives today and the hour of a Data Time today', () => {
		expect(line('2026-12-13', '2026-12-13T04:00:00Z')).toBe(
			'คาดการณ์สูงสุดวันนี้ 13 ธ.ค. 2569 (ข้อมูล ณ 11.00 น.)'
		);
	});

	it('gives the day of a Data Time before today, without its year', () => {
		expect(line('2026-12-13', '2026-12-12T16:00:00Z')).toBe(
			'คาดการณ์สูงสุดวันนี้ 13 ธ.ค. 2569 (ข้อมูล ณ 12 ธ.ค. 23.00 น.)'
		);
		expect(line('2027-01-01', '2026-12-31T16:00:00Z')).toBe(
			'คาดการณ์สูงสุดวันนี้ 1 ม.ค. 2570 (ข้อมูล ณ 31 ธ.ค. 23.00 น.)'
		);
	});

	it('claims nothing about today when no Province has a reading', () => {
		expect(line('2026-12-13', '2026-12-11T23:00:00Z', false)).toBe('ข้อมูล ณ 12 ธ.ค. 2569 06.00 น.');
		expect(line('2026-12-13', '2026-12-12T23:00:00Z', false)).toBe('ข้อมูล ณ 13 ธ.ค. 2569 06.00 น.');
	});

	it('is absent without a Data Time', () => {
		expect(line('2026-12-13', null)).toBeNull();
		expect(line('2026-12-13', null, false)).toBeNull();
	});
});
