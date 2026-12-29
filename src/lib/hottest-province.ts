import type { RankedProvince } from './server/dashboard.ts';

/**
 * The first Province of the Province Ranking, and how many others have the same rounded Province
 * Heat Index. Null when no Province has a reading.
 */
export function hottestProvince(
	ranking: RankedProvince[]
): { province: RankedProvince; tied: number } | null {
	const [province, ...others] = ranking;
	if (!province) return null;
	const { provinceHeatIndex } = province.reading;
	const tied = others.filter(({ reading }) => reading.provinceHeatIndex === provinceHeatIndex);
	return { province, tied: tied.length };
}
