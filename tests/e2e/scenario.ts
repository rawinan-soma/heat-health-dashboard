import type { Page } from '@playwright/test';
import type { FakeTmdAnswer, RespondTmd } from '../../src/lib/server/testing/fake-tmd.ts';
import { points, provinces } from '../../src/lib/reference/index.ts';
import { regionOf, type Region } from '../../src/lib/reference/regions.ts';
import type { MapLevel } from '../../src/lib/map-level.ts';
import type { Coordinates } from '../../src/lib/server/fetch/tmd.ts';

/**
 * What the fake TMD answers in the e2e run, and what the page must then show. Every Point gets the
 * recorded hours unless listed here, and WeatherAPI's fake answers its own recorded days for every
 * Point. The expected values were worked out once from the recorded hours
 * (docs/research/tmd-samples and docs/research/weatherapi-samples) with the NWS formula in docs/research/heat_index_compare.py, and are
 * pinned so the page is checked against numbers, not against the code that computes them.
 */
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
	'65': { name: 'พิษณุโลก', level: 'warning', label: 'เตือนภัย', heatIndex: '38.2', maxTemp: '34.1' },
	'30': { name: 'นครราชสีมา', level: 'watch', label: 'เฝ้าระวัง', heatIndex: '30.7', maxTemp: '28.8' },
	'50': { name: 'เชียงใหม่', level: 'normal', label: 'ปกติ', heatIndex: '24.6', maxTemp: '24.8' },
	'96': { name: 'นราธิวาส', level: 'no-data', label: 'ไม่มีข้อมูล' }
};

/** The note under the trend for the day after tomorrow, 15 ธ.ค. at FETCHED_NOW. */
export const WEATHERAPI_NOTE = '15 ธ.ค.: ที่มา WeatherAPI.com';

/**
 * The national values for that answer, worked out the same way over the 76 Provinces with a reading
 * (Narathiwat has none): the means of the unrounded Province values, rounded after. `outlook` is
 * today and the two days after. The last is WeatherAPI's, over all 77; TMD's own hours of it give
 * 37.3.
 */
export const expectedNational = {
	stamp: 'ข้อมูล ณ วันที่ 13 ธ.ค. 2569 เวลา 06.00 น.',
	outlook: [
		{ date: '2026-12-13', label: '13 ธ.ค.', value: '38.3' },
		{ date: '2026-12-14', label: '14 ธ.ค.', value: '37.3' },
		{ date: '2026-12-15', label: '15 ธ.ค.', value: '36.4' }
	]
};

/** The texts of today's cards, whitespace collapsed: the level cards in their order. */
export type TodayCards = { levels: string[]; averages: string; hottest: string };

const levelCards = (...counts: number[]) =>
	['อันตรายมาก', 'อันตราย', 'เตือนภัย', 'เฝ้าระวัง'].map((label, i) => `ระดับ${label} ${counts[i]} จังหวัด`);

export const expectedTodayCards = (): TodayCards => ({
	levels: levelCards(1, 1, 72, 1),
	averages: 'ค่าสูงสุดเฉลี่ยของทั้งประเทศ อุณหภูมิสูงสุดเฉลี่ย 33.9 °C ดัชนีความร้อนสูงสุดเฉลี่ย 38.3 °C เตือนภัย',
	hottest: 'จังหวัดที่มีค่าดัชนีความร้อนสูงสุด กรุงเทพมหานคร 59.5 °C อันตรายมาก อุณหภูมิสูงสุด 35.8 °C'
});

/** The same cards when no Province has a reading today. */
export const NO_DATA_TODAY_CARDS: TodayCards = {
	levels: ['อันตรายมาก', 'อันตราย', 'เตือนภัย', 'เฝ้าระวัง'].map((label) => `ระดับ${label} — ไม่มีข้อมูล`),
	averages: 'ค่าสูงสุดเฉลี่ยของทั้งประเทศ อุณหภูมิสูงสุดเฉลี่ย — ดัชนีความร้อนสูงสุดเฉลี่ย — ไม่มีข้อมูล',
	hottest: 'จังหวัดที่มีค่าดัชนีความร้อนสูงสุด — ไม่มีข้อมูล อุณหภูมิสูงสุด —'
};

/** The texts of today's cards on the page, whitespace collapsed. */
export async function todayCards(page: Page): Promise<TodayCards> {
	const collapsed = (text: string) => text.replace(/\s+/g, ' ').trim();
	const text = async (card: string) =>
		collapsed(await page.locator(`[data-card="${card}"]`).innerText());
	const levels = page.getByRole('region', { name: 'จำนวนจังหวัดในแต่ละระดับวันนี้' });
	return {
		levels: (await levels.locator('[data-card]').allInnerTexts()).map(collapsed),
		averages: await text('averages'),
		hottest: await text('hottest')
	};
}

/**
 * The Province Ranking's rows for that answer. The Provinces of the recorded hours all read 38.2, so
 * they come in Province order.
 */
export const expectedRanking = [
	'1 กรุงเทพมหานคร 59.5 °C อันตรายมาก',
	'2 ชลบุรี 46.8 °C อันตราย',
	'3 สมุทรปราการ 38.2 °C เตือนภัย',
	'4 นนทบุรี 38.2 °C เตือนภัย',
	'5 ปทุมธานี 38.2 °C เตือนภัย'
];

const provinceName = (provCode: string) => provinces.find((p) => p.prov_code === provCode)!.prov_th;

/** The Provinces of the recorded hours, in Province order. */
const recordedHours = provinces
	.map((p) => p.prov_code)
	.filter((provCode) => !['10', '20', '30', '50', '96'].includes(provCode));

/** Every row of the dialog for that answer: the whole ranking, then Narathiwat without a rank. */
export const expectedEveryProvince = [
	...['10', '20', ...recordedHours, '30', '50'].map((provCode, index) => {
		const { heatIndex, label } = expectedProvinces[provCode] ?? expectedProvinces['65'];
		return `${index + 1} ${provinceName(provCode)} ${heatIndex} °C ${label}`;
	}),
	'— นราธิวาส — ไม่มีข้อมูล'
];

export const SERVER_ERROR: FakeTmdAnswer = {
	kind: 'error',
	status: 500,
	message: 'Internal application error.'
};

/** The code of the Province whose Point is at `at`, or undefined when no Point is there. */
export const provinceAt = (at: Coordinates): string | undefined =>
	points.find((p) => p.lat === at.lat && p.lon === at.lon)?.prov_code;

/** Answers by Province: `answer` gets the code of the Province whose Point was asked for. */
const byProvince =
	(answer: (provCode: string) => FakeTmdAnswer | undefined): RespondTmd =>
	(request) => {
		if (request.endpoint === 'range') return { kind: 'sample' };
		const provCode = provinceAt(request.at);
		return (provCode && answer(provCode)) || { kind: 'sample' };
	};

const answers: Record<string, FakeTmdAnswer> = {
	'10': { kind: 'sample', tempOffsetC: 1.7, humidity: 79 },
	'20': { kind: 'sample', tempOffsetC: -0.1, humidity: 70 },
	'30': { kind: 'sample', tempOffsetC: -5.3, humidity: 60 },
	'50': { kind: 'sample', tempOffsetC: -9.3 },
	'96': SERVER_ERROR
};

export const respond: RespondTmd = byProvince((provCode) => answers[provCode]);

/** The Provinces whose Points fail in the stale database's second fetch. */
export const KEPT_PROVINCES = ['30', '50', '96'];

/** The stale database's second fetch: 74 of 77 Points. */
export const staleRespond: RespondTmd = byProvince((provCode) =>
	KEPT_PROVINCES.includes(provCode) ? SERVER_ERROR : undefined
);

/**
 * What the stale database's page shows for a Province: 12-13 is the second recorded day in the first
 * fetch, whose values the 3 Provinces keep, and the first recorded day in the second.
 */
export const expectedStale = {
	kept: 'ดัชนีความร้อน 37.2 °C ระดับ เตือนภัย อุณหภูมิสูงสุด 33.4 °C',
	fetchedAgain: 'ดัชนีความร้อน 38.2 °C ระดับ เตือนภัย อุณหภูมิสูงสุด 34.1 °C'
};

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

/** What a Region shows today in the chart of the Regions, in its order. */
export type RegionBar = { name: string; value: string | null; level: MapLevel };

/**
 * The Region Heat Indexes for the answers of `respond`, worked out as expectedNational over the
 * Provinces of each Region: ใต้ over 13, since Narathiwat has no reading.
 */
export const expectedRegions: RegionBar[] = [
	{ name: 'เหนือ', value: '36.7', level: 'warning' },
	{ name: 'กลาง', value: '39.2', level: 'warning' },
	{ name: 'อีสาน', value: '37.8', level: 'warning' },
	{ name: 'ตะวันออก', value: '39.4', level: 'warning' },
	{ name: 'ตะวันตก', value: '38.2', level: 'warning' },
	{ name: 'ใต้', value: '38.2', level: 'warning' }
];

/** Each Region at its own level, and ตะวันตก with two of its five Provinces, too few for a value. */
const regionAnswers: Record<Region, FakeTmdAnswer> = {
	north: answers['50'],
	central: answers['10'],
	northeast: answers['30'],
	east: answers['20'],
	west: { kind: 'sample' },
	south: { kind: 'sample' }
};
export const MISSING_WEST_PROVINCES = ['63', '70', '71'];
export const regionsRespond: RespondTmd = byProvince((provCode) =>
	MISSING_WEST_PROVINCES.includes(provCode) ? SERVER_ERROR : regionAnswers[regionOf.get(provCode)!]
);

/** The Region Heat Indexes for those answers: every Province of a Region reads the same. */
export const expectedRegionsApart: RegionBar[] = [
	{ name: 'เหนือ', value: '24.6', level: 'normal' },
	{ name: 'กลาง', value: '59.5', level: 'extreme-danger' },
	{ name: 'อีสาน', value: '30.7', level: 'watch' },
	{ name: 'ตะวันออก', value: '46.8', level: 'danger' },
	{ name: 'ตะวันตก', value: null, level: 'no-data' },
	{ name: 'ใต้', value: '38.2', level: 'warning' }
];

/** The cards for those answers: each Region's Provinces at its level, and 14 + 2 at เตือนภัย. */
export const expectedCardsApart: Omit<TodayCards, 'averages'> = {
	levels: levelCards(22, 7, 16, 20),
	hottest: 'จังหวัดที่มีค่าดัชนีความร้อนสูงสุด กรุงเทพมหานคร และอีก 21 จังหวัด 59.5 °C อันตรายมาก อุณหภูมิสูงสุด 35.8 °C'
};

/** Chiang Mai's answer for every Point, so no Province reaches a Risk Level. */
export const coolRespond: RespondTmd = () => answers['50'];

/** The cards for that answer: every Province reads the same, below เฝ้าระวัง. */
export const expectedCoolCards: TodayCards = {
	levels: levelCards(0, 0, 0, 0),
	averages: 'ค่าสูงสุดเฉลี่ยของทั้งประเทศ อุณหภูมิสูงสุดเฉลี่ย 24.8 °C ดัชนีความร้อนสูงสุดเฉลี่ย 24.6 °C ปกติ',
	hottest: 'จังหวัดที่มีค่าดัชนีความร้อนสูงสุด กรุงเทพมหานคร และอีก 76 จังหวัด 24.6 °C ปกติ อุณหภูมิสูงสุด 24.8 °C'
};

/** The recorded hours of `day` alone, moved by `tempOffsetC`. */
const oneDay = (day: string, tempOffsetC = 0): FakeTmdAnswer => ({
	kind: 'sample',
	tempOffsetC,
	hours: (time) => time.startsWith(day)
});

/** The first fetch of the gap database, which brings 2026-12-11 alone. */
export const gapRespond: RespondTmd = () => oneDay('2026-12-11');

/**
 * The trend database's fetches before the last, each bringing its own day alone, warmer or cooler by
 * the day, so each trend day differs. Every Point reads the same, so each National Heat Index is the
 * highest of the first recorded day at that offset, worked out once with
 * docs/research/heat_index_compare.py and rounded half up.
 */
const trendOffsetC: Record<string, number> = {
	'2026-12-08': -1.5,
	'2026-12-09': 0,
	'2026-12-11': 1,
	'2026-12-12': 2.5
};

/** The day some Provinces lack in the trend database. */
export const PARTIAL_TREND_DAY = '2026-12-11';

/**
 * The answers of the trend database's fetch on `day`. On PARTIAL_TREND_DAY the first `lacking`
 * Provinces fail. A trend day keeps its point while at most 10 Provinces lack it, and every Point
 * reads the same, so the value stays the same.
 */
export function trendRespond(day: string, lacking = 10): RespondTmd {
	const failing = new Set(points.slice(0, lacking).map((p) => p.prov_code));
	return byProvince((provCode) => {
		if (!(day in trendOffsetC)) return undefined;
		if (day === PARTIAL_TREND_DAY && failing.has(provCode)) return SERVER_ERROR;
		return oneDay(day, trendOffsetC[day]);
	});
}

/** The trend at FETCHED_NOW over the trend database, oldest first; null is a day without values. */
export const expectedTrend: {
	date: string;
	label: string;
	heatIndex: string | null;
	level?: MapLevel;
}[] = [
	{ date: '2026-12-08', label: '8 ธ.ค.', heatIndex: '35.0', level: 'warning' },
	{ date: '2026-12-09', label: '9 ธ.ค.', heatIndex: '38.2', level: 'warning' },
	{ date: '2026-12-10', label: '10 ธ.ค.', heatIndex: null },
	{ date: '2026-12-11', label: '11 ธ.ค.', heatIndex: '40.5', level: 'warning' },
	{ date: '2026-12-12', label: '12 ธ.ค.', heatIndex: '44.4', level: 'danger' }
];

/**
 * Answers whose days lack hours, for the rule that today needs all of 10:00 to 18:00 and that a
 * tomorrow stopping before 18:00 is a Partial Day. Every forecast ends at 11:00 tomorrow. Chonburi and Chiang Mai are hot enough for อันตราย; today Chonburi lacks only 18:00,
 * and Chiang Mai only the hours before 10:00. Tomorrow Chonburi lacks 09:00, between two hours it
 * has, so it has no reading that day.
 */
export const shortDaysRespond: RespondTmd = byProvince((provCode) => {
	const covered = (time: string) => time <= '2026-12-14T11:00:00+07:00';
	const hot = { kind: 'sample', tempOffsetC: -0.1, humidity: 70 } as const;
	if (provCode === '20') {
		const lacking = ['2026-12-13T18:00:00+07:00', '2026-12-14T09:00:00+07:00'];
		return { ...hot, hours: (time) => covered(time) && !lacking.includes(time) };
	}
	if (provCode === '50') {
		return { ...hot, hours: (time) => covered(time) && time >= '2026-12-13T10:00:00+07:00' };
	}
	return { kind: 'sample', hours: covered };
});

/**
 * What the page shows for those answers at FETCHED_NOW, worked out as expectedNational: today and
 * tomorrow over the 76 Provinces without Chonburi, tomorrow from 00:00 to 11:00, and the day after
 * from WeatherAPI over all 77.
 */
export const expectedShortDays = {
	tooltips: {
		'20': 'ชลบุรี ไม่มีข้อมูล',
		'50': 'เชียงใหม่ ดัชนีความร้อน 46.8 °C ระดับ อันตราย อุณหภูมิสูงสุด 34.0 °C'
	},
	levels: { '20': 'no-data', '50': 'danger' } satisfies Record<string, MapLevel>,
	ranking: [
		'1 เชียงใหม่ 46.8 °C อันตราย',
		'2 กรุงเทพมหานคร 38.2 °C เตือนภัย',
		'3 สมุทรปราการ 38.2 °C เตือนภัย',
		'4 นนทบุรี 38.2 °C เตือนภัย',
		'5 ปทุมธานี 38.2 °C เตือนภัย'
	],
	today: {
		levels: levelCards(0, 1, 75, 0),
		averages: 'ค่าสูงสุดเฉลี่ยของทั้งประเทศ อุณหภูมิสูงสุดเฉลี่ย 34.1 °C ดัชนีความร้อนสูงสุดเฉลี่ย 38.3 °C เตือนภัย',
		hottest: 'จังหวัดที่มีค่าดัชนีความร้อนสูงสุด เชียงใหม่ 46.8 °C อันตราย อุณหภูมิสูงสุด 34.0 °C'
	} satisfies TodayCards,
	notes: ['14 ธ.ค.: ข้อมูลถึง 11.00 น.', WEATHERAPI_NOTE],
	outlook: ['38.3', '36.3', '36.4']
};
