<script lang="ts">
	import DashboardPage from '../../lib/components/DashboardPage.svelte';
	import { PAGE_NAME, PAGE_NAME_ENGLISH } from '../../lib/page-name.ts';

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
			{data.siteUrl}
		</div>
	{/snippet}
</DashboardPage>

<style>
	.imprint {
		color: var(--color-secondary-content);
		font-weight: 600;
	}
</style>
