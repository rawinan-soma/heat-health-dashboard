<script lang="ts">
	import ProvinceMap from '../lib/components/ProvinceMap.svelte';

	let { data } = $props();
</script>

<svelte:head>
	<title>ดัชนีความร้อนรายจังหวัด</title>
</svelte:head>

{#if data.fetchFailedBanner}
	<p role="alert">ระบบดึงข้อมูลพยากรณ์อากาศไม่สำเร็จ จึงไม่มีข้อมูลดัชนีความร้อนในขณะนี้</p>
{/if}

<main>
	<h1>ดัชนีความร้อนรายจังหวัด</h1>
	<ProvinceMap provinces={data.provinces} />
</main>
