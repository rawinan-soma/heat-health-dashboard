import { describe, expect, it } from 'vitest';
import { placeTooltip } from './tooltip-placement.ts';

const box = { width: 300, height: 500 };
const tooltip = { width: 160, height: 90 };

describe('placeTooltip', () => {
	it('centres the tooltip above the anchor when it fits', () => {
		expect(placeTooltip({ x: 150, y: 250 }, tooltip, box)).toEqual({ left: 70, top: 148 });
	});

	it('moves the tooltip below an anchor near the top edge', () => {
		expect(placeTooltip({ x: 150, y: 40 }, tooltip, box)).toEqual({ left: 70, top: 52 });
	});

	it('keeps the tooltip inside the left and right edges', () => {
		expect(placeTooltip({ x: 10, y: 250 }, tooltip, box).left).toBe(0);
		expect(placeTooltip({ x: 295, y: 250 }, tooltip, box).left).toBe(140);
	});

	it('keeps the tooltip inside the bottom edge when it goes below the anchor', () => {
		const tall = { width: 160, height: 480 };
		expect(placeTooltip({ x: 150, y: 400 }, tall, box).top).toBe(20);
	});

	it('pins a tooltip wider than the box to its left edge', () => {
		expect(placeTooltip({ x: 150, y: 250 }, { width: 400, height: 90 }, box).left).toBe(0);
	});
});
