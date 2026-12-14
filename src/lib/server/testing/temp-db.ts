import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { onTestFinished } from 'vitest';

/** A path for a fresh SQLite file that is removed when the test ends. */
export function tempDbPath(): string {
	const dir = mkdtempSync(join(tmpdir(), 'heat-health-test-'));
	onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
	return join(dir, 'test.db');
}
