<script lang="ts">
	import DangerousProvinces from '../lib/components/DangerousProvinces.svelte';
	import ForecastCards from '../lib/components/ForecastCards.svelte';
	import NationalCards from '../lib/components/NationalCards.svelte';
	import ProvinceMap from '../lib/components/ProvinceMap.svelte';
	import TrendChart from '../lib/components/TrendChart.svelte';
	import { nextFocus, type MapEvent, type MapFocus } from '../lib/map-focus.ts';
	import { provinceShape } from '../lib/province-shapes.ts';
	import { thaiDateTime } from '../lib/thai-date.ts';

	let { data } = $props();

	let focus = $state<MapFocus>(null);
	const onfocus = (event: MapEvent) => (focus = nextFocus(focus, event));

	function select(provCode: string) {
		const shape = provinceShape.get(provCode);
		if (shape) onfocus({ kind: 'select', anchor: { provCode, ...shape.centre } });
	}
</script>

<svelte:window
	onkeydown={(event) => {
		if (event.key === 'Escape') onfocus({ kind: 'dismiss' });
	}}
/>

<svelte:head>
	<title>ดัชนีความร้อนรายจังหวัด</title>
</svelte:head>

{#if data.fetchFailedBanner}
	<p role="alert">ระบบดึงข้อมูลพยากรณ์อากาศไม่สำเร็จ จึงไม่มีข้อมูลดัชนีความร้อนในขณะนี้</p>
{/if}

<main>
	<header>
		<h1>ดัชนีความร้อนรายจังหวัด</h1>
		{#if data.fetchedAt}
			<p class="stamp">ข้อมูลล่าสุด: {thaiDateTime(data.fetchedAt)}</p>
		{/if}
	</header>
	<NationalCards national={data.national} />
	{#if data.forecast.length}
		<ForecastCards forecast={data.forecast} />
	{/if}
	<ProvinceMap provinces={data.provinces} {focus} {onfocus} />
	<DangerousProvinces
		lists={data.dangerousProvinces}
		hasReadings={data.missingProvinces < data.provinces.length}
		pinned={focus?.pinned ? focus.anchor.provCode : null}
		onselect={select}
	/>
	<TrendChart trend={data.trend} />
</main>

<style>
	main {
		display: grid;
		gap: 1rem;
		max-width: 48rem;
		padding: 0 1rem 2rem;
	}
	h1 {
		margin: 1rem 0 0;
	}
	.stamp {
		margin: 0.25rem 0 0;
		color: #555d66;
		font-variant-numeric: tabular-nums;
	}
</style>
