import type { RiskLevel } from './heat-index.ts';

/** One bullet. `strong` is its first words, which the Department's infographic has in red. */
export type AdviceItem = { strong?: string; text: string };

/**
 * The Department of Health's advice per Risk Level, the lowest level first: the text of the
 * infographic the owner chose. Its column "กลุ่มเสี่ยง" is `atRisk`.
 * The owner added the bullet to drink water at `danger` and `extreme-danger`.
 */
export const advice: readonly {
	level: RiskLevel;
	/** คำแนะนำสำหรับประชาชนทั่วไป */
	public: readonly AdviceItem[];
	/** คำแนะนำสำหรับผู้ปฏิบัติงานกลางแจ้งและกลุ่มเสี่ยง */
	atRisk: readonly AdviceItem[];
}[] = [
	{
		level: 'watch',
		public: [{ text: 'ทำกิจกรรมได้ตามปกติ' }],
		atRisk: [{ text: 'ทำกิจกรรมได้ตามปกติ' }]
	},
	{
		level: 'warning',
		public: [
			{ strong: 'ดื่มน้ำ', text: 'สะอาดบ่อยๆ' },
			{ strong: 'หลีกเลี่ยง', text: ' ทำกิจกรรมกลางแจ้ง' },
			{ text: 'สวมหมวก แว่นกันแดด กางร่ม ทาครีมกันแดดก่อนออกกลางแจ้ง' }
		],
		atRisk: [
			{ strong: 'ดื่มน้ำ', text: 'สะอาดบ่อยๆ' },
			{ strong: 'ลด', text: 'ระยะเวลา ทำกิจกรรมกลางแจ้ง' },
			{ text: 'สวมหมวก แว่นกันแดด กางร่ม ทาครีมกันแดดหากจำเป็นก่อนออกกลางแจ้ง' },
			{ strong: 'สังเกตอาการตัวเอง', text: ' หากมีอาการผิดปกติให้รีบพบแพทย์' }
		]
	},
	{
		level: 'danger',
		public: [
			{ strong: 'ดื่มน้ำ', text: 'สะอาดบ่อยๆ' },
			{ strong: 'ลด', text: 'ระยะเวลา ทำกิจกรรมกลางแจ้ง' },
			{ strong: 'สังเกตอาการตัวเอง', text: ' ดูแลกลุ่มเสี่ยงหากมีอาการผิดปกติให้รีบพบแพทย์' }
		],
		atRisk: [
			{ strong: 'ดื่มน้ำ', text: 'สะอาดบ่อยๆ' },
			{ strong: 'งด', text: ' ทำกิจกรรมกลางแจ้ง เวลา 11:00-15:00 น.' },
			{ strong: 'ห้าม', text: ' ให้ทารกและเด็กเล็กอยู่ในรถที่จอดตากแดด' },
			{ strong: 'ผู้มีโรคประจำตัว', text: ' เตรียมยาให้พร้อม' }
		]
	},
	{
		level: 'extreme-danger',
		public: [
			{ strong: 'ดื่มน้ำ', text: 'สะอาดบ่อยๆ' },
			{ strong: 'งด', text: ' ทำกิจกรรมกลางแจ้ง' },
			{ strong: 'พัก', text: ' ในบ้าน อาคาร ที่มีอากาศถ่ายเท สะดวก หรือมีเครื่องปรับอากาศ' },
			{ strong: 'หลีกเลี่ยง', text: ' ดื่มชา กาแฟ น้ำอัดลม' },
			{ strong: 'สังเกตอาการตัวเอง', text: ' ดูแลกลุ่มเสี่ยง' },
			{ strong: 'หากมีอาการผิดปกติ', text: 'ให้รีบพบแพทย์' }
		],
		atRisk: [
			{ strong: 'ดื่มน้ำ', text: 'สะอาดบ่อยๆ' },
			{ strong: 'งด', text: ' ทำกิจกรรมกลางแจ้ง' },
			{ strong: 'พัก', text: ' ในบ้าน อาคาร ที่มีอากาศถ่ายเท สะดวก หรือมีเครื่องปรับอากาศ' },
			{ strong: 'หลีกเลี่ยง', text: ' ดื่มชา กาแฟ น้ำอัดลม' },
			{ strong: 'ปรับ', text: 'ตารางการทำงาน หากต้องทำงานกลางแจ้ง' },
			{ text: 'หากมีอาการผิดปกติให้รีบพบแพทย์' }
		]
	}
];
