<script lang="ts">
	import MapIcon from '@lucide/svelte/icons/map';
	import type { ProvinceToday } from '../server/dashboard.ts';
	import { celsius, mapLevelOf, mapLevels, mapLevelStyle } from '../map-level.ts';
	import type { MapEvent, MapFocus } from '../map-focus.ts';
	import { MAP_HEIGHT, MAP_WIDTH, provinceShape, provinceShapes } from '../province-shapes.ts';
	import { placeTooltip } from '../tooltip-placement.ts';
	import Card from './Card.svelte';

	let {
		provinces,
		focus,
		onfocus
	}: { provinces: ProvinceToday[]; focus: MapFocus; onfocus: (event: MapEvent) => void } = $props();

	const byCode = $derived(new Map(provinces.map((p) => [p.provCode, p])));
	const focused = $derived(focus ? byCode.get(focus.anchor.provCode) : undefined);
	const focusedShape = $derived(focus ? provinceShape.get(focus.anchor.provCode) : undefined);

	let canvas = $state<HTMLDivElement>();
	let tooltip = $state<HTMLDivElement>();
	/** The tooltip's top-left corner in percent of the map, once measured for the current focus. */
	let placement = $state<{ left: number; top: number } | null>(null);

	$effect(() => {
		placement = null;
		if (!focus || !canvas || !tooltip) return;
		const box = { width: canvas.clientWidth, height: canvas.clientHeight };
		const { left, top } = placeTooltip(
			{
				x: (focus.anchor.x / MAP_WIDTH) * box.width,
				y: (focus.anchor.y / MAP_HEIGHT) * box.height
			},
			{ width: tooltip.offsetWidth, height: tooltip.offsetHeight },
			box
		);
		placement = { left: (left / box.width) * 100, top: (top / box.height) * 100 };
	});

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

<Card tag="section" class="map-card" aria-labelledby="map-heading">
	<h2 id="map-heading" class="band">
		<MapIcon size={22} aria-hidden="true" />
		<span>ระดับความเสี่ยงจากความร้อนรายจังหวัด <small>วันนี้</small></span>
	</h2>
	<div class="map-box">
		<figure class="map">
			<div class="canvas" data-map-canvas bind:this={canvas}>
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
						<path class="focus-line" class:pinned={focus?.pinned} d={focusedShape.d} />
					{/if}
				</svg>
				{#if focus && focused}
					{@const reading = focused.reading}
					<div
						bind:this={tooltip}
						class="tooltip"
						class:pinned={focus.pinned}
						role="tooltip"
						data-pinned={focus.pinned}
						style:left="{placement?.left ?? 0}%"
						style:top="{placement?.top ?? 0}%"
						style:visibility={placement ? null : 'hidden'}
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
				<p class="legend-title" aria-hidden="true">ระดับความเสี่ยง <small>(ดัชนีความร้อน)</small></p>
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
								<th scope="col">จังหวัด</th><th scope="col">ระดับ</th><th scope="col">
									ดัชนีความร้อน
								</th><th scope="col"> อุณหภูมิสูงสุด </th>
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
	</div>
</Card>

<style>
	/*
	 * On a phone (760 px or less) the legend is always under the map (#14). On a wider screen it sits
	 * beside the map when the card has room for both.
	 */
	.map-box {
		container-type: inline-size;
	}
	.map {
		margin: 0;
	}
	@container page (min-width: 761px) {
		@container (min-width: 22rem) {
			.map {
				display: flex;
				gap: 1rem;
				align-items: flex-start;
			}
			.map .canvas {
				flex: 1 1 auto;
				min-width: 0;
			}
			.map figcaption {
				flex: 0 0 9.5rem;
			}
			.map .legend-title {
				margin-top: 0;
			}
			.map .legend {
				flex-direction: column;
				flex-wrap: nowrap;
				gap: 0.5rem;
			}
			.map .legend li {
				display: grid;
				grid-template-columns: 1.25rem 1fr;
				column-gap: 0.5rem;
			}
			.map .range {
				grid-column: 2;
			}
		}
	}
	.canvas {
		position: relative;
		max-width: 26rem;
		margin: 0 auto;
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
	path.focus-line {
		fill: none;
		stroke: var(--color-primary);
		stroke-width: 1.5;
		pointer-events: none;
	}
	path.focus-line.pinned {
		stroke-width: 2.5;
	}
	.tooltip {
		position: absolute;
		z-index: 1;
		display: flex;
		flex-direction: column;
		padding: 0.5rem 0.75rem;
		background: var(--color-base-100);
		border: 1px solid var(--color-base-300);
		border-radius: var(--radius-field);
		box-shadow: 0 2px 8px rgb(0 0 0 / 0.15);
		white-space: nowrap;
		pointer-events: none;
	}
	.tooltip.pinned {
		border: 2px solid var(--color-primary);
	}
	.legend-title {
		margin: 0.75rem 0 0.375rem;
		color: var(--color-primary);
		font-weight: 600;
	}
	.legend-title small {
		display: block;
		color: var(--color-muted);
		font-weight: 400;
	}
	.legend {
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem 1rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.legend li {
		display: flex;
		align-items: center;
		gap: 0.375rem;
		line-height: 1.3;
	}
	.swatch {
		width: 1.25rem;
		height: 1.25rem;
		border-radius: 0.25rem;
	}
	.range {
		color: var(--color-muted);
		font-size: 0.875rem;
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
