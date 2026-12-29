<script lang="ts">
	import Download from '@lucide/svelte/icons/download';
	import { resolve } from '$app/paths';
	import DashboardPage from '../lib/components/DashboardPage.svelte';
	import { PAGE_NAME, PAGE_NAME_ENGLISH } from '../lib/page-name.ts';

	let { data } = $props();

	const imageLabel = $derived(
		data.image.state === 'ready' ? `บันทึกเป็นภาพ (รอบ ${data.image.slotTime} น.)` : 'ภาพยังไม่พร้อม'
	);
</script>

<svelte:head>
	<title>{PAGE_NAME} {PAGE_NAME_ENGLISH}</title>
</svelte:head>

<DashboardPage {data}>
	{#snippet headerEnd()}
		{#if data.image.state === 'ready'}
			<a
				class="save"
				href={resolve('/dashboard-image.jpg')}
				download={data.image.fileName}
				aria-label={imageLabel}
			>
				<Download size={18} aria-hidden="true" />
				<span class="label">{imageLabel}</span>
			</a>
		{:else if data.image.state === 'not-ready'}
			<!-- In the same place, so the button does not seem gone while the image is not ready. -->
			<button class="save" type="button" disabled aria-label={imageLabel}>
				<Download size={18} aria-hidden="true" />
				<span class="label">{imageLabel}</span>
			</button>
		{/if}
	{/snippet}
</DashboardPage>

<style>
	.save {
		display: inline-flex;
		flex: none;
		gap: 0.375rem;
		align-items: center;
		margin-left: auto;
		padding: 0.375rem 0.875rem;
		border-radius: 999px;
		background: var(--color-primary);
		color: var(--color-primary-content);
		font-weight: 600;
		text-decoration: none;
	}
	.save:disabled {
		border: 1px solid var(--color-base-300);
		background: var(--color-base-100);
		color: var(--color-muted);
		font: inherit;
		font-weight: 600;
	}
	@container page (max-width: 760px) {
		.save {
			padding: 0.5rem;
		}
		.label {
			display: none;
		}
	}
</style>
