import { spawn } from 'node:child_process';
import { once } from 'node:events';

/** Starts the built server with `env`, and answers once it listens. */
export async function startServer(env: { PORT: string } & Record<string, string>) {
	const server = spawn(process.execPath, ['build'], {
		env: { PATH: process.env.PATH, HOST: '127.0.0.1', ...env },
		stdio: ['ignore', 'pipe', 'inherit']
	});
	// adapter-node prints this line once it listens. Waiting for it, not polling, leaves the
	// page unrequested until the first timed request of the render-time gate.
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
