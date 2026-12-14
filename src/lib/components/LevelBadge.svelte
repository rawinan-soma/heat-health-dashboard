<script lang="ts">
	import type { RiskLevel } from '../heat-index.ts';
	import { mapLevelOf, mapLevelStyle } from '../map-level.ts';

	let { reading }: { reading: { riskLevel: RiskLevel | null } | null } = $props();

	const style = $derived(mapLevelStyle[mapLevelOf(reading)]);
</script>

<span class="badge" data-level={style.level} style:background={style.color} style:color={style.ink}>
	{style.label}
</span>

<style>
	.badge {
		display: inline-block;
		padding: 0.125rem 0.625rem;
		border-radius: 999px;
		font-size: 0.875rem;
		font-weight: 600;
		line-height: 1.5;
		white-space: nowrap;
	}
</style>
