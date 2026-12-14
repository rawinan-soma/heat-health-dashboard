<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';

	let {
		tag = 'article',
		class: className = '',
		children,
		...rest
	}: { tag?: 'article' | 'section'; children: Snippet } & HTMLAttributes<HTMLElement> = $props();
</script>

<svelte:element this={tag} {...rest} class="card {className}">
	{@render children()}
</svelte:element>

<style>
	.card {
		padding: 0.75rem 1rem;
		border: 1px solid #dde1e6;
		border-radius: 0.625rem;
		background: #fff;
	}
</style>
