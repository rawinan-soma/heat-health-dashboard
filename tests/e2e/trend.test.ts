import { expect, test, type Page } from '@playwright/test';
import { EXPIRED_URL, FETCHED_URL, GAP_URL, NEXT_MORNING_URL, TREND_URL } from './database.ts';
import { expectedNational, expectedTrend, PARTIAL_TREND_DAY, WEATHERAPI_NOTE } from './scenario.ts';

const trend = (page: Page) =>
	page.getByRole('region', { name: /^แนวโน้ม 5 วันที่ผ่านมา และการคาดการณ์ 3 วัน/ });

type Source = 'trend' | 'outlook';

/** The servers' day in Asia/Bangkok: the first day of the Outlook. */
const FETCHED_TODAY = expectedNational.outlook[0].date;

/** The Outlook where every Point reads the recorded hours, over the same days. */
const sampleOutlook = expectedNational.outlook.map((day, i) => ({
	...day,
	value: ['38.2', '37.2', '36.4'][i]
}));

/** What the page notes under the legend about the days of the Outlook. */
const notes = (page: Page) => trend(page).getByRole('paragraph').locator('span');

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

test.describe('with values for four of the five days', () => {
	test.use({ baseURL: TREND_URL });

	test('draws one point per day with values, at its value, and none for the missing day', async ({
		page
	}) => {
		await page.goto('/');
		const shown = await markers(page);
		const withValue = expectedTrend.filter((day) => day.heatIndex !== null);
		expect(shown.map(({ date, value, level }) => ({ date, value, level }))).toEqual(
			withValue.map((day) => ({ date: day.date, value: day.heatIndex, level: day.level }))
		);
		const xs = shown.map((point) => point.x);
		expect(xs).toEqual([...xs].sort((a, b) => a - b));
	});

	test('keeps the point of a day that 10 Provinces lack', async ({ page }) => {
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

	test('follows the trend with the Outlook of today and the forecast days, with the source of the last', async ({
		page
	}) => {
		await page.goto('/');
		expect(await shownOutlook(page)).toEqual(sampleOutlook);
		await expect(notes(page)).toHaveText([WEATHERAPI_NOTE]);
		const shown = await markers(page, 'outlook');
		expect(shown.map(({ date, value }) => ({ date, value }))).toEqual(
			sampleOutlook.map(({ date, value }) => ({ date, value }))
		);
		const lastTrendX = (await markers(page)).at(-1)!.x;
		expect(shown.every((point) => point.x > lastTrendX)).toBe(true);
		await expect(trend(page).locator('text.day')).toHaveText([
			...expectedTrend.map((d) => d.label),
			...sampleOutlook.map((d) => d.label)
		]);
	});

	test('draws the Outlook as one dashed line from the last trend point, with hollow markers', async ({
		page
	}) => {
		await page.goto('/');
		const dashed = trend(page).locator('path[data-source="outlook"]');
		expect(await dashed.evaluate((node) => getComputedStyle(node).strokeDasharray)).not.toBe(
			'none'
		);
		await expectDashedLineFrom(page, expectedTrend.at(-1)!.date);
		for (const fill of await trend(page)
			.locator('circle[data-source="outlook"]')
			.evaluateAll((nodes) => nodes.map((node) => getComputedStyle(node).fill))) {
			expect(fill).toBe('rgb(255, 255, 255)');
		}
	});

	test('highlights today and explains both lines in a legend', async ({ page }) => {
		await page.goto('/');
		await expect(trend(page).locator('rect.today')).toHaveAttribute('data-date', FETCHED_TODAY);
		await expect(trend(page).locator('text.today-label')).toHaveText('วันนี้');
		await expect(trend(page).getByRole('listitem')).toHaveText(['ข้อมูลย้อนหลัง', 'ค่าคาดการณ์']);
	});

	test('gives the same values as a table for screen readers', async ({ page }) => {
		await page.goto('/');
		const table = trend(page).getByRole('table', {
			name: 'ดัชนีความร้อนสูงสุดเฉลี่ยทั้งประเทศ 5 วันที่ผ่านมา',
			exact: true
		});
		const rows = table.locator('tbody tr');
		await expect(rows).toHaveText(
			expectedTrend.map(({ label, heatIndex, level }) =>
				heatIndex
					? `${label}${heatIndex} °C${level === 'danger' ? 'อันตราย' : 'เตือนภัย'}`
					: `${label}ไม่มีข้อมูล—`
			)
		);
	});
});

/** Where the dashed line of the Outlook starts, in the chart's own units. */
const dashedLineStart = (page: Page) =>
	trend(page)
		.locator('path[data-source="outlook"]')
		.evaluate((node) => {
			const { x, y } = (node as SVGPathElement).getPointAtLength(0);
			return { x, y };
		});

/** Expects the dashed line to start at the marker of `date`. */
async function expectDashedLineFrom(page: Page, date: string) {
	await expect(trend(page).locator('path[data-source="outlook"]')).toHaveCount(1);
	const start = await dashedLineStart(page);
	const point = trend(page).locator(`circle[data-date="${date}"]`);
	expect(start.x).toBeCloseTo(Number(await point.getAttribute('cx')), 3);
	expect(start.y).toBeCloseTo(Number(await point.getAttribute('cy')), 3);
}

/** Expects the days of the Outlook, with a marker on each that has a value. */
async function expectOutlook(page: Page, days: { date: string; label: string; value: string }[]) {
	expect(await shownOutlook(page)).toEqual(days);
	const outlook = await markers(page, 'outlook');
	expect(outlook.map(({ date, value }) => ({ date, value }))).toEqual(
		days.filter(({ value }) => value !== '—').map(({ date, value }) => ({ date, value }))
	);
}

test.describe('on the first day, after one fetch', () => {
	test.use({ baseURL: FETCHED_URL });

	test('leaves the past days empty and draws the three days of the Outlook', async ({ page }) => {
		await page.goto('/');
		expect(await markers(page)).toEqual([]);
		await expect(trend(page).locator('path[data-source="trend"]')).toHaveCount(0);
		await expect(trend(page).locator('text.value.trend')).toHaveText(Array(5).fill('—'));
		await expectOutlook(page, expectedNational.outlook);
		await expectDashedLineFrom(page, FETCHED_TODAY);
	});
});

test.describe('the next morning', () => {
	test.use({ baseURL: NEXT_MORNING_URL });

	test('draws the first day as the one past point, joined to the Outlook', async ({ page }) => {
		await page.goto('/');
		expect((await markers(page)).map(({ date, value }) => ({ date, value }))).toEqual([
			{ date: FETCHED_TODAY, value: expectedNational.outlook[0].value }
		]);
		// WeatherAPI gave only the day that is tomorrow now, which comes from TMD.
		await expectOutlook(page, [
			{ date: '2026-12-14', label: '14 ธ.ค.', value: '37.3' },
			{ date: '2026-12-15', label: '15 ธ.ค.', value: '37.3' },
			{ date: '2026-12-16', label: '16 ธ.ค.', value: '—' }
		]);
		await expect(notes(page), 'also without a value').toHaveText(['16 ธ.ค.: ที่มา WeatherAPI.com']);
		await expectDashedLineFrom(page, FETCHED_TODAY);
	});
});

test.describe('with no values for yesterday', () => {
	test.use({ baseURL: GAP_URL });

	test('starts the dashed line at today, leaving the earlier day unjoined', async ({ page }) => {
		await page.goto('/');
		expect((await markers(page)).map((point) => point.date)).toEqual(['2026-12-11']);
		await expectOutlook(page, sampleOutlook);
		await expectDashedLineFrom(page, FETCHED_TODAY);
	});
});

/**
 * The page with no Outlook: eight labelled days, the last three a dash, no Outlook marker or line,
 * and trend markers on `pastDays` only.
 */
async function expectNoOutlook(page: Page, pastDays: string[]) {
	await page.goto('/');
	await expect(trend(page).locator('text.day')).toHaveCount(8);
	await expect(trend(page).locator('text.value.outlook')).toHaveText(['—', '—', '—']);
	await expect(trend(page).locator('circle[data-source="outlook"]')).toHaveCount(0);
	await expect(trend(page).locator('path[data-source="outlook"]')).toHaveCount(0);
	expect((await markers(page)).map((point) => point.date)).toEqual(pastDays);
}

test('draws no point on an empty database, and still names all eight days', async ({ page }) => {
	await expectNoOutlook(page, []);
	await expect(trend(page).locator('text.value')).toHaveText(Array(8).fill('—'));
});

test.describe('once every Point has expired', () => {
	test.use({ baseURL: EXPIRED_URL });

	test('keeps the past days and leaves the three Outlook days without data', async ({ page }) => {
		await expectNoOutlook(page, ['2026-12-12']);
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
