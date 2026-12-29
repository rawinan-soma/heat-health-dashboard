import { describe, expect, it } from 'vitest';
import { explanations, levelRanges } from './explanations.ts';

describe('levelRanges', () => {
	it('gives the band of each level in words, highest first', () => {
		expect(levelRanges.map(({ label, range }) => `${label} ${range}`)).toEqual([
			'อันตรายมาก ตั้งแต่ 52.0 °C ขึ้นไป',
			'อันตราย 42.0 ถึง 51.9 °C',
			'เตือนภัย 33.0 ถึง 41.9 °C',
			'เฝ้าระวัง 27.0 ถึง 32.9 °C',
			'ปกติ ต่ำกว่า 27.0 °C'
		]);
	});
});

describe('the trend’s explanation', () => {
	/** What it says after the points and the solid line. */
	const dashedLine = (forecastDays: number) =>
		explanations
			.trend(forecastDays)
			.parts.slice(2)
			.map((part) => part.kind === 'text' && part.text);

	it('describes the two days after today, with the source of the second', () => {
		expect(dashedLine(2)).toEqual([
			'เส้นประแสดงวันนี้และอีก 2 วันข้างหน้า โดยค่าของวันนี้และพรุ่งนี้มาจากกรมอุตุนิยมวิทยา ถ้าข้อมูลของพรุ่งนี้ยังมาไม่ถึง 18.00 น. กราฟจะแสดงค่าสูงสุดเท่าที่มี และค่านี้อาจสูงขึ้นในรอบถัดไป',
			'ค่าของวันมะรืนมาจาก WeatherAPI.com เมื่อขึ้นวันใหม่ ระบบจะเปลี่ยนไปใช้ข้อมูลของกรมอุตุนิยมวิทยาสำหรับวันนั้น ค่าบนกราฟจึงอาจเปลี่ยนไป'
		]);
	});

	it('leaves out the day after tomorrow when the chart ends tomorrow', () => {
		expect(dashedLine(1)).toEqual([
			'เส้นประแสดงวันนี้และพรุ่งนี้ โดยค่าของวันนี้และพรุ่งนี้มาจากกรมอุตุนิยมวิทยา ถ้าข้อมูลของพรุ่งนี้ยังมาไม่ถึง 18.00 น. กราฟจะแสดงค่าสูงสุดเท่าที่มี และค่านี้อาจสูงขึ้นในรอบถัดไป'
		]);
	});

	it('describes today alone when the chart ends today', () => {
		expect(dashedLine(0)).toEqual(['เส้นประแสดงวันนี้ โดยค่าของวันนี้มาจากกรมอุตุนิยมวิทยา']);
	});
});
