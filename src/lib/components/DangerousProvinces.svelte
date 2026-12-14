<script lang="ts">
	import MapPin from '@lucide/svelte/icons/map-pin';
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
	import { dangerousRiskLevels } from '../heat-index.ts';
	import { celsius, mapLevelStyle } from '../map-level.ts';
	import type { Dashboard } from '../server/dashboard.ts';
	import Card from './Card.svelte';
	import LevelBadge from './LevelBadge.svelte';

	let {
		lists,
		hasReadings,
		pinned,
		hint,
		onselect
	}: {
		lists: Dashboard['dangerousProvinces'];
		/** False when no Province has a reading today, so an empty list means no data. */
		hasReadings: boolean;
		/** The Province pinned on the map, if any. */
		pinned: string | null;
		/** Whether to show how to pin a Province: false in the Dashboard Image, where nothing can be tapped. */
		hint: boolean;
		onselect: (provCode: string) => void;
	} = $props();
</script>

<Card tag="section" class="dangerous" aria-labelledby="dangerous-heading">
	<h2 id="dangerous-heading" class="band">
		<TriangleAlert size={22} aria-hidden="true" />
		<span>จังหวัดระดับอันตรายมากและอันตราย</span>
	</h2>
	<div class="levels">
		{#each dangerousRiskLevels as level (level)}
			{@const list = lists[level]}
			<div
				class="level"
				data-level={level}
				style:--level-color={mapLevelStyle[level].color}
				style:--level-tint={mapLevelStyle[level].tint}
			>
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
									<MapPin size={16} aria-hidden="true" />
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
	</div>
	{#if hint && dangerousRiskLevels.some((level) => lists[level].length)}
		<p class="hint">แตะชื่อจังหวัดเพื่อดูบนแผนที่ แตะอีกครั้งเพื่อเลิกปักหมุด</p>
	{/if}
</Card>

<style>
	.levels {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 16rem), 1fr));
		gap: 0.75rem;
	}
	.level {
		padding: 0.5rem 0.75rem 0.75rem;
		border-left: 4px solid var(--level-color);
		border-radius: var(--radius-field);
		background: var(--level-tint);
	}
	h3 {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		margin: 0;
		font-size: 0.9375rem;
		font-weight: 600;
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
		align-items: center;
		min-height: 2.75rem;
		padding: 0.375rem 0.75rem;
		border: 1px solid var(--color-base-300);
		border-radius: var(--radius-field);
		background: var(--color-base-100);
		color: inherit;
		font: inherit;
		cursor: pointer;
	}
	button :global(svg) {
		color: var(--color-primary);
	}
	button:hover {
		border-color: var(--color-primary);
	}
	button[aria-pressed='true'] {
		border: 2px solid var(--color-primary);
		background: var(--color-secondary);
	}
	.value {
		color: var(--color-muted);
	}
	.count {
		color: var(--color-base-content);
		font-weight: 400;
	}
	.none,
	.hint {
		margin: 0.5rem 0 0;
		color: var(--color-muted);
		font-size: 0.875rem;
	}
</style>
