<script lang="ts">
	import Thermometer from '@lucide/svelte/icons/thermometer';
	import ThermometerSun from '@lucide/svelte/icons/thermometer-sun';
	import { celsius } from '../map-level.ts';
	import type { NationalDay } from '../server/dashboard.ts';
	import Card from './Card.svelte';
	import LevelBadge from './LevelBadge.svelte';

	let { national }: { national: NationalDay } = $props();

	const reading = $derived(national.reading);
</script>

<section class="cards" aria-label="ภาพรวมทั้งประเทศวันนี้">
	<Card data-card="max-temp">
		<Thermometer class="icon" size={36} strokeWidth={1.75} aria-hidden="true" />
		<div>
			<h2>อุณหภูมิสูงสุด</h2>
			<p class="value">{reading ? celsius(reading.maxTempC) : '—'}</p>
			<p class="note">(เฉลี่ยทั้งประเทศ)</p>
			{#if !reading}<LevelBadge reading={null} />{/if}
		</div>
	</Card>
	<Card data-card="heat-index">
		<ThermometerSun class="icon" size={36} strokeWidth={1.75} aria-hidden="true" />
		<div>
			<h2>ดัชนีความร้อนสูงสุด</h2>
			<p class="value">{reading ? celsius(reading.nationalHeatIndex) : '—'}</p>
			<p class="note">(เฉลี่ยทั้งประเทศ)</p>
			<LevelBadge {reading} />
		</div>
	</Card>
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
	}
	.cards :global(.icon) {
		flex: none;
		color: var(--color-primary);
	}
	h2 {
		margin: 0;
		color: var(--color-primary);
		font-size: 1rem;
		font-weight: 600;
		line-height: 1.4;
	}
	.value {
		margin: 0.125rem 0 0;
		font-size: clamp(1.375rem, 5vw, 1.875rem);
		font-weight: 600;
		line-height: 1.2;
		white-space: nowrap;
	}
	.note {
		margin: 0 0 0.375rem;
		color: var(--color-muted);
		font-size: 0.875rem;
	}
	@container page (max-width: 400px) {
		.cards :global(.card) {
			flex-direction: column;
			gap: 0.25rem;
		}
		.cards :global(.icon) {
			width: 1.75rem;
			height: 1.75rem;
		}
	}
</style>
