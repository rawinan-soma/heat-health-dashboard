import { describe, expect, it } from 'vitest';
import { heatIndexC, riskLevel, roundHeatIndex, type RiskLevel } from './heat-index.ts';
import reference from './heat-index.reference.json' with { type: 'json' };
import nwsTable from './nws-heat-index-table.json' with { type: 'json' };

const cToF = (c: number) => (c * 9) / 5 + 32;
const fToC = (f: number) => ((f - 32) * 5) / 9;

describe('heatIndexC', () => {
	it.each(reference)(
		'$branch: $temp_c °C, RH $humidity % → $heat_index_c °C ($source)',
		({ temp_c, humidity, heat_index_c }) => {
			expect(Math.abs(heatIndexC(temp_c, humidity) - heat_index_c)).toBeLessThanOrEqual(0.01);
		}
	);

	it('covers every branch of the NWS algorithm in the reference fixture', () => {
		expect(new Set(reference.map((row) => row.branch))).toEqual(
			new Set(['simple', 'rothfusz', 'low-humidity adjustment', 'high-humidity adjustment'])
		);
	});

	it('gives the Department of Health Phrae example: 35.8 °C, RH 79 % → 59.5 °C', () => {
		expect(roundHeatIndex(heatIndexC(35.8, 79))).toBe(59.5);
	});

	const cells = Object.entries(nwsTable.rows_by_humidity).flatMap(([humidity, row]) =>
		row.map((chartF, i) => ({
			humidity: Number(humidity),
			tempF: nwsTable.first_temp_f + i * nwsTable.temp_step_f,
			chartF
		}))
	);

	it('has the whole NWS chart: 135 cells from 80 to 110 °F and RH 40 to 100 %', () => {
		expect(cells).toHaveLength(135);
	});

	// The NWS regression misses these chart cells by more than 0.6 °F: six from the high-humidity
	// adjustment, 90 °F / 70 % from the polynomial itself. The owner chose (#16) to pin each one at
	// its computed value instead of loosening the tolerance for the whole chart.
	const knownDeviations = new Map([
		['90/70', 105.92],
		['82/90', 91.99],
		['80/95', 87.8],
		['82/95', 93.97],
		['84/95', 100.88],
		['80/100', 89.29],
		['82/100', 96.04]
	]);
	const key = (cell: { tempF: number; humidity: number }) => `${cell.tempF}/${cell.humidity}`;

	it.each(cells.filter((cell) => !knownDeviations.has(key(cell))))(
		'NWS chart $tempF °F, RH $humidity % → $chartF °F within ±0.6 °F',
		(cell) => {
			const computedF = cToF(heatIndexC(fToC(cell.tempF), cell.humidity));
			expect(Math.abs(computedF - cell.chartF)).toBeLessThanOrEqual(0.6);
		}
	);

	it.each(cells.filter((cell) => knownDeviations.has(key(cell))))(
		'NWS chart $tempF °F, RH $humidity % → $chartF °F: known deviation, pinned',
		(cell) => {
			const computedF = cToF(heatIndexC(fToC(cell.tempF), cell.humidity));
			expect(computedF).toBeCloseTo(knownDeviations.get(key(cell))!, 2);
			expect(Math.abs(computedF - cell.chartF)).toBeLessThanOrEqual(2.3);
		}
	);

	it('finds every pinned deviation in the chart', () => {
		expect(cells.filter((cell) => knownDeviations.has(key(cell)))).toHaveLength(
			knownDeviations.size
		);
	});
});

describe('roundHeatIndex', () => {
	it.each([
		[32.95, 33.0],
		[41.94, 41.9],
		[41.95, 42.0],
		[26.94, 26.9],
		[51.96, 52.0]
	])('rounds %f half up to %f', (raw, rounded) => {
		expect(roundHeatIndex(raw)).toBe(rounded);
	});
});

describe('riskLevel', () => {
	it.each<[number, RiskLevel | null]>([
		[26.9, null],
		[27.0, 'watch'],
		[32.9, 'watch'],
		[33.0, 'warning'],
		[41.9, 'warning'],
		[42.0, 'danger'],
		[51.9, 'danger'],
		[52.0, 'extreme-danger']
	])('classifies %f as %s', (value, level) => {
		expect(riskLevel(roundHeatIndex(value))).toBe(level);
	});

	it('classifies the rounded value, so the number shown always matches its level', () => {
		expect(riskLevel(roundHeatIndex(32.95))).toBe('warning');
		expect(riskLevel(roundHeatIndex(41.94))).toBe('warning');
		expect(riskLevel(roundHeatIndex(41.95))).toBe('danger');
	});
});
