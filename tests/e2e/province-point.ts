import type { Page } from '@playwright/test';

/**
 * A point inside the Province's shape, in page coordinates, or null if none is hit: the centre of
 * its box may miss it. The e2e tests and the verify skill's driver both click Provinces through it.
 */
export async function pointInsideProvince(page: Page, provCode: string) {
	const province = page.locator(`path[data-prov-code="${provCode}"]`);
	return province.evaluate((node) => {
		// Not Playwright's scrollIntoViewIfNeeded: after it, WebKit at times jumps back to the old
		// scroll position on the next mouse press, however long the test waits, and the press misses.
		node.scrollIntoView({ block: 'nearest', behavior: 'instant' });
		const path = node as SVGPathElement;
		const svg = path.ownerSVGElement!;
		const box = path.getBBox();
		const matrix = path.getScreenCTM()!;
		const hits: { x: number; y: number }[] = [];
		for (let y = 0.5; y < 20; y++) {
			for (let x = 0.5; x < 20; x++) {
				const local = svg.createSVGPoint();
				local.x = box.x + (box.width * x) / 20;
				local.y = box.y + (box.height * y) / 20;
				const screen = local.matrixTransform(matrix);
				// Some browsers round mouse coordinates to whole pixels.
				const hit = { x: Math.round(screen.x), y: Math.round(screen.y) };
				if (document.elementFromPoint(hit.x, hit.y) === path) hits.push(hit);
			}
		}
		return hits[Math.floor(hits.length / 2)] ?? null;
	});
}
