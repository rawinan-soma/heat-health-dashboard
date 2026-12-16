import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { points } from '../../../reference/index.ts';
import { openDb } from '../../db/client.ts';
import { simulateHourly, type Answer } from './hourly-sim.ts';
import { HOUR, SECOND } from './units.ts';

/**
 * Which Points the job reaches when TMD is too slow for all 77 in one slot. The order of an attempt
 * depends on the slot and the attempt alone and treats every Point alike, so 77 positions of the
 * hanging Points, or 77 slots in a row to start from, are every case.
 */

/** 00:00 Asia/Bangkok on 2026-12-16. */
const midnight = Date.parse('2026-12-15T17:00:00Z');
const positions = points.map((_, i) => i);

beforeEach(() => void vi.spyOn(console, 'log').mockImplementation(() => {}));
afterEach(() => void vi.restoreAllMocks());

/** The Points with no value after `count` hourly slots from `firstSlot` on an empty database. */
async function neverFetched(
	firstSlot: number,
	count: number,
	answer: (pointId: string | undefined) => Answer
): Promise<string[]> {
	const jobs = Array.from({ length: count }, (_, i) => ({
		name: `job ${i + 1}`,
		startsAt: firstSlot + i * HOUR
	}));
	const { stored } = await simulateHourly({
		db: openDb(':memory:'),
		jobs,
		answers: ({ asks }) => [answer(asks?.pointId)],
		choose: () => 0
	});
	const { fetches } = stored.at(-1)!;
	return points.map((point) => point.dist_code).filter((id) => !fetches.has(id));
}

it('every Point that answers is fetched in any two slots, wherever 20 others in a row hang', async () => {
	for (const start of positions) {
		const hanging = new Set(
			Array.from({ length: 20 }, (_, i) => points[(start + i) % points.length].dist_code)
		);
		const missing = await neverFetched(midnight, 2, (pointId) =>
			pointId !== undefined && hanging.has(pointId)
				? { label: 'a hang', kind: 'hang' }
				: { label: 'ok', kind: 'ok', takesMs: SECOND }
		);
		const starved = missing.filter((id) => !hanging.has(id));
		expect(starved, `with the 20 Points from number ${start + 1} hanging`).toEqual([]);
	}
}, 120_000);

it.each([
	[12, 2],
	[29, 3]
])(
	'every Point is fetched when each request takes %i s, in any %i slots',
	async (seconds, count) => {
		for (const offset of positions) {
			const firstSlot = midnight + offset * HOUR;
			const missing = await neverFetched(firstSlot, count, () => ({
				label: 'ok',
				kind: 'ok',
				takesMs: seconds * SECOND
			}));
			expect(missing, `from slot number ${offset + 1}`).toEqual([]);
		}
	},
	120_000
);
