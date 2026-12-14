import { expect, test, type Page } from '@playwright/test';
import { dateBkk } from '../../src/lib/server/bangkok-time.ts';
import { thaiShortDate } from '../../src/lib/thai-date.ts';
import {
	EXPIRED_URL,
	FETCHED_NOW,
	FETCHED_URL,
	NEXT_MORNING_NOW,
	NEXT_MORNING_URL,
	TREND_URL
} from './database.ts';
import { expectedTrend, PARTIAL_TREND_DAY } from './scenario.ts';

const trend = (page: Page) =>
	page.getByRole('region', { name: /^แนวโน้ม 5 วันที่ผ่านมา และการคาดการณ์ 3 วัน/ });

type Source = 'trend' | 'outlook';

/** The servers' day in Asia/Bangkok: the first day of the Outlook. */
const FETCHED_TODAY = dateBkk(FETCHED_NOW);

/** Each marker of `source` with its date and value as the DOM states them, left to right. */
const markers = (page: Page, source: Source = 'trend') =>
	trend(page)
		.locator(`circle[data-source="${source}"]`)
		.evaluateAll((nodes) =>
			nodes.map((node) => ({
				date: node.getAttribute('data-date'),
				value: node.getAttribute('data-value'),
				level: node.getAttribute('data-level'),
				x: Number(node.getAttribute('cx'))
			}))
		);

test.describe('with history for four of the five days', () => {
	test.use({ baseURL: TREND_URL });

	test('draws one point per day with history, at its value, and none for the missing day', async ({
		page
	}) => {
		await page.goto('/');
		const shown = await markers(page);
		const withHistory = expectedTrend.filter((day) => day.heatIndex !== null);
		expect(shown.map(({ date, value, level }) => ({ date, value, level }))).toEqual(
			withHistory.map((day) => ({ date: day.date, value: day.heatIndex, level: day.level }))
		);
		const xs = shown.map((point) => point.x);
		expect(xs).toEqual([...xs].sort((a, b) => a - b));
	});

	test('keeps the point of a day that 10 Provinces lack history for', async ({ page }) => {
		await page.goto('/');
		const partial = expectedTrend.find((day) => day.date === PARTIAL_TREND_DAY)!;
		await expect(trend(page).locator(`circle[data-date="${PARTIAL_TREND_DAY}"]`)).toHaveAttribute(
			'data-value',
			partial.heatIndex!
		);
	});

	test('breaks the line at the missing day', async ({ page }) => {
		await page.goto('/');
		await expect(trend(page).locator('path[data-source="trend"]')).toHaveCount(2);
	});

	test('labels the five trend days in Thai, with the value or a dash under each', async ({
		page
	}) => {
		await page.goto('/');
		await expect(trend(page).locator('text.day.trend')).toHaveText(
			expectedTrend.map((d) => d.label)
		);
		await expect(trend(page).locator('text.value.trend')).toHaveText(
			expectedTrend.map((d) => d.heatIndex ?? '—')
		);
	});

	test('follows the trend with the Outlook of today and the forecast days, as the cards give them', async ({
		page
	}) => {
		await page.goto('/');
		const outlook = await shownOutlook(page);
		expect(outlook).toEqual(await cardOutlook(page));
		expect(outlook.every((day) => day.value !== '—')).toBe(true);
		const shown = await markers(page, 'outlook');
		expect(shown.map(({ date, value }) => ({ date, value }))).toEqual(
			outlook.map(({ date, value }) => ({ date, value }))
		);
		const lastTrendX = (await markers(page)).at(-1)!.x;
		expect(shown.every((point) => point.x > lastTrendX)).toBe(true);
		await expect(trend(page).locator('text.day')).toHaveText([
			...expectedTrend.map((d) => d.label),
			...outlook.map((d) => d.label)
		]);
	});

	test('draws the Outlook as one dashed line from the last trend point, with hollow markers', async ({
		page
	}) => {
		await page.goto('/');
		const dashed = trend(page).locator('path[data-source="outlook"]');
		await expect(dashed).toHaveCount(1);
		expect(await dashed.evaluate((node) => getComputedStyle(node).strokeDasharray)).not.toBe(
			'none'
		);
		const last = expectedTrend.at(-1)!;
		const lastPoint = trend(page).locator(`circle[data-date="${last.date}"]`);
		const start = await dashed.evaluate((node) => {
			const { x, y } = (node as SVGPathElement).getPointAtLength(0);
			return { x, y };
		});
		expect(start.x).toBeCloseTo(Number(await lastPoint.getAttribute('cx')), 3);
		expect(start.y).toBeCloseTo(Number(await lastPoint.getAttribute('cy')), 3);
		for (const fill of await trend(page)
			.locator('circle[data-source="outlook"]')
			.evaluateAll((nodes) => nodes.map((node) => getComputedStyle(node).fill))) {
			expect(fill).toBe('rgb(255, 255, 255)');
		}
	});

	test('highlights today and explains both lines in a legend', async ({ page }) => {
		await page.goto('/');
		const [today] = await cardOutlook(page);
		await expect(trend(page).locator('rect.today')).toHaveAttribute('data-date', today.date);
		await expect(trend(page).locator('text.today-label')).toHaveText('วันนี้');
		await expect(trend(page).getByRole('listitem')).toHaveText(['ข้อมูลย้อนหลัง', 'ค่าคาดการณ์']);
	});

	test('gives the same values as a table for screen readers', async ({ page }) => {
		await page.goto('/');
		const rows = trend(page).getByRole('table').locator('tbody tr');
		await expect(rows).toHaveText(
			expectedTrend.map(({ label, heatIndex, level }) =>
				heatIndex
					? `${label}${heatIndex} °C${level === 'danger' ? 'อันตราย' : 'เตือนภัย'}`
					: `${label}ไม่มีข้อมูล—`
			)
		);
	});
});

test.describe('after one fetch', () => {
	test.use({ baseURL: FETCHED_URL });

	test('draws only yesterday, the one day with history', async ({ page }) => {
		await page.goto('/');
		expect((await markers(page)).map((point) => point.date)).toEqual(['2026-12-12']);
		await expect(trend(page).locator('path[data-source="trend"]')).toHaveCount(0);
	});

	test('follows that one day with the three days of the Outlook', async ({ page }) => {
		await page.goto('/');
		const outlook = await cardOutlook(page);
		expect((await markers(page, 'outlook')).map(({ date, value }) => ({ date, value }))).toEqual(
			outlook.map(({ date, value }) => ({ date, value }))
		);
		await expect(trend(page).locator('path[data-source="outlook"]')).toHaveCount(1);
	});
});

test.describe('the next morning, with no history for yesterday', () => {
	test.use({ baseURL: NEXT_MORNING_URL });

	test('starts the dashed line at today, leaving the past days without history unjoined', async ({
		page
	}) => {
		await page.goto('/');
		const today = dateBkk(NEXT_MORNING_NOW);
		const trendPoints = await markers(page);
		expect(trendPoints.map((point) => point.date)).toEqual(['2026-12-12']);
		const cards = (await cardOutlook(page, today)).filter((day) => day.value !== '—');
		const outlook = await markers(page, 'outlook');
		expect(outlook.map(({ date, value }) => ({ date, value }))).toEqual(
			cards.map(({ date, value }) => ({ date, value }))
		);
		expect(outlook[0].date).toBe(today);

		const dashed = trend(page).locator('path[data-source="outlook"]');
		await expect(dashed).toHaveCount(1);
		const start = await dashed.evaluate((node) => {
			const { x, y } = (node as SVGPathElement).getPointAtLength(0);
			return { x, y };
		});
		const todayPoint = trend(page).locator(`circle[data-date="${today}"]`);
		expect(start.x).toBeCloseTo(Number(await todayPoint.getAttribute('cx')), 3);
		expect(start.y).toBeCloseTo(Number(await todayPoint.getAttribute('cy')), 3);
		expect(start.x).toBeGreaterThan(trendPoints[0].x);
	});
});

/**
 * The page with no Outlook: eight labelled days, the last three a dash, no Outlook marker or line,
 * and trend markers on `historyDays` only.
 */
async function expectNoOutlook(page: Page, historyDays: string[]) {
	await page.goto('/');
	await expect(trend(page).locator('text.day')).toHaveCount(8);
	await expect(trend(page).locator('text.value.outlook')).toHaveText(['—', '—', '—']);
	await expect(trend(page).locator('circle[data-source="outlook"]')).toHaveCount(0);
	await expect(trend(page).locator('path[data-source="outlook"]')).toHaveCount(0);
	expect((await markers(page)).map((point) => point.date)).toEqual(historyDays);
}

test('draws no point on an empty database, and still names all eight days', async ({ page }) => {
	await expectNoOutlook(page, []);
	await expect(trend(page).locator('text.value')).toHaveText(Array(8).fill('—'));
});

test.describe('once the only Forecast Set has expired', () => {
	test.use({ baseURL: EXPIRED_URL });

	test('keeps the trend from history and leaves the three Outlook days without data', async ({
		page
	}) => {
		await expectNoOutlook(page, ['2026-12-11']);
	});
});

/** The Outlook days under the chart: date, Thai label and value or dash. */
function shownOutlook(page: Page) {
	return trend(page)
		.locator('text.day.outlook')
		.evaluateAll((nodes) =>
			nodes.map((node) => ({
				date: node.getAttribute('data-date')!,
				label: node.textContent!.trim(),
				value: node.nextElementSibling!.textContent!.trim()
			}))
		);
}

/** Today's National Heat Index card and the forecast cards, as the Outlook must show them. */
async function cardOutlook(page: Page, today = FETCHED_TODAY) {
	const todayValue = await page.locator('[data-card="heat-index"] .value').innerText();
	const forecast = await page.locator('.forecast li').evaluateAll((nodes) =>
		nodes.map((node) => ({
			date: node.getAttribute('data-date')!,
			value: node.querySelector('.value')!.textContent!.trim()
		}))
	);
	return [{ date: today, value: todayValue }, ...forecast].map(({ date, value }) => ({
		date,
		label: thaiShortDate(date),
		value: value.replace(' °C', '')
	}));
}
