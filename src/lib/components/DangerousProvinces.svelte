<script lang="ts">
	import { dangerousRiskLevels } from '../heat-index.ts';
	import { celsius, mapLevelStyle } from '../map-level.ts';
	import type { Dashboard } from '../server/dashboard.ts';
	import Card from './Card.svelte';
	import LevelBadge from './LevelBadge.svelte';

	let {
		lists,
		hasReadings,
		pinned,
		onselect
	}: {
		lists: Dashboard['dangerousProvinces'];
		/** False when no Province has a reading today, so an empty list means no data. */
		hasReadings: boolean;
		/** The Province pinned on the map, if any. */
		pinned: string | null;
		onselect: (provCode: string) => void;
	} = $props();
</script>

<Card tag="section" class="dangerous" aria-labelledby="dangerous-heading">
	<h2 id="dangerous-heading">จังหวัดระดับอันตรายมากและอันตราย</h2>
	{#each dangerousRiskLevels as level (level)}
		{@const list = lists[level]}
		<div class="level" data-level={level}>
			<h3 id="dangerous-{level}">
				<LevelBadge reading={{ riskLevel: level }} />
				<span class="count">{hasReadings ? `${list.length} จังหวัด` : 'ไม่มีข้อมูล'}</span>
			</h3>
			{#if list.length}
				<ul aria-labelledby="dangerous-{level}">
					{#each list as province (province.provCode)}
						<li>
							<button
								type="button"
								data-prov-code={province.provCode}
								aria-pressed={pinned === province.provCode}
								onclick={() => onselect(province.provCode)}
							>
								<span>{province.name}</span>
								<span class="value">{celsius(province.provinceHeatIndex)}</span>
							</button>
						</li>
					{/each}
				</ul>
			{:else if hasReadings}
				<p class="none">ไม่มีจังหวัดระดับ{mapLevelStyle[level].label}</p>
			{/if}
		</div>
	{/each}
	{#if dangerousRiskLevels.some((level) => lists[level].length)}
		<p class="hint">แตะชื่อจังหวัดเพื่อดูบนแผนที่ แตะอีกครั้งเพื่อเลิกปักหมุด</p>
	{/if}
</Card>

<style>
	h2 {
		margin: 0;
		font-size: 1rem;
		font-weight: 500;
	}
	.level {
		margin-top: 0.75rem;
	}
	h3 {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		margin: 0;
		font-size: 0.875rem;
		font-weight: 500;
	}
	.count {
		color: #555d66;
	}
	ul {
		display: flex;
		flex-wrap: wrap;
		gap: 0.375rem;
		margin: 0.5rem 0 0;
		padding: 0;
		list-style: none;
	}
	button {
		display: inline-flex;
		gap: 0.375rem;
		align-items: baseline;
		min-height: 2.75rem;
		padding: 0.5rem 0.75rem;
		border: 1px solid #c4c9d0;
		border-radius: 0.5rem;
		background: #fff;
		color: inherit;
		font: inherit;
		cursor: pointer;
	}
	button[aria-pressed='true'] {
		border: 2px solid #1f2a44;
		background: #eef1f5;
	}
	button:focus-visible {
		outline: 3px solid #1f2a44;
		outline-offset: 2px;
	}
	.value {
		color: #555d66;
		font-variant-numeric: tabular-nums;
	}
	.none,
	.hint {
		margin: 0.5rem 0 0;
		color: #555d66;
		font-size: 0.875rem;
	}
</style>
