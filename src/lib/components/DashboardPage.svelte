<script lang="ts">
	import CalendarClock from '@lucide/svelte/icons/calendar-clock';
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
	import type { Snippet } from 'svelte';
	import divisionLogo from '../assets/division-logo.png';
	import type { Dashboard } from '../server/dashboard.ts';
	import { explanations } from '../explanations.ts';
	import { nextView, type MapEvent, type MapView } from '../map-focus.ts';
	import { PAGE_NAME, PAGE_NAME_ENGLISH } from '../page-name.ts';
	import { provinceShape } from '../province-shapes.ts';
	import { dataTimeLine } from '../thai-date.ts';
	import AdviceTable from './AdviceTable.svelte';
	import InfoButton from './InfoButton.svelte';
	import LevelCards from './LevelCards.svelte';
	import PressGuard from './PressGuard.svelte';
	import ProvinceMap from './ProvinceMap.svelte';
	import ProvinceRanking from './ProvinceRanking.svelte';
	import RegionChart from './RegionChart.svelte';
	import SiteFooter from './SiteFooter.svelte';
	import SummaryCards from './SummaryCards.svelte';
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

	const stamp = $derived(dataTimeLine(data.dataTime));

	let view = $state.raw<MapView>({ region: null, focus: null });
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
		// Held down, the Escape that closed a dialog keeps the pin.
		if (event.key === 'Escape' && !event.repeat) onmap({ kind: 'dismiss' });
	}}
/>

<PressGuard />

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
				<h1>{PAGE_NAME} <span>{PAGE_NAME_ENGLISH}</span></h1>
			</div>
			<div class="status">
				{#if stamp}
					<div class="stamp">
						<CalendarClock size={18} aria-hidden="true" />
						<p><span>{stamp.date}</span> <span>{stamp.time}</span></p>
						{#if !image}<InfoButton explanation={explanations.source} />{/if}
					</div>
				{/if}
				{@render headerEnd?.()}
			</div>
		</header>
		<!-- The source order is the phone's reading order; the grid places the parts on wider screens. -->
		<main>
			<div class="area cards">
				<LevelCards levelCounts={data.national.reading && data.levelCounts} interactive={!image} />
			</div>
			<div class="area map">
				<ProvinceMap provinces={data.provinces} {view} interactive={!image} {onmap} />
			</div>
			<div class="area summary">
				<SummaryCards national={data.national} ranking={data.ranking} interactive={!image} />
			</div>
			<div class="area ranking">
				<ProvinceRanking
					ranking={data.ranking}
					provinces={data.provinces}
					pinned={view.focus?.pinned ? view.focus.anchor.provCode : null}
					interactive={!image}
					onselect={select}
				/>
			</div>
			<div class="area trend">
				<TrendChart
					trend={data.trend}
					national={data.national}
					forecast={data.forecast}
					interactive={!image}
				/>
			</div>
			<div class="area regions"><RegionChart regions={data.regions} interactive={!image} /></div>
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
		display: grid;
		gap: 0.5rem;
		padding: 1rem 0;
	}
	/* The Dashboard Image has the data time at the top right, over the site's address. */
	.image header {
		grid-template-columns: minmax(0, 1fr) auto;
		align-items: center;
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
	h1 span {
		display: block;
		color: var(--color-muted);
		font-size: 0.65em;
	}
	/* Small enough to stay on one line beside the longest date. */
	.image h1 {
		font-size: 1.875rem;
	}
	.status {
		display: flex;
		gap: 0.75rem;
		align-items: center;
	}
	.image .status {
		flex-direction: column;
		gap: 0.375rem;
		align-items: flex-end;
	}
	.stamp {
		display: flex;
		gap: 0.375rem;
		align-items: center;
		padding: 0.25rem 0.75rem;
		border-radius: 1.25rem;
		font-size: clamp(0.875rem, 4.4cqi, 1rem);
		background: var(--color-secondary);
		color: var(--color-secondary-content);
	}
	.stamp :global(svg) {
		flex: none;
	}
	.stamp :global(.info) {
		margin-right: -0.5rem;
	}
	/* The line breaks only between its two parts, and inside its pill, beside the save button. */
	.stamp span {
		white-space: nowrap;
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
				'map summary'
				'map trend'
				'regions ranking'
				'advice advice';
		}
	}
	@container page (min-width: 1180px) {
		/* Of the eight tracks beside the map, a level card and the summary cards both take two. */
		main {
			grid-template-columns: 40.9% repeat(8, minmax(0, 1fr));
			grid-template-rows: auto auto 1fr auto;
			grid-template-areas:
				'map cards cards cards cards cards cards cards cards'
				'map summary summary trend trend trend trend trend trend'
				'map regions regions regions regions ranking ranking ranking ranking'
				'advice advice advice advice advice advice advice advice advice';
		}
	}
	@container page (min-width: 761px) {
		.cards {
			grid-area: cards;
		}
		.map {
			grid-area: map;
		}
		.summary {
			grid-area: summary;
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
		.advice {
			grid-area: advice;
		}
	}
</style>
