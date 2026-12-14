<script lang="ts">
	import type { NationalDay } from '../server/dashboard.ts';
	import { forecastDayName, thaiShortDate } from '../thai-date.ts';
	import LevelBadge from './LevelBadge.svelte';

	let { forecast }: { forecast: NationalDay[] } = $props();
</script>

<section class="forecast" aria-labelledby="forecast-heading">
	<h2 id="forecast-heading">
		การคาดการณ์ {forecast.length} วันข้างหน้า <small>ดัชนีความร้อนเฉลี่ยทั้งประเทศ</small>
	</h2>
	<ol>
		{#each forecast as day, index (day.date)}
			<li class="day" data-date={day.date}>
				<span class="name">{forecastDayName(index + 1)} {thaiShortDate(day.date)}</span>
				<span class="value">
					{day.reading ? `${day.reading.nationalHeatIndex.toFixed(1)} °C` : '—'}
				</span>
				<LevelBadge reading={day.reading} />
			</li>
		{/each}
	</ol>
</section>

<style>
	.forecast {
		padding: 0.75rem 1rem;
		border: 1px solid #dde1e6;
		border-radius: 0.625rem;
		background: #fff;
	}
	h2 {
		margin: 0 0 0.5rem;
		font-size: 1rem;
		font-weight: 500;
	}
	small {
		color: #555d66;
		font-weight: 400;
	}
	ol {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(7.5rem, 1fr));
		gap: 0.75rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.day {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 0.25rem;
	}
	.name {
		font-weight: 600;
	}
	.value {
		font-size: 1.5rem;
		font-weight: 700;
		font-variant-numeric: tabular-nums;
	}
</style>
