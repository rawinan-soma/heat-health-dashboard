import type { Locator, Page } from '@playwright/test';

import { PHONE_MAX_WIDTH, WIDE_MIN_WIDTH } from '../../src/lib/breakpoints.ts';
import { regions, type Region } from '../../src/lib/reference/regions.ts';

export { PHONE_MAX_WIDTH, WIDE_MIN_WIDTH };

/** The division's logo, left of the title. */
export const divisionLogo = (page: Page) =>
	page.getByRole('banner').getByRole('img', { name: 'กองโรคจากการประกอบอาชีพและสิ่งแวดล้อม' });

/** The line in the header with today's date and the Data Time. */
export const dataTimeStamp = (page: Page) => page.getByRole('banner').locator('.stamp');

/** The page's parts in the phone's reading order (#92), which is also their source order. */
export const pageSections = (page: Page) => ({
	heading: page.getByRole('heading', { level: 1 }),
	cards: page.getByRole('region', { name: 'ภาพรวมทั้งประเทศวันนี้' }),
	map: page.getByRole('region', { name: /^ระดับความเสี่ยงจากความร้อนรายจังหวัด/ }),
	ranking: page.getByRole('region', { name: '10 จังหวัดที่มีดัชนีความร้อนสูงสุด' }),
	forecast: page.getByRole('region', { name: /^การคาดการณ์/ }),
	trend: page.getByRole('region', { name: /^แนวโน้ม/ }),
	regions: page.getByRole('region', { name: /^ดัชนีความร้อนเฉลี่ยรายภาค/ }),
	counts: page.getByRole('region', { name: /^จำนวนจังหวัดจำแนกตามระดับความเสี่ยง/ }),
	advice: page.getByRole('region', { name: 'คำแนะนำการป้องกันผลกระทบต่อสุขภาพจากความร้อน' }),
	footer: page.getByRole('contentinfo')
});

/** The button under the ranking, and the dialog of all 77 Provinces it opens (#94). */
export const everyProvinceButton = (page: Page) =>
	pageSections(page).ranking.getByRole('button', { name: 'ดูเพิ่มเติม' });
export const everyProvinceDialog = (page: Page) =>
	page.getByRole('dialog', { name: 'ดัชนีความร้อนครบ 77 จังหวัด' });

/** What a bar chart in `section` draws, left to right. `level` is null where there is no bar. */
export const barsOf = (section: Locator) =>
	section.locator('.chart').evaluate((chart) => {
		const labels = [...chart.querySelectorAll('.labels span')];
		return [...chart.querySelectorAll('.slot')].map((slot, i) => {
			const bar = slot.querySelector<HTMLElement>('.bar');
			return {
				label: labels[i].textContent!.replaceAll('\u200b', ''),
				text: slot.textContent!.trim(),
				level: bar?.dataset.level ?? null,
				colour: bar && getComputedStyle(bar).backgroundColor,
				height: bar?.getBoundingClientRect().height ?? 0
			};
		});
	});

/** The texts of a bar chart that are wider than their own bar's column, where they would collide. */
export const textOutsideItsColumn = (section: Locator) =>
	section.locator('.chart').evaluate((chart) =>
		[...chart.querySelectorAll('.labels span, .slot span')].flatMap((node) => {
			const column = (node.closest('.slot') ?? node).getBoundingClientRect();
			const range = document.createRange();
			range.selectNodeContents(node);
			const text = range.getBoundingClientRect();
			const fits = text.left >= column.left - 0.5 && text.right <= column.right + 0.5;
			return fits ? [] : [node.textContent];
		})
	);

/**
 * The lines of text that `root` draws, top to bottom, each with the box of its text. A text node
 * that wraps gives one entry per line, with its whole text in each.
 */
export const textLines = (root: Locator): Promise<{ text: string; box: Box }[]> =>
	root.evaluate((element) => {
		const nodes = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
		const lines: { text: string; box: Box }[] = [];
		while (nodes.nextNode()) {
			const text = nodes.currentNode.textContent!.replace(/\s+/g, ' ').trim();
			if (!text) continue;
			const range = document.createRange();
			range.selectNodeContents(nodes.currentNode);
			for (const { left, top, right, bottom, width } of range.getClientRects())
				if (width) lines.push({ text, box: { left, top, right, bottom } });
		}
		return lines;
	});

export type SectionName = keyof ReturnType<typeof pageSections>;
export type Box = { left: number; top: number; right: number; bottom: number };

export async function boxOf(locator: Locator): Promise<Box | null> {
	if (!(await locator.count())) return null;
	const b = await locator.boundingBox();
	return b && { left: b.x, top: b.y, right: b.x + b.width, bottom: b.y + b.height };
}

/** The map drawing, where the Provinces and their tooltip are, without its legend. */
export const mapCanvas = (page: Page) => page.locator('[data-map-canvas]');

/** The choice of what the map shows, "ทั่วประเทศ" or a Region (#97). */
export const regionSelect = (page: Page) =>
	pageSections(page).map.getByRole('combobox', { name: 'ภาคบนแผนที่' });

/** Each Province as the map draws it: its box on the screen and whether it is faded. */
export const drawnProvinces = (page: Page) =>
	mapCanvas(page)
		.locator('path[data-prov-code]')
		.evaluateAll((paths) =>
			paths.map((path) => {
				// getBoundingClientRect adds the stroke in Firefox.
				const shape = (path as SVGPathElement).getBBox();
				const matrix = (path as SVGPathElement).getScreenCTM()!;
				const start = new DOMPoint(shape.x, shape.y).matrixTransform(matrix);
				const end = new DOMPoint(shape.x + shape.width, shape.y + shape.height).matrixTransform(
					matrix
				);
				return {
					provCode: path.getAttribute('data-prov-code')!,
					box: { left: start.x, top: start.y, right: end.x, bottom: end.y },
					faded: Number(getComputedStyle(path).opacity) < 1
				};
			})
		);

/**
 * What is wrong with the map zoomed to `region`, or showing the whole country for null; empty when
 * it holds. The Region's Provinces are not faded, lie inside the map and fill it one way.
 */
export async function zoomProblems(page: Page, region: Region | null): Promise<string[]> {
	const drawn = await drawnProvinces(page);
	const canvas = (await boxOf(mapCanvas(page)))!;
	const expected = regions.filter((r) => region === null || r.region === region);
	const codes = new Set<string>(expected.flatMap(({ provCodes }) => provCodes));
	const problems = drawn.flatMap(({ provCode, box, faded }) => {
		if (!codes.has(provCode)) return faded ? [] : [`${provCode} is not faded`];
		return [
			...(faded ? [`${provCode} is faded`] : []),
			...(inside(box, canvas) ? [] : [`${provCode} leaves the map`])
		];
	});
	const boxes = drawn.filter(({ provCode }) => codes.has(provCode)).map(({ box }) => box);
	if (boxes.length !== codes.size) problems.push(`${boxes.length} of ${codes.size} Provinces`);
	const width = Math.max(...boxes.map((b) => b.right)) - Math.min(...boxes.map((b) => b.left));
	const height = Math.max(...boxes.map((b) => b.bottom)) - Math.min(...boxes.map((b) => b.top));
	const share = Math.max(
		width / (canvas.right - canvas.left),
		height / (canvas.bottom - canvas.top)
	);
	if (share < 0.9) problems.push(`the Provinces fill only ${share.toFixed(2)} of the map`);
	return problems;
}

/**
 * What is wrong with the open tooltip for a press at `point`; empty when it holds. It lies inside
 * the map, over or under the point with a gap of 12 px, and the point is between its sides.
 */
export async function tooltipProblems(
	page: Page,
	point: { x: number; y: number }
): Promise<string[]> {
	const tooltip = (await boxOf(page.getByRole('tooltip')))!;
	const canvas = (await boxOf(mapCanvas(page)))!;
	const gap = point.y < tooltip.top ? tooltip.top - point.y : point.y - tooltip.bottom;
	return [
		...(inside(tooltip, canvas) ? [] : ['the tooltip leaves the map']),
		...(point.x >= tooltip.left && point.x <= tooltip.right ? [] : ['the tooltip is beside']),
		...(Math.abs(gap - 12) <= 2 ? [] : [`the tooltip is ${gap.toFixed(1)} px away`])
	];
}

type Part =
	| SectionName
	| 'mapDrawing'
	| 'legend'
	| 'maxTempCard'
	| 'heatIndexCard'
	| 'extremeDangerCard'
	| 'dangerCard';

/** Every part's box, plus the map drawing, its legend and each national card. Null when missing. */
export async function layoutBoxes(page: Page) {
	const sections = pageSections(page);
	const boxes = {} as Record<Part, Box | null>;
	for (const [name, locator] of Object.entries(sections))
		boxes[name as SectionName] = await boxOf(locator);
	boxes.mapDrawing = await boxOf(mapCanvas(page));
	boxes.legend = await boxOf(page.getByRole('list', { name: 'ระดับความเสี่ยง' }));
	boxes.maxTempCard = await boxOf(page.locator('[data-card="max-temp"]'));
	boxes.heatIndexCard = await boxOf(page.locator('[data-card="heat-index"]'));
	boxes.extremeDangerCard = await boxOf(page.locator('[data-card="extreme-danger"]'));
	boxes.dangerCard = await boxOf(page.locator('[data-card="danger"]'));
	return boxes;
}

const READING_ORDER: SectionName[] = [
	'heading',
	'cards',
	'map',
	'ranking',
	'forecast',
	'trend',
	'regions',
	'counts',
	'advice',
	'footer'
];

/** The widest space between two parts that still reads as the grid's gap, not as a hole. */
const MAX_GAP = 20;

/**
 * What breaks the layout of #92 at this viewport width, as sentences; empty when it holds. A phone
 * stacks the parts in reading order, the four national cards two by two and the legend under the
 * map. A tablet has the cards in one row on top, the map beside the ranking, the forecast beside the
 * trend, the two bar charts side by side, then the advice and the footer. A wide screen has the map
 * and its legend on the left, two rows high, the cards in one row on the right over the forecast and
 * the wider trend, then the Regions, the counts and the ranking in three equal parts, then the
 * advice and the footer. With `forecastDays` 0 there is no forecast card and the trend takes its
 * place too.
 */
export function layoutProblems(
	boxes: Awaited<ReturnType<typeof layoutBoxes>>,
	width: number,
	forecastDays = 2
): string[] {
	const problems: string[] = [];
	const { forecast, ...always } = boxes;
	const missing = Object.entries(always).filter(([, b]) => !b);
	if (missing.length) return missing.map(([name]) => `${name} is not on the page`);
	if (Boolean(forecast) !== forecastDays > 0)
		return [`the forecast card ${forecast ? 'shows' : 'is missing'} with ${forecastDays} days`];
	const b = always as Record<keyof typeof always, Box>;
	const near = (x: number, y: number) => Math.abs(x - y) < 2;
	const check = (ok: boolean, problem: string) => ok || problems.push(problem);
	const under = (lower: Box, upper: Box) =>
		lower.top >= upper.bottom && lower.top - upper.bottom <= MAX_GAP;
	const beside = (right: Box, left: Box) =>
		right.left >= left.right &&
		right.left - left.right <= MAX_GAP &&
		near(right.top, left.top) &&
		near(right.bottom, left.bottom);
	const spans = (part: Box, left: Box, right: Box) =>
		near(part.left, left.left) && near(part.right, right.right);

	check(beside(b.heatIndexCard, b.maxTempCard), 'the first two cards are not side by side');
	check(beside(b.dangerCard, b.extremeDangerCard), 'the count cards are not side by side');
	if (width <= PHONE_MAX_WIDTH) {
		check(
			under(b.extremeDangerCard, b.maxTempCard) &&
				spans(b.cards, b.extremeDangerCard, b.heatIndexCard),
			'the cards are not two by two'
		);
		const order = READING_ORDER.flatMap((name) => {
			const box = boxes[name];
			return box ? [{ name, box }] : [];
		});
		order.slice(1).forEach(({ name, box }, i) => {
			const before = order[i];
			check(box.top >= before.box.bottom - 1, `${name} does not start below ${before.name}`);
		});
		for (const { name, box } of order) {
			check(box.left >= 0 && box.right <= width, `${name} leaves the screen`);
		}
		check(b.legend.top >= b.mapDrawing.bottom, 'the legend is not under the map');
		return problems;
	}

	check(beside(b.extremeDangerCard, b.heatIndexCard), 'the four cards are not in one row');
	if (width < WIDE_MIN_WIDTH) {
		check(under(b.map, b.cards), 'the map is not under the cards');
		check(beside(b.ranking, b.map), 'the ranking does not fill the space beside the map');
		check(spans(b.cards, b.map, b.ranking), 'the cards are not full width');
		if (forecast) {
			check(under(forecast, b.map), 'the forecast is not under the map');
			check(beside(b.trend, forecast), 'the trend does not fill the space beside the forecast');
		}
		check(under(b.trend, b.ranking), 'the trend is not under the ranking');
		check(spans(b.cards, forecast ?? b.trend, b.trend), 'the trend leaves a hole in its row');
		check(under(b.regions, b.trend), 'the Regions are not under the trend');
		check(beside(b.counts, b.regions), 'the counts do not fill the space beside the Regions');
		check(spans(b.cards, b.regions, b.counts), 'the bar charts leave a hole in their row');
		check(under(b.advice, b.regions), 'the advice is not under the Regions');
		check(spans(b.advice, b.map, b.ranking), 'the advice is not full width');
		check(b.footer.top >= b.advice.bottom, 'the footer is not last');
		return problems;
	}

	check(
		b.cards.left >= b.map.right && b.cards.left - b.map.right <= MAX_GAP,
		'the map is not left of the cards'
	);
	check(near(b.map.top, b.cards.top), 'the map does not start on the cards row');
	if (forecast) {
		check(under(forecast, b.cards), 'the forecast is not under the cards');
		check(beside(b.trend, forecast), 'the trend does not fill the space beside the forecast');
		check(
			forecast.right - forecast.left < b.trend.right - b.trend.left,
			'the forecast is not narrower than the trend'
		);
	}
	check(under(b.trend, b.cards), 'the trend is not under the cards');
	check(spans(b.cards, forecast ?? b.trend, b.trend), 'the trend leaves a hole in its row');
	check(near(b.map.bottom, b.trend.bottom), 'the map does not span down to the trend');
	check(under(b.regions, b.map), 'the Regions are not under the map');
	check(spans(b.regions, b.map, b.map), 'the Regions are not as wide as the map');
	check(beside(b.counts, b.regions), 'the counts do not fill the space beside the Regions');
	check(beside(b.ranking, b.counts), 'the ranking does not fill the space beside the counts');
	check(
		near(b.counts.right - b.counts.left, b.regions.right - b.regions.left) &&
			near(b.ranking.right - b.ranking.left, b.regions.right - b.regions.left),
		'the Regions, the counts and the ranking are not equally wide'
	);
	check(near(b.ranking.right, b.trend.right), 'the ranking leaves a hole in its row');
	check(under(b.advice, b.ranking), 'the advice is not under the ranking');
	check(spans(b.advice, b.map, b.trend), 'the advice is not full width');
	check(b.footer.top >= b.advice.bottom, 'the footer is not last');
	check(b.legend.left >= b.mapDrawing.right, 'the legend is not beside the map');
	return problems;
}

/** The Department of Health's advice, word for word, lowest level first. */
export const expectedAdvice = [
	{
		level: 'เฝ้าระวัง 27.0–32.9 °C',
		public: 'ทำกิจกรรมได้ตามปกติ',
		atRisk: 'ทำกิจกรรมได้ตามปกติ และดื่มน้ำให้เพียงพอ'
	},
	{
		level: 'เตือนภัย 33.0–41.9 °C',
		public: 'ดื่มน้ำสะอาดบ่อยๆ หลีกเลี่ยงการทำกิจกรรมกลางแจ้ง สวมหมวก แว่นกันแดด กางร่มเมื่อออกกลางแจ้ง',
		atRisk: 'ลดเวลาทำงานกลางแจ้ง สังเกตอาการตนเอง เพิ่มการพักในที่ร่ม'
	},
	{
		level: 'อันตราย 42.0–51.9 °C',
		public: 'ลด/เลี่ยงกิจกรรมกลางแจ้ง สังเกตอาการผิดปกติ เช่น เวียนศีรษะ อ่อนเพลีย ปวดศีรษะ',
		atRisk: 'งดกิจกรรมกลางแจ้งช่วง 11.00 – 15.00 น. จัดให้มีที่ร่ม/พื้นที่พักเย็น ดื่มน้ำและเกลือแร่ อย่างเพียงพอ'
	},
	{
		level: 'อันตรายมาก ≥ 52.0 °C',
		public: 'งดกิจกรรมกลางแจ้ง พักในที่เย็นหรือห้องปรับอากาศ หากมีอาการผิดปกติให้รีบพบแพทย์',
		atRisk: 'งดทำงานกลางแจ้ง ปรับตารางการทำงาน จัดระบบเฝ้าระวังอาการ และหากมีอาการผิดปกติให้รีบพบแพทย์ทันที'
	}
];
export const ADVICE_PUBLIC = 'คำแนะนำสำหรับประชาชนทั่วไป';
export const ADVICE_AT_RISK = 'คำแนะนำสำหรับกลุ่มเสี่ยงและผู้ปฏิบัติงานกลางแจ้ง';

/** A phone's advice card as its text reads, whitespace collapsed. */
export const adviceCardText = (row: (typeof expectedAdvice)[number]) =>
	`${row.level} ${ADVICE_PUBLIC}: ${row.public} ${ADVICE_AT_RISK}: ${row.atRisk}`;

/** The emergency text at the end of the footer, one paragraph per line. */
export const EMERGENCY_LINES = ['ถ้าพบผู้มีอาการ', 'สับสน ชัก หมดสติ หรือ กรณีฉุกเฉิน', 'โทร 1669'];

/** Every footer line, in order. */
export const expectedFooterLines = [
	'จัดทำโดย กองโรคจากการประกอบอาชีพและสิ่งแวดล้อม กรมควบคุมโรค',
	'เกณฑ์และคำแนะนำ: กรมอนามัย',
	'ข้อมูลพยากรณ์อากาศ: กรมอุตุนิยมวิทยา และ WeatherAPI.com',
	'ขอบเขตจังหวัด: กรมแผนที่ทหาร/OCHA (CC BY-IGO)',
	'ข้อมูลนี้เป็นค่าคาดการณ์เพื่อเป็นข้อมูลทั่วไป อาจคลาดเคลื่อนจากสภาพจริง ไม่ควรใช้เป็นเกณฑ์เดียวในการตัดสินใจเรื่องความปลอดภัย โปรดติดตามประกาศของกรมอุตุนิยมวิทยา',
	...EMERGENCY_LINES
];

/** Provinces at the map's edges: Chiang Rai (top), Mae Hong Son (left), Ubon (right), Narathiwat (bottom). */
export const EDGE_PROVINCES = ['57', '58', '34', '96'];

/** Whether `inner` lies inside `outer`, allowing half a pixel of rounding. */
export const inside = (inner: Box, outer: Box) =>
	inner.left >= outer.left - 0.5 &&
	inner.right <= outer.right + 0.5 &&
	inner.top >= outer.top - 0.5 &&
	inner.bottom <= outer.bottom + 0.5;
