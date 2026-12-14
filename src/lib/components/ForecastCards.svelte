<script lang="ts">
	import CalendarDays from '@lucide/svelte/icons/calendar-days';
	import { celsius } from '../map-level.ts';
	import type { NationalDay } from '../server/dashboard.ts';
	import { forecastDayName, thaiShortDate } from '../thai-date.ts';
	import Card from './Card.svelte';
	import LevelBadge from './LevelBadge.svelte';

	let { forecast }: { forecast: NationalDay[] } = $props();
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
				<span class="name">{forecastDayName(index + 1)} {thaiShortDate(day.date)}</span>
				<span class="value">
					{day.reading ? celsius(day.reading.nationalHeatIndex) : '—'}
				</span>
				<LevelBadge reading={day.reading} />
			</li>
		{/each}
	</ol>
</Card>

<style>
	ol {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(7rem, 1fr));
		gap: 0.5rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.day {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.25rem;
		padding: 0.5rem;
		border: 1px solid var(--color-line);
		border-radius: var(--radius-field);
		text-align: center;
	}
	.name {
		font-weight: 600;
	}
	.value {
		font-size: 1.5rem;
		font-weight: 600;
		line-height: 1.2;
		white-space: nowrap;
	}
</style>
