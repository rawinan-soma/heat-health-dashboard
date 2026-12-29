import { describe, expect, it } from 'vitest';
import { riskLevel, roundHeatIndex } from './heat-index.ts';
import { hottestProvince } from './hottest-province.ts';
import type { RankedProvince } from './server/dashboard.ts';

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
