import { riskLevels, type RiskLevel } from './heat-index.ts';
import type { Dashboard, RankedProvince } from './server/dashboard.ts';

/** A national card of one Risk Level: how many Provinces are at it today, null when unknown. */
export type LevelCard = { level: RiskLevel; provinces: number | null };

/**
 * The two highest Risk Levels with a Province today, higher first. With fewer than two, the pair of
 * neighbouring levels that ends at the one present, or at the lowest when every reading is ปกติ, so
 * a card may say 0. Without any reading, the highest pair, unknown.
 */
export function levelCards(levelCounts: Dashboard['levelCounts']): readonly [LevelCard, LevelCard] {
	const cards = riskLevels.map(({ level }) => ({ level, provinces: levelCounts[level] }));
	const [first, second] = cards.filter(({ provinces }) => provinces > 0);
	if (second) return [first, second];
	if (!first && levelCounts.normal === 0) {
		return [
			{ level: cards[0].level, provinces: null },
			{ level: cards[1].level, provinces: null }
		];
	}
	const last = first ? Math.max(cards.indexOf(first), 1) : cards.length - 1;
	return [cards[last - 1], cards[last]];
}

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
