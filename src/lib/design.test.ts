import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { mapLevels } from './map-level.ts';

function luminance(hex: string) {
	const [r, g, b] = [1, 3, 5].map((i) => {
		const c = parseInt(hex.slice(i, i + 2), 16) / 255;
		return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
	});
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** The WCAG 2.2 contrast ratio of two sRGB colours. */
function contrast(a: string, b: string) {
	const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
	return (light + 0.05) / (dark + 0.05);
}

/** The rows of DESIGN.md's Risk Level table: level, fill, badge text, contrast, tint. */
const designRows = readFileSync('DESIGN.md', 'utf8')
	.split('\n')
	.map((line) => line.split('|').map((cell) => cell.trim().replaceAll('`', '')))
	.filter((cells) => cells.length === 7 && /^#\w{6}$/.test(cells[2]) && cells[4].endsWith(':1'))
	.map(([, label, color, ink, ratio, tint]) => ({
		label,
		color,
		ink,
		ratio: ratio.slice(0, -2),
		tint
	}));

describe('Risk Level colours', () => {
	it('DESIGN.md lists every level with the colours the page uses', () => {
		expect(designRows).toEqual(
			mapLevels.map(({ label, color, ink, tint }) => ({
				label,
				color,
				ink,
				ratio: contrast(color, ink).toFixed(2),
				tint
			}))
		);
	});

	it.each(mapLevels)('the $label badge passes WCAG AA for normal text', ({ color, ink }) => {
		expect(contrast(color, ink)).toBeGreaterThanOrEqual(4.5);
	});

	it.each(mapLevels)('text on the $label tint passes WCAG AA', ({ tint }) => {
		expect(contrast('#1a1d21', tint)).toBeGreaterThanOrEqual(4.5);
		expect(contrast('#555d66', tint)).toBeGreaterThanOrEqual(4.5);
	});

	it('no theme token in app.css reuses a level fill', () => {
		const tokens =
			readFileSync('src/app.css', 'utf8')
				.toLowerCase()
				.match(/#[0-9a-f]{6}/g) ?? [];
		const fills = mapLevels.map(({ color }) => color);
		expect(tokens.filter((hex) => fills.includes(hex))).toEqual([]);
	});
});
