/**
 * Calendar days and Scheduled Slots are Asia/Bangkok wall-clock times. The offset comes from the
 * time zone database, never a hard-coded +7, and nothing here reads the machine's time zone.
 */
const TIME_ZONE = 'Asia/Bangkok';

const wallClock = new Intl.DateTimeFormat('en-CA', {
	timeZone: TIME_ZONE,
	year: 'numeric',
	month: '2-digit',
	day: '2-digit',
	hour: '2-digit',
	minute: '2-digit',
	second: '2-digit',
	hourCycle: 'h23'
});

function wallClockParts(instant: Date) {
	const parts = Object.fromEntries(
		wallClock.formatToParts(instant).map((part) => [part.type, part.value])
	);
	return {
		year: Number(parts.year),
		month: Number(parts.month),
		day: Number(parts.day),
		hour: Number(parts.hour),
		minute: Number(parts.minute),
		second: Number(parts.second)
	};
}

/** The Asia/Bangkok calendar day of an instant, as YYYY-MM-DD. */
export function dateBkk(instant: Date): string {
	const { year, month, day } = wallClockParts(instant);
	return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** The Asia/Bangkok hour of an instant, 0 to 23. */
export function hourBkk(instant: Date): number {
	return wallClockParts(instant).hour;
}

/** The calendar day `days` after `day`, both YYYY-MM-DD. */
export function addDays(day: string, days: number): string {
	return new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

/** The hourly Scheduled Slot a fetch started at `now` belongs to: the top of its Asia/Bangkok hour. */
export function hourlySlotAt(now: Date): Date {
	const { minute, second } = wallClockParts(now);
	return new Date((Math.floor(now.getTime() / 1000) - minute * 60 - second) * 1000);
}

const SLOT_HOURS = [18, 6] as const;

/** The Scheduled Slot a fetch started at `now` belongs to: the latest 06:00 or 18:00 at or before it. */
export function scheduledSlotAt(now: Date): Date {
	const local = wallClockParts(now);
	const localAsUtc = Date.UTC(
		local.year,
		local.month - 1,
		local.day,
		local.hour,
		local.minute,
		local.second
	);
	const offsetMs = localAsUtc - Math.floor(now.getTime() / 1000) * 1000;
	for (const dayBack of [0, 1]) {
		for (const hour of SLOT_HOURS) {
			const slot = Date.UTC(local.year, local.month - 1, local.day - dayBack, hour) - offsetMs;
			if (slot <= now.getTime()) return new Date(slot);
		}
	}
	throw new Error('unreachable: 18:00 of the previous day is always before now');
}
