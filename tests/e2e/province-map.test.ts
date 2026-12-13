import { expect, test, type Page } from '@playwright/test';
import { FETCHED_URL } from './database.ts';
import { expectedProvinces } from './scenario.ts';

test.use({ baseURL: FETCHED_URL });

/** A point inside the Province's shape, in page coordinates: the centre of its box may miss it. */
async function pointInside(page: Page, provCode: string) {
	const province = page.locator(`path[data-prov-code="${provCode}"]`);
	await province.scrollIntoViewIfNeeded();
	const point = await province.evaluate((node) => {
		const path = node as SVGPathElement;
		const svg = path.ownerSVGElement!;
		const box = path.getBBox();
		const matrix = path.getScreenCTM()!;
		const hits: { x: number; y: number }[] = [];
		for (let y = 0.5; y < 20; y++) {
			for (let x = 0.5; x < 20; x++) {
				const local = svg.createSVGPoint();
				local.x = box.x + (box.width * x) / 20;
				local.y = box.y + (box.height * y) / 20;
				const screen = local.matrixTransform(matrix);
				// Some browsers round mouse coordinates to whole pixels.
				const hit = { x: Math.round(screen.x), y: Math.round(screen.y) };
				if (document.elementFromPoint(hit.x, hit.y) === path) hits.push(hit);
			}
		}
		return hits[Math.floor(hits.length / 2)] ?? null;
	});
	expect(point, `a point inside province ${provCode}`).not.toBeNull();
	return point!;
}

test('colours each Province by its Risk Level, with the legend colour of that level', async ({
	page
}) => {
	await page.goto('/');
	await expect(page.locator('svg path[data-prov-code]')).toHaveCount(77);
	await expect(page.getByRole('alert')).toHaveCount(0);

	for (const [provCode, expected] of Object.entries(expectedProvinces)) {
		const path = page.locator(`path[data-prov-code="${provCode}"]`);
		await expect(path, expected.name).toHaveAttribute('data-level', expected.level);
		const swatch = page.locator(`.legend li[data-level="${expected.level}"] .swatch`);
		const legendColour = await swatch.evaluate((node) => getComputedStyle(node).backgroundColor);
		await expect(path, expected.name).toHaveCSS('fill', legendColour);
	}
});

test('names the six legend entries, with the ranges of the four levels', async ({ page }) => {
	await page.goto('/');
	await expect(page.getByRole('list', { name: 'ระดับความเสี่ยง' }).getByRole('listitem')).toHaveText([
		'อันตรายมาก ≥ 52.0 °C',
		'อันตราย 42.0–51.9 °C',
		'เตือนภัย 33.0–41.9 °C',
		'เฝ้าระวัง 27.0–32.9 °C',
		'ปกติ < 27.0 °C',
		'ไม่มีข้อมูล'
	]);
});

test('shows a Province’s name, Heat Index, level and highest temperature in the tooltip', async ({
	page
}) => {
	await page.goto('/');
	for (const [provCode, expected] of Object.entries(expectedProvinces)) {
		const { x, y } = await pointInside(page, provCode);
		await page.mouse.click(x, y);
		const tooltip = page.getByRole('tooltip');
		if (expected.heatIndex) {
			await expect(tooltip, expected.name).toHaveText(
				`${expected.name} ดัชนีความร้อน ${expected.heatIndex} °C ระดับ ${expected.label} อุณหภูมิสูงสุด ${expected.maxTemp} °C`,
				{ useInnerText: true }
			);
		} else {
			await expect(tooltip, expected.name).toHaveText(`${expected.name} ไม่มีข้อมูล`, {
				useInnerText: true
			});
		}
	}
});

test('/health answers 200 after the fetch', async ({ request }) => {
	const response = await request.get('/health');
	expect(response.status()).toBe(200);
	expect(await response.json()).toMatchObject({ status: 'ok' });
});
