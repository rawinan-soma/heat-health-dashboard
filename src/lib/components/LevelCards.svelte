<script lang="ts">
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
	import { explanations } from '../explanations.ts';
	import { riskLevels } from '../heat-index.ts';
	import { mapLevelStyle } from '../map-level.ts';
	import type { Dashboard } from '../server/dashboard.ts';
	import Card from './Card.svelte';
	import InfoButton from './InfoButton.svelte';
	import LevelBadge from './LevelBadge.svelte';

	let {
		levelCounts,
		interactive
	}: {
		/** Null when no Province has a reading today: the counts are then unknown, not 0. */
		levelCounts: Dashboard['levelCounts'] | null;
		/** False in the Dashboard Image, where nothing can be tapped. */
		interactive: boolean;
	} = $props();
</script>

<section class="cards" aria-label="จำนวนจังหวัดในแต่ละระดับวันนี้">
	{#each riskLevels as { level } (level)}
		{@const { label } = mapLevelStyle[level]}
		{@const { color, tint } = mapLevelStyle[levelCounts ? level : 'no-data']}
		<Card data-card={level} style="--accent: {color}; --tint: {tint}">
			<h2>
				<TriangleAlert class="icon" size="1em" aria-hidden="true" />
				ระดับ{label}
			</h2>
			<div class="row">
				{#if levelCounts}
					<p class="count">{levelCounts[level]} <small>จังหวัด</small></p>
				{:else}
					<div>
						<p class="count">—</p>
						<LevelBadge reading={null} />
					</div>
				{/if}
				{#if interactive}
					<InfoButton explanation={explanations.levels} about="จำนวนจังหวัดระดับ{label}" />
				{/if}
			</div>
		</Card>
	{/each}
</section>

<style>
	.cards {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 0.75rem;
	}
	/* The text that must stay on one line takes its size from its card (cqi), not from the page. */
	.cards :global(.card) {
		container-type: inline-size;
		padding: 0.75rem;
		border-color: var(--accent);
		background: var(--tint);
	}
	h2 {
		font-size: clamp(0.8125rem, 11.7cqi, 1.25rem);
		font-weight: 600;
		line-height: 1.4;
		white-space: nowrap;
	}
	h2 :global(.icon) {
		display: inline;
		color: var(--accent);
		vertical-align: -0.125em;
	}
	.row {
		display: flex;
		align-items: flex-end;
		justify-content: space-between;
	}
	.count {
		font-size: clamp(2rem, 25.6cqi, 2.75rem);
		font-weight: 600;
		line-height: 1.2;
		white-space: nowrap;
	}
	.count small {
		font-size: 0.4em;
	}
	@container page (min-width: 761px) {
		.cards {
			grid-template-columns: repeat(4, minmax(0, 1fr));
		}
	}
	/* As the grid of the page, so that the first card is as wide as the cards under it. */
	@container page (min-width: 1180px) {
		.cards {
			gap: 1rem;
		}
	}
</style>
