<script lang="ts">
	import MapPin from '@lucide/svelte/icons/map-pin';
	import Trophy from '@lucide/svelte/icons/trophy';
	import { celsius } from '../map-level.ts';
	import type { RankedProvince } from '../server/dashboard.ts';
	import Card from './Card.svelte';
	import LevelBadge from './LevelBadge.svelte';

	let {
		ranking,
		pinned,
		hint,
		onselect
	}: {
		ranking: RankedProvince[];
		/** The Province pinned on the map, if any. */
		pinned: string | null;
		/** Whether to show how to pin a Province: false in the Dashboard Image, where nothing can be tapped. */
		hint: boolean;
		onselect: (provCode: string) => void;
	} = $props();

	const SHOWN = 10;
</script>

<Card tag="section" class="ranking" aria-labelledby="ranking-heading">
	<h2 id="ranking-heading" class="band">
		<Trophy size={22} aria-hidden="true" />
		<span>{SHOWN} จังหวัดที่มีดัชนีความร้อนสูงสุด</span>
	</h2>
	{#if ranking.length}
		<div class="fit">
			<table aria-labelledby="ranking-heading">
				<thead>
					<tr>
						<th scope="col">อันดับ</th>
						<th scope="col" class="name">จังหวัด</th>
						<th scope="col">ดัชนีความร้อน</th>
						<th scope="col">ระดับ</th>
					</tr>
				</thead>
				<tbody>
					{#each ranking.slice(0, SHOWN) as { provCode, name, reading }, index (provCode)}
						<tr class:pinned={pinned === provCode}>
							<td>{index + 1}</td>
							<th scope="row" class="name">
								<button
									type="button"
									data-prov-code={provCode}
									aria-pressed={pinned === provCode}
									onclick={() => onselect(provCode)}
								>
									<MapPin size={16} aria-hidden="true" />
									<span>{name}</span>
								</button>
							</th>
							<td class="value">{celsius(reading.provinceHeatIndex)}</td>
							<td><LevelBadge {reading} /></td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
		{#if hint}
			<p class="note">แตะชื่อจังหวัดเพื่อดูบนแผนที่ แตะอีกครั้งเพื่อเลิกปักหมุด</p>
		{/if}
	{:else}
		<p class="note">ไม่มีข้อมูล</p>
	{/if}
</Card>

<style>
	.fit {
		container-type: inline-size;
	}
	table {
		width: 100%;
		border-collapse: collapse;
	}
	th,
	td {
		padding: 0.1875rem 0.25rem;
		border-bottom: 1px solid var(--color-line);
		text-align: center;
	}
	thead th {
		color: var(--color-primary);
		font-size: 0.875rem;
		font-weight: 600;
	}
	th.name {
		text-align: left;
	}
	tbody th {
		font-weight: 400;
	}
	.value {
		white-space: nowrap;
	}
	button {
		display: inline-flex;
		gap: 0.375rem;
		align-items: center;
		width: 100%;
		min-height: 1.75rem;
		border-radius: var(--radius-field);
		color: inherit;
		font: inherit;
		text-align: left;
		cursor: pointer;
	}
	@media (pointer: coarse) {
		button {
			min-height: 2.75rem;
		}
	}
	button :global(svg) {
		flex: none;
		color: var(--color-primary);
	}
	button:hover {
		text-decoration: underline;
	}
	.pinned {
		background: var(--color-secondary);
	}
	.pinned th {
		font-weight: 600;
	}
	/* The card is narrow on a phone and also on a tablet, so its own width decides. */
	@container (max-width: 22rem) {
		table {
			font-size: 0.875rem;
		}
		th,
		td {
			padding-inline: 0.125rem;
		}
		button :global(svg) {
			display: none;
		}
	}
	.note {
		margin: 0.5rem 0 0;
		color: var(--color-muted);
		font-size: 0.875rem;
	}
</style>
