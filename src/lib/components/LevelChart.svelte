<script lang="ts">
	import ChartPie from '@lucide/svelte/icons/chart-pie';
	import { mapLevels } from '../map-level.ts';
	import type { Dashboard } from '../server/dashboard.ts';
	import BarChart from './BarChart.svelte';
	import Card from './Card.svelte';

	let { levelCounts, missingProvinces }: Pick<Dashboard, 'levelCounts' | 'missingProvinces'> =
		$props();

	const bars = $derived(
		mapLevels
			.flatMap(({ level, label }) =>
				level === 'no-data' ? [] : [{ label, value: levelCounts[level], level }]
			)
			.reverse()
	);
	/** False when no Province has a reading today, so the counts are unknown, not 0. */
	const known = $derived(bars.some(({ value }) => value));
</script>

<Card tag="section" class="bar-card" aria-labelledby="counts-heading">
	<h2 id="counts-heading" class="band">
		<ChartPie size={22} aria-hidden="true" />
		<span>จำนวนจังหวัดจำแนกตามระดับความเสี่ยง <small>วันนี้ (จังหวัด)</small></span>
	</h2>
	{#if known}
		<BarChart {bars} format={String} />
		<!-- On a wrapper, as in RegionChart. -->
		<div class="sr-only">
			<table>
				<caption>จำนวนจังหวัดจำแนกตามระดับความเสี่ยงวันนี้</caption>
				<thead>
					<tr><th scope="col">ระดับ</th><th scope="col">จำนวนจังหวัด</th></tr>
				</thead>
				<tbody>
					{#each bars as { label, value, level } (level)}
						<tr><th scope="row">{label}</th><td>{value}</td></tr>
					{/each}
				</tbody>
			</table>
		</div>
		{#if missingProvinces}<p>ไม่มีข้อมูล {missingProvinces} จังหวัด</p>{/if}
	{:else}
		<p>ไม่มีข้อมูล</p>
	{/if}
</Card>

<style>
	p {
		margin: 0.5rem 0 0;
		color: var(--color-muted);
		font-size: 0.875rem;
	}
</style>
