<script lang="ts">
	import CalendarClock from '@lucide/svelte/icons/calendar-clock';
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
	import type { Snippet } from 'svelte';
	import divisionLogo from '../assets/division-logo.png';
	import type { Dashboard } from '../server/dashboard.ts';
	import { nextView, type MapEvent, type MapView } from '../map-focus.ts';
	import { provinceShape } from '../province-shapes.ts';
	import { dataTimeLine } from '../thai-date.ts';
	import AdviceTable from './AdviceTable.svelte';
	import ForecastCards from './ForecastCards.svelte';
	import LevelChart from './LevelChart.svelte';
	import NationalCards from './NationalCards.svelte';
	import ProvinceMap from './ProvinceMap.svelte';
	import ProvinceRanking from './ProvinceRanking.svelte';
	import RegionChart from './RegionChart.svelte';
	import SiteFooter from './SiteFooter.svelte';
	import TrendChart from './TrendChart.svelte';

	let {
		data,
		image = false,
		headerEnd
	}: {
		data: Dashboard;
		/**
		 * The Dashboard Image's page: the wide-screen layout at any viewport, the whole country and no
		 * tooltip or highlight, so the picture is the same for everyone.
		 */
		image?: boolean;
		headerEnd?: Snippet;
	} = $props();

	const stamp = $derived(
		dataTimeLine({
			today: data.today,
			dataTime: data.dataTime,
			hasReading: data.national.reading !== null
		})
	);

	let view = $state.raw<MapView>({ region: null, focus: null });
	let dialogOpen = $state(false);
	const onmap = (event: MapEvent) => {
		if (!image) view = nextView(view, event);
	};

	function select(provCode: string, from: 'table' | 'dialog') {
		const shape = provinceShape.get(provCode);
		if (shape) onmap({ kind: 'select', anchor: { provCode, ...shape.centre }, from });
	}
</script>

<svelte:window
	onkeydown={(event) => {
		// The Escape that closes the dialog keeps the pin, also while the key is held down.
		if (event.key === 'Escape' && !event.repeat && !dialogOpen) onmap({ kind: 'dismiss' });
	}}
/>

<div class="layout" class:image>
	{#if data.fetchFailedBanner}
		<p role="alert" class="banner">
			<TriangleAlert size={20} aria-hidden="true" />
			ระบบดึงข้อมูลพยากรณ์อากาศไม่สำเร็จ จึงไม่มีข้อมูลดัชนีความร้อนในขณะนี้
		</p>
	{/if}

	<div class="page">
		<header>
			<div class="brand">
				<img src={divisionLogo} alt="กองโรคจากการประกอบอาชีพและสิ่งแวดล้อม" width="712" height="315" />
				<h1>ดัชนีความร้อนรายจังหวัด</h1>
			</div>
			{#if stamp}
				<p class="stamp">
					<CalendarClock size={18} aria-hidden="true" />
					{stamp}
				</p>
			{/if}
			{@render headerEnd?.()}
		</header>
		<!-- The source order is the phone's reading order; the grid places the parts on wider screens. -->
		<main class:no-forecast={!data.forecast.length}>
			<div class="area cards">
				<NationalCards
					national={data.national}
					levelCounts={data.levelCounts}
					ranking={data.ranking}
				/>
			</div>
			<div class="area map">
				<ProvinceMap provinces={data.provinces} {view} interactive={!image} {onmap} />
			</div>
			<div class="area ranking">
				<ProvinceRanking
					ranking={data.ranking}
					provinces={data.provinces}
					pinned={view.focus?.pinned ? view.focus.anchor.provCode : null}
					interactive={!image}
					bind:dialogOpen
					onselect={select}
				/>
			</div>
			{#if data.forecast.length}
				<div class="area forecast"><ForecastCards forecast={data.forecast} /></div>
			{/if}
			<div class="area trend">
				<TrendChart trend={data.trend} outlook={[data.national, ...data.forecast]} />
			</div>
			<div class="area regions"><RegionChart regions={data.regions} /></div>
			<div class="area counts">
				<LevelChart levelCounts={data.levelCounts} missingProvinces={data.missingProvinces} />
			</div>
			<div class="area advice"><AdviceTable /></div>
		</main>
		<SiteFooter />
	</div>
</div>

<style>
	/*
	 * The layout answers the width of this box, not the viewport, so the Dashboard Image's page can
	 * keep the wide-screen layout at any viewport. Its breakpoints are those of breakpoints.ts.
	 */
	.layout {
		container: page / inline-size;
	}
	.layout.image {
		width: 1280px;
	}
	.banner {
		display: flex;
		gap: 0.5rem;
		align-items: center;
		justify-content: center;
		margin: 0;
		padding: 0.625rem 1rem;
		border-bottom: 1px solid var(--color-banner-line);
		background: var(--color-warning);
		color: var(--color-warning-content);
		font-weight: 600;
		text-align: center;
	}
	.page {
		max-width: 90rem;
		margin: 0 auto;
		padding: 0 1rem;
	}
	header {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem 1.5rem;
		align-items: center;
		justify-content: space-between;
		padding: 1rem 0;
	}
	.brand {
		display: flex;
		gap: 0.625rem;
		align-items: center;
		min-width: 0;
	}
	.brand img {
		flex: none;
		width: auto;
		height: 3.5rem;
	}
	h1 {
		margin: 0;
		color: var(--color-primary);
		font-size: clamp(1.375rem, 4vw, 2rem);
		font-weight: 600;
		line-height: 1.25;
	}
	.stamp {
		display: inline-flex;
		gap: 0.375rem;
		align-items: center;
		margin: 0;
		padding: 0.25rem 0.75rem;
		border-radius: 999px;
		background: var(--color-secondary);
		color: var(--color-secondary-content);
	}
	.stamp :global(svg) {
		flex: none;
	}
	/* The line breaks inside its pill, so that the save button stays beside it. */
	@container page (max-width: 760px) {
		header {
			column-gap: 0.75rem;
		}
		.stamp {
			flex: 1 1 14rem;
			max-width: max-content;
			border-radius: 1.25rem;
		}
	}
	main {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 1rem;
		padding-bottom: 1rem;
	}
	.area {
		min-width: 0;
	}
	@container page (min-width: 761px) {
		.brand {
			gap: 1rem;
		}
		.brand img {
			height: 5.5rem;
		}
		main {
			grid-template-columns: repeat(2, minmax(0, 1fr));
			grid-template-areas:
				'cards cards'
				'map ranking'
				'forecast trend'
				'regions counts'
				'advice advice';
		}
		main.no-forecast {
			grid-template-areas:
				'cards cards'
				'map ranking'
				'trend trend'
				'regions counts'
				'advice advice';
		}
	}
	@container page (min-width: 1024px) {
		main {
			grid-template-columns: repeat(12, minmax(0, 1fr));
			grid-template-rows: auto 1fr auto auto;
			grid-template-areas:
				'map map map map cards cards cards cards cards cards cards cards'
				'map map map map forecast forecast forecast trend trend trend trend trend'
				'regions regions regions regions counts counts counts counts ranking ranking ranking ranking'
				'advice advice advice advice advice advice advice advice advice advice advice advice';
		}
		main.no-forecast {
			grid-template-areas:
				'map map map map cards cards cards cards cards cards cards cards'
				'map map map map trend trend trend trend trend trend trend trend'
				'regions regions regions regions counts counts counts counts ranking ranking ranking ranking'
				'advice advice advice advice advice advice advice advice advice advice advice advice';
		}
	}
	@container page (min-width: 761px) {
		.cards {
			grid-area: cards;
		}
		.map {
			grid-area: map;
		}
		.forecast {
			grid-area: forecast;
		}
		.ranking {
			grid-area: ranking;
		}
		.trend {
			grid-area: trend;
		}
		.regions {
			grid-area: regions;
		}
		.counts {
			grid-area: counts;
		}
		.advice {
			grid-area: advice;
		}
	}
</style>
