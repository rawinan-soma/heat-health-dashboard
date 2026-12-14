import { riskLevels, type RiskLevel } from './heat-index.ts';

/**
 * How a Province is coloured on the map: its Risk Level, normal (a Province Heat Index below the
 * lowest band, ปกติ) or no data.
 */
export type MapLevel = RiskLevel | 'normal' | 'no-data';

const labels: Record<MapLevel, string> = {
	'extreme-danger': 'อันตรายมาก',
	danger: 'อันตราย',
	warning: 'เตือนภัย',
	watch: 'เฝ้าระวัง',
	normal: 'ปกติ',
	'no-data': 'ไม่มีข้อมูล'
};

/** The colours mark levels only and are used for nothing else. */
const colors: Record<MapLevel, string> = {
	'extreme-danger': '#d32f2f',
	danger: '#f57c00',
	warning: '#fbc02d',
	watch: '#7cb342',
	normal: '#cfd4da',
	'no-data': '#8f969e'
};

/** A value in °C as the page shows it, with one decimal place. */
export const celsius = (value: number) => `${value.toFixed(1)} °C`;

/** Each band's range runs from its minimum to just below the next band, at the 0.1 °C rounding. */
function bandRange(index: number): string {
	const { min } = riskLevels[index];
	if (index === 0) return `≥ ${celsius(min)}`;
	return `${min.toFixed(1)}–${celsius(riskLevels[index - 1].min - 0.1)}`;
}

/** Legend order, highest first. */
export const mapLevels: readonly {
	level: MapLevel;
	label: string;
	range: string;
	color: string;
}[] = [
	...riskLevels.map(({ level }, index) => ({
		level,
		label: labels[level],
		range: bandRange(index),
		color: colors[level]
	})),
	{
		level: 'normal',
		label: labels.normal,
		range: `< ${celsius(riskLevels[riskLevels.length - 1].min)}`,
		color: colors.normal
	},
	{ level: 'no-data', label: labels['no-data'], range: '', color: colors['no-data'] }
];

export const mapLevelStyle = Object.fromEntries(mapLevels.map((entry) => [entry.level, entry])) as {
	[L in MapLevel]: (typeof mapLevels)[number];
};

export function mapLevelOf(reading: { riskLevel: RiskLevel | null } | null): MapLevel {
	if (!reading) return 'no-data';
	return reading.riskLevel ?? 'normal';
}
