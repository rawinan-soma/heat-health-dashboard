// PROTOTYPE: node prototypes/user-feedback-2/build.mjs writes the page as one file, index.html.
import { svelte } from '@sveltejs/vite-plugin-svelte';
import tailwindcss from '@tailwindcss/vite';
import { writeFileSync } from 'node:fs';
import { build } from 'vite';
const here = import.meta.dirname;
const { output } = await build({
	configFile: false,
	root: here,
	logLevel: 'warn',
	plugins: [tailwindcss(), svelte({ configFile: false })],
	build: {
		write: false,
		assetsInlineLimit: 1e8,
		cssCodeSplit: false,
		rollupOptions: { input: `${here}/main.ts`, output: { format: 'es' } }
	}
});
const js = output.find((o) => o.type === 'chunk').code.replaceAll('</script', '<\\/script');
const css = output.find((o) => o.fileName.endsWith('.css')).source;
writeFileSync(
	`${here}/index.html`,
	`<!doctype html><html lang="th" data-theme="heat"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Prototype: feedback รอบ 2</title><style>${css}</style></head><body><script type="module">${js}</script></body></html>`
);
