import { describe, expect, it } from 'vitest';
import { dataTimeLine, thaiDateTime, thaiShortDate } from './thai-date.ts';

describe('thai-date', () => {
	it('writes an instant as Asia/Bangkok wall-clock time in the Buddhist era', () => {
		expect(thaiDateTime(new Date('2026-12-12T23:01:00Z'))).toBe('13 ธ.ค. 2569 06.01 น.');
		expect(thaiDateTime(new Date('2026-12-31T17:00:00Z'))).toBe('1 ม.ค. 2570 00.00 น.');
	});

	it('writes a calendar day with the short month name', () => {
		expect(thaiShortDate('2027-04-05')).toBe('5 เม.ย.');
	});
});

describe('dataTimeLine', () => {
	it('gives the day in the Buddhist era and the hour in Asia/Bangkok, apart', () => {
		expect(dataTimeLine(new Date('2027-04-20T04:00:00Z'))).toEqual({
			date: 'ข้อมูล ณ วันที่ 20 เม.ย. 2570',
			time: 'เวลา 11.00 น.'
		});
		expect(dataTimeLine(new Date('2026-12-31T17:00:00Z'))).toEqual({
			date: 'ข้อมูล ณ วันที่ 1 ม.ค. 2570',
			time: 'เวลา 00.00 น.'
		});
	});

	it('is absent without a Data Time', () => {
		expect(dataTimeLine(null)).toBeNull();
	});
});
