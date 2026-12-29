<script lang="ts">
	import ChartLine from '@lucide/svelte/icons/chart-line';
	import { scaleLinear, scalePoint } from 'd3-scale';
	import { explanations } from '../explanations.ts';
	import { celsius, mapLevelOf, mapLevelStyle } from '../map-level.ts';
	import type { ForecastDay, NationalDay } from '../server/dashboard.ts';
	import { thaiShortDate } from '../thai-date.ts';
	import Card from './Card.svelte';
	import InfoButton from './InfoButton.svelte';

	let {
		trend,
		national,
		forecast,
		interactive
	}: {
		/** The past days, from History. */
		trend: NationalDay[];
		/** Today, the first day of the Outlook. */
		national: NationalDay;
		/** The days after today, which end the Outlook. */
		forecast: ForecastDay[];
		/** False in the Dashboard Image, where nothing can be tapped. */
		interactive: boolean;
	} = $props();

	type Source = 'trend' | 'outlook';
	type ChartDay = NationalDay & { source: Source };

	const WIDTH = 360;
	const HEIGHT = 190;
	const margin = { top: 26, right: 12, bottom: 44, left: 32 };

	const outlook = $derived<NationalDay[]>([national, ...forecast]);
	const days: ChartDay[] = $derived([
		...trend.map((day) => ({ ...day, source: 'trend' as const })),
		...outlook.map((day) => ({ ...day, source: 'outlook' as const }))
	]);
	const points = $derived(
		days.flatMap((day) =>
			day.reading ? [{ ...day, value: day.reading.nationalHeatIndex, reading: day.reading }] : []
		)
	);
	const values = $derived(points.map((point) => point.value));
	const x = $derived(
		scalePoint<string>()
			.domain(days.map((day) => day.date))
			.range([margin.left, WIDTH - margin.right])
			.padding(0.3)
	);
	const y = $derived(
		scaleLinear()
			.domain(values.length ? [Math.min(...values) - 1, Math.max(...values) + 1] : [27, 42])
			.range([HEIGHT - margin.bottom, margin.top])
			.nice(4)
	);
	/** One path per run of consecutive days with a reading: a day without one leaves a gap. */
	function runs(line: NationalDay[]): string[] {
		return line
			.reduce<NationalDay[][]>((acc, day, i) => {
				if (!day.reading) return acc;
				if (i > 0 && line[i - 1].reading) acc.at(-1)!.push(day);
				else acc.push([day]);
				return acc;
			}, [])
			.filter((run) => run.length > 1)
			.map((run) =>
				run
					.map((day, i) => `${i ? 'L' : 'M'}${x(day.date)},${y(day.reading!.nationalHeatIndex)}`)
					.join('')
			);
	}
	/** The dashed line joins yesterday's point, never an earlier one, so it never crosses a past day. */
	const yesterday = $derived(trend.at(-1));
	const lines = $derived<{ source: Source; d: string }[]>([
		...runs(trend).map((d) => ({ source: 'trend' as const, d })),
		...runs(yesterday ? [yesterday, ...outlook] : outlook).map((d) => ({
			source: 'outlook' as const,
			d
		}))
	]);
	const step = $derived(x.step());

	/** What a reader must know of a forecast day: that its value may yet rise, or that it is not TMD's. */
	const notes = $derived(
		forecast.flatMap(({ date, reading, source }) => {
			if (source === 'weatherapi') return [`${thaiShortDate(date)}: ที่มา WeatherAPI.com`];
			if (reading?.coveredUntil === undefined) return [];
			const hour = String(reading.coveredUntil).padStart(2, '0');
			return [`${thaiShortDate(date)}: ข้อมูลถึง ${hour}.00 น.`];
		})
	);
</script>

<Card tag="section" class="trend" aria-labelledby="trend-heading">
	<div class="band">
		<ChartLine size={22} aria-hidden="true" />
		<h2 id="trend-heading">
			<span class="phrase">แนวโน้ม {trend.length} วันที่ผ่านมา</span>
			<span class="phrase">และการคาดการณ์ {outlook.length} วัน</span>
			<small>ดัชนีความร้อนสูงสุดเฉลี่ยทั้งประเทศ</small>
		</h2>
		{#if interactive}<InfoButton explanation={explanations.trend(forecast.length)} />{/if}
	</div>
	<svg viewBox="0 0 {WIDTH} {HEIGHT}" aria-hidden="true">
		<rect
			class="today"
			data-date={national.date}
			x={x(national.date)! - step / 2}
			y={4}
			width={step}
			height={HEIGHT - 4}
			rx="6"
		/>
		<text class="today-label" x={x(national.date)} y={17} text-anchor="middle">วันนี้</text>
		{#each y.ticks(4) as tick (tick)}
			<line class="grid" x1={margin.left} x2={WIDTH - margin.right} y1={y(tick)} y2={y(tick)} />
			<text class="tick" x={margin.left - 6} y={y(tick)} dy="0.32em" text-anchor="end">{tick}</text>
		{/each}
		{#each lines as { source, d } (d)}
			<path class="line {source}" data-source={source} {d} />
		{/each}
		{#each points as point (point.date)}
			{@const level = mapLevelOf(point.reading)}
			<circle
				class="point {point.source}"
				cx={x(point.date)}
				cy={y(point.value)}
				r="5"
				style:--level={mapLevelStyle[level].color}
				data-date={point.date}
				data-value={point.value.toFixed(1)}
				data-level={level}
				data-source={point.source}
			/>
		{/each}
		{#each days as day (day.date)}
			<text
				class="day {day.source}"
				data-date={day.date}
				x={x(day.date)}
				y={HEIGHT - margin.bottom + 18}
				text-anchor="middle"
			>
				{thaiShortDate(day.date)}
			</text>
			<text
				class="value {day.source}"
				x={x(day.date)}
				y={HEIGHT - margin.bottom + 36}
				text-anchor="middle"
			>
				{day.reading ? day.reading.nationalHeatIndex.toFixed(1) : '—'}
			</text>
		{/each}
	</svg>
	<ul class="legend">
		<li>
			<svg viewBox="0 0 40 12" aria-hidden="true">
				<line class="line trend" x1="1" x2="39" y1="6" y2="6" />
				<circle class="point trend" cx="20" cy="6" r="3.5" style:--level="var(--color-primary)" />
			</svg>
			ข้อมูลย้อนหลัง
		</li>
		<li>
			<svg viewBox="0 0 40 12" aria-hidden="true">
				<line class="line outlook" x1="1" x2="39" y1="6" y2="6" />
				<circle class="point outlook" cx="20" cy="6" r="3.5" style:--level="var(--color-primary)" />
			</svg>
			ค่าคาดการณ์
		</li>
	</ul>
	{#if notes.length}
		<p class="notes">
			{#each notes as note (note)}<span>{note}</span>{/each}
		</p>
	{/if}
	<div class="visually-hidden">
		<table>
			<caption>ดัชนีความร้อนสูงสุดเฉลี่ยทั้งประเทศ {trend.length} วันที่ผ่านมา</caption>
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
	/* A heading too long for its line breaks between the phrases, never inside one. */
	.phrase {
		white-space: nowrap;
	}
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
	.today {
		fill: var(--color-secondary);
	}
	.today-label {
		fill: var(--color-secondary-content);
		font-size: 12px;
		font-weight: 600;
	}
	.line {
		fill: none;
		stroke: var(--color-primary);
		stroke-width: 2;
		stroke-linejoin: round;
	}
	.line.outlook {
		stroke-dasharray: 5 4;
	}
	.point {
		fill: var(--level);
		stroke: var(--color-base-100);
		stroke-width: 2;
	}
	.point.outlook {
		fill: var(--color-base-100);
		stroke: var(--level);
		stroke-width: 2.5;
	}
	.day {
		fill: var(--color-base-content);
		font-size: 12px;
	}
	.value {
		fill: var(--color-base-content);
		font-size: 13px;
		font-weight: 600;
	}
	.day.outlook,
	.value.outlook {
		fill: var(--color-muted);
	}
	.legend {
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem 1.25rem;
		justify-content: center;
		margin: 0.5rem 0 0;
		padding: 0;
		color: var(--color-muted);
		font-size: 0.875rem;
		list-style: none;
	}
	.legend li {
		display: inline-flex;
		gap: 0.375rem;
		align-items: center;
	}
	.legend svg {
		width: 40px;
		margin: 0;
	}
	.notes {
		display: flex;
		flex-wrap: wrap;
		gap: 0 1.25rem;
		justify-content: center;
		margin: 0.25rem 0 0;
		color: var(--color-muted);
		font-size: 0.8125rem;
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
