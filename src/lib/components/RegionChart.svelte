<script lang="ts">
	import ChartColumn from '@lucide/svelte/icons/chart-column';
	import { explanations } from '../explanations.ts';
	import { celsius, mapLevelOf, mapLevelStyle } from '../map-level.ts';
	import type { RegionToday } from '../server/dashboard.ts';
	import BarChart from './BarChart.svelte';
	import Card from './Card.svelte';
	import InfoButton from './InfoButton.svelte';

	let {
		regions,
		interactive
	}: {
		regions: RegionToday[];
		/** False in the Dashboard Image, where nothing can be tapped. */
		interactive: boolean;
	} = $props();

	const bars = $derived(
		regions.map(({ name, reading }) => ({
			// A zero-width space, so that a narrow bar's label breaks as ตะวัน/ออก.
			label: name.replace('ตะวัน', 'ตะวัน\u200b'),
			value: reading?.regionHeatIndex ?? null,
			level: mapLevelOf(reading)
		}))
	);
</script>

<Card tag="section" class="bar-card" aria-labelledby="regions-heading">
	<div class="band">
		<ChartColumn size={22} aria-hidden="true" />
		<h2 id="regions-heading">ดัชนีความร้อนสูงสุดเฉลี่ยรายภาค <small>วันนี้ (°C)</small></h2>
		{#if interactive}<InfoButton explanation={explanations.regions} />{/if}
	</div>
	<BarChart {bars} format={(value) => value.toFixed(1)} />
	<!-- On a wrapper, not the table: Firefox draws a table's caption outside the clipped box. -->
	<div class="sr-only">
		<table>
			<caption>ดัชนีความร้อนสูงสุดเฉลี่ยรายภาควันนี้</caption>
			<thead>
				<tr><th scope="col">ภาค</th><th scope="col">ดัชนีความร้อน</th><th scope="col">ระดับ</th></tr>
			</thead>
			<tbody>
				{#each regions as { region, name, reading } (region)}
					<tr>
						<th scope="row">{name}</th>
						<td>{reading ? celsius(reading.regionHeatIndex) : '—'}</td>
						<td>{mapLevelStyle[mapLevelOf(reading)].label}</td>
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
</Card>
