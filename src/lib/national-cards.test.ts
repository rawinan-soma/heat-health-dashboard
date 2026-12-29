import { describe, expect, it } from 'vitest';
import { riskLevel, roundHeatIndex } from './heat-index.ts';
import { hottestProvince, levelCards } from './national-cards.ts';
import type { Dashboard, RankedProvince } from './server/dashboard.ts';

describe('levelCards', () => {
	const cards = (counts: Partial<Dashboard['levelCounts']>) =>
		levelCards({
			'extreme-danger': 0,
			danger: 0,
			warning: 0,
			watch: 0,
			normal: 0,
			...counts
		}).map(({ level, provinces }) => [level, provinces]);

	it.each([
		{
			day: 'every level present',
			counts: { 'extreme-danger': 3, danger: 9, warning: 40, watch: 20, normal: 5 },
			shown: [
				['extreme-danger', 3],
				['danger', 9]
			]
		},
		{
			day: 'two levels present with an empty one between them',
			counts: { 'extreme-danger': 2, warning: 75 },
			shown: [
				['extreme-danger', 2],
				['warning', 75]
			]
		},
		{
			day: 'the highest and the lowest level present',
			counts: { 'extreme-danger': 1, watch: 76 },
			shown: [
				['extreme-danger', 1],
				['watch', 76]
			]
		},
		{
			day: 'the two lowest levels present',
			counts: { warning: 10, watch: 60, normal: 7 },
			shown: [
				['warning', 10],
				['watch', 60]
			]
		},
		{
			day: 'only อันตรายมาก',
			counts: { 'extreme-danger': 77 },
			shown: [
				['extreme-danger', 77],
				['danger', 0]
			]
		},
		{
			day: 'only อันตราย',
			counts: { danger: 70, normal: 7 },
			shown: [
				['extreme-danger', 0],
				['danger', 70]
			]
		},
		{
			day: 'only เตือนภัย',
			counts: { warning: 77 },
			shown: [
				['danger', 0],
				['warning', 77]
			]
		},
		{
			day: 'only เฝ้าระวัง',
			counts: { watch: 1, normal: 76 },
			shown: [
				['warning', 0],
				['watch', 1]
			]
		},
		{
			day: 'every reading ปกติ',
			counts: { normal: 77 },
			shown: [
				['warning', 0],
				['watch', 0]
			]
		},
		{
			day: 'no reading',
			counts: {},
			shown: [
				['extreme-danger', null],
				['danger', null]
			]
		}
	])('$day', ({ counts, shown }) => {
		expect(cards(counts)).toEqual(shown);
	});
});

describe('hottestProvince', () => {
	const ranked = (name: string, heatIndex: number): RankedProvince => {
		const provinceHeatIndex = roundHeatIndex(heatIndex);
		return {
			provCode: name,
			name,
			reading: { provinceHeatIndex, riskLevel: riskLevel(provinceHeatIndex), maxTempC: 35 }
		};
	};

	it('names the first of the ranking alone when no other Province has its value', () => {
		const [bangkok, chonburi] = [ranked('กรุงเทพมหานคร', 53.1), ranked('ชลบุรี', 53)];
		expect(hottestProvince([bangkok, chonburi])).toEqual({ province: bangkok, tied: 0 });
	});

	it('counts the other Provinces with the same rounded value, without the named one', () => {
		const ranking = [
			ranked('กรุงเทพมหานคร', 53.14),
			ranked('ชลบุรี', 53.11),
			ranked('ตราด', 53.05),
			ranked('ระยอง', 53.04)
		];
		expect(hottestProvince(ranking)).toEqual({ province: ranking[0], tied: 2 });
	});

	it('names a hottest Province at ปกติ', () => {
		const chiangMai = ranked('เชียงใหม่', 24.6);
		expect(hottestProvince([chiangMai])?.province.reading.riskLevel).toBeNull();
		expect(hottestProvince([chiangMai])).toEqual({ province: chiangMai, tied: 0 });
	});

	it('is null when no Province has a reading', () => {
		expect(hottestProvince([])).toBeNull();
	});
});
