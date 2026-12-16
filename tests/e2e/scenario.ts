import type { Page } from '@playwright/test';
import type { FakeAnswer, Respond } from '../../src/lib/server/testing/fake-weatherapi.ts';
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

/**
 * The national cards for that answer, worked out once with the NWS formula in
 * docs/research/heat_index_compare.py over the 76 Provinces with a reading (Narathiwat has none):
 * the means of the unrounded Province values, rounded after. `days` are the three days after
 * today, as a set fetched with three forecast days holds them.
 */
export const expectedNational = {
	fetchedAt: '13 ธ.ค. 2569 06:01 น.',
	today: { maxTemp: '32.7', heatIndex: '37.8', label: 'เตือนภัย' },
	days: [
		{ heading: 'พรุ่งนี้ 14 ธ.ค.', heatIndex: '38.1', label: 'เตือนภัย' },
		{ heading: '15 ธ.ค.', heatIndex: '36.6', label: 'เตือนภัย' },
		{ heading: '16 ธ.ค.', heatIndex: '36.4', label: 'เตือนภัย' }
	]
};

/**
 * The forecast card texts, whitespace collapsed, when the page shows `shown` days from a set
 * fetched with `fetched` forecast days: a day past the set has no data.
 */
export function expectedForecastCards(shown: number, fetched: number): string[] {
	return expectedNational.days
		.slice(0, shown)
		.map(({ heading, heatIndex, label }, index) =>
			index < fetched ? `${heading} ${heatIndex} °C ${label}` : `${heading} — ไม่มีข้อมูล`
		);
}

/** Today's two national card texts, whitespace collapsed. */
export function expectedTodayCards(): { maxTemp: string; heatIndex: string } {
	const { maxTemp, heatIndex, label } = expectedNational.today;
	return {
		maxTemp: `อุณหภูมิสูงสุด ${maxTemp} °C (เฉลี่ยทั้งประเทศ)`,
		heatIndex: `ดัชนีความร้อนสูงสุด ${heatIndex} °C (เฉลี่ยทั้งประเทศ) ${label}`
	};
}

const byDistCode: Record<string, FakeAnswer> = {
	[HOT_KHET]: { kind: 'sample', tempOffsetC: 3, humidity: 79 },
	'2001': { kind: 'sample', tempOffsetC: 1.2, humidity: 70 },
	'3001': { kind: 'sample', tempOffsetC: -4, humidity: 60 },
	'5001': { kind: 'sample', tempOffsetC: -8 },
	'9601': { kind: 'error', status: 500, code: 0, message: 'Internal application error.' }
};

export function respond(at: Coordinates): FakeAnswer {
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

/**
 * The trend database's answers: every Point gets the recorded samples, its history moved warmer or
 * cooler by the day, so each trend day differs. Every Point reads the same, so each National Heat
 * Index is the sample day's highest Heat Index at that offset, worked out once with the NWS
 * formula in docs/research/heat_index_compare.py and rounded half up.
 */
const trendOffsetC: Record<string, number> = {
	'2026-12-08': -1.5,
	'2026-12-09': 0,
	'2026-12-11': 1,
	'2026-12-12': 2.5
};

/** The day whose history some Provinces lack in the trend database. */
export const PARTIAL_TREND_DAY = '2026-12-11';

/**
 * The trend answers, with the history of PARTIAL_TREND_DAY failing (HTTP 500) for the first
 * `lacking` Provinces. A trend day keeps its point while at most 10 Provinces lack history, and
 * every Point reads the same, so the value stays the same.
 */
export function trendRespondLacking(lacking: number): Respond {
	const codes = [...new Set(points.map((p) => p.prov_code))].slice(0, lacking);
	const failing = new Set(
		points.filter((p) => codes.includes(p.prov_code)).map((p) => p.dist_code)
	);
	return (at, _, endpoint) => {
		if (endpoint.name !== 'history') return { kind: 'sample' };
		const point = points.find((p) => p.lat === at.lat && p.lon === at.lon);
		if (endpoint.date === PARTIAL_TREND_DAY && point && failing.has(point.dist_code)) {
			return { kind: 'error', status: 500, code: 0, message: 'Internal application error.' };
		}
		return { kind: 'sample', tempOffsetC: trendOffsetC[endpoint.date] ?? 0 };
	};
}

/** The trend database's answers: 10 Provinces lack the history of PARTIAL_TREND_DAY. */
export const trendRespond: Respond = trendRespondLacking(10);

/** The trend at FETCHED_NOW over the trend database, oldest first; null is a day without history. */
export const expectedTrend: {
	date: string;
	label: string;
	heatIndex: string | null;
	level?: MapLevel;
}[] = [
	{ date: '2026-12-08', label: '8 ธ.ค.', heatIndex: '33.9', level: 'warning' },
	{ date: '2026-12-09', label: '9 ธ.ค.', heatIndex: '37.0', level: 'warning' },
	{ date: '2026-12-10', label: '10 ธ.ค.', heatIndex: null },
	{ date: '2026-12-11', label: '11 ธ.ค.', heatIndex: '39.3', level: 'warning' },
	{ date: '2026-12-12', label: '12 ธ.ค.', heatIndex: '43.2', level: 'danger' }
];

/**
 * Answers whose days lack hours, for the rule that a day needs all of 10:00 to 18:00. Every
 * forecast ends at 07:00 on the second forecast day. Chonburi and Chiang Mai are hot enough for
 * อันตราย; today Chonburi lacks only 18:00, and Chiang Mai only the hours before 10:00.
 */
export const shortDaysRespond: Respond = (at, _, endpoint) => {
	if (endpoint.name === 'history') return { kind: 'sample' };
	const provCode = points.find((p) => p.lat === at.lat && p.lon === at.lon)?.prov_code;
	const hot = { tempOffsetC: 1.2, humidity: 70 };
	const covered = (time: string) => time <= '2026-12-15 07:00';
	if (provCode === '20') {
		return {
			kind: 'sample',
			...hot,
			hours: (time) => covered(time) && time !== '2026-12-13 18:00'
		};
	}
	if (provCode === '50') {
		return {
			kind: 'sample',
			...hot,
			hours: (time) => covered(time) && time >= '2026-12-13 10:00'
		};
	}
	return { kind: 'sample', hours: covered };
};

/**
 * What the page shows for those answers at FETCHED_NOW, worked out as expectedNational: today over
 * the 76 Provinces without Chonburi, tomorrow over all 77.
 */
export const expectedShortDays = {
	tooltips: {
		'20': 'ชลบุรี ไม่มีข้อมูล',
		'50': 'เชียงใหม่ ดัชนีความร้อน 46.8 °C ระดับ อันตราย อุณหภูมิสูงสุด 34.0 °C'
	},
	levels: { '20': 'no-data', '50': 'danger' } satisfies Record<string, MapLevel>,
	dangerous: ['อันตรายมาก 0 จังหวัด', 'อันตราย 1 จังหวัด', 'เชียงใหม่ 46.8 °C'],
	maxTemp: 'อุณหภูมิสูงสุด 32.8 °C (เฉลี่ยทั้งประเทศ)',
	heatIndex: 'ดัชนีความร้อนสูงสุด 37.8 °C (เฉลี่ยทั้งประเทศ) เตือนภัย',
	forecast: ['พรุ่งนี้ 14 ธ.ค. 38.2 °C เตือนภัย', '15 ธ.ค. — ไม่มีข้อมูล']
};
