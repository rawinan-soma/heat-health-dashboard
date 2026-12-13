import type { RiskLevel } from './heat-index.ts';

/** How a Province is coloured on the map: its Risk Level, normal (below 27.0) or no data. */
export type MapLevel = RiskLevel | 'normal' | 'no-data';

/** Legend order, highest first. The colours mark levels only and are used for nothing else. */
export const mapLevels: readonly {
	level: MapLevel;
	label: string;
	range: string;
	color: string;
}[] = [
	{ level: 'extreme-danger', label: 'อันตรายมาก', range: '≥ 52.0 °C', color: '#d32f2f' },
	{ level: 'danger', label: 'อันตราย', range: '42.0–51.9 °C', color: '#f57c00' },
	{ level: 'warning', label: 'เตือนภัย', range: '33.0–41.9 °C', color: '#fbc02d' },
	{ level: 'watch', label: 'เฝ้าระวัง', range: '27.0–32.9 °C', color: '#7cb342' },
	{ level: 'normal', label: 'ปกติ', range: '< 27.0 °C', color: '#cfd4da' },
	{ level: 'no-data', label: 'ไม่มีข้อมูล', range: '', color: '#8f969e' }
];

export const mapLevelStyle = Object.fromEntries(mapLevels.map((entry) => [entry.level, entry])) as {
	[L in MapLevel]: (typeof mapLevels)[number];
};

export function mapLevelOf(reading: { riskLevel: RiskLevel | null } | null): MapLevel {
	if (!reading) return 'no-data';
	return reading.riskLevel ?? 'normal';
}
