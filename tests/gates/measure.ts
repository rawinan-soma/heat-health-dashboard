import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { gzipSync } from 'node:zlib';

/** Every WCAG 2.0, 2.1 and 2.2 rule at level A and AA that axe-core has. */
export const WCAG_22_AA = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

/** The budgets of #24, in gzip bytes. A KB is 1,000 bytes, the stricter reading. */
export const JS_BUDGET = 150_000;
export const PAGE_BUDGET = 400_000;

/** axe-core's WCAG 2.2 AA violations on the page as it is now, with the elements each names. */
export async function axeViolations(page: Page) {
	const results = await new AxeBuilder({ page }).withTags(WCAG_22_AA).analyze();
	return results.violations.map(({ id, impact, help, nodes }) => ({
		id,
		impact,
		help,
		targets: nodes.map((node) => node.target.join(' '))
	}));
}

export type Loaded = { url: string; type: string; gzipBytes: number };

/**
 * Loads `/` and returns every resource the page loaded, each gzipped at level 9 as the Node server
 * precompresses its assets. body() is the decoded body, whatever encoding the server sent.
 */
export async function loadWeighed(page: Page) {
	const responses: Promise<Loaded>[] = [];
	page.on('response', (response) =>
		responses.push(
			response.body().then((body) => ({
				url: new URL(response.url()).pathname,
				type: response.request().resourceType(),
				gzipBytes: gzipSync(body, { level: 9 }).length
			}))
		)
	);
	await page.goto('/', { waitUntil: 'networkidle' });
	const loaded = await Promise.all(responses);
	const sum = (items: Loaded[]) => items.reduce((total, item) => total + item.gzipBytes, 0);
	return {
		loaded,
		javaScript: sum(loaded.filter((item) => item.type === 'script')),
		page: sum(loaded)
	};
}
