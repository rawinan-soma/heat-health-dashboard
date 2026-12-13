/**
 * The clock the web server and the fetch entry run on. Setting FIXED_NOW (an ISO time) stops it at
 * that instant, so an e2e run sees the same Asia/Bangkok day from the fetch to the last page
 * request whenever it starts. Production leaves FIXED_NOW unset.
 */
export function clockFromEnv(env: Record<string, string | undefined> = process.env): () => Date {
	const fixed = env.FIXED_NOW;
	if (!fixed) return () => new Date();
	const instant = new Date(fixed);
	if (Number.isNaN(instant.getTime())) throw new Error(`FIXED_NOW is not a time: ${fixed}`);
	return () => new Date(instant);
}
