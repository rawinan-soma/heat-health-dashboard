import { expect, test } from '@playwright/test';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { points } from '../../src/lib/reference/index.ts';
import { FETCHED_NOW, FULL_DATABASE_PATH, RENDER_TIME_PORT } from '../e2e/database.ts';

/** The render-time limit of #24 for `/`, in milliseconds. */
const LIMIT_MS = 500;

/** Fresh servers, each timed on its first request: a cold process with a cold page cache. */
const COLD_STARTS = 3;
/** Requests timed on the last server once its cache holds the page's data. */
const WARM_REQUESTS = 20;
const PAGE_URL = `http://127.0.0.1:${RENDER_TIME_PORT}/`;

const median = (values: number[]) => [...values].sort((a, b) => a - b)[values.length >> 1];

async function startServer() {
	const server = spawn(process.execPath, ['build'], {
		env: {
			PATH: process.env.PATH,
			HOST: '127.0.0.1',
			PORT: String(RENDER_TIME_PORT),
			DATABASE_PATH: FULL_DATABASE_PATH,
			FIXED_NOW: FETCHED_NOW.toISOString()
		},
		stdio: ['ignore', 'pipe', 'inherit']
	});
	// adapter-node prints this line once it listens. Waiting for it, not polling, leaves the
	// page unrequested until the timed request.
	await new Promise<void>((resolve, reject) => {
		server.stdout.setEncoding('utf8').on('data', (chunk: string) => {
			if (chunk.includes('Listening on')) resolve();
		});
		server.on('exit', (code) => reject(new Error(`the server exited with ${code}`)));
	});
	return {
		async stop() {
			server.kill();
			if (server.exitCode === null) await once(server, 'exit');
		}
	};
}

async function timedRender() {
	const started = performance.now();
	const response = await fetch(PAGE_URL);
	await response.text();
	const ms = performance.now() - started;
	expect(response.status).toBe(200);
	return ms;
}

test(`the server renders / within ${LIMIT_MS} ms on all ${points.length} Points`, async () => {
	const cold: number[] = [];
	const warm: number[] = [];
	for (let start = 0; start < COLD_STARTS; start++) {
		const server = await startServer();
		try {
			cold.push(await timedRender());
			if (start === COLD_STARTS - 1) {
				for (let n = 0; n < WARM_REQUESTS; n++) warm.push(await timedRender());
				const health = await (await fetch(`${PAGE_URL}health`)).json();
				expect(health, 'every Province has data').toMatchObject({
					status: 'ok',
					missingProvinces: 0
				});
			}
		} finally {
			await server.stop();
		}
	}
	const round = (values: number[]) => values.map((ms) => Math.round(ms)).join(' ');
	console.log(`render of / in ms, cold: ${round(cold)}; warm: ${round(warm)}`);
	expect(median(cold), 'median first render of a fresh server, ms').toBeLessThanOrEqual(LIMIT_MS);
	expect(median(warm), 'median render with the page cache warm, ms').toBeLessThanOrEqual(LIMIT_MS);
});
