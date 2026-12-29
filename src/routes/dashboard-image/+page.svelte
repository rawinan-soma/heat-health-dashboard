<script lang="ts">
	import DashboardPage from '../../lib/components/DashboardPage.svelte';
	import { PAGE_NAME, PAGE_NAME_ENGLISH } from '../../lib/page-name.ts';
	import { thaiDateTime } from '../../lib/thai-date.ts';

	let { data } = $props();
</script>

<svelte:head>
	<title>ภาพแดชบอร์ด {PAGE_NAME} {PAGE_NAME_ENGLISH}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<DashboardPage {data} image>
	{#snippet headerEnd()}
		<!-- The job reads which Fetch Run this page shows, and how long it may, from these attributes. -->
		<div
			class="imprint"
			data-dashboard-image
			data-fetch-run-id={data.latestRun?.id}
			data-scheduled-slot={data.latestRun?.scheduledSlot.toISOString()}
			data-forecast-expires-at={data.firstExpiry?.toISOString()}
		>
			{#if data.dataTime}
				<p>ข้อมูล ณ {thaiDateTime(data.dataTime)}</p>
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
