<script lang="ts">
	import { scaleLinear } from 'd3-scale';
	import { mapLevelStyle, type MapLevel } from '../map-level.ts';

	/**
	 * A picture of `bars`, hidden from a screen reader: the card around it gives the same values as a
	 * table. It fills the height its card has left.
	 */
	let {
		bars,
		format
	}: {
		/** A bar without a value says "ไม่มีข้อมูล" in its place. */
		bars: { label: string; value: number | null; level: MapLevel }[];
		format: (value: number) => string;
	} = $props();

	const highest = $derived(Math.max(...bars.map(({ value }) => value ?? 0)));
	/** From the axis to the top of the plot, in percent of its height. */
	const height = $derived(
		scaleLinear()
			.domain([0, highest || 1])
			.range([0, 100])
			.nice(4)
	);
	const ticks = $derived(highest ? height.ticks(4).filter(Number.isInteger) : [0]);
</script>

<div class="chart" aria-hidden="true">
	<div class="plot">
		{#each ticks as tick (tick)}
			<div class="tick" style:bottom="{height(tick)}%"><span>{tick}</span></div>
		{/each}
		<div class="bars">
			{#each bars as { label, value, level } (label)}
				<div class="slot">
					{#if value === null}
						<span class="none">ไม่มีข้อมูล</span>
					{:else}
						<span class="value">{format(value)}</span>
						<div
							class="bar"
							data-level={level}
							style:height="{height(value)}%"
							style:background={mapLevelStyle[level].color}
						></div>
					{/if}
				</div>
			{/each}
		</div>
	</div>
	<div class="labels">
		{#each bars as { label } (label)}<span>{label}</span>{/each}
	</div>
</div>

<style>
	/* The chart stretches with its card, which the grid makes as high as its row. */
	:global(.card.bar-card) {
		display: flex;
		flex-direction: column;
	}
	/* The room above is for the value over the highest bar, the room on the left for the ticks. */
	.chart {
		display: flex;
		flex: 1;
		flex-direction: column;
		padding: 1.5rem 0 0 1.5rem;
	}
	.plot {
		position: relative;
		flex: 1;
		min-height: 12rem;
	}
	.tick {
		position: absolute;
		right: 0;
		left: 0;
		border-top: 1px solid var(--color-line);
	}
	.tick span {
		position: absolute;
		right: 100%;
		padding-right: 0.375rem;
		color: var(--color-muted);
		font-size: 0.75rem;
		line-height: 1;
		transform: translateY(-50%);
	}
	.bars {
		position: absolute;
		inset: 0;
		display: flex;
	}
	.slot {
		display: flex;
		flex: 1 1 0;
		flex-direction: column;
		align-items: center;
		justify-content: flex-end;
		min-width: 0;
		text-align: center;
	}
	.value {
		font-size: 0.9375rem;
		font-weight: 600;
		line-height: 1.4;
		/* No gridline runs through the number. */
		background: var(--color-base-100);
	}
	.none {
		padding-bottom: 0.25rem;
		color: var(--color-muted);
		font-size: 0.75rem;
		line-height: 1.4;
	}
	.bar {
		flex: none;
		width: 62%;
		border-radius: 0.25rem 0.25rem 0 0;
	}
	.labels {
		display: flex;
		padding-top: 0.375rem;
	}
	.labels span {
		flex: 1 1 0;
		min-width: 0;
		font-size: 0.75rem;
		line-height: 1.4;
		text-align: center;
	}
</style>
