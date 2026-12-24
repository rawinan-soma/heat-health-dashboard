import { describe, expect, it } from 'vitest';
import { points } from '../reference/index.ts';
import { regions, type Region } from '../reference/regions.ts';
import { loadDashboard, type Dashboard } from './dashboard.ts';
import { openDb, type Db } from './db/client.ts';
import { hourlyFetchRun } from './db/schema.ts';
import { healthOf } from './health.ts';
import { finishRun, finishWeatherApiRun, type Hour } from './testing/finish-run.ts';
import { OLD_KHET } from './testing/old-khet.ts';
import { tempDbPath } from './testing/temp-db.ts';

const HOUR = 60 * 60 * 1000;
const FORECAST_DAYS = 2;
// 18:00 Asia/Bangkok on 2026-12-13, which is 11:00 UTC.
const slot = new Date('2026-12-13T11:00:00Z');
const fetchedAt = new Date('2026-12-13T11:05:00Z');
const hourBefore = new Date(slot.getTime() - HOUR);
const now = new Date('2026-12-13T13:00:00Z');

const MIDDAY = [10, 11, 12, 13, 14, 15, 16, 17, 18];

/**
 * Gives every Point-day in `hours` the hours of 10:00 to 18:00 it lacks, so it has a value. Each
 * added hour repeats a reading of that Point-day, so its highest values stay the ones listed.
 */
function completeDays(hours: Hour[]): Hour[] {
	const days = Map.groupBy(hours, (h) => `${h.pointId} ${h.day}`);
	return [...days.values()].flatMap((day) => [
		...day,
		...MIDDAY.filter((hour) => day.every((h) => h.hour !== hour)).map((hour) => ({
			...day[0],
			hour
		}))
	]);
}

/**
 * Finishes a Fetch Run that brought `hours`, its days completed unless `exactHours` keeps them as
 * listed.
 */
function seed(
	db: Db,
	hours: Hour[],
	options: { slot?: Date; fetchedAt?: Date; exactHours?: boolean } = {}
) {
	finishRun(db, {
		slot: options.slot ?? slot,
		fetchedAt: options.fetchedAt ?? fetchedAt,
		hours: options.exactHours ? hours : completeDays(hours)
	});
}

/** As `seed`, for a Fetch Run so long ago that all its Points have expired at `now`. */
function seedHistory(db: Db, hours: Hour[], options: { exactHours?: boolean } = {}) {
	const longAgo = new Date(now.getTime() - 5 * 24 * HOUR);
	seed(db, hours, { ...options, slot: longAgo, fetchedAt: longAgo });
}

const province = (dashboard: Dashboard, provCode: string) =>
	dashboard.provinces.find((p) => p.provCode === provCode);

/** The Province Ranking as [province code, Province Heat Index]. */
const rankingOf = (dashboard: Dashboard) =>
	dashboard.ranking.map(({ provCode, reading }) => [provCode, reading.provinceHeatIndex]);

const NO_PROVINCES = { 'extreme-danger': 0, danger: 0, warning: 0, watch: 0, normal: 0 };

const today = '2026-12-13';
const PHITSANULOK = '6501';
const CHIANG_MAI = '5001';
const NARATHIWAT = '9601';
const CHONBURI = '2001';
const NAKHON_RATCHASIMA = '3001';
const PHRA_NAKHON = '1001';

/** One hour at every Point on `day` at one reading, except the Points of the `lacking` Provinces. */
const countryHistory = (
	day: string,
	tempC: number,
	humidity: number,
	lacking: string[] = [],
	hour = 14
): Hour[] =>
	points
		.filter((p) => !lacking.includes(p.prov_code))
		.map((p) => ({ pointId: p.dist_code, day, hour, tempC, humidity }));

/** The given hours of one Point-day, all at one reading. */
const hoursOf = (pointId: string, day: string, hours: number[], tempC: number, humidity: number) =>
	hours.map((hour): Hour => ({ pointId, day, hour, tempC, humidity }));

const countryHours = (day: string, hours: (provCode: string) => number[]): Hour[] =>
	points.flatMap((p) => hoursOf(p.dist_code, day, hours(p.prov_code), 34, 70));

/** What WeatherAPI gives in these tests, which no TMD reading here equals. */
const WARM = { dailyMaxHeatIndex: 41.04, maxTempC: 33.33 };
const WARM_READING = { nationalHeatIndex: 41, riskLevel: 'warning', maxTempC: 33.3 };

const provinceCodes = [...new Set(points.map((p) => p.prov_code))];

describe('a day needs every hour from 10:00 to 18:00', () => {
	it.each(MIDDAY)('has no reading of a Province whose day lacks %i:00', (missing) => {
		const db = openDb(tempDbPath());
		const lacking = MIDDAY.filter((hour) => hour !== missing);
		const days = [today, '2026-12-14'];
		seed(
			db,
			days.flatMap((day) => [
				...hoursOf(PHITSANULOK, day, [8, 9, ...lacking, 19], 40, 70),
				...hoursOf(CHIANG_MAI, day, MIDDAY, 34, 70)
			]),
			{ exactHours: true }
		);
		const dashboard = loadDashboard(db, () => now, FORECAST_DAYS);
		expect(province(dashboard, '65')?.reading).toBeNull();
		expect(dashboard.missingProvinces).toBe(76);
		expect(rankingOf(dashboard)).toEqual([['50', 46.8]]);
		expect(dashboard.levelCounts).toEqual({ ...NO_PROVINCES, danger: 1 });
		const chiangMaiOnly = { nationalHeatIndex: 46.8, riskLevel: 'danger', maxTempC: 34 };
		expect(dashboard.national.reading).toEqual(chiangMaiOnly);
		expect(dashboard.forecast[0].reading).toEqual(chiangMaiOnly);
	});

	it.each([9, 19])('takes the highest values from %i:00 when that hour is the hottest', (hour) => {
		const db = openDb(tempDbPath());
		seed(
			db,
			[
				...hoursOf(PHITSANULOK, today, MIDDAY, 28, 60),
				...hoursOf(PHITSANULOK, today, [hour], 34, 70)
			],
			{ exactHours: true }
		);
		expect(
			province(
				loadDashboard(db, () => now, FORECAST_DAYS),
				'65'
			)?.reading
		).toEqual({ provinceHeatIndex: 46.8, riskLevel: 'danger', maxTempC: 34 });
	});

	it('shows no data, without the banner, when none of the 77 Points has expired and none has a complete day', () => {
		const db = openDb(tempDbPath());
		seed(
			db,
			countryHours(today, () => MIDDAY.slice(1)),
			{ exactHours: true }
		);
		const dashboard = loadDashboard(db, () => now, FORECAST_DAYS);
		expect(dashboard.dataTime).toEqual(slot);
		expect(dashboard.firstExpiry).toBeNull();
		expect(dashboard.fetchFailedBanner).toBe(false);
		expect(dashboard.missingProvinces).toBe(77);
		expect(dashboard.national.reading).toBeNull();
		expect(dashboard.ranking).toEqual([]);
		expect(dashboard.levelCounts).toEqual(NO_PROVINCES);
		expect(healthOf(dashboard, now)).toMatchObject({
			httpStatus: 503,
			body: { problems: ['missing-provinces'], missingProvinces: 77 }
		});
	});

	it.each([
		{ lacking: 10, httpStatus: 200 },
		{ lacking: 11, httpStatus: 503 }
	])(
		'answers $httpStatus on /health when $lacking Provinces lack an hour',
		({ lacking, httpStatus }) => {
			const db = openDb(tempDbPath());
			const short = new Set(provinceCodes.slice(0, lacking));
			seed(
				db,
				countryHours(today, (code) => (short.has(code) ? MIDDAY.slice(0, -1) : MIDDAY)),
				{ exactHours: true }
			);
			const health = healthOf(
				loadDashboard(db, () => now, FORECAST_DAYS),
				now
			);
			expect(health).toMatchObject({ httpStatus, body: { missingProvinces: lacking } });
		}
	);

	it('gives a trend day a point while 10 Provinces lack an hour of it, and none with 11', () => {
		const db = openDb(tempDbPath());
		const shortIn = (lacking: number) => {
			const short = new Set(provinceCodes.slice(0, lacking));
			return (code: string) => (short.has(code) ? MIDDAY.filter((hour) => hour !== 14) : MIDDAY);
		};
		seedHistory(
			db,
			[...countryHours('2026-12-11', shortIn(11)), ...countryHours('2026-12-12', shortIn(10))],
			{ exactHours: true }
		);
		expect(loadDashboard(db, () => now, FORECAST_DAYS).trend.slice(-2)).toEqual([
			{ date: '2026-12-11', reading: null },
			{
				date: '2026-12-12',
				reading: { nationalHeatIndex: 46.8, riskLevel: 'danger', maxTempC: 34 }
			}
		]);
	});
});

/** The hours from `first` to `last`, both included. */
const hoursFrom = (first: number, last: number) =>
	Array.from({ length: last - first + 1 }, (_, i) => first + i);

describe('tomorrow from part of a day', () => {
	const tomorrow = '2026-12-14';
	const danger = { nationalHeatIndex: 46.8, riskLevel: 'danger', maxTempC: 34 };

	it('gives it the highest Heat Index of the hours it holds, until a fetch covers it to 18:00', () => {
		const db = openDb(tempDbPath());
		const firstDay = hoursOf(PHITSANULOK, today, MIDDAY, 34, 70);
		const morningSlot = new Date(slot.getTime() - 12 * HOUR);
		seed(
			db,
			[
				...firstDay,
				...hoursOf(PHITSANULOK, tomorrow, hoursFrom(0, 6), 28, 60),
				...hoursOf(PHITSANULOK, tomorrow, [7], 34, 70)
			],
			{
				slot: morningSlot,
				fetchedAt: new Date(morningSlot.getTime() + 5 * 60_000),
				exactHours: true
			}
		);
		const forecast = () => loadDashboard(db, () => now, FORECAST_DAYS).forecast[0];
		expect(forecast()).toStrictEqual({
			date: tomorrow,
			reading: { ...danger, coveredUntil: 7 },
			source: 'tmd'
		});

		seed(
			db,
			[
				...firstDay,
				...hoursOf(PHITSANULOK, tomorrow, hoursFrom(0, 18), 33.15, 41),
				...hoursOf(PHITSANULOK, tomorrow, [19, 20, 21, 22, 23], 28, 60)
			],
			{ exactHours: true }
		);
		expect(forecast()).toStrictEqual({
			date: tomorrow,
			reading: { nationalHeatIndex: 34.2, riskLevel: 'warning', maxTempC: 33.2 },
			source: 'tmd'
		});
	});

	it('gives the National Heat Index the earliest Covered Until among its Provinces', () => {
		const db = openDb(tempDbPath());
		seed(
			db,
			[
				...hoursOf(PHITSANULOK, tomorrow, hoursFrom(0, 7), 34, 70),
				...hoursOf(CHIANG_MAI, tomorrow, hoursFrom(0, 13), 34, 70),
				...hoursOf(CHONBURI, tomorrow, hoursFrom(0, 18), 34, 70)
			],
			{ exactHours: true }
		);
		const dashboard = loadDashboard(db, () => now, FORECAST_DAYS);
		expect(dashboard.forecast[0]).toStrictEqual({
			date: tomorrow,
			reading: { ...danger, coveredUntil: 7 },
			source: 'tmd'
		});
		expect(dashboard.firstExpiry).toEqual(new Date(fetchedAt.getTime() + 24 * HOUR));
	});

	it('has no value for a day with an hour missing before its last, and leaves it out of the mean', () => {
		const db = openDb(tempDbPath());
		seed(
			db,
			[
				...hoursOf(PHITSANULOK, tomorrow, [...hoursFrom(0, 12), 15, 16, 17], 40, 70),
				...hoursOf(CHIANG_MAI, tomorrow, hoursFrom(0, 13), 34, 70)
			],
			{ exactHours: true }
		);
		expect(loadDashboard(db, () => now, FORECAST_DAYS).forecast[0]).toStrictEqual({
			date: tomorrow,
			reading: { ...danger, coveredUntil: 13 },
			source: 'tmd'
		});
	});

	it('leaves today without a reading while its hours stop before 18:00', () => {
		const db = openDb(tempDbPath());
		seed(
			db,
			countryHours(today, () => hoursFrom(0, 13)),
			{ exactHours: true }
		);
		const dashboard = loadDashboard(db, () => now, FORECAST_DAYS);
		expect(dashboard.provinces.every(({ reading }) => reading === null)).toBe(true);
		expect(dashboard.missingProvinces).toBe(77);
		expect(dashboard.ranking).toEqual([]);
		expect(dashboard.levelCounts).toEqual(NO_PROVINCES);
		expect(dashboard.national).toEqual({ date: today, reading: null });
	});

	it('leaves a trend day without a point while its hours stop before 18:00', () => {
		const db = openDb(tempDbPath());
		seedHistory(
			db,
			[
				...countryHours('2026-12-11', () => hoursFrom(0, 18)),
				...countryHours('2026-12-12', () => hoursFrom(0, 13))
			],
			{ exactHours: true }
		);
		expect(loadDashboard(db, () => now, FORECAST_DAYS).trend.slice(-2)).toStrictEqual([
			{ date: '2026-12-11', reading: danger },
			{ date: '2026-12-12', reading: null }
		]);
	});
});

describe('loadDashboard', () => {
	it('gives a Province the Daily Max Heat Index of its Point, rounded and classified', () => {
		const db = openDb(tempDbPath());
		seed(db, [
			{ pointId: PHITSANULOK, day: today, hour: 9, tempC: 28, humidity: 60 },
			{ pointId: PHITSANULOK, day: today, hour: 14, tempC: 34, humidity: 70 },
			{ pointId: PHITSANULOK, day: today, hour: 16, tempC: 35, humidity: 40 }
		]);
		expect(
			province(
				loadDashboard(db, () => now, FORECAST_DAYS),
				'65'
			)
		).toEqual({
			provCode: '65',
			name: 'พิษณุโลก',
			reading: { provinceHeatIndex: 46.8, riskLevel: 'danger', maxTempC: 35 }
		});
	});

	it('takes Bangkok from Phra Nakhon khet alone, though hotter rows of another khet remain', () => {
		const db = openDb(tempDbPath());
		const tomorrow = '2026-12-14';
		const yesterday = '2026-12-12';
		const hour = 14;
		seedHistory(db, [
			...countryHistory(yesterday, 34, 70),
			{ pointId: OLD_KHET, day: yesterday, hour, tempC: 37, humidity: 79 }
		]);
		seed(db, [
			{ pointId: PHRA_NAKHON, day: today, hour, tempC: 34, humidity: 70 },
			{ pointId: OLD_KHET, day: today, hour, tempC: 37, humidity: 79 },
			{ pointId: PHRA_NAKHON, day: tomorrow, hour, tempC: 34, humidity: 70 },
			{ pointId: OLD_KHET, day: tomorrow, hour, tempC: 37, humidity: 79 }
		]);
		const dashboard = loadDashboard(db, () => now, FORECAST_DAYS);
		const phraNakhon = { nationalHeatIndex: 46.8, riskLevel: 'danger', maxTempC: 34 };
		expect(province(dashboard, '10')?.reading).toEqual({
			provinceHeatIndex: 46.8,
			riskLevel: 'danger',
			maxTempC: 34
		});
		expect(dashboard.forecast[0].reading).toEqual(phraNakhon);
		expect(dashboard.trend.at(-1)).toEqual({ date: yesterday, reading: phraNakhon });
	});

	describe('with rows of a khet that is no longer a Point', () => {
		const oldKhet: Hour = { pointId: OLD_KHET, day: today, hour: 14, tempC: 37, humidity: 79 };

		it('has no data for Bangkok while its Point lacks an hour, though the khet has complete days', () => {
			const db = openDb(tempDbPath());
			const days = [today, '2026-12-14'];
			const bangkok = (day: string) => [
				...hoursOf(PHRA_NAKHON, day, MIDDAY.slice(1), 34, 70),
				...hoursOf(OLD_KHET, day, MIDDAY, 37, 79)
			];
			const yesterday = '2026-12-12';
			const othersLacking = provinceCodes.filter((code) => code !== '10').slice(0, 10);
			seedHistory(
				db,
				[
					...points
						.filter((p) => p.prov_code !== '10' && !othersLacking.includes(p.prov_code))
						.flatMap((p) => hoursOf(p.dist_code, yesterday, MIDDAY, 34, 70)),
					...bangkok(yesterday)
				],
				{ exactHours: true }
			);
			seed(db, days.flatMap(bangkok), { exactHours: true });
			const dashboard = loadDashboard(db, () => now, FORECAST_DAYS);
			expect(province(dashboard, '10')?.reading).toBeNull();
			expect(dashboard.missingProvinces).toBe(77);
			expect(dashboard.national.reading).toBeNull();
			expect(dashboard.forecast[0].reading).toBeNull();
			expect(dashboard.trend.at(-1)).toEqual({ date: yesterday, reading: null });
		});

		it('warns that fetching failed when only that khet has an unexpired forecast', () => {
			const db = openDb(tempDbPath());
			seed(db, [oldKhet]);
			const dashboard = loadDashboard(db, () => now, FORECAST_DAYS);
			expect(dashboard.fetchFailedBanner).toBe(true);
			expect(dashboard.dataTime).toBeNull();
			expect(healthOf(dashboard, now)).toMatchObject({
				httpStatus: 503,
				body: {
					problems: ['no-forecast', 'no-data-time', 'missing-provinces'],
					missingProvinces: 77
				}
			});
		});

		it('takes the first expiry from the Points, though the khet was fetched before them', () => {
			const db = openDb(tempDbPath());
			seed(db, [oldKhet], { fetchedAt: slot });
			seed(db, countryHistory(today, 34, 70));
			expect(loadDashboard(db, () => now, FORECAST_DAYS).firstExpiry).toEqual(
				new Date(fetchedAt.getTime() + 24 * HOUR)
			);
		});
	});

	it('keeps a Province below 27.0 normal and a Province without data apart', () => {
		const db = openDb(tempDbPath());
		seed(db, [{ pointId: CHIANG_MAI, day: today, hour: 14, tempC: 25, humidity: 50 }]);
		const dashboard = loadDashboard(db, () => now, FORECAST_DAYS);
		expect(province(dashboard, '50')?.reading).toEqual({
			provinceHeatIndex: 24.9,
			riskLevel: null,
			maxTempC: 25
		});
		expect(province(dashboard, '96')?.reading).toBeNull();
		expect(dashboard.provinces).toHaveLength(77);
	});

	it('ranks today’s Provinces with a reading, hottest first, ties in Province order, and counts each level', () => {
		const db = openDb(tempDbPath());
		seed(db, [
			{ pointId: CHIANG_MAI, day: today, hour: 14, tempC: 37, humidity: 70 },
			{ pointId: PHRA_NAKHON, day: today, hour: 14, tempC: 36, humidity: 75 },
			// 46.81 and 46.78 before rounding: the tie is on the value shown.
			{ pointId: PHITSANULOK, day: today, hour: 14, tempC: 34.01, humidity: 70 },
			{ pointId: CHONBURI, day: today, hour: 14, tempC: 34, humidity: 70 },
			{ pointId: NARATHIWAT, day: today, hour: 14, tempC: 25, humidity: 50 },
			{ pointId: NAKHON_RATCHASIMA, day: today, hour: 14, tempC: 33, humidity: 65 },
			{ pointId: NARATHIWAT, day: '2026-12-14', hour: 14, tempC: 40, humidity: 70 }
		]);
		const dashboard = loadDashboard(db, () => now, FORECAST_DAYS);
		expect(rankingOf(dashboard)).toEqual([
			['50', 58.2],
			['10', 57.5],
			['20', 46.8],
			['65', 46.8],
			['30', 41.4],
			['96', 24.9]
		]);
		expect(dashboard.ranking[0]).toEqual(province(dashboard, '50'));
		expect(dashboard.levelCounts).toEqual({
			'extreme-danger': 2,
			danger: 2,
			warning: 1,
			watch: 0,
			normal: 1
		});
		expect(dashboard.missingProvinces).toBe(71);
	});

	it('leaves a Province out of the ranking and the counts once its Point expires', () => {
		const db = openDb(tempDbPath());
		const later = new Date(fetchedAt.getTime() + HOUR);
		seed(db, countryHistory(today, 34, 70, ['65']));
		seed(db, [{ pointId: PHITSANULOK, day: today, hour: 14, tempC: 37, humidity: 70 }], {
			slot: new Date(slot.getTime() - 23 * HOUR),
			fetchedAt: new Date(later.getTime() - 24 * HOUR)
		});
		const before = loadDashboard(db, () => later, FORECAST_DAYS);
		expect(rankingOf(before)[0]).toEqual(['65', 58.2]);
		expect(before.levelCounts).toEqual({ ...NO_PROVINCES, 'extreme-danger': 1, danger: 76 });

		const after = loadDashboard(db, () => new Date(later.getTime() + 1), FORECAST_DAYS);
		expect(rankingOf(after)).toHaveLength(76);
		expect(rankingOf(after)).not.toContainEqual(['65', 58.2]);
		expect(after.levelCounts).toEqual({ ...NO_PROVINCES, danger: 76 });
		expect(after.missingProvinces).toBe(1);
	});

	it('takes today as the Asia/Bangkok day, whatever the machine time zone', () => {
		const db = openDb(tempDbPath());
		const lateEvening = new Date('2026-12-13T17:30:00Z');
		seed(db, [
			{ pointId: NARATHIWAT, day: '2026-12-13', hour: 14, tempC: 34, humidity: 70 },
			{ pointId: NARATHIWAT, day: '2026-12-14', hour: 0, tempC: 28, humidity: 60 }
		]);
		const dashboard = loadDashboard(db, () => lateEvening, FORECAST_DAYS);
		expect(dashboard.today).toBe('2026-12-14');
		expect(province(dashboard, '96')?.reading?.provinceHeatIndex).toBe(29.4);
	});

	it('leaves out the hours of other days', () => {
		const db = openDb(tempDbPath());
		seed(db, [
			{ pointId: PHITSANULOK, day: today, hour: 14, tempC: 28, humidity: 60 },
			{ pointId: PHITSANULOK, day: '2026-12-14', hour: 14, tempC: 35.8, humidity: 79 }
		]);
		expect(
			province(
				loadDashboard(db, () => now, FORECAST_DAYS),
				'65'
			)?.reading?.riskLevel
		).toBe('watch');
	});

	it('computes again after a new Fetch Run, at the same instant', () => {
		const db = openDb(tempDbPath());
		const level = () =>
			province(
				loadDashboard(db, () => now, FORECAST_DAYS),
				'65'
			)?.reading?.riskLevel;
		seed(db, [{ pointId: PHITSANULOK, day: today, hour: 14, tempC: 28, humidity: 60 }], {
			slot: hourBefore,
			fetchedAt: new Date(fetchedAt.getTime() - HOUR)
		});
		expect(level()).toBe('watch');
		seed(db, [{ pointId: PHITSANULOK, day: today, hour: 14, tempC: 34, humidity: 70 }]);
		expect(level()).toBe('danger');
	});

	it('has no data anywhere on an empty database, and shows the banner', () => {
		const dashboard = loadDashboard(openDb(tempDbPath()), () => now, FORECAST_DAYS);
		expect(dashboard).toMatchObject({ dataTime: null, firstExpiry: null, latestRun: null });
		expect(dashboard.provinces.every((p) => p.reading === null)).toBe(true);
		expect(dashboard.missingProvinces).toBe(77);
		expect(dashboard.ranking).toEqual([]);
		expect(dashboard.levelCounts).toEqual(NO_PROVINCES);
		expect(dashboard.fetchFailedBanner).toBe(true);
	});

	it('averages the unrounded Province Heat Indexes for the National Heat Index, then rounds', () => {
		const db = openDb(tempDbPath());
		seed(db, [
			{ pointId: PHITSANULOK, day: today, hour: 14, tempC: 32, humidity: 40 },
			{ pointId: CHIANG_MAI, day: today, hour: 14, tempC: 33, humidity: 40 }
		]);
		const dashboard = loadDashboard(db, () => now, FORECAST_DAYS);
		// 32.2775 and 33.7829 round to 32.3 and 33.8, whose mean would round to 33.1.
		expect(province(dashboard, '65')?.reading?.provinceHeatIndex).toBe(32.3);
		expect(province(dashboard, '50')?.reading?.provinceHeatIndex).toBe(33.8);
		expect(dashboard.national).toEqual({
			date: today,
			reading: { nationalHeatIndex: 33.0, riskLevel: 'warning', maxTempC: 32.5 }
		});
	});

	it('takes the Risk Level from the rounded Heat Index', () => {
		const db = openDb(tempDbPath());
		seed(db, [
			// 41.9502 and 41.9486.
			{ pointId: PHITSANULOK, day: today, hour: 14, tempC: 33.12, humidity: 65.5 },
			{ pointId: CHIANG_MAI, day: today, hour: 14, tempC: 33.05, humidity: 66 }
		]);
		const dashboard = loadDashboard(db, () => now, FORECAST_DAYS);
		expect(province(dashboard, '65')?.reading).toEqual({
			provinceHeatIndex: 42,
			riskLevel: 'danger',
			maxTempC: 33.1
		});
		expect(province(dashboard, '50')?.reading).toMatchObject({
			provinceHeatIndex: 41.9,
			riskLevel: 'warning'
		});
	});

	it('leaves the Provinces without a reading out of the national means', () => {
		const db = openDb(tempDbPath());
		seed(db, [
			{ pointId: PHITSANULOK, day: today, hour: 14, tempC: 34, humidity: 70 },
			{ pointId: PHRA_NAKHON, day: today, hour: 14, tempC: 33.15, humidity: 41 }
		]);
		const dashboard = loadDashboard(db, () => now, FORECAST_DAYS);
		expect(dashboard.missingProvinces).toBe(75);
		// Phitsanulok 46.7802 and Bangkok 34.2449; their temperatures average 33.575 before rounding.
		const bangkok = province(dashboard, '10')?.reading;
		expect(bangkok).toEqual({ provinceHeatIndex: 34.2, riskLevel: 'warning', maxTempC: 33.2 });
		expect(dashboard.national.reading).toEqual({
			nationalHeatIndex: 40.5,
			riskLevel: 'warning',
			maxTempC: 33.6
		});
	});

	it('gives one Outlook day per configured day after today', () => {
		const db = openDb(tempDbPath());
		seed(db, [
			{ pointId: PHITSANULOK, day: today, hour: 14, tempC: 28, humidity: 60 },
			{ pointId: PHITSANULOK, day: '2026-12-14', hour: 14, tempC: 33, humidity: 41 },
			{ pointId: PHITSANULOK, day: '2026-12-16', hour: 13, tempC: 36, humidity: 70 }
		]);
		finishWeatherApiRun(db, { slot, fetchedAt, day: '2026-12-15', highs: WARM });
		expect(loadDashboard(db, () => now, 2).forecast).toEqual([
			{
				date: '2026-12-14',
				reading: { nationalHeatIndex: 34.0, riskLevel: 'warning', maxTempC: 33 },
				source: 'tmd'
			},
			{ date: '2026-12-15', reading: WARM_READING, source: 'weatherapi' }
		]);
		expect(loadDashboard(db, () => now, 1).forecast.map((day) => day.date)).toEqual(['2026-12-14']);
		expect(loadDashboard(db, () => now, 0).forecast).toEqual([]);
	});

	it('has no national values on an empty database', () => {
		const dashboard = loadDashboard(openDb(tempDbPath()), () => now, FORECAST_DAYS);
		expect(dashboard.national).toEqual({ date: today, reading: null });
		expect(dashboard.forecast).toEqual([
			{ date: '2026-12-14', reading: null, source: 'tmd' },
			{ date: '2026-12-15', reading: null, source: 'weatherapi' }
		]);
	});

	it('gives the five days before today, oldest first, a day without hours with no reading', () => {
		const db = openDb(tempDbPath());
		const cooler = new Set(provinceCodes.slice(0, 38));
		seedHistory(db, [
			...countryHistory('2026-12-08', 35.8, 79),
			...countryHistory('2026-12-08', 28, 60, [], 9),
			...countryHistory('2026-12-10', 34, 70),
			...points.map((p) => ({
				pointId: p.dist_code,
				day: '2026-12-11',
				hour: 14,
				tempC: cooler.has(p.prov_code) ? 32 : 33,
				humidity: 40
			})),
			...countryHistory('2026-12-12', 33, 41)
		]);
		expect(loadDashboard(db, () => now, FORECAST_DAYS).trend).toEqual([
			{
				date: '2026-12-08',
				reading: { nationalHeatIndex: 59.5, riskLevel: 'extreme-danger', maxTempC: 35.8 }
			},
			{ date: '2026-12-09', reading: null },
			{
				date: '2026-12-10',
				reading: { nationalHeatIndex: 46.8, riskLevel: 'danger', maxTempC: 34 }
			},
			// 38 Provinces at 32.2775 and 39 at 33.7829 average 33.040 before rounding (33.0); rounded
			// first they would average 33.060 (33.1), as for today's card.
			{
				date: '2026-12-11',
				reading: { nationalHeatIndex: 33.0, riskLevel: 'warning', maxTempC: 32.5 }
			},
			{
				date: '2026-12-12',
				reading: { nationalHeatIndex: 34.0, riskLevel: 'warning', maxTempC: 33 }
			}
		]);
	});

	it('gives a trend day a point with 10 Provinces lacking history, over the others, and none with 11', () => {
		const db = openDb(tempDbPath());
		seedHistory(db, [
			...countryHistory('2026-12-11', 34, 70, provinceCodes.slice(0, 11)),
			...countryHistory('2026-12-12', 34, 70, provinceCodes.slice(0, 10))
		]);
		const { trend } = loadDashboard(db, () => now, FORECAST_DAYS);
		expect(trend.slice(-2)).toEqual([
			{ date: '2026-12-11', reading: null },
			{
				date: '2026-12-12',
				reading: { nationalHeatIndex: 46.8, riskLevel: 'danger', maxTempC: 34 }
			}
		]);
	});

	it('leaves history of today and of six days ago out of the trend', () => {
		const db = openDb(tempDbPath());
		seedHistory(db, [...countryHistory('2026-12-07', 34, 70), ...countryHistory(today, 34, 70)]);
		const { trend } = loadDashboard(db, () => now, FORECAST_DAYS);
		expect(trend.map((day) => day.date)).toEqual([
			'2026-12-08',
			'2026-12-09',
			'2026-12-10',
			'2026-12-11',
			'2026-12-12'
		]);
		expect(trend.every((day) => day.reading === null)).toBe(true);
	});

	it('shows the trend while every Point has expired', () => {
		const db = openDb(tempDbPath());
		seedHistory(db, countryHistory('2026-12-12', 34, 70));
		const dashboard = loadDashboard(db, () => now, FORECAST_DAYS);
		expect(dashboard.fetchFailedBanner).toBe(true);
		expect(dashboard.trend.at(-1)?.reading?.nationalHeatIndex).toBe(46.8);
	});

	it('computes the trend again after a Fetch Run adds a past day, and moves it with the day', () => {
		const db = openDb(tempDbPath());
		seedHistory(db, countryHistory('2026-12-11', 34, 70));
		const readings = (at: Date) =>
			loadDashboard(db, () => at, FORECAST_DAYS).trend.map(
				(day) => day.reading?.nationalHeatIndex ?? null
			);
		expect(readings(now)).toEqual([null, null, null, 46.8, null]);
		seedHistory(db, countryHistory('2026-12-12', 33, 41));
		expect(readings(now)).toEqual([null, null, null, 46.8, 34.0]);
		expect(readings(new Date('2026-12-13T17:00:00Z'))).toEqual([null, null, 46.8, 34.0, null]);
	});
});

/** Every Point at one reading, 10:00 to 18:00 of each of `days`. */
const country = (days: string[], tempC: number, humidity: number, which = points): Hour[] =>
	days.flatMap((day) => which.flatMap((p) => hoursOf(p.dist_code, day, MIDDAY, tempC, humidity)));
const heatIndexOf = (dashboard: Dashboard, provCode: string) =>
	province(dashboard, provCode)?.reading?.provinceHeatIndex ?? null;

describe('the Region Heat Index', () => {
	/** One hour today at the Points of the first `count` Provinces of a Region. */
	const inRegion = (code: Region, count: number, tempC: number, humidity: number): Hour[] => {
		const provCodes: readonly string[] = regions.find(({ region }) => region === code)!.provCodes;
		return provCodes.slice(0, count).map((provCode) => ({
			pointId: points.find((p) => p.prov_code === provCode)!.dist_code,
			day: today,
			hour: 14,
			tempC,
			humidity
		}));
	};
	const regionsAfter = (hours: Hour[], at = now) => {
		const db = openDb(tempDbPath());
		seed(db, hours);
		return loadDashboard(db, () => at, FORECAST_DAYS).regions;
	};

	it('gives the six Regions in order, each over its own Provinces', () => {
		expect(
			regionsAfter([
				...inRegion('north', 9, 25, 50),
				...inRegion('central', 22, 36, 75),
				...inRegion('northeast', 20, 33, 65),
				...inRegion('east', 7, 34, 70),
				...inRegion('south', 14, 28, 60)
			])
		).toStrictEqual([
			{ region: 'north', name: 'เหนือ', reading: { regionHeatIndex: 24.9, riskLevel: null } },
			{
				region: 'central',
				name: 'กลาง',
				reading: { regionHeatIndex: 57.5, riskLevel: 'extreme-danger' }
			},
			{
				region: 'northeast',
				name: 'อีสาน',
				reading: { regionHeatIndex: 41.4, riskLevel: 'warning' }
			},
			{
				region: 'east',
				name: 'ตะวันออก',
				reading: { regionHeatIndex: 46.8, riskLevel: 'danger' }
			},
			{ region: 'west', name: 'ตะวันตก', reading: null },
			{ region: 'south', name: 'ใต้', reading: { regionHeatIndex: 29.4, riskLevel: 'watch' } }
		]);
	});

	it('averages the unrounded Province Heat Indexes, then rounds and classifies', () => {
		// 32.2775 three times and 33.7829 four times: 33.1377. Rounded first, 32.3 and 33.8 give 33.2.
		const cooler = inRegion('east', 3, 32, 40);
		const warmer = inRegion('east', 7, 33, 40).slice(3);
		expect(regionsAfter([...cooler, ...warmer])[3].reading).toEqual({
			regionHeatIndex: 33.1,
			riskLevel: 'warning'
		});
	});

	it.each([
		['north', 5],
		['central', 11],
		['northeast', 10],
		['east', 4],
		['west', 3],
		['south', 7]
	] as const)(
		'needs at least half of its Provinces: %s has a value with %i, over those alone, and none with one fewer',
		(code, least) => {
			const readingWith = (count: number) =>
				regionsAfter(inRegion(code, count, 34, 70)).find(({ region }) => region === code)!.reading;
			expect(readingWith(least)).toEqual({ regionHeatIndex: 46.8, riskLevel: 'danger' });
			expect(readingWith(least - 1)).toBeNull();
		}
	);

	it('loses its value once every Point has expired', () => {
		const expired = new Date(fetchedAt.getTime() + 24 * HOUR + 1);
		const readings = regionsAfter(countryHistory(today, 34, 70), expired).map((r) => r.reading);
		expect(readings).toEqual([null, null, null, null, null, null]);
	});
});

describe('what a later Fetch Run changes', () => {
	const tomorrow = '2026-12-14';

	it('keeps the afternoon of today when a later run brings only the hours from 18:00 on', () => {
		const db = openDb(tempDbPath());
		seed(db, country([today], 34, 70), { slot: hourBefore });
		const evening = (pointId: string) => hoursOf(pointId, today, [18, 19, 20, 21, 22, 23], 27, 60);
		seed(
			db,
			points.flatMap((p) => evening(p.dist_code)),
			{ exactHours: true }
		);
		const dashboard = loadDashboard(db, () => now, FORECAST_DAYS);
		expect(dashboard.missingProvinces).toBe(0);
		expect(dashboard.national.reading).toEqual({
			nationalHeatIndex: 46.8,
			riskLevel: 'danger',
			maxTempC: 34
		});
	});

	it('shows the newest value of an hour that was fetched twice', () => {
		const db = openDb(tempDbPath());
		seed(db, country([today, tomorrow], 34, 70), { slot: hourBefore });
		seed(db, country([today, tomorrow], 28, 60));
		const dashboard = loadDashboard(db, () => now, FORECAST_DAYS);
		expect(dashboard.national.reading?.nationalHeatIndex).toBe(29.4);
		expect(dashboard.forecast[0].reading?.nationalHeatIndex).toBe(29.4);
	});

	it('keeps the values of the 3 Provinces it did not fetch, and moves the Data Time', () => {
		const db = openDb(tempDbPath());
		seed(db, country([today, tomorrow], 34, 70), {
			slot: hourBefore,
			fetchedAt: new Date(fetchedAt.getTime() - HOUR)
		});
		seed(db, country([today, tomorrow], 28, 60, points.slice(3)));
		const dashboard = loadDashboard(db, () => now, FORECAST_DAYS);
		const kept = points.slice(0, 3).map((p) => p.prov_code);
		expect(kept.map((code) => heatIndexOf(dashboard, code))).toEqual([46.8, 46.8, 46.8]);
		expect(dashboard.provinces.filter((p) => p.reading?.provinceHeatIndex === 29.4)).toHaveLength(
			74
		);
		expect(dashboard).toMatchObject({
			dataTime: slot,
			missingProvinces: 0,
			fetchFailedBanner: false
		});
		// (3 × 46.7802 + 74 × 29.4498) / 77
		expect(dashboard.forecast[0].reading?.nationalHeatIndex).toBe(30.1);
	});
});

describe('Data Time', () => {
	const pointIds = points.map((p) => p.dist_code);
	const dataTime = (db: Db, at = now) => loadDashboard(db, () => at, FORECAST_DAYS).dataTime;

	it('is the latest slot with 67 Points, counted over its attempts', () => {
		const db = openDb(tempDbPath());
		finishRun(db, { slot: hourBefore, fetchedAt, pointIds });
		finishRun(db, { slot, fetchedAt, pointIds: pointIds.slice(0, 60) });
		finishRun(db, { slot, fetchedAt, pointIds: pointIds.slice(60, 66) });
		expect(dataTime(db)).toEqual(hourBefore);
		finishRun(db, { slot, fetchedAt, pointIds: pointIds.slice(66, 67) });
		expect(dataTime(db)).toEqual(slot);
	});

	it('is null while no slot has had 67 Points', () => {
		const db = openDb(tempDbPath());
		finishRun(db, { slot: hourBefore, fetchedAt, pointIds: pointIds.slice(0, 66) });
		finishRun(db, { slot, fetchedAt, pointIds: pointIds.slice(11) });
		expect(loadDashboard(db, () => now, FORECAST_DAYS)).toMatchObject({
			dataTime: null,
			fetchFailedBanner: false
		});
	});

	it('stays under the banner, however long ago the slot was', () => {
		const db = openDb(tempDbPath());
		finishRun(db, { slot, fetchedAt, pointIds });
		const aWeekLater = new Date(now.getTime() + 7 * 24 * HOUR);
		expect(loadDashboard(db, () => aWeekLater, FORECAST_DAYS)).toMatchObject({
			dataTime: slot,
			fetchFailedBanner: true
		});
	});
});

describe('24 hours after a Point was last fetched, with no new Fetch Run', () => {
	const tomorrow = '2026-12-14';
	const dayAfter = '2026-12-15';
	const expiry = new Date(fetchedAt.getTime() + 24 * HOUR);
	const [first, second, ...others] = points;

	/** Three runs of one slot: `first`, then `second` 10 minutes on, then the rest 20 minutes on. */
	function threeExpiries() {
		const db = openDb(tempDbPath());
		const after = (minutes: number) => new Date(fetchedAt.getTime() + minutes * 60_000);
		const hours = (which: typeof points) => country([today, tomorrow, dayAfter], 34, 70, which);
		seed(db, hours([first]), { fetchedAt: after(0) });
		seed(db, hours([second]), { fetchedAt: after(10) });
		seed(db, hours(others), { fetchedAt: after(20) });
		return (minutes: number, ms = 0) =>
			loadDashboard(db, () => new Date(expiry.getTime() + minutes * 60_000 + ms), FORECAST_DAYS);
	}
	const without = (dashboard: Dashboard) =>
		dashboard.provinces.filter((p) => p.reading === null).map((p) => p.provCode);

	it('the Point loses its values 1 ms later, from a page that was already computed', () => {
		const at = threeExpiries();
		const warm = at(-60);
		expect(at(0)).toBe(warm);
		expect(without(warm)).toEqual([]);
		expect(without(at(0, 1))).toEqual([first.prov_code]);
	});

	it('the next page holds until the next Point expires, and so on to the last', () => {
		const at = threeExpiries();
		at(0);
		const oneGone = at(0, 1);
		expect(at(10)).toBe(oneGone);
		const twoGone = at(10, 1);
		expect(new Set(without(twoGone))).toEqual(new Set([first.prov_code, second.prov_code]));
		expect(at(20)).toBe(twoGone);
		expect(twoGone.fetchFailedBanner).toBe(false);
		const allGone = at(20, 1);
		expect(allGone).toMatchObject({
			missingProvinces: 77,
			fetchFailedBanner: true,
			firstExpiry: null,
			dataTime: slot
		});
		expect(at(120)).toBe(allGone);
	});

	it('the Outlook loses them too, and the first expiry moves to the next Point', () => {
		const db = openDb(tempDbPath());
		const tenLater = new Date(fetchedAt.getTime() + 10 * 60_000);
		seed(db, country([tomorrow, dayAfter], 28, 60, [first]));
		seed(db, country([tomorrow, dayAfter], 34, 70, [second]), { fetchedAt: tenLater });
		const at = (ms: number) => {
			const dashboard = loadDashboard(db, () => new Date(expiry.getTime() + ms), 1);
			return {
				outlook: dashboard.forecast[0].reading?.maxTempC,
				firstExpiry: dashboard.firstExpiry
			};
		};
		expect(at(0)).toEqual({ outlook: 31, firstExpiry: expiry });
		expect(at(1)).toEqual({
			outlook: 34,
			firstExpiry: new Date(expiry.getTime() + 10 * 60_000)
		});
	});

	it('the first expiry is of a Point with a value, while the banner waits for every unexpired Point', () => {
		const db = openDb(tempDbPath());
		const hourLater = new Date(fetchedAt.getTime() + HOUR);
		finishRun(db, { slot, fetchedAt, pointIds: [first.dist_code] });
		seed(db, country([tomorrow], 34, 70, [second]), {
			fetchedAt: new Date(fetchedAt.getTime() + HOUR / 2)
		});
		finishRun(db, { slot, fetchedAt: hourLater, pointIds: [others[0].dist_code] });
		const at = (ms: number) =>
			loadDashboard(db, () => new Date(expiry.getTime() + ms), FORECAST_DAYS);
		expect(at(0).firstExpiry).toEqual(new Date(expiry.getTime() + HOUR / 2));
		expect(at(HOUR)).toMatchObject({ firstExpiry: null, fetchFailedBanner: false });
		expect(at(HOUR + 1).fetchFailedBanner).toBe(true);
	});

	it('the chart keeps the past days', () => {
		const db = openDb(tempDbPath());
		seed(db, country(['2026-12-12', today, tomorrow], 34, 70));
		const reading = { nationalHeatIndex: 46.8, riskLevel: 'danger', maxTempC: 34 };
		const dashboard = loadDashboard(db, () => new Date(expiry.getTime() + 1), FORECAST_DAYS);
		expect(dashboard.national).toEqual({ date: tomorrow, reading: null });
		expect(dashboard.trend.slice(-2)).toEqual([
			{ date: '2026-12-12', reading },
			{ date: today, reading }
		]);
	});
});

describe('the chart from the first day on', () => {
	it('has no past day at first, then one more each day', () => {
		const db = openDb(tempDbPath());
		const days = ['2026-12-13', '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17'];
		const chart = days.slice(0, 3).map((day, i) => {
			const at = new Date(Date.parse(`${day}T06:05:00+07:00`));
			seed(db, country(days.slice(i, i + 3), 34, 70), { slot: at, fetchedAt: at });
			return loadDashboard(db, () => at, FORECAST_DAYS)
				.trend.filter((past) => past.reading)
				.map((past) => past.date);
		});
		expect(chart).toEqual([[], ['2026-12-13'], ['2026-12-13', '2026-12-14']]);
	});
});

describe('the latest Fetch Run', () => {
	it('is the last one with a status, not one that is still running', () => {
		const db = openDb(tempDbPath());
		const id = finishRun(db, { slot, fetchedAt });
		db.insert(hourlyFetchRun).values({ scheduledSlot: slot, attempt: 2, startedAt: now }).run();
		expect(loadDashboard(db, () => now, FORECAST_DAYS).latestRun).toEqual({
			id,
			scheduledSlot: slot
		});
	});
});

describe('the day after tomorrow, from WeatherAPI', () => {
	const tomorrow = '2026-12-14';
	const dayAfter = '2026-12-15';
	const expiry = new Date(fetchedAt.getTime() + 24 * HOUR);
	const danger = { nationalHeatIndex: 46.8, riskLevel: 'danger', maxTempC: 34 };
	const tmdDays = ['2026-12-12', today, tomorrow, dayAfter];
	const warmRun = { slot, fetchedAt, day: dayAfter, highs: WARM };
	const load = (db: Db, at = now, days = FORECAST_DAYS) => loadDashboard(db, () => at, days);
	const after = (instant: Date, ms: number) => new Date(instant.getTime() + ms);

	it('shows WeatherAPI on that day alone, and TMD today, tomorrow, on the map and in the trend', () => {
		const db = openDb(tempDbPath());
		seed(db, country(tmdDays, 34, 70));
		finishWeatherApiRun(db, warmRun);
		const dashboard = load(db);
		expect(dashboard.forecast).toStrictEqual([
			{ date: tomorrow, reading: danger, source: 'tmd' },
			{ date: dayAfter, reading: WARM_READING, source: 'weatherapi' }
		]);
		expect(dashboard.national.reading).toEqual(danger);
		expect(new Set(provinceCodes.map((code) => heatIndexOf(dashboard, code)))).toEqual(
			new Set([46.8])
		);
		expect(dashboard.trend.at(-1)?.reading).toEqual(danger);
	});

	it('has no data without WeatherAPI, though TMD has every hour of it', () => {
		const db = openDb(tempDbPath());
		seed(db, country(tmdDays, 34, 70));
		expect(load(db).forecast[1]).toStrictEqual({
			date: dayAfter,
			reading: null,
			source: 'weatherapi'
		});
	});

	it('has its value and no Covered Until while TMD stops at 11:00 that day', () => {
		const db = openDb(tempDbPath());
		seed(
			db,
			[
				...country([today, tomorrow], 34, 70),
				...points.flatMap((p) => hoursOf(p.dist_code, dayAfter, hoursFrom(0, 11), 28, 60))
			],
			{ exactHours: true }
		);
		finishWeatherApiRun(db, warmRun);
		expect(load(db).forecast[1].reading).toStrictEqual(WARM_READING);
	});

	it('averages the unrounded values of the Points it has, and leaves the others out', () => {
		const db = openDb(tempDbPath());
		const pointDay = (pointId: string, dailyMaxHeatIndex: number, maxTempC: number) =>
			finishWeatherApiRun(db, {
				...warmRun,
				highs: { dailyMaxHeatIndex, maxTempC },
				pointIds: [pointId]
			});
		pointDay(PHITSANULOK, 32.2775, 32);
		pointDay(CHIANG_MAI, 33.7829, 33);
		expect(load(db).forecast[1].reading).toEqual({
			nationalHeatIndex: 33.0,
			riskLevel: 'warning',
			maxTempC: 32.5
		});
	});

	it('changes nothing else on the page or in /health', () => {
		const db = openDb(tempDbPath());
		seed(db, country([today, tomorrow], 34, 70));
		const before = load(db);
		finishWeatherApiRun(db, { ...warmRun, slot: after(slot, HOUR) });
		const { forecast, ...rest } = load(db);
		expect({ ...rest, forecast: [forecast[0]] }).toEqual({
			...before,
			forecast: [before.forecast[0]]
		});
		expect(healthOf(rest, now)).toEqual(healthOf(before, now));
	});

	it('leaves the banner up and TMD without data when only WeatherAPI has data', () => {
		const db = openDb(tempDbPath());
		finishWeatherApiRun(db, warmRun);
		const dashboard = load(db);
		expect(dashboard).toMatchObject({
			fetchFailedBanner: true,
			missingProvinces: 77,
			dataTime: null,
			latestRun: null
		});
		expect(dashboard.forecast.map((day) => day.reading)).toEqual([null, WARM_READING]);
	});

	it('shows after a WeatherAPI run alone, on a page that was already computed', () => {
		const db = openDb(tempDbPath());
		seed(db, country([today, tomorrow], 34, 70));
		expect(load(db).forecast[1].reading).toBeNull();
		finishWeatherApiRun(db, warmRun);
		const shown = load(db);
		expect(shown.forecast[1].reading).toEqual(WARM_READING);
		expect(load(db)).toBe(shown);
	});

	it('is gone 1 ms after 24 hours, from a page that was already computed', () => {
		const db = openDb(tempDbPath());
		seed(db, country([today, tomorrow], 34, 70), { fetchedAt: after(fetchedAt, HOUR) });
		// At the expiry it is 2026-12-14, whose day after tomorrow is 12-16.
		finishWeatherApiRun(db, { ...warmRun, day: '2026-12-16' });
		const warm = load(db, expiry);
		expect(warm.forecast[1].reading).toEqual(WARM_READING);
		expect(load(db, expiry)).toBe(warm);
		const gone = load(db, after(expiry, 1));
		expect(gone.forecast[1]).toStrictEqual({
			date: '2026-12-16',
			reading: null,
			source: 'weatherapi'
		});
		expect(gone.national.reading).toEqual(danger);
	});

	it('sets the first expiry when its value is the first on the page to expire', () => {
		const db = openDb(tempDbPath());
		seed(db, country([today, tomorrow], 34, 70), { fetchedAt: after(fetchedAt, HOUR) });
		expect(load(db).firstExpiry).toEqual(after(expiry, HOUR));
		finishWeatherApiRun(db, warmRun);
		expect(load(db).firstExpiry).toEqual(expiry);
		expect(load(db, now, 1).firstExpiry).toEqual(after(expiry, HOUR));
	});

	it('gives way to TMD at midnight, and never shows in tomorrow or the trend', () => {
		const db = openDb(tempDbPath());
		seed(db, country([today, tomorrow, dayAfter], 34, 70));
		finishWeatherApiRun(db, warmRun);
		const midnight = new Date('2026-12-13T17:00:00Z');
		expect(load(db, after(midnight, -1)).forecast[1].reading).toEqual(WARM_READING);
		expect(load(db, midnight).forecast).toStrictEqual([
			{ date: dayAfter, reading: danger, source: 'tmd' },
			{ date: '2026-12-16', reading: null, source: 'weatherapi' }
		]);

		const other = openDb(tempDbPath());
		finishWeatherApiRun(other, warmRun);
		const threeDaysOn = load(other, new Date('2026-12-16T05:00:00Z'));
		expect(load(other, midnight).forecast[0].reading).toBeNull();
		expect(threeDaysOn.trend.every((day) => day.reading === null)).toBe(true);
	});

	it.each([0, 1])('is not read with %i forecast days', (days) => {
		const db = openDb(tempDbPath());
		seed(db, country([today, tomorrow], 34, 70));
		const before = load(db, now, days);
		finishWeatherApiRun(db, { ...warmRun, fetchedAt: hourBefore });
		expect(load(db, now, days)).toBe(before);
		expect(before.forecast).toHaveLength(days);
	});
});
