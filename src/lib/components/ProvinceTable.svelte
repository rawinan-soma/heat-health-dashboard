<script lang="ts">
	import MapPin from '@lucide/svelte/icons/map-pin';
	import { celsius } from '../map-level.ts';
	import type { ProvinceToday } from '../server/dashboard.ts';
	import LevelBadge from './LevelBadge.svelte';

	let {
		provinces,
		pinned,
		labelledby,
		onselect
	}: {
		/** The Province Ranking from its first Province, then any without a reading, which have no rank. */
		provinces: ProvinceToday[];
		/** The Province pinned on the map, if any. */
		pinned: string | null;
		labelledby: string;
		onselect: (provCode: string) => void;
	} = $props();
</script>

<div class="fit">
	<table aria-labelledby={labelledby}>
		<thead>
			<tr>
				<th scope="col">อันดับ</th>
				<th scope="col" class="name">จังหวัด</th>
				<th scope="col">ดัชนีความร้อน</th>
				<th scope="col">ระดับ</th>
			</tr>
		</thead>
		<tbody>
			{#each provinces as { provCode, name, reading }, index (provCode)}
				<tr class:pinned={pinned === provCode}>
					<td>{reading ? index + 1 : '—'}</td>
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
					<td class="value">{reading ? celsius(reading.provinceHeatIndex) : '—'}</td>
					<td><LevelBadge {reading} /></td>
				</tr>
			{/each}
		</tbody>
	</table>
</div>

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
	/* The table is narrow on a phone and also in its card on a tablet, so its own width decides. */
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
	/* At 320 px, which is also 400 % zoom on a 1280 px screen, the longest names break. */
	@container (max-width: 18rem) {
		button span {
			overflow-wrap: anywhere;
		}
	}
</style>
