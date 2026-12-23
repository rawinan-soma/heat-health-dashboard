<script lang="ts">
	import CalendarDays from '@lucide/svelte/icons/calendar-days';
	import Thermometer from '@lucide/svelte/icons/thermometer';
	import { celsius } from '../map-level.ts';
	import type { ForecastDay } from '../server/dashboard.ts';
	import { forecastDayLabel } from '../thai-date.ts';
	import Card from './Card.svelte';
	import LevelBadge from './LevelBadge.svelte';

	let { forecast }: { forecast: ForecastDay[] } = $props();
</script>

<Card tag="section" class="forecast" aria-labelledby="forecast-heading">
	<h2 id="forecast-heading" class="band">
		<CalendarDays size={22} aria-hidden="true" />
		<span>
			การคาดการณ์ {forecast.length} วันข้างหน้า <small>ดัชนีความร้อนเฉลี่ยทั้งประเทศ</small>
		</span>
	</h2>
	<ol>
		{#each forecast as day, index (day.date)}
			<li class="day" data-date={day.date}>
				<Thermometer size={36} strokeWidth={1.75} aria-hidden="true" />
				<div>
					<span class="name">{forecastDayLabel(index + 1, day.date)}</span>
					<span class="value">
						{day.reading ? celsius(day.reading.nationalHeatIndex) : '—'}
					</span>
					<LevelBadge reading={day.reading} />
					{#if day.reading?.coveredUntil !== undefined}
						<span class="note">
							ข้อมูลถึง {String(day.reading.coveredUntil).padStart(2, '0')}:00 น.
						</span>
					{/if}
					{#if day.source === 'weatherapi'}
						<span class="note">ที่มา: WeatherAPI.com</span>
					{/if}
				</div>
			</li>
		{/each}
	</ol>
</Card>

<style>
	:global(.card.forecast) {
		display: flex;
		flex-direction: column;
	}
	ol {
		display: grid;
		flex: 1;
		grid-auto-rows: 1fr;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 13rem), 1fr));
		gap: 0.5rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.day {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 1rem;
		padding: 0.5rem;
		border: 1px solid var(--color-line);
		border-radius: var(--radius-field);
	}
	.day :global(svg) {
		flex: none;
		color: var(--color-primary);
	}
	.day div {
		display: flex;
		flex-direction: column;
		align-items: center;
		/* The icons line up although only one day names its source. */
		min-width: 8.5rem;
		gap: 0.25rem;
		text-align: center;
	}
	.name {
		font-weight: 600;
	}
	.note {
		color: var(--color-muted);
		font-size: 0.875rem;
	}
	.value {
		font-size: 1.5rem;
		font-weight: 600;
		line-height: 1.2;
		white-space: nowrap;
	}
</style>
