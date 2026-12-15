const MONTHS = [
	'ม.ค.',
	'ก.พ.',
	'มี.ค.',
	'เม.ย.',
	'พ.ค.',
	'มิ.ย.',
	'ก.ค.',
	'ส.ค.',
	'ก.ย.',
	'ต.ค.',
	'พ.ย.',
	'ธ.ค.'
];

/** Numeric parts only, which every engine formats the same, so server and browser render alike. */
const bangkokClock = new Intl.DateTimeFormat('en-CA', {
	timeZone: 'Asia/Bangkok',
	year: 'numeric',
	month: '2-digit',
	day: '2-digit',
	hour: '2-digit',
	minute: '2-digit',
	hourCycle: 'h23'
});

/** A calendar day, YYYY-MM-DD, as "14 ธ.ค.". */
export function thaiShortDate(date: string): string {
	const [, month, day] = date.split('-').map(Number);
	return `${day} ${MONTHS[month - 1]}`;
}

/** An instant as Asia/Bangkok wall-clock time in the Buddhist era: "13 ธ.ค. 2569 06:01 น.". */
export function thaiDateTime(instant: Date): string {
	const parts = Object.fromEntries(
		bangkokClock.formatToParts(instant).map((part) => [part.type, part.value])
	);
	const date = `${parts.year}-${parts.month}-${parts.day}`;
	return `${thaiShortDate(date)} ${Number(parts.year) + 543} ${parts.hour}:${parts.minute} น.`;
}

/** A forecast card's heading for `date`, `offset` days after today: tomorrow by name, later days by date alone. */
export function forecastDayLabel(offset: number, date: string): string {
	return offset === 1 ? `พรุ่งนี้ ${thaiShortDate(date)}` : thaiShortDate(date);
}
