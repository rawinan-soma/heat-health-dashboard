<script lang="ts">
	import Trophy from '@lucide/svelte/icons/trophy';
	import X from '@lucide/svelte/icons/x';
	import type { ProvinceToday, RankedProvince } from '../server/dashboard.ts';
	import InfoButton from '../../../prototypes/user-feedback-2/InfoButton.svelte';
	import Card from './Card.svelte';
	import ProvinceTable from './ProvinceTable.svelte';

	let {
		ranking,
		provinces,
		pinned,
		interactive,
		dialogOpen = $bindable(),
		onselect
	}: {
		ranking: RankedProvince[];
		/** All 77 Provinces, in the system's order. */
		provinces: ProvinceToday[];
		/** The Province pinned on the map, if any. */
		pinned: string | null;
		/** False in the Dashboard Image, where nothing can be tapped: no hint and no full list. */
		interactive: boolean;
		/** Whether the dialog with every Province is open. */
		dialogOpen: boolean;
		onselect: (provCode: string, from: 'table' | 'dialog') => void;
	} = $props();

	const SHOWN = 5;

	let more = $state<HTMLButtonElement>();
	let dialog = $state<HTMLDialogElement>();

	const everyProvince = $derived([...ranking, ...provinces.filter(({ reading }) => !reading)]);

	function selectInDialog(provCode: string) {
		onselect(provCode, 'dialog');
		dialog?.close();
	}

	function onclose() {
		dialogOpen = false;
		// Safari does not focus a button on a click, so the browser alone would not come back to it.
		more?.focus();
	}

	/** The last press, and whether the dialog was open when it began. */
	let press: { open: boolean; at: number; x: number; y: number } | undefined;
	let stopping = false;

	/**
	 * The first click of a double click may open or close the dialog. The second must not reach what
	 * has come under the pointer: a Province nobody chose. A press is judged once, when it begins.
	 */
	function stopSecondPress(event: MouseEvent) {
		if (event.type === 'pointerdown') {
			const { timeStamp: at, clientX: x, clientY: y } = event;
			const open = dialog?.open ?? false;
			stopping =
				press !== undefined &&
				press.open !== open &&
				at - press.at <= 500 &&
				Math.hypot(x - press.x, y - press.y) <= 24;
			press = { open: stopping ? !open : open, at, x, y };
		}
		const byKeyboard = event.type === 'click' && event.detail === 0;
		if (!stopping || byKeyboard) return;
		event.stopPropagation();
		event.preventDefault();
	}
</script>

<svelte:window
	onpointerdowncapture={stopSecondPress}
	onmousedowncapture={stopSecondPress}
	onclickcapture={stopSecondPress}
	onkeydown={(event) => {
		// Held down, Enter would open and close the dialog again and again.
		if (event.key === 'Enter' && event.repeat) event.preventDefault();
	}}
/>

<Card tag="section" class="ranking" aria-labelledby="ranking-heading">
	<h2 id="ranking-heading" class="band">
		<Trophy size={22} aria-hidden="true" />
		<span>{SHOWN} จังหวัดที่มีดัชนีความร้อนสูงสุด</span>
		<InfoButton topic="ranking" light />
	</h2>
	{#if ranking.length}
		<ProvinceTable
			provinces={ranking.slice(0, SHOWN)}
			{pinned}
			labelledby="ranking-heading"
			onselect={(provCode) => onselect(provCode, 'table')}
		/>
		{#if interactive}
			<p class="note">แตะชื่อจังหวัดเพื่อดูบนแผนที่ แตะอีกครั้งเพื่อเลิกปักหมุด</p>
			<button
				bind:this={more}
				class="more"
				type="button"
				aria-haspopup="dialog"
				onclick={() => (dialogOpen = true)}
			>
				ดูเพิ่มเติม
			</button>
		{/if}
	{:else}
		<p class="note">ไม่มีข้อมูล</p>
	{/if}
</Card>

{#if dialogOpen}
	<dialog
		bind:this={dialog}
		{@attach (node) => node.showModal()}
		aria-labelledby="every-province-heading"
		{onclose}
	>
		<div class="bar">
			<h2 id="every-province-heading">ดัชนีความร้อนครบ {everyProvince.length} จังหวัด</h2>
			<button type="button" onclick={() => dialog?.close()}>
				<X size={18} aria-hidden="true" />
				ปิด
			</button>
		</div>
		<div class="scroll">
			<ProvinceTable
				provinces={everyProvince}
				{pinned}
				labelledby="every-province-heading"
				onselect={selectInDialog}
			/>
		</div>
	</dialog>
{/if}

<style>
	.note {
		margin: 0.5rem 0 0;
		color: var(--color-muted);
		font-size: 0.875rem;
	}
	.more {
		display: block;
		min-height: 2.75rem;
		margin: 0.75rem auto 0;
		padding: 0.25rem 1.5rem;
		border: 1px solid var(--color-primary);
		border-radius: 999px;
		color: var(--color-primary);
		font-weight: 600;
		cursor: pointer;
	}
	.more:hover {
		background: var(--color-secondary);
	}
	/* The page behind the dialog stays where it is and as wide as it is. */
	:global(html:has(dialog[open])) {
		overflow: hidden;
		scrollbar-gutter: stable;
	}
	dialog[open] {
		display: flex;
		flex-direction: column;
		width: min(36rem, 100vw - 2rem);
		max-width: none;
		max-height: 85dvh;
		margin: auto;
		overflow: hidden;
		border-radius: var(--radius-box);
		background: var(--color-base-100);
		color: inherit;
	}
	dialog::backdrop {
		background: rgb(0 0 0 / 0.45);
	}
	.bar {
		display: flex;
		flex: none;
		gap: 0.5rem;
		align-items: center;
		justify-content: space-between;
		padding: 0.25rem 0.5rem 0.25rem 1rem;
		background: var(--color-primary);
		color: var(--color-primary-content);
		font-weight: 600;
	}
	.bar button {
		display: inline-flex;
		flex: none;
		gap: 0.25rem;
		align-items: center;
		min-height: 2.75rem;
		padding: 0 0.75rem;
		border-radius: var(--radius-field);
		cursor: pointer;
	}
	.bar button:hover {
		text-decoration: underline;
	}
	.bar button:focus-visible {
		outline-color: var(--color-primary-content);
		outline-offset: -4px;
	}
	/* The scroll padding keeps a focused name clear of the sticky column headings. */
	.scroll {
		overflow-y: auto;
		overscroll-behavior: contain;
		padding: 0 1rem 1rem;
		scroll-padding: 5rem 0 1rem;
	}
	.scroll :global(thead th) {
		position: sticky;
		top: 0;
		background: var(--color-base-100);
		box-shadow: inset 0 -1px var(--color-line);
	}
	/* The widest row fits beside a classic scrollbar at 360 px. */
	@container page (max-width: 760px) {
		dialog[open] {
			width: calc(100vw - 1rem);
		}
		.scroll {
			padding-inline: 0.5rem;
		}
	}
</style>
