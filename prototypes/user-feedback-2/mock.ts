/** PROTOTYPE: made-up weather for 77 Provinces, put through the site's own Heat Index and levels. */
import { heatIndexC, riskLevel, roundHeatIndex, roundTenth } from '../../src/lib/heat-index.ts';
import { provinces as reference } from '../../src/lib/reference/index.ts';
import { regionOf, regions } from '../../src/lib/reference/regions.ts';
import type { Dashboard, NationalReading, ProvinceToday, RankedProvince } from '../../src/lib/server/dashboard.ts';
import { addDays } from '../../src/lib/server/bangkok-time.ts';

const noise = (n: number) => ((Math.sin(n * 127.1) * 43758.5453) % 1 + 1) % 1;
const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;
const national = (hi: number, maxTempC: number, extra = {}): NationalReading => {
	const nationalHeatIndex = roundHeatIndex(hi);
	return { nationalHeatIndex, riskLevel: riskLevel(nationalHeatIndex), maxTempC: roundTenth(maxTempC), ...extra };
};

function build(today: string, base: Record<string, [number, number]>, spread: number): Dashboard {
	const days = reference.map(({ prov_code, prov_th }) => {
		const [t, rh] = base[regionOf.get(prov_code)!];
		const n = Number(prov_code);
		const tempC = t + (noise(n) - 0.5) * spread;
		return { provCode: prov_code, name: prov_th, tempC, hi: heatIndexC(tempC, rh + (noise(n + 100) - 0.5) * 12) };
	});
	const provinces: ProvinceToday[] = days.map(({ provCode, name, tempC, hi }) => {
		const provinceHeatIndex = roundHeatIndex(hi);
		return { provCode, name, reading: { provinceHeatIndex, riskLevel: riskLevel(provinceHeatIndex), maxTempC: roundTenth(tempC) } };
	});
	const ranking = (provinces as RankedProvince[]).toSorted((a, b) => b.reading.provinceHeatIndex - a.reading.provinceHeatIndex);
	const levelCounts = { 'extreme-danger': 0, danger: 0, warning: 0, watch: 0, normal: 0 };
	for (const { reading } of ranking) levelCounts[reading.riskLevel ?? 'normal']++;
	const hi = mean(days.map((d) => d.hi));
	const temp = mean(days.map((d) => d.tempC));
	return {
		today,
		dataTime: new Date(`${today}T11:00:00+07:00`),
		firstExpiry: null,
		latestRun: null,
		provinces,
		ranking,
		levelCounts,
		regions: regions.map(({ region, name }) => {
			const regionHeatIndex = roundHeatIndex(mean(days.filter((d) => regionOf.get(d.provCode) === region).map((d) => d.hi)));
			return { region, name, reading: { regionHeatIndex, riskLevel: riskLevel(regionHeatIndex) } };
		}),
		national: { date: today, reading: national(hi, temp) },
		forecast: [
			{ date: addDays(today, 1), reading: national(hi - 0.8, temp, { coveredUntil: 14 }), source: 'tmd' },
			{ date: addDays(today, 2), reading: national(hi - 1.7, temp), source: 'weatherapi' }
		],
		trend: [-2.4, -1.6, -1.9, -0.7, 0.4].map((d, i) => ({ date: addDays(today, i - 5), reading: national(hi + d, temp) })),
		missingProvinces: 0,
		fetchFailedBanner: false
	};
}

export const scenarios = {
	hot: { label: 'วันร้อนจัด', data: build('2027-04-20', { north: [38.5, 36], central: [37.5, 47], northeast: [37.5, 40], east: [35, 58], west: [38, 40], south: [33, 62] }, 5) },
	cool: { label: 'วันอากาศเย็น', data: build('2026-12-29', { north: [27, 48], central: [31, 48], northeast: [28.5, 45], east: [31.5, 55], west: [30.5, 50], south: [31, 65] }, 3) }
};
