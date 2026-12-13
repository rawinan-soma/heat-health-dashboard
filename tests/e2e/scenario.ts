import type { Page } from '@playwright/test';
import type { FakeForecast } from '../../src/lib/server/testing/fake-weatherapi.ts';
import { points } from '../../src/lib/reference/index.ts';
import type { Coordinates } from '../../src/lib/server/fetch/weatherapi.ts';
import type { MapLevel } from '../../src/lib/map-level.ts';

/**
 * What the fake WeatherAPI answers in the e2e run, and what the page must then show. Every Point
 * gets the recorded Phitsanulok sample unless listed here. The expected values were worked out
 * once from the sample hours with the NWS formula and are pinned so the page is checked against
 * numbers, not against the code that computes them.
 */
const HOT_KHET = '1017';

export const expectedProvinces: Record<
	string,
	{ name: string; level: MapLevel; label: string; heatIndex?: string; maxTemp?: string }
> = {
	'10': {
		name: 'กรุงเทพมหานคร',
		level: 'extreme-danger',
		label: 'อันตรายมาก',
		heatIndex: '59.5',
		maxTemp: '35.8'
	},
	'20': { name: 'ชลบุรี', level: 'danger', label: 'อันตราย', heatIndex: '46.8', maxTemp: '34.0' },
	'65': { name: 'พิษณุโลก', level: 'warning', label: 'เตือนภัย', heatIndex: '37.7', maxTemp: '32.8' },
	'30': { name: 'นครราชสีมา', level: 'watch', label: 'เฝ้าระวัง', heatIndex: '30.7', maxTemp: '28.8' },
	'50': { name: 'เชียงใหม่', level: 'normal', label: 'ปกติ', heatIndex: '24.8', maxTemp: '24.8' },
	'96': { name: 'นราธิวาส', level: 'no-data', label: 'ไม่มีข้อมูล' }
};

const byDistCode: Record<string, FakeForecast> = {
	[HOT_KHET]: { kind: 'sample', tempOffsetC: 3, humidity: 79 },
	'2001': { kind: 'sample', tempOffsetC: 1.2, humidity: 70 },
	'3001': { kind: 'sample', tempOffsetC: -4, humidity: 60 },
	'5001': { kind: 'sample', tempOffsetC: -8 },
	'9601': { kind: 'error', status: 500, code: 0, message: 'Internal application error.' }
};

export function respond(at: Coordinates): FakeForecast {
	const point = points.find((p) => p.lat === at.lat && p.lon === at.lon);
	return (point && byDistCode[point.dist_code]) ?? { kind: 'sample' };
}

/** The tooltip text a Province of `expectedProvinces` must show, whitespace collapsed. */
export function expectedTooltip(provCode: string): string {
	const { name, heatIndex, label, maxTemp } = expectedProvinces[provCode];
	return heatIndex
		? `${name} ดัชนีความร้อน ${heatIndex} °C ระดับ ${label} อุณหภูมิสูงสุด ${maxTemp} °C`
		: `${name} ไม่มีข้อมูล`;
}

/** The colour of the legend swatch for `level`, which every Province at that level must fill with. */
export function legendColour(page: Page, level: string): Promise<string> {
	return page
		.locator(`.legend li[data-level="${level}"] .swatch`)
		.evaluate((node) => getComputedStyle(node).backgroundColor);
}
