import type { Locator, Page } from '@playwright/test';

import { PHONE_MAX_WIDTH, WIDE_MIN_WIDTH } from '../../src/lib/breakpoints.ts';
import type { RiskLevel } from '../../src/lib/heat-index.ts';
import { regions, type Region } from '../../src/lib/reference/regions.ts';

export { PHONE_MAX_WIDTH, WIDE_MIN_WIDTH };

/** The division's logo, left of the title. */
export const divisionLogo = (page: Page) =>
	page.getByRole('banner').getByRole('img', { name: 'กองโรคจากการประกอบอาชีพและสิ่งแวดล้อม' });

/** The line in the header with the Data Time, without the info button after it. */
export const dataTimeStamp = (page: Page) =>
	page.getByRole('banner').getByText(/^ข้อมูล ณ วันที่ .+ เวลา/);

/** The page's parts in the phone's reading order (#114), which is also their source order. */
export const pageSections = (page: Page) => ({
	heading: page.getByRole('heading', { level: 1 }),
	cards: page.getByRole('region', { name: 'จำนวนจังหวัดในแต่ละระดับวันนี้' }),
	map: page.getByRole('region', { name: /^ระดับความเสี่ยงจากความร้อนรายจังหวัด/ }),
	summary: page.getByRole('region', { name: 'ภาพรวมทั้งประเทศวันนี้' }),
	ranking: page.getByRole('region', { name: '5 จังหวัดที่มีดัชนีความร้อนสูงสุด' }),
	trend: page.getByRole('region', { name: /^แนวโน้ม/ }),
	regions: page.getByRole('region', { name: /^ดัชนีความร้อนสูงสุดเฉลี่ยรายภาค/ }),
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
	SectionName | 'mapDrawing' | 'legend' | 'averagesCard' | 'hottestCard' | `level:${RiskLevel}`;

/** Every part's box, plus the map drawing, its legend and each card. Null when missing. */
export async function layoutBoxes(page: Page) {
	const sections = pageSections(page);
	const boxes = {} as Record<Part, Box | null>;
	for (const [name, locator] of Object.entries(sections))
		boxes[name as SectionName] = await boxOf(locator);
	boxes.mapDrawing = await boxOf(mapCanvas(page));
	boxes.legend = await boxOf(page.getByRole('list', { name: 'ระดับความเสี่ยง' }));
	boxes.averagesCard = await boxOf(page.locator('[data-card="averages"]'));
	boxes.hottestCard = await boxOf(page.locator('[data-card="hottest"]'));
	for (const level of LEVEL_ORDER)
		boxes[`level:${level}`] = await boxOf(page.locator(`[data-card="${level}"]`));
	return boxes;
}

/** The order of the level cards on every screen (#114). */
const LEVEL_ORDER: RiskLevel[] = ['extreme-danger', 'danger', 'warning', 'watch'];

const READING_ORDER: Part[] = [
	'heading',
	'cards',
	'map',
	'averagesCard',
	'hottestCard',
	'ranking',
	'trend',
	'regions',
	'advice',
	'footer'
];

/** The widest space between two parts that still reads as the grid's gap, not as a hole. */
const MAX_GAP = 20;

/**
 * What breaks the layout of #114 at this viewport width, as sentences; empty when it holds. The
 * legend is always under the map drawing. A phone stacks the parts in reading order, the four level
 * cards two by two. A tablet has the level cards in one row, then the map beside the averages card,
 * the hottest card and the trend, then the Regions beside the ranking. A wide screen has the map on
 * the left, about 41 % of the width and as high as three rows: the level cards, then the averages
 * card over the hottest card with the trend beside them, then the Regions and the ranking at equal
 * size. Those two cards are exactly as wide as the first level card. The advice and the footer
 * follow at full width.
 */
export function layoutProblems(
	boxes: Awaited<ReturnType<typeof layoutBoxes>>,
	width: number
): string[] {
	const problems: string[] = [];
	const missing = Object.entries(boxes).filter(([, b]) => !b);
	if (missing.length) return missing.map(([name]) => `${name} is not on the page`);
	const b = boxes as Record<Part, Box>;
	const near = (x: number, y: number) => Math.abs(x - y) < 1;
	const check = (ok: boolean, problem: string) => ok || problems.push(problem);
	const under = (lower: Box, upper: Box) =>
		lower.top >= upper.bottom && lower.top - upper.bottom <= MAX_GAP;
	const rightOf = (right: Box, left: Box) =>
		right.left >= left.right && right.left - left.right <= MAX_GAP;
	const beside = (right: Box, left: Box) =>
		rightOf(right, left) && near(right.top, left.top) && near(right.bottom, left.bottom);
	const spans = (part: Box, left: Box, right: Box) =>
		near(part.left, left.left) && near(part.right, right.right);
	const widthOf = (box: Box) => box.right - box.left;
	const equallyWide = (...parts: Box[]) =>
		parts.every((part) => near(widthOf(part), widthOf(parts[0])));

	const [first, second, third, fourth] = LEVEL_ORDER.map((level) => b[`level:${level}`]);
	check(equallyWide(first, second, third, fourth), 'the level cards are not equally wide');
	check(b.legend.top >= b.mapDrawing.bottom, 'the legend is not under the map');
	check(under(b.hottestCard, b.averagesCard), 'the hottest card is not under the averages card');
	check(
		spans(b.hottestCard, b.averagesCard, b.averagesCard),
		'the averages and hottest cards do not line up'
	);
	if (width <= PHONE_MAX_WIDTH) {
		check(
			beside(second, first) && beside(fourth, third) && under(third, first),
			'the level cards are not two by two'
		);
		for (const [i, name] of READING_ORDER.entries()) {
			const before = READING_ORDER[i - 1];
			if (before)
				check(b[name].top >= b[before].bottom - 1, `${name} does not start below ${before}`);
			check(b[name].left >= 0 && b[name].right <= width, `${name} leaves the screen`);
		}
		return problems;
	}

	check(
		beside(second, first) && beside(third, second) && beside(fourth, third),
		'the level cards are not in one row'
	);
	check(spans(b.cards, first, fourth), 'the level cards leave a hole in their row');
	check(near(b.averagesCard.top, b.summary.top), 'the averages card does not start its place');
	check(near(b.hottestCard.bottom, b.summary.bottom), 'the hottest card does not end its place');
	check(b.footer.top >= b.advice.bottom, 'the footer is not last');
	if (width < WIDE_MIN_WIDTH) {
		check(under(b.map, b.cards), 'the map is not under the level cards');
		check(rightOf(b.summary, b.map), 'the averages and hottest cards are not beside the map');
		check(near(b.summary.top, b.map.top), 'the averages card does not start with the map');
		check(under(b.trend, b.hottestCard), 'the trend is not under the hottest card');
		check(spans(b.trend, b.summary, b.summary), 'the trend does not line up with the cards');
		check(near(b.trend.bottom, b.map.bottom), 'the trend does not end with the map');
		check(under(b.regions, b.map), 'the Regions are not under the map');
		check(beside(b.ranking, b.regions), 'the ranking does not fill the space beside the Regions');
		check(
			equallyWide(b.map, b.summary, b.regions, b.ranking),
			'the two columns are not equally wide'
		);
		check(under(b.advice, b.regions), 'the advice is not under the Regions');
		for (const [name, row] of [
			['level cards', b.cards],
			['advice', b.advice]
		] as const)
			check(spans(row, b.map, b.ranking), `the ${name} are not full width`);
		return problems;
	}

	check(rightOf(b.cards, b.map), 'the map is not left of the level cards');
	check(near(b.map.top, b.cards.top), 'the map does not start with the level cards');
	check(near(b.map.bottom, b.regions.bottom), 'the map does not end with the third row');
	const share = widthOf(b.map) / widthOf(b.advice);
	check(Math.abs(share - 0.41) < 0.01, `the map takes ${share.toFixed(3)} of the width`);
	check(under(b.averagesCard, first), 'the averages card is not under the first level card');
	check(
		spans(b.averagesCard, first, first),
		'the averages and hottest cards are not as wide as the first level card'
	);
	check(beside(b.trend, b.summary), 'the trend is not as high as the two cards beside it');
	check(near(b.trend.right, fourth.right), 'the trend leaves a hole in its row');
	check(under(b.regions, b.hottestCard), 'the Regions are not under the hottest card');
	check(beside(b.ranking, b.regions), 'the ranking does not fill the space beside the Regions');
	check(equallyWide(b.regions, b.ranking), 'the Regions and the ranking are not equally wide');
	check(near(b.regions.left, first.left), 'the Regions do not line up with the level cards');
	check(near(b.ranking.right, fourth.right), 'the ranking leaves a hole in its row');
	check(under(b.advice, b.map), 'the advice is not under the map');
	check(spans(b.advice, b.map, b.ranking), 'the advice is not full width');
	return problems;
}

/** How many pixels the page scrolls sideways, which must be none. */
export const sidewaysScroll = (page: Page) =>
	page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** The button that opens the explanation of `about`. */
export const infoButton = (page: Page, about: string) =>
	page.getByRole('button', { name: `คำอธิบาย: ${about}`, exact: true });

/** The Department of Health's advice, bullet by bullet, lowest level first. */
export const expectedAdvice = [
	{ level: 'เฝ้าระวัง 27.0–32.9 °C', public: ['ทำกิจกรรมได้ตามปกติ'], atRisk: ['ทำกิจกรรมได้ตามปกติ'] },
	{
		level: 'เตือนภัย 33.0–41.9 °C',
		public: [
			'ดื่มน้ำสะอาดบ่อยๆ',
			'หลีกเลี่ยง ทำกิจกรรมกลางแจ้ง',
			'สวมหมวก แว่นกันแดด กางร่ม ทาครีมกันแดดก่อนออกกลางแจ้ง'
		],
		atRisk: [
			'ดื่มน้ำสะอาดบ่อยๆ',
			'ลดระยะเวลา ทำกิจกรรมกลางแจ้ง',
			'สวมหมวก แว่นกันแดด กางร่ม ทาครีมกันแดดหากจำเป็นก่อนออกกลางแจ้ง',
			'สังเกตอาการตัวเอง หากมีอาการผิดปกติให้รีบพบแพทย์'
		]
	},
	{
		level: 'อันตราย 42.0–51.9 °C',
		public: [
			'ดื่มน้ำสะอาดบ่อยๆ',
			'ลดระยะเวลา ทำกิจกรรมกลางแจ้ง',
			'สังเกตอาการตัวเอง ดูแลกลุ่มเสี่ยงหากมีอาการผิดปกติให้รีบพบแพทย์'
		],
		atRisk: [
			'ดื่มน้ำสะอาดบ่อยๆ',
			'งด ทำกิจกรรมกลางแจ้ง เวลา 11:00-15:00 น.',
			'ห้าม ให้ทารกและเด็กเล็กอยู่ในรถที่จอดตากแดด',
			'ผู้มีโรคประจำตัว เตรียมยาให้พร้อม'
		]
	},
	{
		level: 'อันตรายมาก ≥ 52.0 °C',
		public: [
			'ดื่มน้ำสะอาดบ่อยๆ',
			'งด ทำกิจกรรมกลางแจ้ง',
			'พัก ในบ้าน อาคาร ที่มีอากาศถ่ายเท สะดวก หรือมีเครื่องปรับอากาศ',
			'หลีกเลี่ยง ดื่มชา กาแฟ น้ำอัดลม',
			'สังเกตอาการตัวเอง ดูแลกลุ่มเสี่ยง',
			'หากมีอาการผิดปกติให้รีบพบแพทย์'
		],
		atRisk: [
			'ดื่มน้ำสะอาดบ่อยๆ',
			'งด ทำกิจกรรมกลางแจ้ง',
			'พัก ในบ้าน อาคาร ที่มีอากาศถ่ายเท สะดวก หรือมีเครื่องปรับอากาศ',
			'หลีกเลี่ยง ดื่มชา กาแฟ น้ำอัดลม',
			'ปรับตารางการทำงาน หากต้องทำงานกลางแจ้ง',
			'หากมีอาการผิดปกติให้รีบพบแพทย์'
		]
	}
];
export const ADVICE_PUBLIC = 'คำแนะนำสำหรับประชาชนทั่วไป';
export const ADVICE_AT_RISK = 'คำแนะนำสำหรับผู้ปฏิบัติงานกลางแจ้งและกลุ่มเสี่ยง';

/** A phone's advice card as its text reads, whitespace collapsed. */
export const adviceCardText = (row: (typeof expectedAdvice)[number]) =>
	`${row.level} ${ADVICE_PUBLIC}: ${row.public.join(' ')} ${ADVICE_AT_RISK}: ${row.atRisk.join(' ')}`;

/** The phone's advice cards, without the bullets inside them. */
export const adviceCards = (page: Page) =>
	pageSections(page)
		.advice.getByRole('listitem')
		.filter({ has: page.getByRole('heading', { level: 3 }) });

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
