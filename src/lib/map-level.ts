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

/**
 * Each level's colours, which mark levels only and are used for nothing else: `color` fills the map,
 * the legend swatch and the badge, `ink` is the badge's text on `color`, and `tint` is the
 * background of the level's row in the advice table and of its card. DESIGN.md lists the same
 * values.
 */
const palette: Record<MapLevel, { color: string; ink: string; tint: string }> = {
	'extreme-danger': { color: '#d32f2f', ink: '#ffffff', tint: '#fde4e2' },
	danger: { color: '#f57c00', ink: '#1a1d21', tint: '#fdecdb' },
	warning: { color: '#f9c80e', ink: '#1a1d21', tint: '#fdf5d6' },
	watch: { color: '#7cc242', ink: '#1a1d21', tint: '#edf5e2' },
	normal: { color: '#a9e6fc', ink: '#1a1d21', tint: '#e8f8fe' },
	'no-data': { color: '#8f969e', ink: '#1a1d21', tint: '#f2f4f7' }
};

/** A value in °C as the page shows it, with one decimal place. */
export const celsius = (value: number) => `${value.toFixed(1)} °C`;

/** The highest value of a band under the highest: just below the next band, at the 0.1 °C rounding. */
export const bandMax = (index: number) => riskLevels[index - 1].min - 0.1;

function bandRange(index: number): string {
	const { min } = riskLevels[index];
	if (index === 0) return `≥ ${celsius(min)}`;
	return `${min.toFixed(1)}–${celsius(bandMax(index))}`;
}

/** Legend order, highest first. */
export const mapLevels: readonly {
	level: MapLevel;
	label: string;
	range: string;
	color: string;
	ink: string;
	tint: string;
}[] = [
	...riskLevels.map(({ level }, index) => ({
		level,
		label: labels[level],
		range: bandRange(index),
		...palette[level]
	})),
	{
		level: 'normal',
		label: labels.normal,
		range: `< ${celsius(riskLevels[riskLevels.length - 1].min)}`,
		...palette.normal
	},
	{ level: 'no-data', label: labels['no-data'], range: '', ...palette['no-data'] }
];

export const mapLevelStyle = Object.fromEntries(mapLevels.map((entry) => [entry.level, entry])) as {
	[L in MapLevel]: (typeof mapLevels)[number];
};

export function mapLevelOf(reading: { riskLevel: RiskLevel | null } | null): MapLevel {
	if (!reading) return 'no-data';
	return reading.riskLevel ?? 'normal';
}
