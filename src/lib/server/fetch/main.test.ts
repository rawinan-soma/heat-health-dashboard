import { describe, expect, it } from 'vitest';
import { runNode } from '../testing/spawn.ts';
import { APP_TABLES, appTablesIn } from '../testing/tables.ts';
import { tempDbPath } from '../testing/temp-db.ts';

const spawnFetchEntry = (env: Record<string, string>) =>
	runNode(['src/lib/server/fetch/main.ts'], env);

describe('fetch entry', () => {
	it('migrates an empty database and exits', async () => {
		const path = tempDbPath();
		const result = await spawnFetchEntry({ DATABASE_PATH: path });
		expect(result).toEqual({ status: 0, stderr: '' });
		expect(appTablesIn(path)).toEqual(APP_TABLES);
	});

	it('fails without DATABASE_PATH', async () => {
		const result = await spawnFetchEntry({});
		expect(result.status).not.toBe(0);
		expect(result.stderr).toContain('DATABASE_PATH is not set');
	});
});
