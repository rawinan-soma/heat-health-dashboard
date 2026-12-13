<script lang="ts">
	import { geoMercator, geoPath } from 'd3-geo';
	import { feature } from 'topojson-client';
	import type { GeometryCollection, Topology } from 'topojson-specification';
	import type { ProvinceToday } from '../server/dashboard.ts';
	import { mapLevelOf, mapLevels, mapLevelStyle } from '../map-level.ts';
	import topology from '../reference/provinces.topo.json';

	let { provinces }: { provinces: ProvinceToday[] } = $props();

	const WIDTH = 360;
	const HEIGHT = 640;

	type ProvinceProperties = { prov_code: string; name_th: string };
	const topo = topology as unknown as Topology<{
		provinces: GeometryCollection<ProvinceProperties>;
	}>;
	const features = feature(topo, topo.objects.provinces).features;
	const path = geoPath(
		geoMercator().fitSize([WIDTH, HEIGHT], { type: 'FeatureCollection', features })
	);
	const shapes = features.map((f) => ({ provCode: f.properties.prov_code, d: path(f) ?? '' }));

	const byCode = $derived(new Map(provinces.map((p) => [p.provCode, p])));

	let active = $state<{ provCode: string; x: number; y: number } | null>(null);
	const activeProvince = $derived(active ? byCode.get(active.provCode) : undefined);

	function show(provCode: string, event: PointerEvent) {
		const box = (event.currentTarget as SVGElement).ownerSVGElement!.getBoundingClientRect();
		active = { provCode, x: event.clientX - box.left, y: event.clientY - box.top };
	}
</script>

<figure class="map">
	<div class="canvas">
		<svg viewBox="0 0 {WIDTH} {HEIGHT}" aria-hidden="true">
			{#each shapes as shape (shape.provCode)}
				{@const level = mapLevelOf(byCode.get(shape.provCode)?.reading ?? null)}
				<path
					role="presentation"
					d={shape.d}
					fill={mapLevelStyle[level].color}
					data-prov-code={shape.provCode}
					data-level={level}
					class:active={active?.provCode === shape.provCode}
					onpointerenter={(event) => show(shape.provCode, event)}
					onpointermove={(event) => show(shape.provCode, event)}
					onpointerdown={(event) => show(shape.provCode, event)}
					onpointerleave={(event) => {
						if (event.pointerType === 'mouse') active = null;
					}}
				/>
			{/each}
		</svg>
		{#if active && activeProvince}
			{@const reading = activeProvince.reading}
			<div class="tooltip" role="tooltip" style:left="{active.x}px" style:top="{active.y}px">
				<strong>{activeProvince.name}</strong>
				{#if reading}
					<span>ดัชนีความร้อน {reading.provinceHeatIndex.toFixed(1)} °C</span>
					<span>ระดับ {mapLevelStyle[mapLevelOf(reading)].label}</span>
					<span>อุณหภูมิสูงสุด {reading.maxTempC.toFixed(1)} °C</span>
				{:else}
					<span>ไม่มีข้อมูล</span>
				{/if}
			</div>
		{/if}
	</div>
	<figcaption>
		<ul class="legend" aria-label="ระดับความเสี่ยง">
			{#each mapLevels as entry (entry.level)}
				<li data-level={entry.level}>
					<span class="swatch" style:background={entry.color}></span>
					{entry.label}
					{#if entry.range}<span class="range">{entry.range}</span>{/if}
				</li>
			{/each}
		</ul>
	</figcaption>
</figure>

<style>
	.map {
		margin: 0;
		max-width: 28rem;
	}
	.canvas {
		position: relative;
	}
	svg {
		display: block;
		width: 100%;
		height: auto;
		touch-action: manipulation;
	}
	path {
		stroke: #fff;
		stroke-width: 0.5;
	}
	path.active {
		stroke: #1f2a44;
		stroke-width: 1.5;
	}
	.tooltip {
		position: absolute;
		transform: translate(-50%, calc(-100% - 12px));
		display: flex;
		flex-direction: column;
		padding: 0.5rem 0.75rem;
		background: #fff;
		border: 1px solid #c4c9d0;
		border-radius: 0.5rem;
		box-shadow: 0 2px 8px rgb(0 0 0 / 0.15);
		white-space: nowrap;
		pointer-events: none;
		font-variant-numeric: tabular-nums;
	}
	.legend {
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem 1rem;
		margin: 0.75rem 0 0;
		padding: 0;
		list-style: none;
	}
	.legend li {
		display: flex;
		align-items: center;
		gap: 0.375rem;
	}
	.swatch {
		width: 1rem;
		height: 1rem;
		border-radius: 0.25rem;
	}
	.range {
		color: #555d66;
		font-variant-numeric: tabular-nums;
	}
</style>
