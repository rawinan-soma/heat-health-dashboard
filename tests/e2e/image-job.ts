import { copyFile, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { META_FILE, temporaryName } from '../../src/lib/server/dashboard-image.ts';
import { runNode } from '../../src/lib/server/testing/spawn.ts';
import { FETCHED_NOW, IMAGE_FILE_NAME } from './database.ts';

/** Copies the image the job made, and its metadata, into another image folder. */
export async function copyImage(from: string, to: string) {
	await mkdir(to, { recursive: true });
	for (const name of [META_FILE, IMAGE_FILE_NAME]) await copyFile(join(from, name), join(to, name));
}

/**
 * What a job that crashed between writing a file and renaming it into place leaves: here the image
 * of the slot before, a name the next run does not write itself.
 */
export async function leaveTemporaryFile(dir: string) {
	await mkdir(dir, { recursive: true });
	await writeFile(join(dir, temporaryName('heat-health-2026-12-12-1800.jpg')), 'half a JPG');
}

/** Runs the job entry on the servers' stopped clock. */
export function runDashboardImage(env: Record<string, string>) {
	return runNode(['src/jobs/dashboard-image.ts'], {
		...browserEnv(),
		FIXED_NOW: FETCHED_NOW.toISOString(),
		...env
	});
}

/** Where Playwright finds its browsers, for the entry's process, which gets no other environment. */
function browserEnv(): Record<string, string> {
	const { HOME, PLAYWRIGHT_BROWSERS_PATH } = process.env;
	return {
		...(HOME ? { HOME } : {}),
		...(PLAYWRIGHT_BROWSERS_PATH ? { PLAYWRIGHT_BROWSERS_PATH } : {})
	};
}
