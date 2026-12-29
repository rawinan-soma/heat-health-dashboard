<script lang="ts">
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
	import { celsius, mapLevelOf, mapLevelStyle, type MapLevel } from '../map-level.ts';
	import { hottestProvince, levelCards } from '../national-cards.ts';
	import type { Dashboard } from '../server/dashboard.ts';
	import Card from './Card.svelte';
	import LevelBadge from './LevelBadge.svelte';

	let { national, levelCounts, ranking }: Pick<Dashboard, 'national' | 'levelCounts' | 'ranking'> =
		$props();

	/** Null exactly when no Province has a reading today, as are `hottest` and the level counts. */
	const reading = $derived(national.reading);
	const hottest = $derived(hottestProvince(ranking));
	const [firstLevel, secondLevel] = $derived(levelCards(levelCounts));

	const levelColours = (level: MapLevel) =>
		`--accent: ${mapLevelStyle[level].color}; --tint: ${mapLevelStyle[level].tint}`;
</script>

<section class="cards" aria-label="ภาพรวมทั้งประเทศวันนี้">
	<Card data-card="averages">
		<div class="average">
			<h2>อุณหภูมิสูงสุดเฉลี่ย</h2>
			<p class="value">{reading ? celsius(reading.maxTempC) : '—'}</p>
		</div>
		<div class="average">
			<h2>ดัชนีความร้อนสูงสุดเฉลี่ย</h2>
			<p class="with-badge">
				<span class="value">{reading ? celsius(reading.nationalHeatIndex) : '—'}</span>
				<LevelBadge {reading} />
			</p>
		</div>
	</Card>
	<Card
		data-card="hottest"
		style={levelColours(mapLevelOf(hottest ? hottest.province.reading : null))}
	>
		<h2>ดัชนีความร้อนสูงสุด</h2>
		{#if hottest}
			<p class="name">{hottest.province.name}</p>
			{#if hottest.tied}<p class="tied">และอีก {hottest.tied} จังหวัด</p>{/if}
		{/if}
		<p class="with-badge">
			<span class="value">
				{hottest ? celsius(hottest.province.reading.provinceHeatIndex) : '—'}
			</span>
			<LevelBadge reading={hottest ? hottest.province.reading : null} />
		</p>
	</Card>
	{#each [{ id: 'first-level', ...firstLevel }, { id: 'second-level', ...secondLevel }] as { id, level, provinces } (id)}
		<Card data-card={id} style={levelColours(level)}>
			<h2 class="level">
				<TriangleAlert class="icon" size="1em" aria-hidden="true" />
				ระดับ{mapLevelStyle[level].label}
			</h2>
			<p class="count">
				{#if provinces === null}—{:else}{provinces} <small>จังหวัด</small>{/if}
			</p>
			{#if provinces === null}<LevelBadge reading={null} />{/if}
		</Card>
	{/each}
</section>

<style>
	.cards {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 0.75rem;
		height: 100%;
	}
	/*
	 * A card is 155 to 225 px wide with no order between the breakpoints, so the text that must stay
	 * on one line takes its size from the card (cqi), not from the page.
	 */
	.cards :global(.card) {
		container-type: inline-size;
		padding: 0.75rem;
		border-color: var(--accent, var(--color-line));
		background: var(--tint, var(--color-secondary));
	}
	.cards :global(.card[data-card='averages']) {
		display: flex;
		flex-direction: column;
	}
	h2,
	p {
		margin: 0;
	}
	h2 {
		font-size: 0.9375rem;
		font-weight: 600;
		line-height: 1.4;
	}
	.average {
		flex: 1;
	}
	.average + .average {
		margin-top: 0.375rem;
		padding-top: 0.375rem;
		border-top: 1px solid rgb(0 0 0 / 0.12);
	}
	.average h2 {
		font-size: 0.8125rem;
		font-weight: 400;
	}
	.value {
		font-size: 1.25rem;
		font-weight: 600;
		line-height: 1.4;
		white-space: nowrap;
	}
	.average .value {
		font-size: 1.125rem;
	}
	.with-badge {
		display: flex;
		flex-wrap: wrap;
		gap: 0 0.375rem;
		align-items: center;
	}
	.name {
		font-size: clamp(0.9375rem, 12.8cqi, 1.375rem);
		font-weight: 600;
		line-height: 1.4;
		white-space: nowrap;
	}
	.tied {
		font-size: 0.875rem;
	}
	.level {
		font-size: clamp(0.8125rem, 11.7cqi, 1.25rem);
		white-space: nowrap;
	}
	.level :global(.icon) {
		display: inline;
		color: var(--accent);
		vertical-align: -0.125em;
	}
	.count {
		margin-top: 0.25rem;
		font-size: clamp(2.25rem, 25.6cqi, 2.75rem);
		font-weight: 600;
		line-height: 1.2;
		white-space: nowrap;
	}
	.count small {
		font-size: 0.45em;
	}
	@container page (min-width: 761px) {
		.cards {
			grid-template-columns: repeat(4, minmax(0, 1fr));
		}
	}
</style>
