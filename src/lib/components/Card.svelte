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
		min-width: 0;
		height: 100%;
		padding: 0.75rem 1rem 1rem;
		border: 1px solid var(--color-line);
		border-radius: var(--radius-box);
		background: var(--color-base-100);
	}
	/* A section's title band, as in the mockup: navy with white text across the card's top. */
	.card :global(.band) {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		min-height: 3.625rem;
		margin: -0.75rem -1rem 0.75rem;
		padding: 0.5rem 1rem;
		border-radius: calc(var(--radius-box) - 1px) calc(var(--radius-box) - 1px) 0 0;
		background: var(--color-primary);
		color: var(--color-primary-content);
		font-size: 1rem;
		font-weight: 600;
		line-height: 1.4;
	}
	.card :global(.band h2) {
		flex: 1;
		min-width: 0;
	}
	.card :global(.band small) {
		display: block;
		font-size: 0.8125rem;
		font-weight: 400;
	}
	.card :global(.band svg) {
		flex: none;
	}
</style>
