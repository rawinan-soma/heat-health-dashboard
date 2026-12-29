<script lang="ts">
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
	import Card from '../../src/lib/components/Card.svelte';
	import { riskLevels } from '../../src/lib/heat-index.ts';
	import { mapLevelStyle } from '../../src/lib/map-level.ts';
	import type { Dashboard } from '../../src/lib/server/dashboard.ts';
	import InfoButton from './InfoButton.svelte';
	let { levelCounts }: { levelCounts: Dashboard['levelCounts'] } = $props();
</script>

<section class="cards" aria-label="จำนวนจังหวัดในแต่ละระดับวันนี้">
	{#each riskLevels as { level } (level)}
		<Card style="--accent: {mapLevelStyle[level].color}; --tint: {mapLevelStyle[level].tint}">
			<h2><TriangleAlert class="icon" size="1em" aria-hidden="true" /> ระดับ{mapLevelStyle[level].label}</h2>
			<div class="row">
				<p>{levelCounts[level]} <small>จังหวัด</small></p>
				<InfoButton topic="levels" />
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
	p {
		font-size: clamp(2rem, 25.6cqi, 2.75rem);
		font-weight: 600;
		line-height: 1.2;
		white-space: nowrap;
	}
	small {
		font-size: 0.4em;
	}
	@container page (min-width: 761px) {
		.cards {
			grid-template-columns: repeat(4, minmax(0, 1fr));
		}
	}
	@container page (min-width: 1180px) {
		.cards {
			gap: 1rem;
		}
	}
</style>
