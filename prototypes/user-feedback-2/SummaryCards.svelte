<script lang="ts">
	import Card from '../../src/lib/components/Card.svelte';
	import LevelBadge from '../../src/lib/components/LevelBadge.svelte';
	import { celsius, mapLevelOf, mapLevelStyle } from '../../src/lib/map-level.ts';
	import { hottestProvince } from '../../src/lib/national-cards.ts';
	import type { Dashboard } from '../../src/lib/server/dashboard.ts';
	import InfoButton from './InfoButton.svelte';
	let { national, ranking }: Pick<Dashboard, 'national' | 'ranking'> = $props();
	const reading = $derived(national.reading!);
	const hottest = $derived(hottestProvince(ranking)!);
	const style = $derived(mapLevelStyle[mapLevelOf(hottest.province.reading)]);
</script>

<section class="summary" aria-label="ภาพรวมทั้งประเทศวันนี้">
	<Card style="--tint: var(--color-secondary); --head: var(--color-primary); --ink: var(--color-primary-content)">
		<div class="head"><h2>ค่าสูงสุดเฉลี่ย<wbr />ของทั้งประเทศ</h2><InfoButton topic="averages" light /></div>
		<div class="average">
			<h3>อุณหภูมิสูงสุดเฉลี่ย</h3>
			<p class="value">{celsius(reading.maxTempC)}</p>
		</div>
		<div class="average">
			<h3>ดัชนีความร้อนสูงสุดเฉลี่ย</h3>
			<p class="badge-row"><span class="value">{celsius(reading.nationalHeatIndex)}</span><LevelBadge {reading} /></p>
		</div>
	</Card>
	<Card style="--accent: {style.color}; --tint: {style.tint}; --head: {style.color}; --ink: {style.ink}">
		<div class="head"><h2>จังหวัดที่มีค่า<wbr />ดัชนีความร้อนสูงสุด</h2><InfoButton topic="hottest" light /></div>
		<div class="hottest">
			<div>
				<p class="name">{hottest.province.name}</p>
				{#if hottest.tied}<p class="tied">และอีก {hottest.tied} จังหวัด</p>{/if}
				<p class="big">{celsius(hottest.province.reading.provinceHeatIndex)}</p>
				<LevelBadge reading={hottest.province.reading} />
			</div>
			<p class="temp">อุณหภูมิสูงสุด <b>{celsius(hottest.province.reading.maxTempC)}</b></p>
		</div>
	</Card>
</section>

<style>
	.summary {
		display: grid;
		grid-auto-rows: 1fr;
		gap: 0.75rem;
		height: 100%;
	}
	.summary :global(.card) {
		position: relative;
		display: flex;
		flex-direction: column;
		container-type: inline-size;
		padding: 0.5rem 0.75rem;
		border-color: var(--accent, var(--color-line));
		background: var(--tint);
	}
	/* The band takes the level's colours on the hottest card, so its text is dark on yellow. */
	.head {
		display: flex;
		gap: 0.25rem;
		align-items: center;
		min-height: 3rem;
		margin: -0.5rem -0.75rem 0.5rem;
		padding: 0.25rem 0.25rem 0.25rem 0.75rem;
		border-radius: calc(var(--radius-box) - 1px) calc(var(--radius-box) - 1px) 0 0;
		background: var(--head);
		color: var(--ink);
	}
	.head :global(.open) {
		color: inherit;
	}
	h2 {
		font-size: 0.875rem;
		font-weight: 600;
		line-height: 1.35;
	}
	h3 {
		font-size: 0.8125rem;
		font-weight: 400;
		line-height: 1.4;
	}
	.badge-row :global(.badge) {
		padding-inline: 0.5rem;
		font-size: 0.75rem;
	}
	.average + .average {
		margin-top: 0.25rem;
		padding-top: 0.25rem;
		border-top: 1px solid rgb(0 0 0 / 0.12);
	}
	.value {
		font-size: 1.125rem;
		font-weight: 600;
		line-height: 1.4;
		white-space: nowrap;
	}
	.hottest {
		display: flex;
		flex: 1;
		flex-direction: column;
		gap: 0.375rem;
		justify-content: space-between;
	}
	/* The longest names, such as พระนครศรีอยุธยา, stay on one line. */
	.name {
		font-size: clamp(1rem, 12cqi, 1.375rem);
		font-weight: 600;
		line-height: 1.3;
		white-space: nowrap;
	}
	.tied {
		font-size: 0.8125rem;
	}
	.big {
		font-size: clamp(1.75rem, 21cqi, 2.25rem);
		font-weight: 600;
		line-height: 1.2;
		white-space: nowrap;
	}
	.temp {
		display: flex;
		flex-wrap: wrap;
		gap: 0 0.375rem;
		justify-content: space-between;
		padding-top: 0.25rem;
		border-top: 1px solid rgb(0 0 0 / 0.12);
		font-size: 0.8125rem;
	}
	.temp b {
		font-weight: 600;
		white-space: nowrap;
	}
	.badge-row {
		display: flex;
		flex-wrap: wrap;
		gap: 0 0.5rem;
		align-items: center;
	}
</style>
