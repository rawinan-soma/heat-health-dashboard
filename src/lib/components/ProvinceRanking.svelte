<script lang="ts">
	import Trophy from '@lucide/svelte/icons/trophy';
	import { explanations } from '../explanations.ts';
	import type { ProvinceToday, RankedProvince } from '../server/dashboard.ts';
	import Card from './Card.svelte';
	import InfoButton from './InfoButton.svelte';
	import Modal from './Modal.svelte';
	import ProvinceTable from './ProvinceTable.svelte';

	let {
		ranking,
		provinces,
		pinned,
		interactive,
		onselect
	}: {
		ranking: RankedProvince[];
		/** All 77 Provinces, in the system's order. */
		provinces: ProvinceToday[];
		/** The Province pinned on the map, if any. */
		pinned: string | null;
		/** False in the Dashboard Image, where nothing can be tapped: no hint, no full list, no explanation. */
		interactive: boolean;
		onselect: (provCode: string, from: 'table' | 'dialog') => void;
	} = $props();

	const SHOWN = 5;

	let more = $state<HTMLButtonElement>();
	let open = $state(false);

	const everyProvince = $derived([...ranking, ...provinces.filter(({ reading }) => !reading)]);

	function selectInDialog(provCode: string) {
		onselect(provCode, 'dialog');
		open = false;
	}
</script>

<Card tag="section" class="ranking" aria-labelledby="ranking-heading">
	<div class="band">
		<Trophy size={22} aria-hidden="true" />
		<h2 id="ranking-heading">{SHOWN} จังหวัดที่มีดัชนีความร้อนสูงสุด</h2>
		{#if interactive}<InfoButton explanation={explanations.ranking} />{/if}
	</div>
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
				onclick={() => (open = true)}
			>
				ดูเพิ่มเติม
			</button>
		{/if}
	{:else}
		<p class="note">ไม่มีข้อมูล</p>
	{/if}
</Card>

{#if open}
	<Modal
		title="ดัชนีความร้อนครบ {everyProvince.length} จังหวัด"
		opener={more}
		onclose={() => (open = false)}
	>
		{#snippet children(titleId)}
			<div class="every">
				<ProvinceTable
					provinces={everyProvince}
					{pinned}
					labelledby={titleId}
					onselect={selectInDialog}
				/>
			</div>
		{/snippet}
	</Modal>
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
	.every :global(thead th) {
		position: sticky;
		top: 0;
		background: var(--color-base-100);
		box-shadow: inset 0 -1px var(--color-line);
	}
</style>
