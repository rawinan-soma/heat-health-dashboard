import { spawn } from 'node:child_process';

export type ProcessResult = { status: number | null; stdout: string; stderr: string };

/** Runs a TypeScript module or inline module code in a separate Node process. */
export function runNode(args: string[], env: Record<string, string> = {}): Promise<ProcessResult> {
	return new Promise((resolve) => {
		const child = spawn(process.execPath, args, { env: { PATH: process.env.PATH, ...env } });
		let stdout = '';
		let stderr = '';
		child.stdout.setEncoding('utf8').on('data', (chunk) => (stdout += chunk));
		child.stderr.setEncoding('utf8').on('data', (chunk) => (stderr += chunk));
		child.on('close', (status) => resolve({ status, stdout, stderr }));
	});
}
