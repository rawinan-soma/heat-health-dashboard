<script lang="ts">
	import Info from '@lucide/svelte/icons/info';
	import { levelRanges, type Explanation } from '../explanations.ts';
	import { mapLevelStyle } from '../map-level.ts';
	import Modal from './Modal.svelte';

	let {
		explanation,
		about = explanation.title
	}: {
		explanation: Explanation;
		/** The number it explains, where the title of the dialog does not name it. */
		about?: string;
	} = $props();

	let button = $state<HTMLButtonElement>();
	let open = $state(false);
</script>

<button
	bind:this={button}
	class="info"
	type="button"
	aria-haspopup="dialog"
	aria-label="คำอธิบาย: {about}"
	onclick={() => (open = true)}
>
	<Info size={20} aria-hidden="true" />
</button>

{#if open}
	<Modal title={explanation.title} opener={button} onclose={() => (open = false)}>
		{#snippet children(titleId)}
			<!-- The keyboard scrolls a text taller than the screen only from inside it. -->
			<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
			<div class="text" role="group" aria-labelledby={titleId} tabindex="0">
				{#each explanation.parts as part, index (index)}
					{#if part.kind === 'steps'}
						<ol>
							{#each part.steps as step (step)}<li>{step}</li>{/each}
						</ol>
					{:else if part.kind === 'level-ranges'}
						<ul>
							{#each levelRanges as { level, label, range } (level)}
								<li>
									<span class="swatch" style:background={mapLevelStyle[level].color}></span>
									{label} <span class="range">{range}</span>
								</li>
							{/each}
						</ul>
					{:else}
						<p class:caution={part.kind === 'caution'}>{part.text}</p>
					{/if}
				{/each}
			</div>
		{/snippet}
	</Modal>
{/if}

<style>
	.info {
		position: relative;
		display: inline-grid;
		flex: none;
		place-items: center;
		width: 2rem;
		height: 2rem;
		border-radius: 999px;
		color: inherit;
		cursor: pointer;
	}
	.info:hover {
		background: color-mix(in srgb, currentColor 15%, transparent);
	}
	/* The colour of the icon shows on whatever the button lies on. */
	.info:focus-visible {
		outline-color: currentColor;
		outline-offset: -1px;
	}
	/* A finger gets 44 px without moving what is around the button. */
	@media (pointer: coarse) {
		.info::after {
			position: absolute;
			inset: -0.375rem;
			content: '';
		}
	}
	.text {
		display: grid;
		gap: 0.75rem;
		padding: 0.75rem 0.25rem 0;
		line-height: 1.6;
	}
	.text:focus-visible {
		outline-offset: -3px;
	}
	ol {
		display: grid;
		gap: 0.5rem;
		padding-left: 1.25rem;
		list-style: decimal;
	}
	ul {
		display: grid;
		gap: 0.25rem;
	}
	ul li {
		display: flex;
		gap: 0.5rem;
		align-items: center;
	}
	.swatch {
		flex: none;
		width: 1.125rem;
		height: 1.125rem;
		border-radius: 0.25rem;
	}
	.range {
		color: var(--color-muted);
	}
	.caution {
		padding: 0.5rem 0.75rem;
		border-radius: var(--radius-field);
		background: var(--color-secondary);
	}
</style>
