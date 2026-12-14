<script lang="ts">
	import ForecastCards from '../lib/components/ForecastCards.svelte';
	import NationalCards from '../lib/components/NationalCards.svelte';
	import ProvinceMap from '../lib/components/ProvinceMap.svelte';
	import TrendChart from '../lib/components/TrendChart.svelte';
	import { thaiDateTime } from '../lib/thai-date.ts';

	let { data } = $props();
</script>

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
	<ProvinceMap provinces={data.provinces} />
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
