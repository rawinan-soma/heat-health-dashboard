import { spawnSync } from 'node:child_process';
import {
	appendFileSync,
	chmodSync,
	copyFileSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	statSync,
	writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

// The real ops/deploy.sh in a server folder of its own. Fakes on the PATH stand in for Docker, df,
// systemctl and ops/backup.sh, and keep the server's state in files under `world`.
const APP = 'ghcr.io/rawinan-soma/heat-health-dashboard';
const A = 'sha-aaaaaaa';
const B = 'sha-bbbbbbb';

const DOCKER = `#!/usr/bin/env bash
cd "$WORLD"
tag=$(sed -n 's/^IMAGE_TAG=//p' server/.env)
case "$*" in
	'buildx imagetools inspect '*) [ -f ordered ] && cat ordered ;;
	*' pull '*) echo "pull $IMAGE_TAG" >>log; [ ! -f no-pull ] || exit 1
		printf '%s\\n' "${APP}:$IMAGE_TAG" "${APP}/dashboard-image:$IMAGE_TAG" >>images; sort -u -o images images ;;
	'compose up '*) echo "up $tag" >>log; echo "$tag" >web
		[ ! -f "unhealthy-$tag" ] ;;
	'compose exec '*) cat "health-$(cat web)" 2>/dev/null || echo 200 ;;
	'compose logs '*) ;;
	'image ls '*) cat images ;;
	'image rm '*) grep -vxF "$3" images >images.new; mv images.new images ;;
	*) echo "unexpected: docker $*" >&2; exit 99 ;;
esac
`;
const BACKUP = `#!/usr/bin/env bash
echo "backup by $(sed -n 's/^IMAGE_TAG=//p' "$WORLD/server/.env")" >>"$WORLD/log"
[ ! -f "$WORLD/no-backup" ]
`;

let world: string;
const file = (name: string) => path.join(world, name);
const read = (name: string) => readFileSync(file(name), 'utf8');
const put = (name: string, text = '') => writeFileSync(file(name), text);
const executable = (name: string, text: string) => {
	put(name, text);
	chmodSync(file(name), 0o755);
};
const order = (tag: string) => put('ordered', `${tag.slice(4).padEnd(40, '0')}\n`);
const log = () => (existsSync(file('log')) ? read('log').trim().split('\n') : []);
const deploy = () => {
	const { status, stdout, stderr } = spawnSync(file('server/ops/deploy.sh'), {
		encoding: 'utf8',
		env: {
			PATH: `${file('bin')}:${process.env.PATH}`,
			WORLD: world,
			STATE_DIRECTORY: file('state')
		}
	});
	return { status, output: stdout + stderr };
};
const serverRuns = () => ({
	env: /^IMAGE_TAG=(.*)$/m.exec(read('server/.env'))?.[1],
	web: read('web').trim()
});

beforeEach(() => {
	world = mkdtempSync(path.join(tmpdir(), 'deploy-'));
	mkdirSync(file('bin'));
	mkdirSync(file('server/ops'), { recursive: true });
	copyFileSync('ops/deploy.sh', file('server/ops/deploy.sh'));
	executable('bin/docker', DOCKER);
	executable('bin/df', '#!/bin/sh\necho Avail; cat "$WORLD/free"\n');
	executable('bin/systemctl', '#!/bin/sh\necho "systemctl $*" >>"$WORLD/log"\n');
	executable('server/ops/backup.sh', BACKUP);
	put('server/.env', `TMD_NWP_TOKEN=made-up\nIMAGE_TAG=${A}\nSITE_URL=\n`);
	chmodSync(file('server/.env'), 0o600);
	put('web', `${A}\n`);
	put('free', '9G\n');
	put('images', `${APP}:${A}\n${APP}/dashboard-image:${A}\npostgres:18\n`);
	order(A);
});
afterEach(() => rmSync(world, { recursive: true, force: true }));

describe('ops/deploy.sh', () => {
	it('does and says nothing while the ordered version runs', () => {
		expect(deploy()).toEqual({ status: 0, output: '' });
		expect(log()).toEqual([]);
	});

	it('pulls, backs up with the old version, switches and makes the image again', () => {
		order(B);
		expect(deploy().status).toBe(0);
		expect(log()).toEqual([
			`pull ${B}`,
			`backup by ${A}`,
			`up ${B}`,
			'systemctl start heat-health-dashboard-image.service'
		]);
		expect(read('server/.env')).toBe(`TMD_NWP_TOKEN=made-up\nIMAGE_TAG=${B}\nSITE_URL=\n`);
		expect(statSync(file('server/.env')).mode & 0o777).toBe(0o600);
		expect(deploy()).toEqual({ status: 0, output: '' });
	});

	it.each([
		['web does not become healthy', () => put(`unhealthy-${B}`)],
		['/health falls from 200 to 503', () => put(`health-${B}`, '503\n')],
		['/health answers 500', () => put(`health-${B}`, '500\n')]
	])('goes back and does not try that version again when %s', (_, breakIt) => {
		breakIt();
		order(B);
		expect(deploy().status).toBe(1);
		expect(serverRuns()).toEqual({ env: A, web: A });
		expect(read('images')).not.toContain(B);

		const before = log();
		const again = deploy();
		expect(again.status).toBe(1);
		expect(again.output).toContain(`${B} failed its check before`);
		expect(log()).toEqual(before);
	});

	it('tries a refused version again after the running one was ordered in between', () => {
		put(`unhealthy-${B}`);
		order(B);
		deploy();
		rmSync(file(`unhealthy-${B}`));
		order(A);
		expect(deploy().status).toBe(0);
		order(B);
		expect(deploy().status).toBe(0);
		expect(serverRuns()).toEqual({ env: B, web: B });
	});

	it('accepts a 503 that the old version answered too', () => {
		put(`health-${A}`, '503\n');
		put(`health-${B}`, '503\n');
		order(B);
		expect(deploy().status).toBe(0);
		expect(serverRuns()).toEqual({ env: B, web: B });
	});

	it.each([
		['GHCR does not answer', () => rmSync(file('ordered')), []],
		['the tag names no commit', () => put('ordered', '$(touch x)\n'), []],
		['the disk is nearly full', () => put('free', '2G\n'), []],
		['the pull fails', () => put('no-pull'), [`pull ${B}`]],
		['the backup fails', () => put('no-backup'), [`pull ${B}`, `backup by ${A}`]]
	])('leaves the site alone when %s', (_, breakIt, done) => {
		order(B);
		breakIt();
		const { status, output } = deploy();
		expect(status).toBe(1);
		expect(output).toContain('deploy: ERROR:');
		expect(log()).toEqual(done);
		expect(serverRuns()).toEqual({ env: A, web: A });
	});

	it('goes back first after a deploy that was cut off, then deploys the order', () => {
		mkdirSync(file('state'));
		put('state/previous', `${A}\n`);
		put('server/.env', `IMAGE_TAG=${B}\n`);
		put('web', `${B}\n`);
		order(B);
		expect(deploy().status).toBe(0);
		expect(log().slice(0, 4)).toEqual([`up ${A}`, `pull ${B}`, `backup by ${A}`, `up ${B}`]);
		expect(serverRuns()).toEqual({ env: B, web: B });
	});

	it('keeps the images of the last 3 versions and touches no other image', () => {
		appendFileSync(file('images'), `${APP}:sha-0000001\n`);
		for (const tag of [B, 'sha-ccccccc', 'sha-ddddddd']) {
			order(tag);
			expect(deploy().status).toBe(0);
		}
		expect(read('images').trim().split('\n').sort()).toEqual(
			[B, 'sha-ccccccc', 'sha-ddddddd']
				.flatMap((tag) => [`${APP}:${tag}`, `${APP}/dashboard-image:${tag}`])
				.concat('postgres:18')
				.sort()
		);
	});
});
