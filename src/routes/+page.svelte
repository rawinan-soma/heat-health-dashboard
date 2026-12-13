<script lang="ts">
	let { data } = $props();
</script>

<svelte:head>
	<title>ดัชนีความร้อนรายจังหวัด</title>
</svelte:head>

{#if data.fetchedAt === null}
	<p role="alert">ไม่มีข้อมูลดัชนีความร้อนในขณะนี้</p>
{/if}

<main>
	<h1>ดัชนีความร้อนรายจังหวัด</h1>
</main>
