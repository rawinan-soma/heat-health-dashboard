<script lang="ts">
	import Thermometer from '@lucide/svelte/icons/thermometer';
	import ThermometerSun from '@lucide/svelte/icons/thermometer-sun';
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
	import { dangerousRiskLevels } from '../heat-index.ts';
	import { celsius, mapLevelStyle } from '../map-level.ts';
	import type { Dashboard } from '../server/dashboard.ts';
	import Card from './Card.svelte';
	import LevelBadge from './LevelBadge.svelte';

	let { national, levelCounts }: Pick<Dashboard, 'national' | 'levelCounts'> = $props();

	/** Null exactly when no Province has a reading today, so the counts are unknown, not 0. */
	const reading = $derived(national.reading);
</script>

<section class="cards" aria-label="ภาพรวมทั้งประเทศวันนี้">
	<Card data-card="max-temp">
		<Thermometer class="icon" size={32} strokeWidth={1.75} aria-hidden="true" />
		<div>
			<h2>อุณหภูมิสูงสุดเฉลี่ย</h2>
			<p class="value">{reading ? celsius(reading.maxTempC) : '—'}</p>
			{#if !reading}<LevelBadge reading={null} />{/if}
		</div>
	</Card>
	<Card data-card="heat-index">
		<ThermometerSun class="icon" size={32} strokeWidth={1.75} aria-hidden="true" />
		<div>
			<h2>ดัชนีความร้อนสูงสุดเฉลี่ย</h2>
			<p class="value">{reading ? celsius(reading.nationalHeatIndex) : '—'}</p>
			<LevelBadge {reading} />
		</div>
	</Card>
	{#each dangerousRiskLevels as level (level)}
		{@const { label, color, tint } = mapLevelStyle[level]}
		<Card data-card={level} style="--accent: {color}; --tint: {tint}">
			<TriangleAlert class="icon" size={32} strokeWidth={1.75} aria-hidden="true" />
			<div>
				<h2>จังหวัดระดับ<span class="level">{label}</span></h2>
				<p class="value">
					{#if reading}{levelCounts[level]} <small>จังหวัด</small>{:else}—{/if}
				</p>
				{#if !reading}<LevelBadge reading={null} />{/if}
			</div>
		</Card>
	{/each}
</section>

<style>
	.cards {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 0.75rem;
		height: 100%;
	}
	.cards :global(.card) {
		display: flex;
		gap: 0.5rem;
		align-items: flex-start;
		padding: 0.75rem;
		border-color: var(--accent, var(--color-line));
		background: var(--tint, var(--color-secondary));
	}
	.cards :global(.icon) {
		flex: none;
		color: var(--accent, var(--color-primary));
	}
	h2 {
		margin: 0;
		font-size: 0.9375rem;
		font-weight: 600;
		line-height: 1.4;
	}
	/* Never "อันตราย" on one line and "มาก" on the next. */
	.level {
		white-space: nowrap;
	}
	.value {
		margin: 0.125rem 0 0.25rem;
		font-size: clamp(1.375rem, 5vw, 1.875rem);
		font-weight: 600;
		line-height: 1.2;
		white-space: nowrap;
	}
	.value small {
		font-size: 1rem;
	}
	@container page (min-width: 761px) {
		.cards {
			grid-template-columns: repeat(4, minmax(0, 1fr));
		}
	}
	@container page (max-width: 400px) {
		.cards :global(.card) {
			flex-direction: column;
			gap: 0.25rem;
		}
	}
</style>
