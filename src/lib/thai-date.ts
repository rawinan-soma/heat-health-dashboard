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

/** A calendar day, YYYY-MM-DD, in the Buddhist era: "14 ธ.ค. 2569". */
function thaiDate(date: string): string {
	return `${thaiShortDate(date)} ${Number(date.slice(0, 4)) + 543}`;
}

function bangkokParts(instant: Date) {
	const parts = Object.fromEntries(
		bangkokClock.formatToParts(instant).map((part) => [part.type, part.value])
	);
	return {
		date: `${parts.year}-${parts.month}-${parts.day}`,
		hour: parts.hour,
		minute: parts.minute
	};
}

/** An instant as Asia/Bangkok wall-clock time in the Buddhist era: "13 ธ.ค. 2569 06.01 น.". */
export function thaiDateTime(instant: Date): string {
	const { date, hour, minute } = bangkokParts(instant);
	return `${thaiDate(date)} ${hour}.${minute} น.`;
}

/**
 * The line under the page's title: the day the values forecast and the Data Time, whose date is
 * given only when it is not today. Without a reading today it names the Data Time alone. Null when
 * there is no Data Time.
 */
export function dataTimeLine({
	today,
	dataTime,
	hasReading
}: {
	/** The Asia/Bangkok day the page shows, YYYY-MM-DD. */
	today: string;
	dataTime: Date | null;
	hasReading: boolean;
}): string | null {
	if (!dataTime) return null;
	if (!hasReading) return `ข้อมูล ณ ${thaiDateTime(dataTime)}`;
	const { date, hour, minute } = bangkokParts(dataTime);
	const time = `${hour}.${minute} น.`;
	const slot = date === today ? time : `${thaiShortDate(date)} ${time}`;
	return `คาดการณ์สูงสุดวันนี้ ${thaiDate(today)} (ข้อมูล ณ ${slot})`;
}

/** A forecast card's heading for `date`, `offset` days after today: tomorrow by name, later days by date alone. */
export function forecastDayLabel(offset: number, date: string): string {
	return offset === 1 ? `พรุ่งนี้ ${thaiShortDate(date)}` : thaiShortDate(date);
}
