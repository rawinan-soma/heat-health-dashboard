<script lang="ts">
	import DashboardPage from '../../lib/components/DashboardPage.svelte';
	import { thaiDateTime } from '../../lib/thai-date.ts';

	let { data } = $props();
</script>

<svelte:head>
	<title>ภาพแดชบอร์ด ดัชนีความร้อนรายจังหวัด</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<DashboardPage {data} image>
	{#snippet headerEnd()}
		<!-- The job reads which Fetch Run and Forecast Set this page shows from these attributes. -->
		<div
			class="imprint"
			data-dashboard-image
			data-fetch-run-id={data.latestFinishedRunId}
			data-scheduled-slot={data.forecastSet?.scheduledSlot.toISOString()}
			data-forecast-expires-at={data.forecastSet?.expiresAt.toISOString()}
		>
			{#if data.forecastSet}
				<p>ข้อมูล ณ {thaiDateTime(data.forecastSet.scheduledSlot)}</p>
			{/if}
			<p>{data.siteUrl}</p>
		</div>
	{/snippet}
</DashboardPage>

<style>
	.imprint {
		margin-left: auto;
		color: var(--color-secondary-content);
		font-weight: 600;
		text-align: right;
	}
	.imprint p {
		margin: 0;
	}
</style>
