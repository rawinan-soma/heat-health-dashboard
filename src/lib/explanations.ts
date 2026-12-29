import { riskLevels, type RiskLevel } from './heat-index.ts';
import { bandMax, celsius, mapLevelStyle } from './map-level.ts';

/** A part of a dialog's text, in the order the dialog shows them. */
export type ExplanationPart =
	| { kind: 'steps'; steps: readonly string[] }
	| { kind: 'text'; text: string }
	/** Text in a tinted box. */
	| { kind: 'caution'; text: string }
	/** The list of `levelRanges`. */
	| { kind: 'level-ranges' };

/** What the dialog of an info button says about a number of the page. */
export type Explanation = { title: string; parts: readonly ExplanationPart[] };

const paragraphs = (...texts: string[]): ExplanationPart[] =>
	texts.map((text) => ({ kind: 'text', text }));

const TOMORROW_MAY_RISE =
	'ถ้าข้อมูลของพรุ่งนี้ยังมาไม่ถึง 18.00 น. กราฟจะแสดงค่าสูงสุดเท่าที่มี และค่านี้อาจสูงขึ้นในรอบถัดไป';

/** What the trend's dashed line shows with `forecastDays` days after today. */
function dashedLine(forecastDays: number): string[] {
	if (forecastDays === 0) return ['เส้นประแสดงวันนี้ โดยค่าของวันนี้มาจากกรมอุตุนิยมวิทยา'];
	if (forecastDays === 1) {
		return [`เส้นประแสดงวันนี้และพรุ่งนี้ โดยค่าของวันนี้และพรุ่งนี้มาจากกรมอุตุนิยมวิทยา ${TOMORROW_MAY_RISE}`];
	}
	return [
		`เส้นประแสดงวันนี้และอีก 2 วันข้างหน้า โดยค่าของวันนี้และพรุ่งนี้มาจากกรมอุตุนิยมวิทยา ${TOMORROW_MAY_RISE}`,
		'ค่าของวันมะรืนมาจาก WeatherAPI.com เมื่อขึ้นวันใหม่ ระบบจะเปลี่ยนไปใช้ข้อมูลของกรมอุตุนิยมวิทยาสำหรับวันนั้น ค่าบนกราฟจึงอาจเปลี่ยนไป'
	];
}

/** The texts of #114, word for word, by the part of the page they explain. */
export const explanations = {
	source: {
		title: 'ค่าของแต่ละจังหวัดมาจากไหน',
		parts: [
			{
				kind: 'steps',
				steps: [
					'ระบบรับค่าพยากรณ์อุณหภูมิและความชื้นสัมพัทธ์รายชั่วโมงจากกรมอุตุนิยมวิทยาทุกชั่วโมง โดยแต่ละจังหวัดใช้ค่าจากจุดเดียว คือตัวเมืองในอำเภอเมือง ส่วนกรุงเทพมหานครใช้จุดในเขตพระนคร และพระนครศรีอยุธยาใช้จุดในอำเภอพระนครศรีอยุธยา',
					'ระบบนำอุณหภูมิและความชื้นของแต่ละชั่วโมงมาคำนวณเป็นดัชนีความร้อนด้วยสูตรของ NOAA/NWS สหรัฐอเมริกา ซึ่งเป็นวิธีเดียวกับที่กรมอุตุนิยมวิทยาใช้',
					'ระบบเลือกค่าของชั่วโมงที่สูงที่สุดของวันนี้มาเป็นค่าของจังหวัด แล้วปัดเศษให้เหลือทศนิยม 1 ตำแหน่ง ถ้าจังหวัดใดมีข้อมูลช่วง 10.00 น. ถึง 18.00 น. ไม่ครบ หน้านี้จะแสดงว่าจังหวัดนั้นไม่มีข้อมูล'
				]
			},
			{
				kind: 'caution',
				text: 'ค่าอุณหภูมิและดัชนีความร้อนบนหน้านี้เป็นค่าคาดการณ์ในที่ร่ม จึงอาจต่างจากค่าที่ตรวจวัดได้จริง และพื้นที่อื่นในจังหวัดเดียวกันอาจร้อนกว่าค่าที่แสดง'
			}
		]
	},
	levels: {
		title: 'จำนวนจังหวัดในแต่ละระดับ',
		parts: [
			...paragraphs(
				'การ์ดแต่ละใบแสดงจำนวนจังหวัดที่ดัชนีความร้อนสูงสุดของวันนี้อยู่ในช่วงของระดับนั้น ระบบจัดระดับตามเกณฑ์ของกรมอนามัย และนับแต่ละจังหวัดไว้ในระดับเดียว'
			),
			{ kind: 'level-ranges' }
		]
	},
	averages: {
		title: 'ค่าสูงสุดเฉลี่ยของทั้งประเทศ',
		parts: paragraphs(
			'อุณหภูมิสูงสุดเฉลี่ยคือค่าเฉลี่ยของอุณหภูมิสูงสุดของวันนี้จากทุกจังหวัดที่มีข้อมูล',
			'ดัชนีความร้อนสูงสุดเฉลี่ยคือค่าเฉลี่ยของดัชนีความร้อนสูงสุดของวันนี้จากทุกจังหวัดที่มีข้อมูล ซึ่งระบบนำมาจัดระดับตามเกณฑ์ของกรมอนามัย'
		)
	},
	hottest: {
		title: 'จังหวัดที่มีค่าดัชนีความร้อนสูงสุด',
		parts: paragraphs(
			'การ์ดนี้แสดงจังหวัดที่มีค่าดัชนีความร้อนของวันนี้สูงที่สุดในกลุ่มจังหวัดที่มีข้อมูล',
			'ถ้ามีหลายจังหวัดที่มีค่าสูงสุดเท่ากัน การ์ดจะแสดงชื่อจังหวัดแรกตามลำดับรหัสจังหวัด และบอกจำนวนจังหวัดที่เหลือไว้ใต้ชื่อ',
			'อุณหภูมิสูงสุดที่อยู่ด้านล่างของการ์ดคืออุณหภูมิของชั่วโมงที่ร้อนที่สุดในจังหวัดนั้น ชั่วโมงนี้อาจเป็นคนละชั่วโมงกับชั่วโมงที่ดัชนีความร้อนสูงสุด'
		)
	},
	/** The chart's Outlook ends `forecastDays` days after today, and so does its text. */
	trend: (forecastDays: number) => ({
		title: 'แนวโน้มและการคาดการณ์',
		parts: paragraphs(
			'จุดแต่ละจุดบนกราฟคือค่าเฉลี่ยของดัชนีความร้อนสูงสุดจากทุกจังหวัดที่มีข้อมูลในวันนั้น',
			'เส้นทึบแสดง 5 วันที่ผ่านมา โดยใช้ค่าพยากรณ์ล่าสุดของแต่ละชั่วโมงที่ระบบเก็บไว้ ถ้าวันใดขาดข้อมูลเกิน 10 จังหวัด กราฟจะไม่แสดงค่าของวันนั้น',
			...dashedLine(forecastDays)
		)
	}),
	regions: {
		title: 'ดัชนีความร้อนสูงสุดเฉลี่ยรายภาค',
		parts: paragraphs(
			'แท่งแต่ละแท่งแสดงค่าเฉลี่ยของดัชนีความร้อนสูงสุดของวันนี้จากทุกจังหวัดในภาคที่มีข้อมูล โดยระบบให้น้ำหนักทุกจังหวัดเท่ากัน',
			'หน้านี้แบ่งประเทศเป็น 6 ภาค ภาคเหนือมี 9 จังหวัด ภาคกลางมี 22 จังหวัด ภาคอีสานมี 20 จังหวัด ภาคตะวันออกมี 7 จังหวัด ภาคตะวันตกมี 5 จังหวัด และภาคใต้มี 14 จังหวัด การแบ่งแบบนี้ต่างจากการแบ่งเขตสุขภาพ',
			'ถ้าภาคใดมีข้อมูลไม่ถึงครึ่งหนึ่งของจำนวนจังหวัดในภาค กราฟจะแสดงว่าภาคนั้นไม่มีข้อมูล'
		)
	},
	map: {
		title: 'สีของแต่ละจังหวัดบนแผนที่',
		parts: [
			...paragraphs(
				'สีของแต่ละจังหวัดบอกระดับของดัชนีความร้อนสูงสุดของวันนี้ในจังหวัดนั้น ซึ่งระบบจัดตามเกณฑ์ของกรมอนามัย ส่วนจังหวัดที่ไม่มีข้อมูลจะแสดงเป็นสีเทา'
			),
			{ kind: 'level-ranges' }
		]
	},
	ranking: {
		title: 'อันดับจังหวัด',
		parts: paragraphs(
			'ตารางนี้เรียงจังหวัดที่มีข้อมูลตามดัชนีความร้อนสูงสุดของวันนี้จากมากไปน้อย ถ้ามีหลายจังหวัดที่มีค่าเท่ากัน ระบบจะเรียงจังหวัดเหล่านั้นตามรหัสจังหวัด'
		)
	}
} satisfies Record<string, Explanation | ((forecastDays: number) => Explanation)>;

/** Each Risk Level with its band in words, highest first, then ปกติ below them. */
export const levelRanges: readonly { level: RiskLevel | 'normal'; label: string; range: string }[] =
	[
		...riskLevels.map(({ level, min }, index) => ({
			level,
			label: mapLevelStyle[level].label,
			range:
				index === 0
					? `ตั้งแต่ ${celsius(min)} ขึ้นไป`
					: `${min.toFixed(1)} ถึง ${celsius(bandMax(index))}`
		})),
		{
			level: 'normal',
			label: mapLevelStyle.normal.label,
			range: `ต่ำกว่า ${celsius(riskLevels[riskLevels.length - 1].min)}`
		}
	];
