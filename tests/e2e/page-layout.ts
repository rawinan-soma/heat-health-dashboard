import type { Locator, Page } from '@playwright/test';

import { PHONE_MAX_WIDTH, WIDE_MIN_WIDTH } from '../../src/lib/breakpoints.ts';

export { PHONE_MAX_WIDTH, WIDE_MIN_WIDTH };

/** The page's parts in the phone's reading order (#14), which is also their source order. */
export const pageSections = (page: Page) => ({
	heading: page.getByRole('heading', { level: 1 }),
	cards: page.getByRole('region', { name: 'ภาพรวมทั้งประเทศวันนี้' }),
	map: page.getByRole('region', { name: /^ระดับความเสี่ยงจากความร้อนรายจังหวัด/ }),
	forecast: page.getByRole('region', { name: /^การคาดการณ์/ }),
	dangerous: page.getByRole('region', { name: 'จังหวัดระดับอันตรายมากและอันตราย' }),
	trend: page.getByRole('region', { name: /^แนวโน้ม/ }),
	advice: page.getByRole('region', { name: 'คำแนะนำการป้องกันผลกระทบต่อสุขภาพจากความร้อน' }),
	footer: page.getByRole('contentinfo')
});

export type SectionName = keyof ReturnType<typeof pageSections>;
export type Box = { left: number; top: number; right: number; bottom: number };

export async function boxOf(locator: Locator): Promise<Box | null> {
	const b = await locator.boundingBox();
	return b && { left: b.x, top: b.y, right: b.x + b.width, bottom: b.y + b.height };
}

/** The map drawing, where the Provinces and their tooltip are, without its legend. */
export const mapCanvas = (page: Page) => page.locator('[data-map-canvas]');

type Part = SectionName | 'mapDrawing' | 'legend' | 'maxTempCard' | 'heatIndexCard';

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
	return boxes;
}

const READING_ORDER: SectionName[] = [
	'heading',
	'cards',
	'map',
	'forecast',
	'dangerous',
	'trend',
	'advice',
	'footer'
];

/**
 * What breaks the layout of #14 at this viewport width, as sentences; empty when it holds. The two
 * national cards are side by side at every width. A phone stacks the parts in reading order with
 * the legend under the map. A tablet puts the cards on top, the map beside the forecast and the
 * trend, then the lists, the advice and the footer. A wide screen puts the map and
 * legend on the left three rows high, the cards then the forecast in the middle, the trend on the
 * right, the lists under the middle and right, then the advice at full width and the footer.
 */
export function layoutProblems(
	boxes: Awaited<ReturnType<typeof layoutBoxes>>,
	width: number
): string[] {
	const problems: string[] = [];
	const missing = Object.entries(boxes).filter(([, b]) => !b);
	if (missing.length) return missing.map(([name]) => `${name} is not on the page`);
	const b = boxes as Record<keyof typeof boxes, Box>;
	const near = (x: number, y: number) => Math.abs(x - y) < 2;
	const check = (ok: boolean, problem: string) => ok || problems.push(problem);

	check(
		near(b.maxTempCard.top, b.heatIndexCard.top) && b.heatIndexCard.left >= b.maxTempCard.right,
		'the two national cards are not side by side'
	);
	if (width <= PHONE_MAX_WIDTH) {
		READING_ORDER.slice(1).forEach((name, i) => {
			const before = READING_ORDER[i];
			check(b[name].top >= b[before].bottom - 1, `${name} does not start below ${before}`);
		});
		for (const name of READING_ORDER) {
			check(b[name].left >= 0 && b[name].right <= width, `${name} leaves the screen`);
		}
		check(b.legend.top >= b.mapDrawing.bottom, 'the legend is not under the map');
		return problems;
	}
	if (width < WIDE_MIN_WIDTH) {
		check(b.map.top >= b.cards.bottom, 'the map is not under the cards');
		check(b.map.right <= b.forecast.left, 'the map is not left of the forecast');
		check(near(b.map.top, b.forecast.top), 'the forecast does not start on the map row');
		check(b.trend.top >= b.forecast.bottom, 'the trend is not under the forecast');
		check(near(b.trend.left, b.forecast.left), 'the trend is not in the forecast column');
		check(
			b.dangerous.top >= Math.max(b.map.bottom, b.trend.bottom),
			'the lists are not under the map and the trend'
		);
		check(
			near(b.dangerous.left, b.map.left) && near(b.dangerous.right, b.trend.right),
			'the lists are not full width'
		);
		check(b.advice.top >= b.dangerous.bottom, 'the advice is not under the lists');
		check(b.footer.top >= b.advice.bottom, 'the footer is not last');
		return problems;
	}

	check(b.map.right <= b.cards.left, 'the map is not left of the cards');
	check(near(b.map.top, b.cards.top), 'the map does not start on the cards row');
	check(near(b.map.bottom, b.dangerous.bottom), 'the map does not span down to the lists');
	check(b.forecast.top >= b.cards.bottom, 'the forecast is not under the cards');
	check(near(b.forecast.left, b.cards.left), 'the forecast is not in the cards column');
	check(b.trend.left >= Math.max(b.cards.right, b.forecast.right), 'the trend is not on the right');
	check(near(b.trend.top, b.cards.top), 'the trend does not start on the cards row');
	check(
		b.dangerous.top >= Math.max(b.forecast.bottom, b.trend.bottom),
		'the lists are not under the forecast and the trend'
	);
	check(
		near(b.dangerous.left, b.cards.left) && near(b.dangerous.right, b.trend.right),
		'the lists do not span the middle and right columns'
	);
	check(b.advice.top >= b.dangerous.bottom, 'the advice is not under the lists');
	check(
		near(b.advice.left, b.map.left) && near(b.advice.right, b.trend.right),
		'the advice is not full width'
	);
	check(b.footer.top >= b.advice.bottom, 'the footer is not last');
	check(b.legend.left >= b.mapDrawing.right, 'the legend is not beside the map');
	return problems;
}

/** The Department of Health's advice, word for word from the mockup, lowest level first. */
export const expectedAdvice = [
	{
		level: 'เฝ้าระวัง 27.0–32.9 °C',
		public: 'ทำกิจกรรมได้ตามปกติ',
		atRisk: 'ทำกิจกรรมได้ตามปกติ และดื่มน้ำให้เพียงพอ'
	},
	{
		level: 'เตือนภัย 33.0–41.9 °C',
		public: 'ดื่มน้ำบ่อย ๆ หลีกเลี่ยงกิจกรรมกลางแจ้งช่วง 10.00 – 16.00 น.',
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

/** Every footer line of #14, in order. */
export const expectedFooterLines = [
	'จัดทำโดย กองโรคจากการประกอบอาชีพและสิ่งแวดล้อม กรมควบคุมโรค',
	'เกณฑ์และคำแนะนำ: กรมอนามัย',
	'ข้อมูลพยากรณ์อากาศ: กรมอุตุนิยมวิทยา และ WeatherAPI.com',
	'ขอบเขตจังหวัด: กรมแผนที่ทหาร/OCHA (CC BY-IGO)',
	'ข้อมูลนี้เป็นค่าคาดการณ์เพื่อเป็นข้อมูลทั่วไป อาจคลาดเคลื่อนจากสภาพจริง ไม่ควรใช้เป็นเกณฑ์เดียวในการตัดสินใจเรื่องความปลอดภัย โปรดติดตามประกาศของกรมอุตุนิยมวิทยา',
	'กรณีฉุกเฉิน โทร 1669'
];

/** Provinces at the map's edges: Chiang Rai (top), Mae Hong Son (left), Ubon (right), Narathiwat (bottom). */
export const EDGE_PROVINCES = ['57', '58', '34', '96'];

/** Whether `inner` lies inside `outer`, allowing half a pixel of rounding. */
export const inside = (inner: Box, outer: Box) =>
	inner.left >= outer.left - 0.5 &&
	inner.right <= outer.right + 0.5 &&
	inner.top >= outer.top - 0.5 &&
	inner.bottom <= outer.bottom + 0.5;
