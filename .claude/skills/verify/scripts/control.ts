#!/usr/bin/env node
import { chromium, firefox, type Locator, type Page } from '@playwright/test';
import Database from 'better-sqlite3';
import { spawn, spawnSync, type ChildProcess, type SpawnSyncReturns } from 'node:child_process';
import {
	cpSync,
	existsSync,
	mkdirSync,
	openSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync
} from 'node:fs';
import { createServer } from 'node:net';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { mapLevels, mapLevelStyle, type MapLevel } from '../../../../src/lib/map-level.ts';
import { PAGE_NAME, PAGE_NAME_ENGLISH } from '../../../../src/lib/page-name.ts';
import { provinces } from '../../../../src/lib/reference/index.ts';
import { regionOf, regions, type Region } from '../../../../src/lib/reference/regions.ts';
import { dateBkk, hourlySlotAt } from '../../../../src/lib/server/bangkok-time.ts';
import { forecastDaysFromEnv } from '../../../../src/lib/server/forecast-days.ts';
import {
	FAKE_TMD_TOKEN,
	startFakeTmd,
	type FakeTmd,
	type FakeTmdAnswer,
	type RespondTmd
} from '../../../../src/lib/server/testing/fake-tmd.ts';
import {
	FAKE_WEATHERAPI_KEY,
	startFakeWeatherApi,
	type FakeWeatherApi,
	type RespondWeatherApi
} from '../../../../src/lib/server/testing/fake-weatherapi.ts';
import { runFetchTmdEntry } from '../../../../src/lib/server/testing/fetch-tmd-entry.ts';
import type { ProcessResult } from '../../../../src/lib/server/testing/spawn.ts';
import { FETCH_AT, FETCHED_NOW, TREND_FETCHES_AT } from '../../../../tests/e2e/database.ts';
import {
	adviceCardText,
	barsOf,
	boxOf,
	dataTimeStamp,
	EDGE_PROVINCES,
	everyProvinceButton,
	everyProvinceDialog,
	expectedAdvice,
	expectedFooterLines,
	infoButton,
	inside,
	layoutBoxes,
	layoutProblems,
	mapCanvas,
	pageSections,
	PHONE_MAX_WIDTH,
	regionSelect,
	textOutsideItsColumn,
	tooltipProblems,
	zoomProblems
} from '../../../../tests/e2e/page-layout.ts';
import {
	expectedExplanations,
	expectedTrendTexts,
	infoButtons
} from '../../../../tests/e2e/expected-explanations.ts';
import { tabToProvince } from '../../../../tests/e2e/keyboard.ts';
import { pointInsideProvince } from '../../../../tests/e2e/province-point.ts';
import {
	axeViolations,
	JS_BUDGET,
	loadWeighed,
	PAGE_BUDGET
} from '../../../../tests/gates/measure.ts';
import {
	coolRespond,
	expectedCardsApart,
	expectedCoolCards,
	expectedNational,
	expectedProvinces,
	expectedRanking,
	expectedRegions,
	expectedRegionsApart,
	expectedShortDays,
	expectedTodayCards,
	expectedTooltip,
	expectedTrend,
	legendColour,
	MISSING_WEST_PROVINCES,
	NO_DATA_TODAY_CARDS,
	PARTIAL_TREND_DAY,
	provinceAt,
	regionsRespond,
	respond as e2eRespond,
	SERVER_ERROR,
	shortDaysRespond,
	todayCards,
	trendRespond,
	WEATHERAPI_NOTE,
	type RegionBar,
	type TodayCards
} from '../../../../tests/e2e/scenario.ts';

const usage =
	() => `control.ts: drive heat-health-dashboard for verification (see .claude/skills/verify/SKILL.md)

  launch  [--run <id>] [--target node|compose] [--scenario <name>] [--now <iso> | --live-clock] [--fetch-at <iso>] [--forecast-days <n>] [--port <n>] [--no-build]
  fetch   --run <id> [--scenario <name>] [--at <iso>] [--unfinished-since <iso>]
  image   --run <id> [--url <url>]   (makes the Dashboard Image with the job entry, or the dashboard-image container of a compose run; --url is for a node run)
  doctor  --run <id>
  backup  --run <id>                 (a --target compose run: backup while writing, then restore)
  drive   <page|layout|map|tooltip|zoom|provinces|dialog|explanations|cards|trend|charts|health|weight|a11y> --run <id> [--browser chromium|firefox] [--viewport <w>x<h>] [prov codes...]
  stop    --run <id>
  list

Scenarios: ${Object.entries(scenarios)
		.map(([name, s]) => `\n  ${name}: ${s.description}`)
		.join('')}`;

const ROOT = resolve(import.meta.dirname, '../../../..');
const RUNS = join(ROOT, '.verify');
const HEADING = new RegExp(`<h1[^>]*>${PAGE_NAME}`);
const TITLE = `${PAGE_NAME} ${PAGE_NAME_ENGLISH}`;

/** What the fake TMD answers the fetch job on its Asia/Bangkok day. */
type Answers = (day: string) => RespondTmd;

type Scenario = {
	description: string;
	/** null means no fetch runs at launch. */
	fetch: Answers | null;
	/** What the fake WeatherAPI answers; its recorded days unless given. */
	weatherApi?: RespondWeatherApi;
	/** The fetch entry is meant to exit 1, so launch does not stop on it. */
	expectFailure?: boolean;
	/** Launch fetches at each of these instants, in order, unless --fetch-at names one. */
	fetchesAt?: Date[];
	/** Values the page must show, which the map, tooltip and cards recipes check. */
	pinned?: {
		levels: Record<string, string>;
		tooltip?(provCode: string): string;
		/** The data-time line, or null for none, and today's cards. */
		cards?: PinnedCards;
		/** Today and the two days after it on the chart, of which the page shows FORECAST_DAYS + 1. */
		outlook?: OutlookDay[];
		/** The trend's days, oldest first, as `<date> <value or ->`. */
		trend?: string[];
		/** The Province Ranking's rows, or its one no-data line. */
		ranking?: string[];
		/** What the chart of the Regions shows, in its order. */
		regions?: RegionBar[];
	};
};

type PinnedCards = Partial<TodayCards> & { stamp: string | null };
/** A day's value on the chart, or a dash, and what the page notes about the day under the legend. */
type OutlookDay = { value: string; note?: string };

const provinceName = (code: string) => provinces.find((p) => p.prov_code === code)?.prov_th ?? code;

/** The recorded hours for every Point, except `answer` for the Points of the given Provinces. */
const provincesAnswer =
	(provCodes: string[], answer: FakeTmdAnswer): RespondTmd =>
	(request) =>
		request.endpoint === 'hourly' && provCodes.includes(provinceAt(request.at) ?? '')
			? answer
			: { kind: 'sample' };

/** Pins the listed Provinces as no data, with the no-data tooltip. */
function pinnedNoData(provCodes: string[]): NonNullable<Scenario['pinned']> {
	return {
		levels: Object.fromEntries(provCodes.map((code) => [code, 'no-data'])),
		tooltip: (code) => `${provinceName(code)} ไม่มีข้อมูล`
	};
}

const [TODAY, TOMORROW, DAY_AFTER]: OutlookDay[] = expectedNational.outlook.map(({ value }, i) =>
	i === 2 ? { value, note: WEATHERAPI_NOTE } : { value }
);
const NO_VALUE: OutlookDay = { value: '—' };
/** The day after tomorrow without a value from WeatherAPI, which the page still names. */
const DAY_AFTER_NO_DATA: OutlookDay = { value: '—', note: WEATHERAPI_NOTE };
/** Tomorrow when every Point's hours stop at 11:00. */
const PARTIAL_TOMORROW: OutlookDay = {
	value: expectedShortDays.outlook[1],
	note: expectedShortDays.notes[0]
};

const MALFORMED_PROVINCES = ['95', '96'];
const MANY_MISSING_PROVINCES = ['57', '58', '63', '70', '71', '80', '81', '84', '90', '91', '96'];
const THREE_PROVINCES = ['50', '65', '96'];
/** A Province with the recorded hours of a fetch on 2026-12-13. */
const RECORDED = expectedProvinces['65'];
const recordedTooltip = (code: string) =>
	`${provinceName(code)} ดัชนีความร้อน ${RECORDED.heatIndex} °C ระดับ ${RECORDED.label} อุณหภูมิสูงสุด ${RECORDED.maxTemp} °C`;

/** The first five rows of the ranking when these Provinces all have the recorded hours. */
const recordedRanking = (codes: string[]) =>
	codes
		.slice(0, 5)
		.map((code, i) => `${i + 1} ${provinceName(code)} ${RECORDED.heatIndex} °C ${RECORDED.label}`);

/** The cards when every Province has the recorded hours. */
const FULL_CARDS: TodayCards = {
	levels: [
		'ระดับอันตรายมาก 0 จังหวัด',
		'ระดับอันตราย 0 จังหวัด',
		'ระดับเตือนภัย 77 จังหวัด',
		'ระดับเฝ้าระวัง 0 จังหวัด'
	],
	averages: 'ค่าสูงสุดเฉลี่ยของทั้งประเทศ อุณหภูมิสูงสุดเฉลี่ย 34.1 °C ดัชนีความร้อนสูงสุดเฉลี่ย 38.2 °C เตือนภัย',
	hottest: 'จังหวัดที่มีค่าดัชนีความร้อนสูงสุด กรุงเทพมหานคร และอีก 76 จังหวัด 38.2 °C เตือนภัย อุณหภูมิสูงสุด 34.1 °C'
};

const scenarios: Record<string, Scenario> = {
	e2e: {
		description:
			'the pinned answers of tests/e2e/scenario.ts: one Province per level, Narathiwat with no data (76 of 77 Points)',
		fetch: () => e2eRespond,
		pinned: {
			levels: Object.fromEntries(
				Object.entries(expectedProvinces).map(([code, { level }]) => [code, level])
			),
			tooltip: expectedTooltip,
			cards: { stamp: expectedNational.stamp, ...expectedTodayCards() },
			outlook: [TODAY, TOMORROW, DAY_AFTER],
			ranking: expectedRanking,
			regions: expectedRegions
		}
	},
	regions: {
		description:
			'each Region at a level of its own, and three of the five Provinces of ตะวันตก answer HTTP 500, so that Region has no value (tests/e2e/scenario.ts)',
		fetch: () => regionsRespond,
		pinned: {
			...pinnedNoData(MISSING_WEST_PROVINCES),
			cards: { stamp: expectedNational.stamp, ...expectedCardsApart },
			regions: expectedRegionsApart
		}
	},
	'weatherapi-fails': {
		description:
			'the e2e answers from TMD while WeatherAPI refuses the key with HTTP 403, so only the day after tomorrow has no data and the fetch ends as in e2e',
		fetch: () => e2eRespond,
		weatherApi: () => ({ kind: 'error', status: 403, code: 2008, message: 'API key disabled.' }),
		pinned: {
			levels: Object.fromEntries(
				Object.entries(expectedProvinces).map(([code, { level }]) => [code, level])
			),
			tooltip: expectedTooltip,
			cards: { stamp: expectedNational.stamp, ...expectedTodayCards() },
			outlook: [TODAY, TOMORROW, DAY_AFTER_NO_DATA]
		}
	},
	full: {
		description:
			'every Point answers the recorded hours, so all 77 Points are stored and every Province is เตือนภัย, all tied as the hottest',
		fetch: () => () => ({ kind: 'sample' }),
		pinned: {
			levels: { '10': 'warning' },
			tooltip: recordedTooltip,
			cards: { stamp: expectedNational.stamp, ...FULL_CARDS },
			outlook: [{ value: RECORDED.heatIndex! }, { value: '37.2' }, DAY_AFTER],
			ranking: recordedRanking(provinces.map((p) => p.prov_code))
		}
	},
	cool: {
		description:
			'every Point answers the hours of Chiang Mai in e2e, so every Province is ปกติ: the four level cards read 0 and the hottest card has the colours of ปกติ (tests/e2e/scenario.ts)',
		fetch: () => coolRespond,
		pinned: {
			levels: { '10': 'normal', '50': 'normal' },
			cards: { stamp: expectedNational.stamp, ...expectedCoolCards }
		}
	},
	'all-fail': {
		description:
			'every Point answers HTTP 500 on every attempt, so the slot ends failed with nothing stored',
		fetch: () => () => SERVER_ERROR,
		expectFailure: true,
		pinned: {
			...pinnedNoData(provinces.map((p) => p.prov_code)),
			cards: { stamp: null, ...NO_DATA_TODAY_CARDS },
			outlook: [NO_VALUE, NO_VALUE, DAY_AFTER],
			ranking: ['ไม่มีข้อมูล']
		}
	},
	expired: {
		description:
			'every Point answers the recorded hours at 06:01 the day before, 26 hours before the server’s clock, so every Point has expired: the banner shows, with the Data Time and the chart’s past day',
		fetch: () => () => ({ kind: 'sample' }),
		fetchesAt: [new Date('2026-12-11T23:01:00Z')],
		pinned: {
			...pinnedNoData(provinces.map((p) => p.prov_code)),
			cards: { stamp: 'ข้อมูล ณ วันที่ 12 ธ.ค. 2569 เวลา 06.00 น.', ...NO_DATA_TODAY_CARDS },
			outlook: [NO_VALUE, NO_VALUE, DAY_AFTER_NO_DATA],
			trend: ['2026-12-08 -', '2026-12-09 -', '2026-12-10 -', '2026-12-11 -', '2026-12-12 38.2'],
			ranking: ['ไม่มีข้อมูล']
		}
	},
	'empty-hours': {
		description:
			'every Point answers the recorded hours, but those from 12:00 on 12-14 come with "data":[] as TMD sent them on 2026-12-21 (#81), so the run is ok with 77 Points and the chart notes that tomorrow is a Partial Day covered to 11:00',
		fetch: () => () => ({ kind: 'sample', empty: (time) => time >= '2026-12-14T12' }),
		pinned: {
			levels: { '10': 'warning' },
			tooltip: recordedTooltip,
			cards: { stamp: expectedNational.stamp, ...FULL_CARDS },
			outlook: [{ value: RECORDED.heatIndex! }, PARTIAL_TOMORROW, DAY_AFTER]
		}
	},
	'absurd-hour': {
		description:
			'Narathiwat answers 500 °C at 13:00 on 12-13 and the recorded hours otherwise (#89), so the run is ok with 77 Points and only that Province has no data',
		fetch: () =>
			provincesAnswer(['96'], {
				kind: 'sample',
				data: (time) => (time === '2026-12-13T13:00:00+07:00' ? { tc: 500 } : undefined)
			}),
		pinned: pinnedNoData(['96'])
	},
	malformed: {
		description:
			'Yala and Narathiwat answer without a list of hours on every attempt, so three partial attempts and two Provinces with no data',
		fetch: () =>
			provincesAnswer(MALFORMED_PROVINCES, {
				kind: 'body',
				body: { WeatherForecasts: [{ location: {} }] }
			}),
		pinned: pinnedNoData(MALFORMED_PROVINCES)
	},
	'many-missing': {
		description:
			'11 Provinces answer HTTP 500, one more than /health allows, so the slot has 66 Points and sets no Data Time',
		fetch: () => provincesAnswer(MANY_MISSING_PROVINCES, SERVER_ERROR),
		pinned: pinnedNoData(MANY_MISSING_PROVINCES)
	},
	'ten-missing': {
		description:
			'10 Provinces answer HTTP 500, so the slot has 67 Points, the fewest that set the Data Time',
		fetch: () => provincesAnswer(MANY_MISSING_PROVINCES.slice(1), SERVER_ERROR),
		pinned: pinnedNoData(MANY_MISSING_PROVINCES.slice(1))
	},
	'three-provinces': {
		description:
			'only Chiang Mai, Phitsanulok and Narathiwat answer, so the ranking has three rows and the slot sets no Data Time',
		fetch: () =>
			provincesAnswer(
				provinces.map((p) => p.prov_code).filter((code) => !THREE_PROVINCES.includes(code)),
				SERVER_ERROR
			),
		pinned: {
			levels: Object.fromEntries(THREE_PROVINCES.map((code) => [code, 'warning'])),
			tooltip: recordedTooltip,
			ranking: recordedRanking(THREE_PROVINCES)
		}
	},
	'chiang-mai-fails': {
		description:
			'only Chiang Mai answers HTTP 500, for a later run after e2e that must leave it the values it had',
		fetch: () => provincesAnswer(['50'], SERVER_ERROR),
		pinned: {
			levels: { '50': 'normal', '96': 'warning' },
			tooltip: (code) => (code === '50' ? expectedTooltip(code) : recordedTooltip(code))
		}
	},
	evening: {
		description:
			'only the hours from 20:00 on 12-13, 10 °C cooler, for a run at 18:01 after e2e that must leave the highest values of today as they were',
		fetch: () => () => ({
			kind: 'sample',
			tempOffsetC: -10,
			hours: (time) => time >= '2026-12-13T20:00:00+07:00'
		}),
		pinned: {
			levels: Object.fromEntries(
				Object.entries(expectedProvinces).map(([code, { level }]) => [code, level])
			),
			tooltip: expectedTooltip,
			cards: { stamp: 'ข้อมูล ณ วันที่ 13 ธ.ค. 2569 เวลา 18.00 น.', ...expectedTodayCards() },
			outlook: [TODAY, { value: '23.2' }, DAY_AFTER]
		}
	},
	'short-days': {
		description:
			'every TMD forecast ends at 11:00 on 12-14, and today Chonburi lacks 18:00 and Chiang Mai only the hours before 10:00, and tomorrow Chonburi lacks 09:00, so Chonburi has no data, and the chart notes that tomorrow is a Partial Day covered to 11:00 (tests/e2e/scenario.ts)',
		fetch: () => shortDaysRespond,
		pinned: {
			levels: expectedShortDays.levels,
			tooltip: (code) => expectedShortDays.tooltips[code as '20' | '50'],
			cards: { stamp: expectedNational.stamp, ...expectedShortDays.today },
			outlook: [{ value: expectedShortDays.outlook[0] }, PARTIAL_TOMORROW, DAY_AFTER],
			ranking: expectedShortDays.ranking
		}
	},
	'short-today': {
		description:
			'every Point lacks 18:00 today, so no Province has data today, without the banner, as no Point has expired',
		fetch: () => () => ({
			kind: 'sample',
			hours: (time) => time !== '2026-12-13T18:00:00+07:00'
		}),
		pinned: {
			...pinnedNoData(provinces.map((p) => p.prov_code)),
			cards: { stamp: expectedNational.stamp, ...NO_DATA_TODAY_CARDS },
			outlook: [NO_VALUE, { value: '37.2' }, DAY_AFTER],
			ranking: ['ไม่มีข้อมูล']
		}
	},
	trend: {
		description:
			'fetches at 06:01 on 2026-12-08, 12-09, 12-11, 12-12 and 12-13, each before the last bringing its own day alone, warmer or cooler by the day, so the trend of 12-13 has four points and none for 12-10; 10 Provinces lack 12-11, which keeps its point (tests/e2e/scenario.ts)',
		fetch: trendRespond,
		fetchesAt: TREND_FETCHES_AT,
		pinned: {
			levels: {},
			trend: expectedTrend.map((day) => `${day.date} ${day.heatIndex ?? '-'}`)
		}
	},
	'trend-few': {
		description:
			'the trend scenario with 11 Provinces lacking 12-11, more than the 10 a trend day may lack, so 12-11 has no point either',
		fetch: (day) => trendRespond(day, 11),
		fetchesAt: TREND_FETCHES_AT,
		pinned: {
			levels: {},
			trend: expectedTrend.map(
				(day) => `${day.date} ${day.date === PARTIAL_TREND_DAY ? '-' : (day.heatIndex ?? '-')}`
			)
		}
	},
	empty: {
		description: 'no fetch at all, as on a first deploy',
		fetch: null,
		pinned: {
			levels: {},
			cards: { stamp: null, ...NO_DATA_TODAY_CARDS },
			outlook: [NO_VALUE, NO_VALUE, DAY_AFTER_NO_DATA],
			ranking: ['ไม่มีข้อมูล']
		}
	}
};

type Run = {
	id: string;
	dir: string;
	url: string;
	port: number;
	pid: number | null;
	/** The server's stopped clock (FIXED_NOW), or null when it runs on the real clock. */
	now: string | null;
	/** The scenario of the latest fetch, whose pinned values the recipes check. */
	scenario: string;
	revision: { commit: string; dirty: boolean };
	fetches: number;
	/** The server's FORECAST_DAYS. */
	forecastDays: number;
	/** The Compose project of a `--target compose` run; absent for a `node build` run. */
	compose?: { project: string; image: string; jobImage: string };
};

const paths = (dir: string) => ({
	run: join(dir, 'run.json'),
	composeEnv: join(dir, 'compose.env'),
	build: join(dir, 'build'),
	db: join(dir, 'heat-health.db'),
	images: join(dir, 'dashboard-image'),
	evidence: join(dir, 'evidence')
});

/** The address the render page prints on the Dashboard Image of a verify run. */
const VERIFY_SITE_URL = 'https://heat.example.org';

function fail(message: string): never {
	console.error(`control: ${message}`);
	process.exit(1);
}

function readRun(id: string | undefined): Run {
	if (!id) fail('--run <id> is required');
	const file = paths(join(RUNS, id)).run;
	if (!existsSync(file)) fail(`no run ${id} under ${RUNS}`);
	return JSON.parse(readFileSync(file, 'utf8')) as Run;
}

function writeRun(run: Run) {
	writeFileSync(paths(run.dir).run, JSON.stringify(run, null, '\t') + '\n');
}

function scenarioOf(name: string | undefined, fallback: string): string {
	const chosen = name ?? fallback;
	if (!(chosen in scenarios)) fail(`unknown scenario ${chosen}`);
	return chosen;
}

function instant(value: string | undefined, flag: string): Date | undefined {
	if (value === undefined) return undefined;
	const date = new Date(value);
	if (Number.isNaN(date.getTime())) fail(`${flag} is not an ISO time: ${value}`);
	return date;
}

/** The page's default when FORECAST_DAYS is unset. */
const DEFAULT_FORECAST_DAYS = forecastDaysFromEnv({});

function days(value: string | undefined, flag: string): number | undefined {
	if (value === undefined) return undefined;
	try {
		return forecastDaysFromEnv({ FORECAST_DAYS: value });
	} catch (error) {
		fail(`${flag}: ${(error as Error).message}`);
	}
}

const VERIFY_COMPOSE_FILE = 'compose.yaml:.claude/skills/verify/compose.verify.yaml';

type Rows = Record<string, unknown>[];

const firstCell = (rows: Rows) => Object.values(rows[0] ?? {})[0];

/** Collects a child process's output and waits for it to exit. */
function collect(child: ChildProcess): Promise<ProcessResult> {
	let stdout = '';
	let stderr = '';
	child.stdout?.setEncoding('utf8').on('data', (chunk) => (stdout += chunk));
	child.stderr?.setEncoding('utf8').on('data', (chunk) => (stderr += chunk));
	return new Promise((done) => child.on('close', (status) => done({ status, stdout, stderr })));
}

type FetchScenario = { fetch: Answers; weatherApi?: RespondWeatherApi };
type FetchResult = ProcessResult & { requests: number; weatherApiRequests: number };

/**
 * Where a run's server lives: `node <run>/build` on a SQLite file, or the web service of the
 * production Compose project on its `data` volume. launch picks it with --target; every command
 * after that reads it from run.json through targetOf.
 */
type Target = {
	/** doctor's line for a live server. */
	describe: string;
	start(options: { build: boolean; now: Date | null; forecastDays: number }): void;
	isUp(): boolean;
	serverLog(): string;
	hasDatabase(): boolean;
	sql(statement: string): Rows;
	fetch(scenario: FetchScenario, at: Date | undefined): Promise<FetchResult>;
	/** Runs the image job; `url` replaces the render page (node runs only). */
	makeImage(url?: string): Promise<ProcessResult>;
	stop(): Promise<void>;
};

const targetOf = (run: Run): Target => (run.compose ? composeTarget(run) : nodeTarget(run));

function nodeTarget(run: Run): Target {
	const p = paths(run.dir);
	/** True only if `pid` is alive and is the `node <run>/build` server this run started. */
	const isUp = () => {
		if (run.pid === null) return false;
		try {
			return readFileSync(`/proc/${run.pid}/cmdline`, 'utf8').split('\0').includes(p.build);
		} catch {
			return false;
		}
	};
	return {
		describe: `pid ${run.pid} is node ${p.build}`,
		start({ build, now, forecastDays }) {
			if (build) {
				const result = spawnSync('pnpm', ['build'], {
					cwd: ROOT,
					stdio: ['ignore', 'ignore', 'inherit']
				});
				if (result.status !== 0) fail('pnpm build failed');
			}
			if (!existsSync(join(ROOT, 'build/index.js'))) fail('no build/ yet; drop --no-build');
			cpSync(join(ROOT, 'build'), p.build, { recursive: true });
			const log = openSync(join(p.evidence, 'server.log'), 'a');
			// A clean environment: the server never needs, and must never see, the TMD token or the WeatherAPI key.
			const server = spawn(process.execPath, [p.build], {
				cwd: ROOT,
				detached: true,
				stdio: ['ignore', log, log],
				env: {
					PATH: process.env.PATH,
					HOST: '127.0.0.1',
					PORT: String(run.port),
					DATABASE_PATH: p.db,
					FORECAST_DAYS: String(forecastDays),
					DASHBOARD_IMAGE_DIR: p.images,
					SITE_URL: VERIFY_SITE_URL,
					...(now ? { FIXED_NOW: now.toISOString() } : {})
				}
			});
			server.unref();
			run.pid = server.pid ?? null;
		},
		isUp,
		serverLog: () => readFileSync(join(p.evidence, 'server.log'), 'utf8'),
		hasDatabase: () => existsSync(p.db),
		sql(statement) {
			const sqlite = new Database(p.db);
			try {
				const prepared = sqlite.prepare(statement);
				if (prepared.reader) return prepared.all() as Rows;
				prepared.run();
				return [];
			} finally {
				sqlite.close();
			}
		},
		async fetch({ fetch, weatherApi }, at = new Date()) {
			const { results, ...requests } = await runFetchTmdEntry({
				databasePath: p.db,
				respond: fetch(dateBkk(at)),
				respondWeatherApi: weatherApi,
				now: at
			});
			return { ...results[0], ...requests };
		},
		makeImage: (url) =>
			collect(
				spawn(process.execPath, ['src/jobs/dashboard-image.ts'], {
					cwd: ROOT,
					env: {
						PATH: process.env.PATH,
						HOME: process.env.HOME,
						DASHBOARD_IMAGE_URL: url ?? `${run.url}/dashboard-image`,
						DASHBOARD_IMAGE_DIR: p.images,
						// The job removes an expired image by its own clock, so it runs on the server's.
						...(run.now ? { FIXED_NOW: run.now } : {})
					}
				})
			),
		async stop() {
			if (isUp()) {
				process.kill(-run.pid!, 'SIGTERM');
				const deadline = Date.now() + 10_000;
				while (isUp() && Date.now() < deadline) await new Promise((d) => setTimeout(d, 100));
				if (isUp()) process.kill(-run.pid!, 'SIGKILL');
			}
			for (const file of [p.build, p.db, `${p.db}-wal`, `${p.db}-shm`]) {
				rmSync(file, { recursive: true, force: true });
			}
			run.pid = null;
		}
	};
}

function composeTarget(run: Run): Target {
	const p = paths(run.dir);
	const { project, image, jobImage } = run.compose!;
	const isUp = () => compose(run, ['ps', '--status', 'running', '-q', 'web']).stdout.trim() !== '';
	return {
		describe: `web of Compose project ${project} is running`,
		start({ build, now, forecastDays }) {
			// Made-up values only: the token, the key and the variables compose.verify.yaml reads.
			writeFileSync(
				p.composeEnv,
				[
					`TMD_NWP_TOKEN=${FAKE_TMD_TOKEN}`,
					`WEATHERAPI_KEY=${FAKE_WEATHERAPI_KEY}`,
					`FORECAST_DAYS=${forecastDays}`,
					'CLOUDFLARE_TUNNEL_TOKEN=',
					`SITE_URL=${VERIFY_SITE_URL}`,
					`VERIFY_RUN=${image.split(':verify-')[1]}`,
					`VERIFY_PORT=${run.port}`,
					`VERIFY_NOW=${now?.toISOString() ?? ''}`
				].join('\n') + '\n'
			);
			if (build) {
				const result = compose(run, ['build', 'web', 'dashboard-image']);
				writeFileSync(join(p.evidence, 'image-build.log'), result.stdout + result.stderr);
				if (result.status !== 0) {
					fail(`docker compose build failed; see ${p.evidence}/image-build.log`);
				}
			}
			composeOrFail(run, ['up', '-d', '--wait', 'web']);
		},
		isUp,
		serverLog: () => compose(run, ['logs', '--no-color', 'web']).stdout,
		hasDatabase: isUp,
		sql(statement) {
			// DATABASE_PATH is the image's own, so the path is written once, in the Dockerfile.
			const script = 'sqlite3 -json "$DATABASE_PATH" "$1"';
			const out = composeOrFail(run, ['exec', '-T', 'web', 'sh', '-c', script, 'sh', statement]);
			return out.trim() ? (JSON.parse(out) as Rows) : [];
		},
		async fetch({ fetch, weatherApi }, at = new Date()) {
			const fakes = await fakesForContainers(fetch(dateBkk(at)), at, weatherApi);
			try {
				const result = await collect(composeFetch(run, fakes, at));
				return {
					...result,
					requests: fakes.tmd.requests.length,
					weatherApiRequests: fakes.weatherApi.requests.length
				};
			} finally {
				await fakes.close();
			}
		},
		// The command the systemd unit runs after each fetch job.
		makeImage: () =>
			collect(
				spawn('docker', ['compose', 'run', '--rm', '-T', 'dashboard-image'], {
					cwd: ROOT,
					env: composeEnv(run)
				})
			),
		async stop() {
			// The project's containers, network and volumes, then its images: all made by this run.
			composeOrFail(run, ['--profile', 'jobs', 'down', '--volumes', '--remove-orphans']);
			spawnSync('docker', ['image', 'rm', image, jobImage], { encoding: 'utf8' });
			rmSync(p.composeEnv, { force: true });
		}
	};
}

/**
 * Runs `docker compose` on a compose run's project. The environment is built from nothing, so a
 * TMD_NWP_TOKEN or WEATHERAPI_KEY in your shell or a .env in the repository root never reaches a
 * container: Compose reads only the run's compose.env, which holds made-up ones.
 */
function compose(run: Run, args: string[]): SpawnSyncReturns<string> {
	return spawnSync('docker', ['compose', ...args], {
		cwd: ROOT,
		encoding: 'utf8',
		env: composeEnv(run)
	});
}

function composeEnv(run: Run): Record<string, string> {
	const pass = ['PATH', 'HOME', 'DOCKER_HOST', 'DOCKER_CONTEXT', 'DOCKER_CONFIG'];
	return {
		...Object.fromEntries(
			pass.flatMap((name) => (process.env[name] ? [[name, process.env[name]]] : []))
		),
		COMPOSE_PROJECT_NAME: run.compose!.project,
		COMPOSE_FILE: VERIFY_COMPOSE_FILE,
		COMPOSE_ENV_FILES: paths(run.dir).composeEnv
	};
}

function composeOrFail(run: Run, args: string[]): string {
	const result = compose(run, args);
	if (result.status !== 0) fail(`docker compose ${args.join(' ')} failed:\n${result.stderr}`);
	return result.stdout;
}

type Fakes = { tmd: FakeTmd; weatherApi: FakeWeatherApi; close(): Promise<unknown> };

/**
 * The fake TMD and the fake WeatherAPI on the Docker bridge's gateway, which host.docker.internal
 * names in the fetch container (compose.verify.yaml).
 */
async function fakesForContainers(
	respond: RespondTmd,
	at: Date,
	respondWeatherApi?: RespondWeatherApi
): Promise<Fakes> {
	const result = spawnSync(
		'docker',
		['network', 'inspect', 'bridge', '--format', '{{(index .IPAM.Config 0).Gateway}}'],
		{ encoding: 'utf8' }
	);
	const host = result.stdout.trim();
	if (result.status !== 0 || !host) fail(`no Docker bridge gateway: ${result.stderr}`);
	const now = () => at;
	const tmd = await startFakeTmd({ respond, now, host });
	const weatherApi = await startFakeWeatherApi({ respond: respondWeatherApi, now, host });
	return { tmd, weatherApi, close: () => Promise.all([tmd.close(), weatherApi.close()]) };
}

/** Starts the `fetch` service as the systemd timer does, against `fakes`. */
function composeFetch(run: Run, fakes: Fakes, at: Date): ChildProcess {
	const reachable = ({ baseUrl }: { baseUrl: string }) =>
		`http://host.docker.internal:${new URL(baseUrl).port}`;
	const env = [
		`TMD_BASE_URL=${reachable(fakes.tmd)}`,
		`WEATHERAPI_BASE_URL=${reachable(fakes.weatherApi)}`,
		`FIXED_NOW=${at.toISOString()}`
	].flatMap((variable) => ['-e', variable]);
	return spawn('docker', ['compose', 'run', '--rm', '-T', ...env, 'fetch'], {
		cwd: ROOT,
		env: composeEnv(run)
	});
}

function revision() {
	const git = (...args: string[]) =>
		spawnSync('git', args, { cwd: ROOT, encoding: 'utf8' }).stdout.trim();
	return { commit: git('rev-parse', 'HEAD'), dirty: git('status', '--porcelain') !== '' };
}

function freePort(): Promise<number> {
	return new Promise((done, reject) => {
		const server = createServer();
		server.on('error', reject);
		server.listen(0, '127.0.0.1', () => {
			const { port } = server.address() as { port: number };
			server.close(() => done(port));
		});
	});
}

async function waitReady(run: Run, timeoutMs = 60_000) {
	const deadline = Date.now() + timeoutMs;
	while (Date.now() < deadline) {
		if (!targetOf(run).isUp()) break;
		try {
			const response = await fetch(`${run.url}/`);
			if (response.status === 200 && HEADING.test(await response.text())) return;
		} catch {
			// Not listening yet.
		}
		await new Promise((done) => setTimeout(done, 250));
	}
	const log = targetOf(run).serverLog();
	fail(`server did not become ready; last log lines:\n${log.slice(-2000)}`);
}

async function runFetch(run: Run, scenario: string, at: Date | undefined) {
	const { fetch: answers, weatherApi } = scenarios[scenario];
	if (!answers) return null;
	const result = await targetOf(run).fetch({ fetch: answers, weatherApi }, at);
	run.fetches += 1;
	run.scenario = scenario;
	writeRun(run);
	const log = join(paths(run.dir).evidence, `fetch-${run.fetches}.log`);
	writeFileSync(
		log,
		`scenario ${scenario}, at ${at?.toISOString() ?? 'real clock'}, exit ${result.status}, ` +
			`${result.requests} requests to the fake TMD, ` +
			`${result.weatherApiRequests} to the fake WeatherAPI\n${result.stdout}${result.stderr}`
	);
	const { status: exit, requests, weatherApiRequests } = result;
	const lines = result.stdout.trim().split('\n');
	return { exit, requests, weatherApiRequests, log, lastLines: lines.slice(-2) };
}

async function launch(args: string[]) {
	const { values } = parseArgs({
		args,
		options: {
			run: { type: 'string' },
			target: { type: 'string', default: 'node' },
			scenario: { type: 'string' },
			now: { type: 'string' },
			'live-clock': { type: 'boolean' },
			'fetch-at': { type: 'string' },
			'forecast-days': { type: 'string' },
			port: { type: 'string' },
			'no-build': { type: 'boolean' }
		}
	});
	if (values.now && values['live-clock']) fail('--now and --live-clock exclude each other');
	if (values.target !== 'node' && values.target !== 'compose') fail('--target is node or compose');
	const id = values.run ?? `run-${new Date().toISOString().replace(/[-:.TZ]/g, '')}`;
	const dir = join(RUNS, id);
	if (existsSync(dir)) fail(`run ${id} exists; stop it or pick another --run`);
	const scenario = scenarioOf(values.scenario, 'e2e');
	const now = values['live-clock'] ? null : (instant(values.now, '--now') ?? FETCHED_NOW);
	const fetchAt = instant(values['fetch-at'], '--fetch-at') ?? (now ? FETCH_AT : undefined);
	const forecastDays = days(values['forecast-days'], '--forecast-days') ?? DEFAULT_FORECAST_DAYS;

	const p = paths(dir);
	mkdirSync(p.evidence, { recursive: true });
	const port = values.port ? Number(values.port) : await freePort();
	const run: Run = {
		id,
		dir,
		url: `http://127.0.0.1:${port}`,
		port,
		pid: null,
		now: now?.toISOString() ?? null,
		scenario,
		revision: revision(),
		fetches: 0,
		forecastDays
	};
	if (values.target === 'compose') {
		const name = id.toLowerCase().replace(/[^a-z0-9_-]/g, '-');
		run.compose = {
			project: `heat-health-verify-${name}`,
			image: `heat-health-dashboard:verify-${name}`,
			jobImage: `heat-health-dashboard/dashboard-image:verify-${name}`
		};
	}
	writeRun(run);
	targetOf(run).start({ build: !values['no-build'], now, forecastDays });
	writeRun(run);
	await waitReady(run);
	const instants = (values['fetch-at'] === undefined && now && scenarios[scenario].fetchesAt) || [
		fetchAt
	];
	const fetched = [];
	for (const at of instants) fetched.push(await runFetch(run, scenario, at));
	console.log(JSON.stringify({ ...run, fetched, evidence: p.evidence }, null, '\t'));
	for (const result of fetched) {
		if (result && (result.exit !== 0) !== Boolean(scenarios[scenario].expectFailure)) {
			fail(`the fetch entry exited ${result.exit}, not as scenario ${scenario} expects`);
		}
	}
}

async function fetchAgain(args: string[]) {
	const { values } = parseArgs({
		args,
		options: {
			run: { type: 'string' },
			scenario: { type: 'string' },
			at: { type: 'string' },
			'unfinished-since': { type: 'string' }
		}
	});
	const run = readRun(values.run);
	const scenario = scenarioOf(values.scenario, run.scenario);
	if (!scenarios[scenario].fetch) fail(`scenario ${scenario} has no fetch`);
	const at = instant(values.at, '--at') ?? (run.now ? FETCH_AT : undefined);
	const unfinishedSince = instant(values['unfinished-since'], '--unfinished-since');
	if (unfinishedSince) recordUnfinishedAttempt(run, at ?? new Date(), unfinishedSince);
	console.log(JSON.stringify(await runFetch(run, scenario, at), null, '\t'));
}

/**
 * Records the next attempt of the hourly slot the TMD fetch at `at` belongs to as started at `since`
 * with no status, as a fetch job killed mid-attempt leaves it.
 */
function recordUnfinishedAttempt(run: Run, at: Date, since: Date) {
	const slot = hourlySlotAt(at).getTime();
	targetOf(run).sql(
		`INSERT INTO hourly_fetch_run (scheduled_slot, attempt, started_at) ` +
			`SELECT ${slot}, count(*) + 1, ${since.getTime()} FROM hourly_fetch_run WHERE scheduled_slot = ${slot}`
	);
}

async function doctor(args: string[]) {
	const { values } = parseArgs({ args, options: { run: { type: 'string' } } });
	const run = readRun(values.run);
	let healthy = true;
	const report = (ok: boolean, what: string) => {
		healthy &&= ok;
		console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
	};

	const target = targetOf(run);
	report(target.isUp(), target.describe);
	try {
		const page = await fetch(`${run.url}/`);
		const html = await page.text();
		report(page.status === 200 && html.includes(`<title>${TITLE}</title>`), `GET / ${page.status}`);
		const health = await fetch(`${run.url}/health`);
		console.log(`info /health ${health.status} ${await health.text()}`);
	} catch (error) {
		report(false, `${run.url} answers: ${String(error)}`);
	}
	const current = revision();
	const sameBuild = current.commit === run.revision.commit && !current.dirty && !run.revision.dirty;
	console.log(
		`${sameBuild ? 'ok  ' : 'warn'} built from ${run.revision.commit.slice(0, 7)}` +
			`${run.revision.dirty ? ' (dirty)' : ''}; worktree is ${current.commit.slice(0, 7)}` +
			`${current.dirty ? ' (dirty)' : ''}`
	);
	console.log(`info clock ${run.now ?? 'real'}; scenario ${run.scenario}; ${run.fetches} fetches`);
	if (target.hasDatabase()) {
		const queries = {
			hourly_fetch_run:
				'SELECT id, attempt, status, slot_points, fetched_points, scheduled_slot, started_at, error FROM hourly_fetch_run ORDER BY id',
			'point_fetch by slot':
				'SELECT scheduled_slot, count(*) AS points, min(fetched_at) AS first, max(fetched_at) AS last FROM point_fetch GROUP BY scheduled_slot ORDER BY scheduled_slot',
			'point_hour by day':
				'SELECT date_bkk, count(DISTINCT point_id) AS points, count(*) AS hours FROM point_hour GROUP BY date_bkk ORDER BY date_bkk',
			weatherapi_fetch_run:
				'SELECT id, attempt, status, slot_points, fetched_points, requests, scheduled_slot, error FROM weatherapi_fetch_run ORDER BY id',
			'weatherapi_point_day by day':
				'SELECT date_bkk, count(*) AS points, min(fetched_at) AS first, max(fetched_at) AS last FROM weatherapi_point_day GROUP BY date_bkk'
		};
		for (const [name, query] of Object.entries(queries)) {
			console.log(`info ${name} ${JSON.stringify(target.sql(query))}`);
		}
	}
	if (!healthy) process.exit(1);
}

/** Longer than the double click whose second press the page ignores (PressGuard.svelte). */
const DOUBLE_CLICK_MS = 600;

type RecipeContext = { page: Page; run: Run; out: string; codes: string[] };
/** `detail` goes to result.json only, to keep the printed summary short. */
type RecipeResult = { ok: boolean; detail?: unknown; [key: string]: unknown };

const recipes: Record<string, (context: RecipeContext) => Promise<RecipeResult>> = {
	async page({ page, run, out }) {
		const transfers: { url: string; type: string; bytes: number }[] = [];
		page.on('requestfinished', async (request) => {
			const sizes = await request.sizes();
			transfers.push({
				url: request.url().replace(run.url, ''),
				type: request.resourceType(),
				bytes: sizes.responseBodySize
			});
		});
		const response = await page.goto('/', { waitUntil: 'networkidle' });
		await page.screenshot({ path: join(out, 'page.png'), fullPage: true });
		writeFileSync(join(out, 'page.aria.yml'), await page.locator('body').ariaSnapshot());
		const overflowX = await page.evaluate(
			() => document.documentElement.scrollWidth > document.documentElement.clientWidth
		);
		const alerts = await page.getByRole('alert').allInnerTexts();
		const bytesBy = (type: string) =>
			transfers.filter((t) => type === 'all' || t.type === type).reduce((n, t) => n + t.bytes, 0);
		return {
			ok: response?.status() === 200,
			status: response?.status(),
			title: await page.title(),
			alerts,
			overflowX,
			encodedBytes: { script: bytesBy('script'), all: bytesBy('all') },
			detail: { transfers }
		};
	},

	async layout({ page, out }) {
		await page.goto('/', { waitUntil: 'networkidle' });
		const width = page.viewportSize()!.width;
		const phone = width <= PHONE_MAX_WIDTH;
		const sections = pageSections(page);
		const collapse = (texts: string[]) => texts.map((t) => t.replace(/\s+/g, ' ').trim());
		const problems = layoutProblems(await layoutBoxes(page), width);
		const overflowX = await page.evaluate(
			() => document.documentElement.scrollWidth > document.documentElement.clientWidth
		);
		if (overflowX) problems.push('the page scrolls sideways');

		const footer = collapse(await sections.footer.locator('p').allInnerTexts());
		if (JSON.stringify(footer) !== JSON.stringify(expectedFooterLines))
			problems.push('the footer lines differ from the expected ones');
		// #48 adds one link, the Dashboard Image download in the header.
		const links = await page
			.locator('body a, body [href], [role="link"]')
			.and(page.locator(':not([href$="dashboard-image.jpg"])'))
			.count();
		if (links) problems.push(`${links} links on the page`);

		const adviceForm = phone ? 'cards' : 'table';
		const advice = collapse(
			phone
				? await sections.advice.getByRole('listitem').allInnerTexts()
				: await sections.advice.locator('tbody tr').allInnerTexts()
		);
		const expectedRows = expectedAdvice.map((row) =>
			phone ? adviceCardText(row) : `${row.level} ${row.public} ${row.atRisk}`
		);
		if (JSON.stringify(advice) !== JSON.stringify(expectedRows))
			problems.push(`the advice ${adviceForm} differs from the expected text`);
		const otherForm = phone
			? await sections.advice.getByRole('table').count()
			: await sections.advice.getByRole('listitem').count();
		if (otherForm) problems.push(`the advice shows both forms`);

		const canvas = mapCanvas(page);
		const tooltips: { code: string; inside: boolean }[] = [];
		for (const code of EDGE_PROVINCES) {
			const point = await pointInsideProvince(page, code);
			if (!point) {
				problems.push(`no clickable point in ${code}`);
				continue;
			}
			await page.mouse.click(point.x, point.y);
			const tooltip = page.getByRole('tooltip');
			await tooltip.waitFor();
			const ok = inside((await boxOf(tooltip))!, (await boxOf(canvas))!);
			if (!ok) problems.push(`the tooltip of ${code} leaves the map`);
			await sections.map.screenshot({ path: join(out, `tooltip-edge-${code}.png`) });
			tooltips.push({ code, inside: ok });
			await page.keyboard.press('Escape');
		}

		await page.screenshot({ path: join(out, 'layout.png'), fullPage: true });
		await sections.advice.screenshot({ path: join(out, 'advice.png') });
		await sections.footer.screenshot({ path: join(out, 'footer.png') });
		writeFileSync(join(out, 'layout.aria.yml'), await page.locator('body').ariaSnapshot());
		return { ok: problems.length === 0, width, adviceForm, overflowX, links, tooltips, problems };
	},

	async map({ page, run, out }) {
		await page.goto('/');
		const provinces = page.locator('svg path[data-prov-code]');
		const count = await provinces.count();
		const levels: Record<string, string> = Object.fromEntries(
			await provinces.evaluateAll((nodes) =>
				nodes.map((n) => [n.getAttribute('data-prov-code'), n.getAttribute('data-level')])
			)
		);
		const legend = await page
			.getByRole('list', { name: 'ระดับความเสี่ยง' })
			.getByRole('listitem')
			.allInnerTexts();
		const mismatches: string[] = [];
		if (count !== 77) mismatches.push(`${count} Province paths, expected 77`);
		for (const [code, level] of Object.entries(levels)) {
			const fill = await page
				.locator(`path[data-prov-code="${code}"]`)
				.evaluate((n) => getComputedStyle(n).fill);
			const swatch = await legendColour(page, level);
			if (fill !== swatch) mismatches.push(`${code} fill ${fill} is not legend ${level} ${swatch}`);
		}
		const pinned = scenarios[run.scenario].pinned;
		for (const [code, level] of Object.entries(pinned?.levels ?? {})) {
			if (levels[code] !== level) mismatches.push(`${code} is ${levels[code]}, expected ${level}`);
		}
		await page.locator('figure.map').screenshot({ path: join(out, 'map.png') });
		const tally: Record<string, number> = {};
		for (const level of Object.values(levels)) tally[level] = (tally[level] ?? 0) + 1;
		return { ok: mismatches.length === 0, count, tally, legend, mismatches, detail: { levels } };
	},

	async tooltip({ page, run, out, codes }) {
		await page.goto('/');
		const pinned = scenarios[run.scenario].pinned;
		const chosen = codes.length ? codes : pinned ? Object.keys(pinned.levels) : ['10'];
		const tooltips: { code: string; text: string; expected?: string; ok: boolean }[] = [];
		for (const code of chosen) {
			const point = await pointInsideProvince(page, code);
			if (!point) {
				tooltips.push({ code, text: '', expected: 'a clickable point', ok: false });
				continue;
			}
			await page.mouse.click(point.x, point.y);
			const tooltip = page.getByRole('tooltip');
			await tooltip.waitFor();
			const text = (await tooltip.innerText()).replace(/\s+/g, ' ').trim();
			const expected = pinned && code in pinned.levels ? pinned.tooltip?.(code) : undefined;
			await page.locator('figure.map').screenshot({ path: join(out, `tooltip-${code}.png`) });
			tooltips.push({ code, text, expected, ok: expected === undefined || text === expected });
		}
		return { ok: tooltips.every((t) => t.ok), tooltips };
	},

	async zoom({ page, out }) {
		await page.goto('/', { waitUntil: 'networkidle' });
		const mismatches: string[] = [];
		const select = regionSelect(page);
		const card = pageSections(page).map;
		const size = async () => {
			const { left, top, right, bottom } = (await boxOf(mapCanvas(page)))!;
			return `${Math.round(right - left)}x${Math.round(bottom - top)}`;
		};
		const mapSize = await size();
		const check = async (region: Region | null) => {
			for (const problem of await zoomProblems(page, region))
				mismatches.push(`${region ?? 'whole country'}: ${problem}`);
			if ((await size()) !== mapSize) mismatches.push(`${region}: the map is ${await size()}`);
		};
		const pins = () =>
			page
				.locator('svg path[data-highlighted]')
				.evaluateAll((nodes) => nodes.map((n) => n.getAttribute('data-prov-code')).join());

		await check(null);
		await card.screenshot({ path: join(out, 'zoom-whole-country.png') });
		for (const { region, name, provCodes } of regions) {
			await page.mouse.move(1, 1);
			await select.selectOption({ label: name });
			await check(region);
			await card.screenshot({ path: join(out, `zoom-${region}.png`) });
			for (const code of provCodes) {
				const point = await pointInsideProvince(page, code);
				if (!point) {
					mismatches.push(`${region}: no clickable point inside ${code}`);
					continue;
				}
				await page.mouse.click(point.x, point.y);
				await page.getByRole('tooltip').waitFor();
				for (const problem of await tooltipProblems(page, point))
					mismatches.push(`${region}: ${code}: ${problem}`);
				if (code === provCodes[0])
					await card.screenshot({ path: join(out, `zoom-${region}-pinned.png`) });
				await page.keyboard.press('Escape');
			}
		}

		const ranked = pageSections(page).ranking.locator('button[data-prov-code]').first();
		const code = (await ranked.count()) ? await ranked.getAttribute('data-prov-code') : null;
		if (code) {
			const own = regionOf.get(code)!;
			const other = regions.find(({ region }) => region !== own)!;
			await select.selectOption({ label: regions.find(({ region }) => region === own)!.name });
			await ranked.click();
			await check(own);
			if ((await pins()) !== code) mismatches.push(`${code} is not pinned in its own Region`);
			await select.selectOption({ label: other.name });
			await check(other.region);
			if (await pins()) mismatches.push(`${code} stays pinned outside ${other.region}`);
			await ranked.click();
			await check(null);
			if ((await pins()) !== code) mismatches.push(`${code} is not pinned over the whole country`);
			await card.screenshot({ path: join(out, 'zoom-back.png') });
		}
		return { ok: mismatches.length === 0, mapSize, rankedProvince: code, mismatches };
	},

	async provinces({ page, run, out }) {
		await page.goto('/', { waitUntil: 'networkidle' });
		const section = pageSections(page).ranking;
		const buttons = section.locator('button[data-prov-code]');
		const lines = await (
			(await buttons.count()) ? section.locator('tbody tr') : section.locator('p')
		).evaluateAll((nodes) =>
			nodes.map((n) => (n as HTMLElement).innerText.replace(/\s+/g, ' ').trim())
		);
		const mismatches: string[] = [];
		const expected = scenarios[run.scenario].pinned?.ranking;
		if (expected && JSON.stringify(lines) !== JSON.stringify(expected)) {
			mismatches.push(`ranking ${JSON.stringify(lines)}, expected ${JSON.stringify(expected)}`);
		}

		const steps: { step: string; highlighted: (string | null)[]; tooltip: unknown; ok: boolean }[] =
			[];
		const expectShown = async (
			target: Page,
			step: string,
			code: string | null,
			pinned: 'true' | 'false' | null,
			screenshot?: string
		) => {
			await target.waitForTimeout(100);
			const highlighted = await target
				.locator('svg path[data-highlighted]')
				.evaluateAll((nodes) => nodes.map((n) => n.getAttribute('data-prov-code')));
			const box = target.getByRole('tooltip');
			const tooltip = (await box.count())
				? {
						text: (await box.innerText()).replace(/\s+/g, ' ').trim(),
						pinned: await box.getAttribute('data-pinned')
					}
				: null;
			const ok =
				JSON.stringify(highlighted) === JSON.stringify(code ? [code] : []) &&
				(tooltip?.pinned ?? null) === pinned &&
				(code === null || tooltip?.text.startsWith(provinceName(code)) === true);
			if (screenshot) await target.screenshot({ path: join(out, screenshot), fullPage: true });
			steps.push({ step, highlighted, tooltip, ok });
		};

		const first = (await buttons.count()) ? buttons.first() : null;
		const code = (first && (await first.getAttribute('data-prov-code'))) ?? '10';
		if (first) {
			await first.click();
			await expectShown(
				page,
				`click the name ${code} in the ranking`,
				code,
				'true',
				'ranking-pinned.png'
			);
			await first.click();
			await expectShown(page, `click the name ${code} again`, null, null);
		}

		const point = await pointInsideProvince(page, code);
		if (point) {
			await page.mouse.move(point.x, point.y);
			await expectShown(page, `hover ${code} on the map`, code, 'false');
			await page.mouse.down();
			await page.mouse.up();
			await expectShown(page, `click ${code} on the map`, code, 'true', 'map-pinned.png');
			await page.mouse.move(1, 1);
			await expectShown(page, 'move the mouse off the map', code, 'true');
			await page.mouse.move(point.x, point.y);
			await page.mouse.down();
			await page.mouse.up();
			await expectShown(page, `click ${code} again`, code, 'false');
			await page.mouse.move(1, 1);
			await expectShown(page, 'move the mouse off the map again', null, null);
		} else mismatches.push(`no clickable point inside ${code}`);

		if (first) {
			await page.goto('/', { waitUntil: 'networkidle' });
			if (!(await tabToProvince(page, code, 30))) {
				mismatches.push(`Tab never reached the name ${code}`);
			}
			await page.keyboard.press('Enter');
			await expectShown(page, `keyboard: Enter on ${code}`, code, 'true', 'keyboard-pinned.png');
			await page.keyboard.press('Space');
			await expectShown(page, `keyboard: Space on ${code}`, null, null);
			await page.keyboard.press('Enter');
			await page.keyboard.press('Escape');
			await expectShown(page, 'keyboard: Enter, then Escape', null, null);
		}

		// Playwright emulates touch in Chromium only on this machine (no WebKit, none in Firefox).
		const browser = page.context().browser()!;
		if (browser.browserType().name() === 'chromium') {
			const touch = await browser.newContext({
				baseURL: run.url,
				hasTouch: true,
				isMobile: true,
				viewport: { width: 393, height: 852 },
				locale: 'th-TH',
				timezoneId: 'Asia/Bangkok'
			});
			const phone = await touch.newPage();
			await phone.goto('/', { waitUntil: 'networkidle' });
			const tap = await pointInsideProvince(phone, code);
			if (tap) {
				await phone.touchscreen.tap(tap.x, tap.y);
				await expectShown(phone, `touch: tap ${code}`, code, 'false');
				await phone.touchscreen.tap(tap.x, tap.y);
				await expectShown(phone, `touch: tap ${code} again`, code, 'true', 'touch-pinned.png');
				await phone.touchscreen.tap(tap.x, tap.y);
				await expectShown(phone, `touch: tap ${code} a third time`, null, null);
			} else mismatches.push(`no tappable point inside ${code}`);
			await touch.close();
		}

		await page.goto('/', { waitUntil: 'networkidle' });
		const tree = await page.getByRole('main').ariaSnapshot();
		writeFileSync(join(out, 'provinces.aria.yml'), tree);
		const table = await page.getByRole('table', { name: 'ระดับความเสี่ยงวันนี้รายจังหวัด' }).ariaSnapshot();
		const rows = [...table.matchAll(/- row "([^"]+)"/g)].map((match) => match[1]);
		const labels = mapLevels.map((entry) => entry.label);
		for (const province of provinces) {
			const row = rows.find((r) => r.startsWith(`${province.prov_th} `));
			const level = row?.slice(province.prov_th.length + 1).split(' ')[0];
			if (!level || !labels.includes(level)) {
				mismatches.push(`${province.prov_th} has no level in the accessibility tree: ${row}`);
			}
		}
		if (/- (img|graphics)/.test(tree)) mismatches.push('the map is in the accessibility tree');
		for (const step of steps) if (!step.ok) mismatches.push(`step failed: ${step.step}`);
		return {
			ok: mismatches.length === 0,
			pinned: Boolean(expected),
			lines,
			steps: steps.map((s) => `${s.ok ? 'ok' : 'FAIL'} ${s.step}`),
			treeRows: rows.length,
			mismatches,
			detail: { steps, rows }
		};
	},

	async cards({ page, run, out }) {
		await page.goto('/');
		const text = async (locator: Locator) =>
			(await locator.count()) ? (await locator.innerText()).replace(/\s+/g, ' ').trim() : null;
		const shown = {
			stamp: await text(dataTimeStamp(page)),
			...(await todayCards(page)),
			badges: await page.locator('.badge').allInnerTexts()
		};
		const expected = scenarios[run.scenario].pinned?.cards;
		const mismatches = expected
			? (Object.keys(expected) as (keyof PinnedCards)[])
					.filter((key) => JSON.stringify(shown[key]) !== JSON.stringify(expected[key]))
					.map(
						(key) =>
							`${key}: ${JSON.stringify(shown[key])}, expected ${JSON.stringify(expected[key])}`
					)
			: [];
		const labels = new Set(mapLevels.map((entry) => entry.label));
		for (const badge of shown.badges) {
			if (!labels.has(badge)) mismatches.push(`badge ${JSON.stringify(badge)} names no level`);
		}
		await page.locator('main').screenshot({ path: join(out, 'cards.png') });
		writeFileSync(join(out, 'cards.aria.yml'), await page.locator('main').ariaSnapshot());
		return {
			ok: mismatches.length === 0,
			pinned: Boolean(expected),
			shown,
			mismatches
		};
	},

	async trend({ page, run, out }) {
		await page.goto('/');
		const section = page.getByRole('region', { name: /^แนวโน้ม/ });
		const heading = (await section.getByRole('heading').innerText()).replace(/\s+/g, ' ').trim();
		const markers = await section.locator('circle[data-source]').evaluateAll((nodes) =>
			nodes.map((n) => ({
				date: n.getAttribute('data-date'),
				value: n.getAttribute('data-value'),
				level: n.getAttribute('data-level'),
				source: n.getAttribute('data-source')
			}))
		);
		const points = markers.filter((m) => m.source === 'trend');
		const outlookPoints = markers.filter((m) => m.source === 'outlook');
		// SVG text has no innerText.
		const days = await section.locator('text.day').evaluateAll((nodes) =>
			nodes.map((n) => ({
				date: n.getAttribute('data-date')!,
				source: n.classList.contains('outlook') ? 'outlook' : 'trend',
				label: n.textContent!.trim(),
				value: n.nextElementSibling!.textContent!.trim()
			}))
		);
		const labels = days.map((day) => day.label);
		const trendDays = days.filter((day) => day.source === 'trend');
		const outlookDays = days.filter((day) => day.source === 'outlook');
		const shown = trendDays.map(({ date }) => {
			const point = points.find((p) => p.date === date);
			return `${date} ${point?.value ?? '-'}`;
		});
		const outlook = outlookDays.map(({ date }) => {
			const point = outlookPoints.find((p) => p.date === date);
			return `${date} ${point?.value ?? '-'}`;
		});
		const notes = await section.getByRole('paragraph').locator('span').allInnerTexts();
		const averages = (await todayCards(page)).averages;
		const todayOnCard = /ดัชนีความร้อนสูงสุดเฉลี่ย (\S+)/.exec(averages)?.[1];
		const table = (await section.locator('tbody tr').allInnerTexts()).map((t) =>
			t.replace(/\s+/g, ' ').trim()
		);
		const lines = await section.locator('path[data-source="trend"]').count();
		const dashedLines = await section.locator('path[data-source="outlook"]').count();
		const today = await section.locator('rect.today').getAttribute('data-date');
		const legend = (await section.getByRole('listitem').allInnerTexts()).map((t) => t.trim());
		const { trend: expected, outlook: expectedOutlook } = scenarios[run.scenario].pinned ?? {};
		const mismatches: string[] = [];
		if (expectedOutlook) {
			const pinned = expectedOutlook.slice(0, 1 + run.forecastDays);
			const got = JSON.stringify([outlookDays.map((day) => day.value), notes]);
			const want = JSON.stringify([
				pinned.map((day) => day.value),
				pinned.flatMap((day) => day.note ?? [])
			]);
			if (got !== want) mismatches.push(`outlook and notes ${got}, expected ${want}`);
		}
		if (expected && JSON.stringify(shown) !== JSON.stringify(expected)) {
			mismatches.push(`trend ${JSON.stringify(shown)}, expected ${JSON.stringify(expected)}`);
		}
		days.forEach(({ date, value }) => {
			const point = markers.find((p) => p.date === date);
			if (value !== (point?.value ?? '—')) {
				mismatches.push(`${date} labelled ${value}, marker ${point?.value ?? 'none'}`);
			}
		});
		if (outlookDays[0]?.value !== todayOnCard)
			mismatches.push(`today is ${outlookDays[0]?.value} on the chart, ${todayOnCard} on the card`);
		if (outlookDays.length !== 1 + run.forecastDays)
			mismatches.push(`${outlookDays.length} outlook days, expected ${1 + run.forecastDays}`);
		if (outlookDays[0]?.date !== today) mismatches.push(`today highlight on ${today}`);
		// The dashed line may join yesterday's marker but never an earlier day's.
		const columns = await section
			.locator('text.day')
			.evaluateAll((nodes) =>
				nodes.map((n) => ({ date: n.getAttribute('data-date')!, x: Number(n.getAttribute('x')) }))
			);
		const dashedStarts = await section
			.locator('path[data-source="outlook"]')
			.evaluateAll((nodes) => nodes.map((n) => (n as SVGPathElement).getPointAtLength(0).x));
		const dashedFrom = dashedStarts.map(
			(x) => columns.reduce((a, b) => (Math.abs(b.x - x) < Math.abs(a.x - x) ? b : a)).date
		);
		const yesterday = trendDays.at(-1)?.date;
		for (const date of dashedFrom) {
			if (yesterday && date < yesterday) mismatches.push(`dashed line starts on ${date}`);
		}
		if (trendDays.length !== 5) mismatches.push(`${trendDays.length} trend days, expected 5`);
		if (
			heading !==
			`แนวโน้ม 5 วันที่ผ่านมา และการคาดการณ์ ${outlookDays.length} วัน ดัชนีความร้อนสูงสุดเฉลี่ยทั้งประเทศ`
		) {
			mismatches.push(`heading ${heading}`);
		}
		await section.screenshot({ path: join(out, 'trend.png') });
		writeFileSync(join(out, 'trend.aria.yml'), await section.ariaSnapshot());
		return {
			ok: mismatches.length === 0,
			pinned: { trend: Boolean(expected), outlook: Boolean(expectedOutlook) },
			points: points.length,
			lines,
			outlookPoints: outlookPoints.length,
			dashedLines,
			dashedFrom,
			today,
			shown,
			outlook,
			notes,
			labels,
			legend,
			table,
			mismatches
		};
	},

	async charts({ page, run, out }) {
		await page.goto('/');
		await page.evaluate(() => document.fonts.ready);
		const { regions } = pageSections(page);
		const mismatches: string[] = [];
		const same = (what: string, got: string[], expected: string[]) => {
			if (JSON.stringify(got) !== JSON.stringify(expected))
				mismatches.push(`${what} ${JSON.stringify(got)}, expected ${JSON.stringify(expected)}`);
		};
		const bars = await barsOf(regions);
		const rows = (await regions.locator('tbody tr').allInnerTexts()).map((text) =>
			text.replace(/\s+/g, ' ').trim()
		);
		same(
			'the table reads',
			rows,
			bars.map(({ label, text, level }) =>
				level
					? `${label} ${text} °C ${mapLevelStyle[level as MapLevel].label}`
					: `${label} — ไม่มีข้อมูล`
			)
		);
		for (const { label, level, colour } of bars) {
			if (level && colour !== (await legendColour(page, level)))
				mismatches.push(`the bar of ${label} is not in the colour of ${level}`);
		}
		for (const text of await textOutsideItsColumn(regions))
			mismatches.push(`${text} is wider than its column`);

		const pinned = scenarios[run.scenario].pinned?.regions;
		if (pinned)
			same(
				'the Regions show',
				rows,
				pinned.map(({ name, value, level }) =>
					[name, value ? `${value} °C` : '—', mapLevelStyle[level].label].join(' ')
				)
			);

		await regions.screenshot({ path: join(out, 'regions.png') });
		writeFileSync(join(out, 'charts.aria.yml'), await regions.ariaSnapshot());
		return { ok: mismatches.length === 0, pinned: Boolean(pinned), regions: rows, mismatches };
	},

	async health({ page }) {
		const response = await page.request.get('/health');
		return { ok: true, status: response.status(), body: await response.json() };
	},

	async dialog({ page, out }) {
		await page.goto('/', { waitUntil: 'networkidle' });
		const more = everyProvinceButton(page);
		if (!(await more.count())) {
			const text = await pageSections(page).ranking.locator('p').innerText();
			return { ok: text === 'ไม่มีข้อมูล', button: false, text };
		}
		const dialog = everyProvinceDialog(page);
		const table = dialog.getByRole('table');
		const pinned = () =>
			page.locator('[role="tooltip"][data-pinned="true"]').innerText({ timeout: 2000 });
		const problems: string[] = [];
		const check = (ok: boolean, problem: string) => ok || problems.push(problem);

		await more.click();
		const lines = await table
			.locator('tbody tr')
			.evaluateAll((nodes) =>
				nodes.map((n) => (n as HTMLElement).innerText.replace(/\s+/g, ' ').trim())
			);
		const ranked = lines.filter((line) => !line.startsWith('— '));
		const missing = lines.slice(ranked.length);
		check(lines.length === provinces.length, `${lines.length} rows`);
		check(
			ranked.every((line, index) => line.startsWith(`${index + 1} `)),
			'the ranks are not 1, 2, 3 and so on'
		);
		const heat = ranked.map((line) => Number(line.split(' ')[2]));
		check(
			heat.every((value, index) => index === 0 || value <= heat[index - 1]),
			'a hotter Province comes after a cooler one'
		);
		const missingNames = new Set(missing.map((line) => line.split(' ')[1]));
		check(
			JSON.stringify(missing) ===
				JSON.stringify(
					provinces
						.filter((p) => missingNames.has(p.prov_th))
						.map((p) => `— ${p.prov_th} — ไม่มีข้อมูล`)
				),
			'the Provinces without data are not last, in Province order'
		);
		await page.screenshot({ path: join(out, 'dialog.png') });
		writeFileSync(join(out, 'dialog.aria.yml'), await dialog.ariaSnapshot());
		const violations = await axeViolations(page);
		check(violations.length === 0, 'axe found a WCAG 2.2 AA violation');

		const last = dialog.locator('button[data-prov-code]').last();
		const name = (await last.innerText()).trim();
		await last.focus();
		await page.screenshot({ path: join(out, 'dialog-end.png') });
		await page.keyboard.press('Enter');
		await dialog.waitFor({ state: 'detached' });
		check((await pinned()).startsWith(name), `Enter on ${name} did not pin it`);
		await page.screenshot({ path: join(out, 'dialog-pinned.png'), fullPage: true });

		await more.click();
		await page.keyboard.press('Escape');
		await dialog.waitFor({ state: 'detached' });
		check((await pinned()).startsWith(name), `Escape in the dialog unpinned ${name}`);
		check(
			await more.evaluate((node) => node === document.activeElement),
			'the focus is not back on the button'
		);

		await more.click();
		await page.mouse.click(5, 5);
		await dialog.waitFor({ state: 'detached' });
		check((await pinned()).startsWith(name), `a press on the backdrop unpinned ${name}`);
		return {
			ok: problems.length === 0,
			button: true,
			problems,
			ranked: ranked.length,
			missing: missing.length,
			violations,
			lines
		};
	},

	async explanations({ page, run, out }) {
		await page.goto('/', { waitUntil: 'networkidle' });
		const problems: string[] = [];
		const { width, height } = page.viewportSize()!;
		const screen = { left: 0, top: 0, right: width, bottom: height };
		const dialog = page.getByRole('dialog');
		const close = dialog.getByRole('button', { name: 'ปิด', exact: true });
		const pin = page.locator('[role="tooltip"][data-pinned="true"]');
		const ranked = pageSections(page).ranking.locator('button[data-prov-code]').first();
		const pinned = (await ranked.count()) > 0;
		if (pinned) {
			await ranked.click();
			await pin.waitFor();
		}

		// The button of the source follows the data-time line, which a page without a Data Time lacks.
		const hasSource = (await dataTimeStamp(page).count()) > 0;
		const expected = infoButtons.filter(
			({ explains }) => hasSource || explains !== expectedExplanations.source
		);
		const names = await page
			.getByRole('button', { name: /^คำอธิบาย: / })
			.evaluateAll((nodes) => nodes.map((n) => n.getAttribute('aria-label')!));
		const wanted = expected.map(({ about }) => `คำอธิบาย: ${about}`);
		if (JSON.stringify([...names].sort()) !== JSON.stringify([...wanted].sort()))
			problems.push(`the info buttons are ${JSON.stringify(names)}`);

		const ways = {
			'the close button': { open: 'mouse', close: () => close.click() },
			Escape: { open: 'Enter', close: () => page.keyboard.press('Escape') },
			'the backdrop': { open: 'mouse', close: () => page.mouse.click(5, 5) }
		};
		const seen = new Set<string>();
		const violations: unknown[] = [];
		for (const { about, explains } of expected) {
			const button = infoButton(page, about);
			const texts =
				explains === expectedExplanations.trend
					? expectedTrendTexts[run.forecastDays]
					: explains.texts;
			for (const [way, step] of Object.entries(ways)) {
				if (step.open === 'mouse') {
					await page.waitForTimeout(DOUBLE_CLICK_MS);
					await button.click();
				} else await button.press(step.open);
				await dialog.waitFor();
				const title = await dialog.getByRole('heading').innerText();
				if (title !== explains.title) problems.push(`"${about}" opens "${title}"`);
				const got = (await dialog.locator('p, li').allInnerTexts()).map((text) =>
					text.replace(/\s+/g, ' ').trim()
				);
				if (JSON.stringify(got) !== JSON.stringify(texts))
					problems.push(`"${about}" says ${JSON.stringify(got)}`);
				if (!inside((await boxOf(dialog))!, screen)) problems.push(`"${about}" leaves the screen`);
				if (!seen.has(title)) {
					seen.add(title);
					await page.screenshot({ path: join(out, `explanation-${seen.size}.png`) });
					violations.push(...(await axeViolations(page)));
				}
				if (step.open === 'mouse') await page.waitForTimeout(DOUBLE_CLICK_MS);
				await step.close();
				await dialog.waitFor({ state: 'detached', timeout: 2000 });
				if (!(await button.evaluate((node) => node === document.activeElement)))
					problems.push(`${way} does not give the focus back to "${about}"`);
				if (pinned && !(await pin.count())) problems.push(`${way} of "${about}" drops the pin`);
			}
		}
		if (violations.length) problems.push('axe found a WCAG 2.2 AA violation');
		return {
			ok: problems.length === 0,
			buttons: names,
			dialogs: [...seen],
			ways: Object.keys(ways),
			pinned,
			problems,
			violations
		};
	},

	async weight({ page }) {
		const { loaded, javaScript, page: all } = await loadWeighed(page);
		return {
			ok: javaScript <= JS_BUDGET && all <= PAGE_BUDGET,
			gzipBytes: { javaScript, page: all },
			budget: { javaScript: JS_BUDGET, page: PAGE_BUDGET },
			detail: { loaded }
		};
	},

	async a11y({ page, out, codes }) {
		await page.goto('/', { waitUntil: 'networkidle' });
		const [pin] = codes;
		if (pin) {
			if (!(await tabToProvince(page, pin, 30))) {
				return { ok: false, pinned: null, problem: `Tab never reached the name ${pin}` };
			}
			await page.keyboard.press('Enter');
			await page.locator('[role="tooltip"][data-pinned="true"]').waitFor();
		}
		const violations = await axeViolations(page);
		await page.screenshot({ path: join(out, 'a11y.png'), fullPage: true });
		writeFileSync(join(out, 'a11y.aria.yml'), await page.locator('body').ariaSnapshot());
		return { ok: violations.length === 0, pinned: pin ?? null, violations };
	}
};

async function drive(args: string[]) {
	const { values, positionals } = parseArgs({
		args,
		allowPositionals: true,
		options: {
			run: { type: 'string' },
			browser: { type: 'string', default: 'chromium' },
			viewport: { type: 'string', default: '1280x900' }
		}
	});
	const [name, ...codes] = positionals;
	const recipe = recipes[name];
	if (!recipe) fail(`unknown recipe ${name}; one of ${Object.keys(recipes).join(', ')}`);
	const run = readRun(values.run);
	if (!targetOf(run).isUp()) fail(`run ${run.id} has no live server; run doctor`);
	const engine = { chromium, firefox }[values.browser];
	if (!engine) fail('--browser is chromium or firefox (WebKit cannot start on this machine)');
	const [width, height] = values.viewport.split('x').map(Number);
	const out = join(paths(run.dir).evidence, `${name}-${values.browser}-${values.viewport}`);
	mkdirSync(out, { recursive: true });

	const browser = await engine.launch();
	try {
		const context = await browser.newContext({
			baseURL: run.url,
			viewport: { width, height },
			locale: 'th-TH',
			timezoneId: 'Asia/Bangkok'
		});
		const page = await context.newPage();
		const result = await recipe({ page, run, out, codes });
		const summary = { recipe: name, run: run.id, browser: values.browser, out, ...result };
		writeFileSync(join(out, 'result.json'), JSON.stringify(summary, null, '\t') + '\n');
		console.log(
			JSON.stringify(summary, (key, value) => (key === 'detail' ? undefined : value), '\t')
		);
		if (!result.ok) process.exitCode = 1;
	} finally {
		await browser.close();
	}
}

/** Writes rows to the live database from the web container for `ms`, then prints how many. */
const WRITER = `import Database from 'better-sqlite3';
const db = new Database('/data/heat-health.db');
db.pragma('busy_timeout = 5000');
db.exec('CREATE TABLE IF NOT EXISTS verify_write (n INTEGER PRIMARY KEY, at INTEGER NOT NULL)');
const insert = db.prepare('INSERT INTO verify_write (at) VALUES (?)');
const end = Date.now() + Number(process.argv[1]);
let rows = 0;
while (Date.now() < end) {
	insert.run(Date.now());
	rows += 1;
	await new Promise((done) => setTimeout(done, 5));
}
console.log(rows);`;

/** Prints whether a SQLite file or its write-ahead log holds a number as SQLite stores a REAL. */
const FIND_DOUBLE = `const { existsSync, readFileSync } = require('node:fs');
const [file, value] = process.argv.slice(1);
const bytes = Buffer.alloc(8);
bytes.writeDoubleBE(Number(value));
const files = [file, file + '-wal'].filter((path) => existsSync(path));
console.log(files.some((path) => readFileSync(path).includes(bytes)));`;

/**
 * The backup and restore of a compose run, through ops/backup.sh and ops/restore.sh in the order
 * docs/runbook.md gives. A writer in the web container inserts rows into a verify_write table for
 * 6 s, and the backup runs 1.5 s into it. The copy must pass integrity_check and hold some of the
 * rows but not all. Then restore must refuse while web runs, while a fetch runs (one whose fake TMD
 * never answers, as a timer job mid-attempt) and while the data volume holds a database, and
 * restore into an emptied volume, after which web serves the restored Fetch Runs. Before that, the
 * emptied volume gets a database as the version before the switch to TMD made it: backup must copy
 * it, and restore must refuse that copy and leave the volume empty. `restore.sh --check` must accept
 * the good copy while web runs and refuse the one from before the switch. The copy may hold nothing
 * from WeatherAPI, in its tables or in the bytes of its free pages, and a fetch in the restored
 * database brings the day after tomorrow back within the same slot.
 */
async function backup(args: string[]) {
	const { values } = parseArgs({ args, options: { run: { type: 'string' } } });
	const run = readRun(values.run);
	if (!run.compose) fail('backup needs a --target compose run');
	const target = targetOf(run);
	if (!target.isUp()) fail(`run ${run.id} has no running web; run doctor`);
	const out = join(paths(run.dir).evidence, 'backup');
	mkdirSync(out, { recursive: true });
	const script = (name: string, ...rest: string[]) => {
		const result = spawnSync(join(ROOT, 'ops', name), rest, {
			cwd: ROOT,
			encoding: 'utf8',
			env: composeEnv(run)
		});
		const text = `$ ops/${name} ${rest.join(' ')}\nexit ${result.status}\n${result.stdout}${result.stderr}`;
		writeFileSync(join(out, `${name}-${readdirSync(out).length + 1}.log`), text);
		return { exit: result.status, output: (result.stdout + result.stderr).trim() };
	};
	const count = (statement: string) => Number(firstCell(target.sql(statement)));
	const fetchRuns = count('SELECT count(*) FROM hourly_fetch_run');
	const weatherApiRows = () =>
		count(
			'SELECT (SELECT count(*) FROM weatherapi_point_day) + (SELECT count(*) FROM weatherapi_fetch_run)'
		);
	const liveWeatherApiRows = weatherApiRows();
	// A Heat Index, which no TMD table stores. 17 digits name the double exactly.
	const weatherApiValue = Number(
		firstCell(
			target.sql(
				"SELECT printf('%!.17g', max(daily_max_heat_index)) AS value FROM weatherapi_point_day"
			)
		)
	);
	/** Whether the bytes of `file`, or of its write-ahead log, hold that value as SQLite stores it. */
	const holdsWeatherApiValue = (service: string, file: string) => {
		const search = ['node', '-e', FIND_DOUBLE, file, String(weatherApiValue)];
		const args = service === 'web' ? ['exec', '-T'] : ['run', '--rm', '--no-deps', '-T'];
		return composeOrFail(run, [...args, service, ...search]).trim() === 'true';
	};
	const liveHoldsValue = holdsWeatherApiValue('web', '/data/heat-health.db');

	const writer = collect(
		spawn(
			'docker',
			['compose', 'exec', '-T', 'web', 'node', '--input-type=module', '-e', WRITER, '6000'],
			{ cwd: ROOT, env: composeEnv(run) }
		)
	);
	await new Promise((done) => setTimeout(done, 1500));
	const made = script('backup.sh');
	const written = await writer;
	const rowsWritten = Number(written.stdout.trim());
	const name = /^backup: (\S+)$/m.exec(made.output)?.[1];
	if (!name) fail(`ops/backup.sh named no file:\n${made.output}\nwriter: ${written.stderr}`);

	const inCopy = (statement: string) =>
		composeOrFail(run, [
			'run',
			'--rm',
			'--no-deps',
			'-T',
			'backup',
			'sqlite3',
			'-readonly',
			`/backups/${name}`,
			statement
		]).trim();
	const copy = {
		integrity: inCopy('PRAGMA integrity_check'),
		journalMode: inCopy('PRAGMA journal_mode'),
		fetchRuns: Number(inCopy('SELECT count(*) FROM hourly_fetch_run')),
		rowsWritten: Number(inCopy('SELECT count(*) FROM verify_write')),
		weatherApiRows: Number(
			inCopy(
				'SELECT (SELECT count(*) FROM weatherapi_point_day) + (SELECT count(*) FROM weatherapi_fetch_run)'
			)
		),
		holdsWeatherApiValue: holdsWeatherApiValue('backup', `/backups/${name}`)
	};

	// A minute into the hour after the latest slot, which has no attempt yet, so the fetch starts one.
	const latestSlot = count('SELECT max(scheduled_slot) FROM hourly_fetch_run');
	const hangAt = new Date(latestSlot + 61 * 60_000);

	const checked = script('restore.sh', '--check', name);
	const whileRunning = script('restore.sh', name);
	composeOrFail(run, ['stop', 'web']);
	composeOrFail(run, ['rm', '-f', 'web']);

	const hang = await fakesForContainers(() => ({ kind: 'hang' }), hangAt);
	const hanging = collect(composeFetch(run, hang, hangAt));
	// `ps -a`, as ops/restore.sh: `ps fetch` misses the one-off container once web is stopped.
	const fetchIds = () =>
		compose(run, ['ps', '-a', '--format', '{{.Service}} {{.ID}} {{.State}}'])
			.stdout.split('\n')
			.filter((line) => /^fetch \S+ running$/.test(line))
			.map((line) => line.split(' ')[1]);
	const waitUntil = Date.now() + 60_000;
	while (hang.tmd.requests.length === 0 && Date.now() < waitUntil) {
		await new Promise((done) => setTimeout(done, 250));
	}
	const fetchRunning = fetchIds().length > 0 && hang.tmd.requests.length > 0;
	const whileFetching = script('restore.sh', name);
	for (const id of fetchIds()) spawnSync('docker', ['rm', '-f', id], { encoding: 'utf8' });
	await hanging;
	await hang.close();

	const overData = script('restore.sh', name);
	const volume = `${run.compose.project}_data`;
	const removed = spawnSync('docker', ['volume', 'rm', volume], { encoding: 'utf8' });
	if (removed.status !== 0) fail(`docker volume rm ${volume} failed: ${removed.stderr}`);
	// The migrations of the version before the switch, from the image itself.
	const inBackup = (shell: string) =>
		composeOrFail(run, ['run', '--rm', '--no-deps', '-T', 'backup', 'sh', '-euc', shell]);
	inBackup(
		'cat drizzle/0000_init.sql drizzle/0001_fetch_run_fetched_points.sql | sqlite3 "$DATABASE_PATH"'
	);
	const madeBeforeSwitch = script('backup.sh');
	const beforeSwitch = /^backup: (\S+)$/m.exec(madeBeforeSwitch.output)?.[1];
	if (!beforeSwitch) fail(`ops/backup.sh named no file:\n${madeBeforeSwitch.output}`);
	inBackup('rm "$DATABASE_PATH"');
	const checkedBeforeSwitch = script('restore.sh', '--check', beforeSwitch);
	const fromBeforeSwitch = script('restore.sh', beforeSwitch);
	const leftEmpty = inBackup('ls -A /data') === '';

	const restored = script('restore.sh', name);
	composeOrFail(run, ['up', '-d', '--wait', 'web']);
	const health = await fetch(`${run.url}/health`);
	const after = {
		health: { status: health.status, body: await health.json() },
		fetchRuns: count('SELECT count(*) FROM hourly_fetch_run'),
		rowsWritten: count('SELECT count(*) FROM verify_write'),
		journalMode: String(firstCell(target.sql('PRAGMA journal_mode'))),
		weatherApiRows: weatherApiRows()
	};
	const { fetch: answers } = scenarios[run.scenario];
	await target.fetch({ fetch: answers! }, new Date(latestSlot + 60_000));
	const refetchedPoints = count('SELECT count(*) FROM weatherapi_point_day');

	const checks = {
		'backup.sh exits 0': made.exit === 0,
		'the writer ran through the backup': written.status === 0 && rowsWritten > 0,
		'the copy passes integrity_check': copy.integrity === 'ok',
		'the copy is one file in rollback-journal mode': copy.journalMode === 'delete',
		'the copy holds every Fetch Run': copy.fetchRuns === fetchRuns,
		'the copy holds some written rows but not all':
			copy.rowsWritten > 0 && copy.rowsWritten < rowsWritten,
		'the live database holds values from WeatherAPI': liveWeatherApiRows > 0 && liveHoldsValue,
		'the copy holds no row from WeatherAPI': copy.weatherApiRows === 0,
		"the copy's bytes hold no value from WeatherAPI": !copy.holdsWeatherApiValue,
		'restore --check accepts the copy while web runs':
			checked.exit === 0 && checked.output.includes(`check ok: ${name}`),
		'restore refuses while web runs, with exit 3': whileRunning.exit === 3,
		'a fetch was running and asking the fake': fetchRunning,
		'restore refuses while a fetch runs, with exit 3':
			whileFetching.exit === 3 && whileFetching.output.includes('a fetch is running'),
		'restore refuses over a database, with exit 3': overData.exit === 3,
		'backup.sh copies a database from before the switch':
			madeBeforeSwitch.exit === 0 && madeBeforeSwitch.output.includes('from before the switch'),
		'restore --check refuses that copy, with exit 3':
			checkedBeforeSwitch.exit === 3 &&
			checkedBeforeSwitch.output.includes('from before the switch'),
		'restore refuses that copy, with exit 3':
			fromBeforeSwitch.exit === 3 && fromBeforeSwitch.output.includes('from before the switch'),
		'the refused restore leaves the volume empty': leftEmpty,
		'restore into an empty volume exits 0': restored.exit === 0,
		'restore counts every Fetch Run': restored.output.includes(
			`restored: ${fetchRuns} fetch runs, `
		),
		'web serves the restored Fetch Runs': after.fetchRuns === fetchRuns,
		'web reads the copy as it was': after.rowsWritten === copy.rowsWritten,
		'web turns WAL back on': after.journalMode === 'wal',
		'the restored database holds no row from WeatherAPI': after.weatherApiRows === 0,
		'a fetch in the same slot brings the day after tomorrow back': refetchedPoints === 77
	};
	const ok = Object.values(checks).every(Boolean);
	const summary = {
		recipe: 'backup',
		run: run.id,
		ok,
		checks,
		backup: { name, output: made.output, beforeSwitch: madeBeforeSwitch.output },
		rowsWritten,
		copy,
		restore: {
			checked,
			whileRunning,
			whileFetching,
			overData,
			checkedBeforeSwitch,
			fromBeforeSwitch,
			restored
		},
		after,
		refetchedPoints,
		out
	};
	writeFileSync(join(out, 'result.json'), JSON.stringify(summary, null, '\t') + '\n');
	console.log(JSON.stringify(summary, null, '\t'));
	if (!ok) process.exitCode = 1;
}

/**
 * Runs the real `dashboard-image` job against the run's render page, as systemd does after a fetch,
 * writing into the folder or volume that run's server reads. On a node run `--url` points it at
 * another page, to see a render that fails.
 */
async function image(args: string[]) {
	const { values } = parseArgs({
		args,
		options: { run: { type: 'string' }, url: { type: 'string' } }
	});
	const run = readRun(values.run);
	if (values.url !== undefined && run.compose) fail('--url drives a node run only');
	const result = await targetOf(run).makeImage(values.url);
	writeFileSync(
		join(paths(run.dir).evidence, 'dashboard-image.log'),
		result.stdout + result.stderr
	);
	console.log(JSON.stringify(result, null, '\t'));
	if (result.status !== 0) process.exitCode = 1;
}

async function stop(args: string[]) {
	const { values } = parseArgs({ args, options: { run: { type: 'string' } } });
	const run = readRun(values.run);
	await targetOf(run).stop();
	writeRun(run);
	console.log(`stopped ${run.id}; evidence kept in ${paths(run.dir).evidence}`);
}

function list() {
	if (!existsSync(RUNS)) return;
	for (const id of readdirSync(RUNS)) {
		if (!existsSync(paths(join(RUNS, id)).run)) continue;
		const run = readRun(id);
		const state = targetOf(run).isUp() ? `live ${run.url}` : 'stopped';
		console.log(`${id}\t${state}\t${run.scenario}`);
	}
}

const [command, ...rest] = process.argv.slice(2);
const commands: Record<string, (args: string[]) => unknown> = {
	launch,
	fetch: fetchAgain,
	image,
	doctor,
	backup,
	drive,
	stop,
	list
};
if (!command || !commands[command]) {
	console.log(usage());
	process.exit(command ? 1 : 0);
}
await commands[command](rest);
