<script lang="ts">
	import ChartLine from '@lucide/svelte/icons/chart-line';
	import { scaleLinear, scalePoint } from 'd3-scale';
	import { celsius, mapLevelOf, mapLevelStyle } from '../map-level.ts';
	import type { NationalDay } from '../server/dashboard.ts';
	import { thaiShortDate } from '../thai-date.ts';
	import Card from './Card.svelte';

	let { trend }: { trend: NationalDay[] } = $props();

	const WIDTH = 360;
	const HEIGHT = 170;
	const margin = { top: 14, right: 16, bottom: 44, left: 36 };

	const points = $derived(
		trend.flatMap((day) =>
			day.reading
				? [{ date: day.date, value: day.reading.nationalHeatIndex, reading: day.reading }]
				: []
		)
	);
	const values = $derived(points.map((point) => point.value));
	const x = $derived(
		scalePoint<string>()
			.domain(trend.map((day) => day.date))
			.range([margin.left, WIDTH - margin.right])
			.padding(0.4)
	);
	const y = $derived(
		scaleLinear()
			.domain(values.length ? [Math.min(...values) - 1, Math.max(...values) + 1] : [27, 42])
			.range([HEIGHT - margin.bottom, margin.top])
			.nice(4)
	);
	/** One line per run of consecutive days with a reading: a day without one leaves a gap. */
	const runs = $derived(
		trend
			.reduce<NationalDay[][]>((acc, day, i) => {
				if (!day.reading) return acc;
				if (i > 0 && trend[i - 1].reading) acc.at(-1)!.push(day);
				else acc.push([day]);
				return acc;
			}, [])
			.filter((run) => run.length > 1)
			.map((run) =>
				run.map((day, i) => `${i ? 'L' : 'M'}${x(day.date)},${y(day.reading!.nationalHeatIndex)}`)
			)
			.map((commands) => commands.join(''))
	);
</script>

<Card tag="section" class="trend" aria-labelledby="trend-heading">
	<h2 id="trend-heading" class="band">
		<ChartLine size={22} aria-hidden="true" />
		<span>
			แนวโน้ม {trend.length} วันที่ผ่านมา <small>ดัชนีความร้อนเฉลี่ยทั้งประเทศ จากข้อมูลย้อนหลัง</small>
		</span>
	</h2>
	<svg viewBox="0 0 {WIDTH} {HEIGHT}" aria-hidden="true">
		{#each y.ticks(4) as tick (tick)}
			<line class="grid" x1={margin.left} x2={WIDTH - margin.right} y1={y(tick)} y2={y(tick)} />
			<text class="tick" x={margin.left - 6} y={y(tick)} dy="0.32em" text-anchor="end">{tick}</text>
		{/each}
		{#each runs as d (d)}
			<path class="line" {d} />
		{/each}
		{#each points as point (point.date)}
			{@const level = mapLevelOf(point.reading)}
			<circle
				class="point"
				cx={x(point.date)}
				cy={y(point.value)}
				r="5"
				fill={mapLevelStyle[level].color}
				data-date={point.date}
				data-value={point.value.toFixed(1)}
				data-level={level}
			/>
		{/each}
		{#each trend as day (day.date)}
			<text class="day" x={x(day.date)} y={HEIGHT - margin.bottom + 18} text-anchor="middle">
				{thaiShortDate(day.date)}
			</text>
			<text class="value" x={x(day.date)} y={HEIGHT - margin.bottom + 36} text-anchor="middle">
				{day.reading ? day.reading.nationalHeatIndex.toFixed(1) : '—'}
			</text>
		{/each}
	</svg>
	<div class="visually-hidden">
		<table>
			<caption>ดัชนีความร้อนเฉลี่ยทั้งประเทศ {trend.length} วันที่ผ่านมา</caption>
			<thead>
				<tr><th scope="col">วันที่</th><th scope="col">ดัชนีความร้อน</th><th scope="col">ระดับ</th></tr>
			</thead>
			<tbody>
				{#each trend as day (day.date)}
					<tr data-date={day.date}>
						<th scope="row">{thaiShortDate(day.date)}</th>
						<td>{day.reading ? celsius(day.reading.nationalHeatIndex) : 'ไม่มีข้อมูล'}</td>
						<td>{day.reading ? mapLevelStyle[mapLevelOf(day.reading)].label : '—'}</td>
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
</Card>

<style>
	svg {
		display: block;
		width: 100%;
		max-width: 32rem;
		height: auto;
		margin: 0 auto;
		font-variant-numeric: tabular-nums;
	}
	.grid {
		stroke: var(--color-line);
		stroke-width: 1;
	}
	.tick {
		fill: var(--color-muted);
		font-size: 12px;
	}
	.line {
		fill: none;
		stroke: var(--color-primary);
		stroke-width: 2;
		stroke-linejoin: round;
	}
	.point {
		stroke: #fff;
		stroke-width: 2;
	}
	.day {
		fill: var(--color-base-content);
		font-size: 13px;
	}
	.value {
		fill: var(--color-base-content);
		font-size: 14px;
		font-weight: 600;
	}
	/* On a wrapper, not the table: Firefox draws a table's caption outside the clipped box. */
	.visually-hidden {
		position: absolute;
		width: 1px;
		height: 1px;
		margin: -1px;
		padding: 0;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
		border: 0;
	}
</style>
