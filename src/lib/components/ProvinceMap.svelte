<script lang="ts">
	import type { ProvinceToday } from '../server/dashboard.ts';
	import { celsius, mapLevelOf, mapLevels, mapLevelStyle } from '../map-level.ts';
	import type { MapEvent, MapFocus } from '../map-focus.ts';
	import { MAP_HEIGHT, MAP_WIDTH, provinceShape, provinceShapes } from '../province-shapes.ts';

	let {
		provinces,
		focus,
		onfocus
	}: { provinces: ProvinceToday[]; focus: MapFocus; onfocus: (event: MapEvent) => void } = $props();

	const byCode = $derived(new Map(provinces.map((p) => [p.provCode, p])));
	const focused = $derived(focus ? byCode.get(focus.anchor.provCode) : undefined);
	const focusedShape = $derived(focus ? provinceShape.get(focus.anchor.provCode) : undefined);

	function anchorAt(provCode: string, event: PointerEvent) {
		const box = (event.currentTarget as SVGElement).ownerSVGElement!.getBoundingClientRect();
		return {
			provCode,
			x: ((event.clientX - box.left) / box.width) * MAP_WIDTH,
			y: ((event.clientY - box.top) / box.height) * MAP_HEIGHT
		};
	}

	/** Touch has no hover: a touch shows the tooltip through its tap. */
	function hover(provCode: string, event: PointerEvent) {
		if (event.pointerType === 'mouse')
			onfocus({ kind: 'hover', anchor: anchorAt(provCode, event) });
	}
</script>

<figure class="map">
	<div class="canvas">
		<svg viewBox="0 0 {MAP_WIDTH} {MAP_HEIGHT}" aria-hidden="true">
			{#each provinceShapes as shape (shape.provCode)}
				{@const level = mapLevelOf(byCode.get(shape.provCode)?.reading ?? null)}
				<path
					role="presentation"
					d={shape.d}
					fill={mapLevelStyle[level].color}
					data-prov-code={shape.provCode}
					data-level={level}
					data-highlighted={focus?.anchor.provCode === shape.provCode ? 'true' : undefined}
					onpointerenter={(event) => hover(shape.provCode, event)}
					onpointermove={(event) => hover(shape.provCode, event)}
					onpointerdown={(event) => {
						if (event.button !== 0) return;
						onfocus({
							kind: 'tap',
							anchor: anchorAt(shape.provCode, event),
							pointer: event.pointerType === 'mouse' ? 'mouse' : 'touch'
						});
					}}
					onpointerleave={(event) => {
						if (event.pointerType === 'mouse') onfocus({ kind: 'leave' });
					}}
				/>
			{/each}
			{#if focusedShape}
				<path class="outline" class:pinned={focus?.pinned} d={focusedShape.d} />
			{/if}
		</svg>
		{#if focus && focused}
			{@const reading = focused.reading}
			<div
				class="tooltip"
				class:pinned={focus.pinned}
				role="tooltip"
				data-pinned={focus.pinned}
				style:left="{(focus.anchor.x / MAP_WIDTH) * 100}%"
				style:top="{(focus.anchor.y / MAP_HEIGHT) * 100}%"
			>
				<strong>{focused.name}</strong>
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
		<div class="visually-hidden">
			<table>
				<caption>ระดับความเสี่ยงวันนี้รายจังหวัด</caption>
				<thead>
					<tr>
						<th scope="col">จังหวัด</th><th scope="col">ระดับ</th><th scope="col">ดัชนีความร้อน</th><th
							scope="col"
						>
							อุณหภูมิสูงสุด
						</th>
					</tr>
				</thead>
				<tbody>
					{#each provinces as province (province.provCode)}
						<tr data-prov-code={province.provCode}>
							<th scope="row">{province.name}</th>
							<td>{mapLevelStyle[mapLevelOf(province.reading)].label}</td>
							<td>{province.reading ? celsius(province.reading.provinceHeatIndex) : '—'}</td>
							<td>{province.reading ? celsius(province.reading.maxTempC) : '—'}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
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
	path.outline {
		fill: none;
		stroke: #1f2a44;
		stroke-width: 1.5;
		pointer-events: none;
	}
	path.outline.pinned {
		stroke-width: 2.5;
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
	.tooltip.pinned {
		border: 2px solid #1f2a44;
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
	.visually-hidden {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
</style>
