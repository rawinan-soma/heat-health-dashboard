<script lang="ts">
	import MapIcon from '@lucide/svelte/icons/map';
	import type { ProvinceToday } from '../server/dashboard.ts';
	import { celsius, mapLevelOf, mapLevels, mapLevelStyle } from '../map-level.ts';
	import { inView, type MapEvent, type MapView } from '../map-focus.ts';
	import { provinceShape, provinceShapes, regionFrames, wholeCountry } from '../province-shapes.ts';
	import { regions } from '../reference/regions.ts';
	import { placeTooltip } from '../tooltip-placement.ts';
	import InfoButton from '../../../prototypes/user-feedback-2/InfoButton.svelte';
	import Card from './Card.svelte';

	let {
		provinces,
		view,
		interactive,
		onmap
	}: {
		provinces: ProvinceToday[];
		view: MapView;
		/** False in the Dashboard Image, which has no Region to choose. */
		interactive: boolean;
		onmap: (event: MapEvent) => void;
	} = $props();

	const focus = $derived(view.focus);
	const frame = $derived(view.region ? regionFrames[view.region] : wholeCountry);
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
				x: ((focus.anchor.x - frame.x) / frame.width) * box.width,
				y: ((focus.anchor.y - frame.y) / frame.height) * box.height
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
			x: frame.x + ((event.clientX - box.left) / box.width) * frame.width,
			y: frame.y + ((event.clientY - box.top) / box.height) * frame.height
		};
	}

	/** Touch has no hover: a touch shows the tooltip through its tap. */
	function hover(provCode: string, event: PointerEvent) {
		if (event.pointerType === 'mouse') onmap({ kind: 'hover', anchor: anchorAt(provCode, event) });
	}
</script>

<Card tag="section" class="map-card" aria-labelledby="map-heading">
	<div class="band">
		<MapIcon size={22} aria-hidden="true" />
		<h2 id="map-heading">ระดับความเสี่ยงจากความร้อนรายจังหวัด <small>วันนี้</small></h2>
		{#if interactive}
			<!-- A browser may put a form's old value back after a reload, but not with autocomplete off. -->
			<select
				aria-label="ภาคบนแผนที่"
				autocomplete="off"
				bind:value={() => view.region, (region) => onmap({ kind: 'zoom', region })}
			>
				<option value={null}>ทั่วประเทศ</option>
				{#each regions as { region, name } (region)}
					<option value={region}>{name}</option>
				{/each}
			</select>
		{/if}
		<InfoButton topic="map" light />
	</div>
	<div class="map-box">
		<figure class="map">
			<div class="canvas" data-map-canvas bind:this={canvas}>
				<svg viewBox="{frame.x} {frame.y} {frame.width} {frame.height}" aria-hidden="true">
					{#each provinceShapes as shape (shape.provCode)}
						{@const level = mapLevelOf(byCode.get(shape.provCode)?.reading ?? null)}
						<path
							role="presentation"
							d={shape.d}
							fill={mapLevelStyle[level].color}
							class:faded={!inView(view.region, shape.provCode)}
							data-prov-code={shape.provCode}
							data-level={level}
							data-highlighted={focus?.anchor.provCode === shape.provCode ? 'true' : undefined}
							onpointerenter={(event) => hover(shape.provCode, event)}
							onpointermove={(event) => hover(shape.provCode, event)}
							onpointerdown={(event) => {
								if (event.button !== 0) return;
								onmap({
									kind: 'tap',
									anchor: anchorAt(shape.provCode, event),
									pointer: event.pointerType === 'mouse' ? 'mouse' : 'touch'
								});
							}}
							onpointerleave={(event) => {
								if (event.pointerType === 'mouse') onmap({ kind: 'leave' });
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
				<p class="shade-note">ดัชนีความร้อนเป็นค่าในที่ร่ม หากอยู่กลางแดดจัดอาจสูงขึ้นได้ถึง 7.5 °C (OSHA)</p>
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
	h2 {
		flex: 1;
	}
	/* 1rem keeps iOS from zooming the page into the field. */
	select {
		flex: none;
		min-height: 2.75rem;
		padding: 0 0.75rem;
		border: 1px solid rgb(255 255 255 / 0.6);
		border-radius: 999px;
		background: var(--color-primary);
		font-size: 1rem;
		cursor: pointer;
	}
	select:focus-visible {
		outline-color: var(--color-primary-content);
	}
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
		max-width: 26rem;
	}
	/* PROTOTYPE: beside three rows of cards the map is as wide as its card, with the legend under it. */
	@container page (min-width: 1180px) {
		.map {
			display: block !important;
		}
		.map .legend {
			flex-flow: row wrap !important;
			gap: 0.25rem 1rem !important;
		}
		.map .legend li {
			display: flex !important;
		}
		.map .canvas {
			max-width: 22.5rem;
		}
		.map .legend-title {
			margin-top: 0.75rem !important;
		}
	}
	.canvas {
		position: relative;
		margin: 0 auto;
		/* Else WebKit at times scrolls the page by hundreds of pixels as the tooltip comes and goes. */
		overflow-anchor: none;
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
		vector-effect: non-scaling-stroke;
	}
	path.faded {
		opacity: 0.25;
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
	.shade-note {
		margin: 0.75rem 0 0;
		color: var(--color-muted);
		font-size: 0.8125rem;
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
