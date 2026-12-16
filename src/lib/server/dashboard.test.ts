import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { points } from '../reference/index.ts';
import { loadDashboard, type Dashboard } from './dashboard.ts';
import { openDb, type Db } from './db/client.ts';
import { fetchRun, forecastHour, historyHour } from './db/schema.ts';
import { healthOf } from './health.ts';
import { OLD_KHET } from './testing/old-khet.ts';
import { tempDbPath } from './testing/temp-db.ts';

const HOUR = 60 * 60 * 1000;
const FORECAST_DAYS = 2;
// 18:00 Asia/Bangkok on 2026-12-13, which is 11:00 UTC.
const slot = new Date('2026-12-13T11:00:00Z');
const fetchedAt = new Date('2026-12-13T11:05:00Z');
const now = new Date('2026-12-13T13:00:00Z');

/** Epoch seconds of an hour on 2026-12-13 or a later day, Asia/Bangkok wall clock. */
const bkk = (day: string, hour: number) =>
	Date.parse(`${day}T${String(hour).padStart(2, '0')}:00:00+07:00`) / 1000;

type Hour = { pointId: string; day: string; hour: number; tempC: number; humidity: number };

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

/** Writes `hours` as a Forecast Set, its days completed unless `exactHours` keeps them as listed. */
function seed(
	db: Db,
	hours: Hour[],
	options: { slot?: Date; fetchedAt?: Date; exactHours?: boolean } = {}
) {
	const runSlot = options.slot ?? slot;
	const runFetchedAt = options.fetchedAt ?? fetchedAt;
	db.insert(forecastHour)
		.values(
			(options.exactHours ? hours : completeDays(hours)).map((h) => ({
				pointId: h.pointId,
				timeEpoch: bkk(h.day, h.hour),
				dateBkk: h.day,
				fetchedAt: runFetchedAt,
				scheduledSlot: runSlot,
				tempC: h.tempC,
				humidity: h.humidity,
				heatindexC: 99
			}))
		)
		.run();
	db.insert(fetchRun)
		.values({
			scheduledSlot: runSlot,
			attempt: 1,
			startedAt: runFetchedAt,
			finishedAt: runFetchedAt,
			status: 'partial',
			forecastPoints: new Set(hours.map((h) => h.pointId)).size
		})
		.run();
}

/** As `seed`, for recorded hours, written as the transaction that finishes a Fetch Run writes them. */
function seedHistory(db: Db, hours: Hour[], options: { exactHours?: boolean } = {}) {
	db.insert(historyHour)
		.values(
			(options.exactHours ? hours : completeDays(hours)).map((h) => ({
				pointId: h.pointId,
				timeEpoch: bkk(h.day, h.hour),
				dateBkk: h.day,
				fetchedAt,
				tempC: h.tempC,
				humidity: h.humidity,
				heatindexC: 99
			}))
		)
		.run();
	db.insert(fetchRun)
		.values({
			scheduledSlot: slot,
			attempt: 1,
			startedAt: fetchedAt,
			finishedAt: fetchedAt,
			status: 'failed'
		})
		.run();
}

const province = (dashboard: Dashboard, provCode: string) =>
	dashboard.provinces.find((p) => p.provCode === provCode);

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

const provinceCodes = [...new Set(points.map((p) => p.prov_code))];

describe('a day needs every hour from 10:00 to 18:00', () => {
	it.each(MIDDAY)('has no reading of a Province whose day lacks %i:00', (missing) => {
		const db = openDb(tempDbPath());
		const lacking = MIDDAY.filter((hour) => hour !== missing);
		const days = [today, '2026-12-14', '2026-12-15'];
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
		expect(dashboard.dangerousProvinces).toEqual({
			'extreme-danger': [],
			danger: [{ provCode: '50', name: 'เชียงใหม่', provinceHeatIndex: 46.8 }]
		});
		const chiangMaiOnly = { nationalHeatIndex: 46.8, riskLevel: 'danger', maxTempC: 34 };
		expect([dashboard.national, ...dashboard.forecast]).toEqual(
			days.map((date) => ({ date, reading: chiangMaiOnly }))
		);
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

	it('shows no data, without the banner, when no Province of the set on show has a complete day', () => {
		const db = openDb(tempDbPath());
		seed(
			db,
			countryHours(today, () => MIDDAY.slice(1)),
			{ exactHours: true }
		);
		const dashboard = loadDashboard(db, () => now, FORECAST_DAYS);
		expect(dashboard.fetchedAt).toEqual(fetchedAt);
		expect(dashboard.fetchFailedBanner).toBe(false);
		expect(dashboard.missingProvinces).toBe(77);
		expect(dashboard.national.reading).toBeNull();
		expect(dashboard.dangerousProvinces).toEqual({ 'extreme-danger': [], danger: [] });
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

	it('shows the second forecast day as no data while the set ends at 07:00, and its value once a fetch completes it', () => {
		const db = openDb(tempDbPath());
		const lastDay = '2026-12-15';
		const firstDays = [today, '2026-12-14'].flatMap((day) =>
			hoursOf(PHITSANULOK, day, MIDDAY, 28, 60)
		);
		const morningSlot = new Date(slot.getTime() - 12 * HOUR);
		seed(db, [...firstDays, ...hoursOf(PHITSANULOK, lastDay, [0, 1, 2, 3, 4, 5, 6, 7], 25, 90)], {
			slot: morningSlot,
			fetchedAt: new Date(morningSlot.getTime() + 5 * 60_000),
			exactHours: true
		});
		const secondCard = () => loadDashboard(db, () => now, FORECAST_DAYS).forecast[1];
		expect(secondCard()).toEqual({ date: lastDay, reading: null });

		seed(db, [...firstDays, ...hoursOf(PHITSANULOK, lastDay, MIDDAY, 34, 70)], {
			exactHours: true
		});
		expect(secondCard()).toEqual({
			date: lastDay,
			reading: { nationalHeatIndex: 46.8, riskLevel: 'danger', maxTempC: 34 }
		});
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
		seed(db, [
			{ pointId: PHRA_NAKHON, day: today, hour, tempC: 34, humidity: 70 },
			{ pointId: OLD_KHET, day: today, hour, tempC: 37, humidity: 79 },
			{ pointId: PHRA_NAKHON, day: tomorrow, hour, tempC: 34, humidity: 70 },
			{ pointId: OLD_KHET, day: tomorrow, hour, tempC: 37, humidity: 79 }
		]);
		seedHistory(db, [
			...countryHistory(yesterday, 34, 70),
			{ pointId: OLD_KHET, day: yesterday, hour, tempC: 37, humidity: 79 }
		]);
		const dashboard = loadDashboard(db, () => now, FORECAST_DAYS);
		const phraNakhon = { nationalHeatIndex: 46.8, riskLevel: 'danger', maxTempC: 34 };
		expect(province(dashboard, '10')?.reading).toEqual({
			provinceHeatIndex: 46.8,
			riskLevel: 'danger',
			maxTempC: 34
		});
		expect(dashboard.forecast[0]).toEqual({ date: tomorrow, reading: phraNakhon });
		expect(dashboard.trend.at(-1)).toEqual({ date: yesterday, reading: phraNakhon });
	});

	describe('with rows of a khet that is no longer a Point', () => {
		const morning = new Date('2026-12-12T23:00:00Z');
		const morningFetch = new Date('2026-12-12T23:05:00Z');
		const country = countryHistory(today, 34, 70);
		const oldKhet: Hour = { pointId: OLD_KHET, day: today, hour: 14, tempC: 37, humidity: 79 };

		it('shows the earlier set when the latest slot holds only that khet', () => {
			const db = openDb(tempDbPath());
			seed(db, country, { slot: morning, fetchedAt: morningFetch });
			seed(db, [oldKhet]);
			const evening = new Date('2026-12-13T11:30:00Z');
			const dashboard = loadDashboard(db, () => evening, FORECAST_DAYS);
			expect(dashboard.fetchedAt).toEqual(morningFetch);
			expect(dashboard.fetchFailedBanner).toBe(false);
			expect(dashboard.missingProvinces).toBe(0);
			expect(province(dashboard, '10')?.reading?.provinceHeatIndex).toBe(46.8);
			expect(healthOf(dashboard, evening).httpStatus).toBe(200);
		});

		it('shows the earlier set by its own complete days, not those of the later slot', () => {
			const db = openDb(tempDbPath());
			const days = [today, '2026-12-14'];
			seed(
				db,
				days.flatMap((day) => [
					...hoursOf(PHITSANULOK, day, MIDDAY, 34, 70),
					...hoursOf(CHIANG_MAI, day, MIDDAY.slice(0, -1), 34, 70)
				]),
				{ slot: morning, fetchedAt: morningFetch, exactHours: true }
			);
			seed(
				db,
				days.flatMap((day) => hoursOf(OLD_KHET, day, MIDDAY, 37, 79)),
				{ exactHours: true }
			);
			const dashboard = loadDashboard(db, () => now, FORECAST_DAYS);
			expect(dashboard.fetchedAt).toEqual(morningFetch);
			expect(dashboard.fetchFailedBanner).toBe(false);
			expect(dashboard.missingProvinces).toBe(76);
			expect(province(dashboard, '50')?.reading).toBeNull();
			const phitsanulokOnly = { nationalHeatIndex: 46.8, riskLevel: 'danger', maxTempC: 34 };
			expect([dashboard.national, ...dashboard.forecast]).toEqual([
				{ date: today, reading: phitsanulokOnly },
				{ date: '2026-12-14', reading: phitsanulokOnly },
				{ date: '2026-12-15', reading: null }
			]);
		});

		it('has no data for Bangkok while its Point lacks an hour, though the khet has complete days', () => {
			const db = openDb(tempDbPath());
			const days = [today, '2026-12-14'];
			const bangkok = (day: string) => [
				...hoursOf(PHRA_NAKHON, day, MIDDAY.slice(1), 34, 70),
				...hoursOf(OLD_KHET, day, MIDDAY, 37, 79)
			];
			seed(db, days.flatMap(bangkok), { exactHours: true });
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
			const dashboard = loadDashboard(db, () => now, FORECAST_DAYS);
			expect(province(dashboard, '10')?.reading).toBeNull();
			expect(dashboard.missingProvinces).toBe(77);
			expect(dashboard.national.reading).toBeNull();
			expect(dashboard.forecast[0].reading).toBeNull();
			expect(dashboard.trend.at(-1)).toEqual({ date: yesterday, reading: null });
		});

		it('warns that fetching failed when no other set is left', () => {
			const db = openDb(tempDbPath());
			seed(db, [oldKhet]);
			const dashboard = loadDashboard(db, () => now, FORECAST_DAYS);
			expect(dashboard.fetchFailedBanner).toBe(true);
			expect(dashboard.fetchedAt).toBeNull();
			expect(healthOf(dashboard, now)).toMatchObject({
				httpStatus: 503,
				body: { problems: ['no-forecast', 'missing-provinces'], missingProvinces: 77 }
			});
		});

		it('dates and expires a set by its Points, though the khet was fetched before them', () => {
			const db = openDb(tempDbPath());
			seed(db, [oldKhet], { fetchedAt: slot });
			seed(db, country);
			const at = (hours: number, ms = 0) => {
				const instant = new Date(fetchedAt.getTime() + hours * HOUR + ms);
				const dashboard = loadDashboard(db, () => instant, FORECAST_DAYS);
				return { dashboard, health: healthOf(dashboard, instant) };
			};
			expect(at(0).dashboard.fetchedAt).toEqual(fetchedAt);
			expect(at(13).health.body.problems).not.toContain('stale');
			expect(at(13, 1000).health.body.problems).toContain('stale');
			expect(at(24).dashboard.fetchFailedBanner).toBe(false);
			expect(at(24, 1).dashboard.fetchFailedBanner).toBe(true);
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

	it('lists today’s Provinces at อันตรายมาก and at อันตราย, hottest first, ties in Province order', () => {
		const db = openDb(tempDbPath());
		seed(db, [
			{ pointId: CHIANG_MAI, day: today, hour: 14, tempC: 37, humidity: 70 },
			{ pointId: PHRA_NAKHON, day: today, hour: 14, tempC: 36, humidity: 75 },
			{ pointId: PHITSANULOK, day: today, hour: 14, tempC: 34, humidity: 70 },
			{ pointId: NARATHIWAT, day: today, hour: 14, tempC: 35, humidity: 60 },
			{ pointId: CHONBURI, day: today, hour: 14, tempC: 34, humidity: 70 },
			{ pointId: NAKHON_RATCHASIMA, day: today, hour: 14, tempC: 33, humidity: 65 },
			{ pointId: CHONBURI, day: '2026-12-14', hour: 14, tempC: 40, humidity: 70 }
		]);
		expect(loadDashboard(db, () => now, FORECAST_DAYS).dangerousProvinces).toEqual({
			'extreme-danger': [
				{ provCode: '50', name: 'เชียงใหม่', provinceHeatIndex: 58.2 },
				{ provCode: '10', name: 'กรุงเทพมหานคร', provinceHeatIndex: 57.5 }
			],
			danger: [
				{ provCode: '20', name: 'ชลบุรี', provinceHeatIndex: 46.8 },
				{ provCode: '65', name: 'พิษณุโลก', provinceHeatIndex: 46.8 },
				{ provCode: '96', name: 'นราธิวาส', provinceHeatIndex: 45.1 }
			]
		});
	});

	it('gives a level no Province reaches an empty list', () => {
		const db = openDb(tempDbPath());
		seed(db, [
			{ pointId: PHITSANULOK, day: today, hour: 14, tempC: 34, humidity: 70 },
			{ pointId: NAKHON_RATCHASIMA, day: today, hour: 14, tempC: 33, humidity: 65 }
		]);
		expect(loadDashboard(db, () => now, FORECAST_DAYS).dangerousProvinces).toEqual({
			'extreme-danger': [],
			danger: [{ provCode: '65', name: 'พิษณุโลก', provinceHeatIndex: 46.8 }]
		});

		const cool = openDb(tempDbPath());
		seed(cool, [{ pointId: NAKHON_RATCHASIMA, day: today, hour: 14, tempC: 33, humidity: 65 }]);
		expect(loadDashboard(cool, () => now, FORECAST_DAYS).dangerousProvinces).toEqual({
			'extreme-danger': [],
			danger: []
		});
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

	it('shows the latest Forecast Set only', () => {
		const db = openDb(tempDbPath());
		const morningSlot = new Date(slot.getTime() - 12 * HOUR);
		seed(
			db,
			[
				{ pointId: PHITSANULOK, day: today, hour: 14, tempC: 35.8, humidity: 79 },
				{ pointId: CHIANG_MAI, day: today, hour: 14, tempC: 35.8, humidity: 79 }
			],
			{ slot: morningSlot, fetchedAt: new Date(morningSlot.getTime() + 5 * 60_000) }
		);
		seed(db, [{ pointId: PHITSANULOK, day: today, hour: 14, tempC: 28, humidity: 60 }]);
		const dashboard = loadDashboard(db, () => now, FORECAST_DAYS);
		expect(dashboard.fetchedAt).toEqual(fetchedAt);
		expect(province(dashboard, '65')?.reading?.riskLevel).toBe('watch');
		expect(province(dashboard, '50')?.reading).toBeNull();
	});

	it('shows a partial latest set as it is, without falling back to the earlier set', () => {
		const db = openDb(tempDbPath());
		const morningSlot = new Date(slot.getTime() - 12 * HOUR);
		seed(
			db,
			[
				{ pointId: PHITSANULOK, day: today, hour: 14, tempC: 30, humidity: 60 },
				{ pointId: NARATHIWAT, day: today, hour: 14, tempC: 30, humidity: 60 }
			],
			{ slot: morningSlot, fetchedAt: new Date(morningSlot.getTime() + 5 * 60_000) }
		);
		seed(db, [{ pointId: PHITSANULOK, day: today, hour: 14, tempC: 28, humidity: 60 }]);
		const dashboard = loadDashboard(db, () => now, FORECAST_DAYS);
		expect(province(dashboard, '96')?.reading).toBeNull();
		expect(dashboard.missingProvinces).toBe(76);
		expect(dashboard.fetchFailedBanner).toBe(false);
	});

	it('shows no set older than 24 hours, with the banner and every Province without data', () => {
		const db = openDb(tempDbPath());
		const yesterdaySlot = new Date(slot.getTime() - 24 * HOUR);
		seed(db, [{ pointId: PHITSANULOK, day: today, hour: 14, tempC: 34, humidity: 70 }], {
			slot: yesterdaySlot,
			fetchedAt: new Date(now.getTime() - 24 * HOUR - 1000)
		});
		const dashboard = loadDashboard(db, () => now, FORECAST_DAYS);
		expect(dashboard.fetchedAt).toBeNull();
		expect(dashboard.fetchFailedBanner).toBe(true);
		expect(dashboard.missingProvinces).toBe(77);
		expect(dashboard.provinces.every((p) => p.reading === null)).toBe(true);
	});

	it('drops the whole set once its earliest attempt has expired, not Point by Point', () => {
		const db = openDb(tempDbPath());
		const firstAttempt = new Date(slot.getTime() + 2 * 60_000);
		seed(db, [{ pointId: PHITSANULOK, day: '2026-12-14', hour: 14, tempC: 34, humidity: 70 }], {
			fetchedAt: firstAttempt
		});
		seed(db, [{ pointId: NARATHIWAT, day: '2026-12-14', hour: 14, tempC: 34, humidity: 70 }], {
			fetchedAt: new Date(firstAttempt.getTime() + 15 * 60_000)
		});
		const later = new Date(firstAttempt.getTime() + 24 * HOUR + 60_000);
		const justBefore = new Date(firstAttempt.getTime() + 24 * HOUR);
		expect(
			province(
				loadDashboard(db, () => justBefore, FORECAST_DAYS),
				'65'
			)?.reading
		).not.toBeNull();
		const dashboard = loadDashboard(db, () => later, FORECAST_DAYS);
		expect(province(dashboard, '65')?.reading).toBeNull();
		expect(province(dashboard, '96')?.reading).toBeNull();
		expect(dashboard.fetchFailedBanner).toBe(true);
	});

	it('computes again after a new Fetch Run, at the same instant', () => {
		const db = openDb(tempDbPath());
		const morningSlot = new Date(slot.getTime() - 12 * HOUR);
		seed(db, [{ pointId: PHITSANULOK, day: today, hour: 14, tempC: 28, humidity: 60 }], {
			slot: morningSlot,
			fetchedAt: new Date(morningSlot.getTime() + 5 * 60_000)
		});
		expect(
			province(
				loadDashboard(db, () => now, FORECAST_DAYS),
				'65'
			)?.reading?.riskLevel
		).toBe('watch');

		seed(db, [{ pointId: PHITSANULOK, day: today, hour: 14, tempC: 34, humidity: 70 }]);
		expect(
			province(
				loadDashboard(db, () => now, FORECAST_DAYS),
				'65'
			)?.reading?.riskLevel
		).toBe('danger');
	});

	it('computes again when an older Fetch Run finishes after a newer one', () => {
		const db = openDb(tempDbPath());
		const [{ id: older }] = db
			.insert(fetchRun)
			.values({ scheduledSlot: slot, attempt: 1, startedAt: fetchedAt })
			.returning({ id: fetchRun.id })
			.all();
		seed(db, [{ pointId: PHITSANULOK, day: today, hour: 14, tempC: 28, humidity: 60 }]);
		expect(
			province(
				loadDashboard(db, () => now, FORECAST_DAYS),
				'96'
			)?.reading
		).toBeNull();

		db.insert(forecastHour)
			.values(
				MIDDAY.map((hour) => ({
					pointId: NARATHIWAT,
					timeEpoch: bkk(today, hour),
					dateBkk: today,
					fetchedAt,
					scheduledSlot: slot,
					tempC: 28,
					humidity: 60,
					heatindexC: 99
				}))
			)
			.run();
		db.update(fetchRun)
			.set({ status: 'partial', finishedAt: fetchedAt, forecastPoints: 2 })
			.where(eq(fetchRun.id, older))
			.run();
		expect(
			province(
				loadDashboard(db, () => now, FORECAST_DAYS),
				'96'
			)?.reading
		).not.toBeNull();
	});

	it('computes again when the cached set expires, with no new Fetch Run', () => {
		const db = openDb(tempDbPath());
		seed(db, [{ pointId: PHITSANULOK, day: today, hour: 14, tempC: 28, humidity: 60 }]);
		const lastShown = new Date(fetchedAt.getTime() + 24 * HOUR);
		const tomorrowLate = new Date('2026-12-14T16:59:00Z');
		expect(lastShown.getTime()).toBeLessThan(tomorrowLate.getTime());
		expect(loadDashboard(db, () => now, FORECAST_DAYS).fetchFailedBanner).toBe(false);
		expect(loadDashboard(db, () => lastShown, FORECAST_DAYS).fetchedAt).toEqual(fetchedAt);
		const expired = loadDashboard(db, () => new Date(lastShown.getTime() + 1000), FORECAST_DAYS);
		expect(expired.fetchedAt).toBeNull();
		expect(expired.fetchFailedBanner).toBe(true);
	});

	it('shows the set at its expiry and the state with no set 1 ms later, in the page and /health', () => {
		const db = openDb(tempDbPath());
		seed(db, [{ pointId: PHITSANULOK, day: '2026-12-14', hour: 14, tempC: 28, humidity: 60 }]);
		const expiry = fetchedAt.getTime() + 24 * HOUR;
		const atExpiry = loadDashboard(db, () => new Date(expiry), FORECAST_DAYS);
		expect(atExpiry.fetchedAt).toEqual(fetchedAt);
		expect(province(atExpiry, '65')?.reading).not.toBeNull();
		for (const late of [1, 500, 999]) {
			const shown = loadDashboard(db, () => new Date(expiry + late), FORECAST_DAYS);
			expect(shown.fetchedAt, `${late} ms after expiry`).toBeNull();
			expect(shown.provinces.every((p) => p.reading === null)).toBe(true);
			expect(shown.fetchFailedBanner).toBe(true);
			expect(healthOf(shown, new Date(expiry + late)).body.problems).toContain('no-forecast');
		}
	});

	it('has no data anywhere on an empty database, and shows the banner', () => {
		const dashboard = loadDashboard(openDb(tempDbPath()), () => now, FORECAST_DAYS);
		expect(dashboard.fetchedAt).toBeNull();
		expect(dashboard.provinces.every((p) => p.reading === null)).toBe(true);
		expect(dashboard.missingProvinces).toBe(77);
		expect(dashboard.dangerousProvinces).toEqual({ 'extreme-danger': [], danger: [] });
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

	it('leaves the Provinces without a reading out of the national means', () => {
		const db = openDb(tempDbPath());
		seed(db, [
			{ pointId: PHITSANULOK, day: today, hour: 14, tempC: 34, humidity: 70 },
			{ pointId: PHRA_NAKHON, day: today, hour: 14, tempC: 33.15, humidity: 41 }
		]);
		const dashboard = loadDashboard(db, () => now, FORECAST_DAYS);
		expect(dashboard.missingProvinces).toBe(75);
		// Phitsanulok 46.7802 and Bangkok 34.2449.
		const bangkok = province(dashboard, '10')?.reading;
		expect(bangkok?.maxTempC).toBe(33.15);
		expect(dashboard.national.reading).toEqual({
			nationalHeatIndex: 40.5,
			riskLevel: 'warning',
			maxTempC: 33.6
		});
	});

	it('gives one forecast card per configured day after today, from the same set', () => {
		const db = openDb(tempDbPath());
		seed(db, [
			{ pointId: PHITSANULOK, day: today, hour: 14, tempC: 28, humidity: 60 },
			{ pointId: PHITSANULOK, day: '2026-12-14', hour: 14, tempC: 33, humidity: 41 },
			{ pointId: PHITSANULOK, day: '2026-12-15', hour: 13, tempC: 35, humidity: 70 },
			{ pointId: CHIANG_MAI, day: '2026-12-15', hour: 13, tempC: 30, humidity: 60 },
			{ pointId: PHITSANULOK, day: '2026-12-16', hour: 13, tempC: 36, humidity: 70 }
		]);
		expect(loadDashboard(db, () => now, 2).forecast).toEqual([
			{
				date: '2026-12-14',
				reading: { nationalHeatIndex: 34.0, riskLevel: 'warning', maxTempC: 33 }
			},
			{
				date: '2026-12-15',
				reading: { nationalHeatIndex: 41.6, riskLevel: 'warning', maxTempC: 32.5 }
			}
		]);
		expect(loadDashboard(db, () => now, 3).forecast.map((day) => day.date)).toEqual([
			'2026-12-14',
			'2026-12-15',
			'2026-12-16'
		]);
		expect(loadDashboard(db, () => now, 0).forecast).toEqual([]);
	});

	it('shows a forecast day the latest set has no hours for as no data', () => {
		const db = openDb(tempDbPath());
		seed(db, [
			{ pointId: PHITSANULOK, day: today, hour: 14, tempC: 28, humidity: 60 },
			{ pointId: PHITSANULOK, day: '2026-12-14', hour: 14, tempC: 33, humidity: 41 }
		]);
		const morningSlot = new Date(slot.getTime() - 12 * HOUR);
		seed(db, [{ pointId: PHITSANULOK, day: '2026-12-15', hour: 14, tempC: 33, humidity: 41 }], {
			slot: morningSlot,
			fetchedAt: new Date(morningSlot.getTime() + 5 * 60_000)
		});
		expect(loadDashboard(db, () => now, FORECAST_DAYS).forecast).toEqual([
			{
				date: '2026-12-14',
				reading: { nationalHeatIndex: 34.0, riskLevel: 'warning', maxTempC: 33 }
			},
			{ date: '2026-12-15', reading: null }
		]);
	});

	it('has no national values with no set to show', () => {
		const dashboard = loadDashboard(openDb(tempDbPath()), () => now, FORECAST_DAYS);
		expect(dashboard.national).toEqual({ date: today, reading: null });
		expect(dashboard.forecast).toEqual([
			{ date: '2026-12-14', reading: null },
			{ date: '2026-12-15', reading: null }
		]);
	});

	it('gives the five days before today from history, oldest first, a day without history with no reading', () => {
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

	it('never takes a trend day from a forecast, even from the set on show', () => {
		const db = openDb(tempDbPath());
		seed(db, [
			{ pointId: PHITSANULOK, day: today, hour: 14, tempC: 28, humidity: 60 },
			...countryHistory('2026-12-12', 35.8, 79),
			...countryHistory('2026-12-11', 35.8, 79)
		]);
		seedHistory(db, countryHistory('2026-12-11', 34, 70));
		const dashboard = loadDashboard(db, () => now, FORECAST_DAYS);
		expect(dashboard.fetchedAt).toEqual(fetchedAt);
		expect(dashboard.trend.find((day) => day.date === '2026-12-12')?.reading).toBeNull();
		expect(dashboard.trend.find((day) => day.date === '2026-12-11')?.reading).toEqual({
			nationalHeatIndex: 46.8,
			riskLevel: 'danger',
			maxTempC: 34
		});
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

	it('shows the trend when no Forecast Set is left to show', () => {
		const db = openDb(tempDbPath());
		seedHistory(db, countryHistory('2026-12-12', 34, 70));
		const dashboard = loadDashboard(db, () => now, FORECAST_DAYS);
		expect(dashboard.fetchFailedBanner).toBe(true);
		expect(dashboard.trend.at(-1)?.reading?.nationalHeatIndex).toBe(46.8);
	});

	it('computes the trend again after a Fetch Run appends history, and moves it with the day', () => {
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
