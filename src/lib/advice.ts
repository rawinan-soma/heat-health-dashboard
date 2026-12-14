import type { RiskLevel } from './heat-index.ts';

/**
 * The Department of Health's advice per Risk Level, word for word from the mockup's table, in the
 * mockup's order: the lowest level first.
 */
export const advice: readonly {
	level: RiskLevel;
	/** คำแนะนำสำหรับประชาชนทั่วไป */
	public: string;
	/** คำแนะนำสำหรับกลุ่มเสี่ยงและผู้ปฏิบัติงานกลางแจ้ง */
	atRisk: string;
}[] = [
	{
		level: 'watch',
		public: 'ทำกิจกรรมได้ตามปกติ',
		atRisk: 'ทำกิจกรรมได้ตามปกติ และดื่มน้ำให้เพียงพอ'
	},
	{
		level: 'warning',
		public: 'ดื่มน้ำบ่อย ๆ หลีกเลี่ยงกิจกรรมกลางแจ้งช่วง 10.00 – 16.00 น.',
		atRisk: 'ลดเวลาทำงานกลางแจ้ง สังเกตอาการตนเอง เพิ่มการพักในที่ร่ม'
	},
	{
		level: 'danger',
		public: 'ลด/เลี่ยงกิจกรรมกลางแจ้ง สังเกตอาการผิดปกติ เช่น เวียนศีรษะ อ่อนเพลีย ปวดศีรษะ',
		atRisk: 'งดกิจกรรมกลางแจ้งช่วง 11.00 – 15.00 น. จัดให้มีที่ร่ม/พื้นที่พักเย็น ดื่มน้ำและเกลือแร่ อย่างเพียงพอ'
	},
	{
		level: 'extreme-danger',
		public: 'งดกิจกรรมกลางแจ้ง พักในที่เย็นหรือห้องปรับอากาศ หากมีอาการผิดปกติให้รีบพบแพทย์',
		atRisk: 'งดทำงานกลางแจ้ง ปรับตารางการทำงาน จัดระบบเฝ้าระวังอาการ และหากมีอาการผิดปกติให้รีบพบแพทย์ทันที'
	}
];
