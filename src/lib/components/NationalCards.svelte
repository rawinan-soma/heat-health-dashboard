<script lang="ts">
	import { celsius } from '../map-level.ts';
	import type { NationalDay } from '../server/dashboard.ts';
	import Card from './Card.svelte';
	import LevelBadge from './LevelBadge.svelte';

	let { national }: { national: NationalDay } = $props();

	const reading = $derived(national.reading);
</script>

<section class="cards" aria-label="ภาพรวมทั้งประเทศวันนี้">
	<Card data-card="max-temp">
		<h2>อุณหภูมิสูงสุด</h2>
		<p class="value">{reading ? celsius(reading.maxTempC) : '—'}</p>
		<p class="note">(เฉลี่ยทั้งประเทศ)</p>
		{#if !reading}<LevelBadge reading={null} />{/if}
	</Card>
	<Card data-card="heat-index">
		<h2>ดัชนีความร้อนสูงสุด</h2>
		<p class="value">{reading ? celsius(reading.nationalHeatIndex) : '—'}</p>
		<p class="note">(เฉลี่ยทั้งประเทศ)</p>
		<LevelBadge {reading} />
	</Card>
</section>

<style>
	.cards {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 0.75rem;
	}
	h2 {
		margin: 0;
		font-size: 1rem;
		font-weight: 500;
	}
	.value {
		margin: 0.25rem 0 0;
		font-size: 1.75rem;
		font-weight: 700;
		font-variant-numeric: tabular-nums;
	}
	.note {
		margin: 0 0 0.375rem;
		color: #555d66;
		font-size: 0.875rem;
	}
</style>
