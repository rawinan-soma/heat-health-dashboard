/**
 * A stateless explorer: it runs a scenario again and again, and each run takes a different path
 * through the scenario's choices, until every path has run. A scenario calls `choose` with the
 * labels of its options wherever more than one thing could happen next (which process goes, what
 * TMD answers, when a request comes). A path is the list of options taken, so a failing
 * run is reported as that list, in the scenario's own words.
 */

/** Picks one of `options` and returns its index. One option is taken without a choice. */
export type Choose = (options: readonly string[]) => number;

export type Scenario = (choose: Choose) => void | Promise<void>;

class ScheduleFailure extends Error {}

/** Runs `scenario` on every path. It throws on the first failing run, with the path. */
export async function explore(scenario: Scenario): Promise<{ runs: number }> {
	const stack: { taken: number; count: number }[] = [];
	let runs = 0;
	for (;;) {
		runs++;
		let depth = 0;
		const path: string[] = [];
		const choose: Choose = (labels) => {
			if (labels.length === 0) throw new Error('a choice needs at least one option');
			if (depth === stack.length) stack.push({ taken: 0, count: labels.length });
			const frame = stack[depth++];
			if (frame.count !== labels.length) {
				throw new Error(
					`the scenario is not deterministic: ${labels.length} options at step ${depth}`
				);
			}
			if (labels.length > 1) path.push(labels[frame.taken]);
			return frame.taken;
		};
		try {
			await scenario(choose);
		} catch (error) {
			throw new ScheduleFailure(describePath(path, error), { cause: error });
		}
		stack.length = depth;
		while (stack.length && stack.at(-1)!.taken + 1 >= stack.at(-1)!.count) stack.pop();
		if (stack.length === 0) return { runs };
		stack.at(-1)!.taken++;
	}
}

function describePath(path: string[], error: unknown): string {
	const message = error instanceof Error ? error.message : String(error);
	const steps = path.length ? path.map((step, i) => `  ${i + 1}. ${step}`).join('\n') : '  (none)';
	return `${message}\npath:\n${steps}`;
}
