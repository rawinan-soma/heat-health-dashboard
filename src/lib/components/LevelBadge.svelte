<script lang="ts">
	import type { RiskLevel } from '../heat-index.ts';
	import { mapLevelOf, mapLevelStyle } from '../map-level.ts';

	let { reading }: { reading: { riskLevel: RiskLevel | null } | null } = $props();

	const level = $derived(mapLevelOf(reading));
</script>

<span
	class="badge"
	data-level={level}
	style:background={mapLevelStyle[level].color}
	style:color={level === 'extreme-danger' ? '#fff' : '#1a1d21'}
>
	{mapLevelStyle[level].label}
</span>

<style>
	.badge {
		display: inline-block;
		padding: 0.125rem 0.5rem;
		border-radius: 999px;
		font-size: 0.875rem;
		font-weight: 600;
		white-space: nowrap;
	}
</style>
