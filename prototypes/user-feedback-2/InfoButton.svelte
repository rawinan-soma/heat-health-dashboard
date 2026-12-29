<script lang="ts">
	import Info from '@lucide/svelte/icons/info';
	import X from '@lucide/svelte/icons/x';
	import { mapLevels } from '../../src/lib/map-level.ts';
	import { bandRanges, info, type Topic } from './info.ts';
	let { topic, light = false }: { topic: Topic; light?: boolean } = $props();
	let dialog = $state<HTMLDialogElement>();
	const text = $derived(info[topic]);
</script>

<button
	class="open"
	class:light
	type="button"
	aria-haspopup="dialog"
	aria-label="ที่มาของตัวเลข {text.title}"
	title="ตัวเลขนี้มาจากไหน"
	onclick={() => dialog?.showModal()}
>
	<Info size={20} aria-hidden="true" />
</button>
<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog
	bind:this={dialog}
	aria-label={text.title}
	onclick={(event) => event.target === dialog && dialog?.close()}
>
	<div class="inner">
		<div class="bar">
			<strong>{text.title}</strong>
			<button type="button" onclick={() => dialog?.close()}><X size={18} aria-hidden="true" /> ปิด</button>
		</div>
		<div class="text">
			{#each text.body ?? [] as p (p)}<p>{p}</p>{/each}
			{#if text.bands}
				<ul>
					{#each mapLevels.filter(({ level }) => level !== 'no-data') as { level, label, color } (level)}
						<li><i style:background={color}></i>{label} <span>{bandRanges[level as keyof typeof bandRanges]}</span></li>
					{/each}
				</ul>
			{/if}
			{#if text.steps}
				<ol>
					{#each text.steps as step (step)}<li>{step}</li>{/each}
				</ol>
			{/if}
			{#if text.note}<p class="note">{text.note}</p>{/if}
		</div>
	</div>
</dialog>

<style>
	.open {
		display: inline-grid;
		flex: none;
		place-items: center;
		width: 2rem;
		height: 2rem;
		border-radius: 999px;
		color: var(--color-primary);
		cursor: pointer;
	}
	.open:hover {
		background: rgb(30 63 115 / 0.12);
	}
	.light {
		margin-left: auto;
		color: var(--color-primary-content);
	}
	.light:hover {
		background: rgb(255 255 255 / 0.2);
	}
	.light:focus-visible {
		outline-color: #fff;
	}
	dialog {
		width: min(36rem, 100vw - 1.5rem);
		max-width: none;
		max-height: 85dvh;
		margin: auto;
		overflow: hidden;
		border-radius: var(--radius-box);
		background: var(--color-base-100);
		color: var(--color-base-content);
		font-size: 1rem;
		font-weight: 400;
		line-height: 1.6;
		text-align: left;
		white-space: normal;
	}
	dialog::backdrop {
		background: rgb(0 0 0 / 0.45);
	}
	.inner {
		display: flex;
		flex-direction: column;
		max-height: 85dvh;
	}
	.bar {
		display: flex;
		gap: 0.5rem;
		align-items: center;
		justify-content: space-between;
		padding: 0.25rem 0.5rem 0.25rem 1rem;
		background: var(--color-primary);
		color: var(--color-primary-content);
	}
	.bar button {
		display: inline-flex;
		flex: none;
		gap: 0.25rem;
		align-items: center;
		min-height: 2.75rem;
		padding: 0 0.75rem;
		font-weight: 600;
		cursor: pointer;
	}
	.text {
		overflow-y: auto;
		padding: 0.75rem 1rem 1rem;
	}
	p {
		margin: 0 0 0.625rem;
	}
	.text > :global(:last-child) {
		margin-bottom: 0;
	}
	ol {
		display: block;
		margin: 0 0 0.75rem;
		padding-left: 1.25rem;
		list-style: decimal;
	}
	ol li {
		margin-bottom: 0.375rem;
	}
	ul {
		display: grid;
		gap: 0.25rem;
		margin: 0 0 0.75rem;
		padding: 0;
	}
	ul li {
		display: flex;
		gap: 0.5rem;
		align-items: center;
	}
	ul span {
		color: var(--color-muted);
	}
	i {
		width: 1.125rem;
		height: 1.125rem;
		border-radius: 0.25rem;
	}
	.note {
		margin: 0;
		padding: 0.5rem 0.75rem;
		border-radius: var(--radius-field);
		background: var(--color-secondary);
	}
</style>
