<script lang="ts">
	import { explanations } from '../explanations.ts';
	import { hottestProvince } from '../hottest-province.ts';
	import { celsius, mapLevelOf, mapLevelStyle } from '../map-level.ts';
	import type { Dashboard } from '../server/dashboard.ts';
	import Card from './Card.svelte';
	import InfoButton from './InfoButton.svelte';
	import LevelBadge from './LevelBadge.svelte';

	let {
		national,
		ranking,
		interactive
	}: Pick<Dashboard, 'national' | 'ranking'> & {
		/** False in the Dashboard Image, where nothing can be tapped. */
		interactive: boolean;
	} = $props();

	/** Null exactly when no Province has a reading today, as is `hottest`. */
	const reading = $derived(national.reading);
	const hottest = $derived(hottestProvince(ranking));
	const hottestReading = $derived(hottest?.province.reading ?? null);
	const style = $derived(mapLevelStyle[mapLevelOf(hottestReading)]);
</script>

<section class="summary" aria-label="ภาพรวมทั้งประเทศวันนี้">
	<Card data-card="averages">
		<div class="band">
			<h2>ค่าสูงสุดเฉลี่ยของ<wbr /><span class="unbroken">ทั้งประเทศ</span></h2>
			{#if interactive}<InfoButton explanation={explanations.averages} />{/if}
		</div>
		<div class="average">
			<h3>อุณหภูมิสูงสุดเฉลี่ย</h3>
			<p class="value">{reading ? celsius(reading.maxTempC) : '—'}</p>
		</div>
		<div class="average">
			<h3>ดัชนีความร้อนสูงสุดเฉลี่ย</h3>
			<p class="with-badge">
				<span class="value">{reading ? celsius(reading.nationalHeatIndex) : '—'}</span>
				<LevelBadge {reading} />
			</p>
		</div>
	</Card>
	<Card
		data-card="hottest"
		style="--accent: {style.color}; --ink: {style.ink}; --tint: {style.tint}"
	>
		<div class="band">
			<h2>จังหวัดที่มีค่า<wbr /><span class="unbroken">ดัชนีความร้อน</span><wbr />สูงสุด</h2>
			{#if interactive}<InfoButton explanation={explanations.hottest} />{/if}
		</div>
		<div class="hottest">
			<div>
				{#if hottest}
					<p class="name">{hottest.province.name}</p>
					{#if hottest.tied}<p class="tied">และอีก {hottest.tied} จังหวัด</p>{/if}
				{/if}
				<p class="heat-index">
					{hottestReading ? celsius(hottestReading.provinceHeatIndex) : '—'}
				</p>
				<LevelBadge reading={hottestReading} />
			</div>
			<p class="temperature">
				อุณหภูมิสูงสุด <strong>{hottestReading ? celsius(hottestReading.maxTempC) : '—'}</strong>
			</p>
		</div>
	</Card>
</section>

<style>
	.summary {
		display: grid;
		gap: 0.75rem;
		height: 100%;
	}
	.summary :global(.card) {
		display: flex;
		flex-direction: column;
		container-type: inline-size;
		padding: 0.5rem 0.75rem;
		border-color: var(--accent, var(--color-line));
		background: var(--tint, var(--color-secondary));
	}
	/* The hottest card's band has the colours of its level, so its text is dark on yellow. */
	.summary :global(.card .band) {
		min-height: 3rem;
		margin: -0.5rem -0.75rem 0.5rem;
		padding: 0.25rem 0.25rem 0.25rem 0.75rem;
		background: var(--accent, var(--color-primary));
		color: var(--ink, var(--color-primary-content));
		font-size: 0.875rem;
	}
	/* Browsers would break these words in the middle. */
	.unbroken {
		white-space: nowrap;
	}
	h3 {
		font-size: 0.8125rem;
		line-height: 1.4;
	}
	.average + .average,
	.temperature {
		padding-top: 0.25rem;
		border-top: 1px solid rgb(0 0 0 / 0.12);
	}
	.average + .average {
		margin-top: 0.25rem;
	}
	.value {
		font-size: 1.125rem;
		font-weight: 600;
		line-height: 1.4;
		white-space: nowrap;
	}
	.with-badge {
		display: flex;
		flex-wrap: wrap;
		gap: 0 0.5rem;
		align-items: center;
	}
	.with-badge :global(.badge) {
		padding-inline: 0.5rem;
		font-size: 0.75rem;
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
	.heat-index {
		font-size: clamp(1.75rem, 21cqi, 2.25rem);
		font-weight: 600;
		line-height: 1.2;
		white-space: nowrap;
	}
	.temperature {
		display: flex;
		flex-wrap: wrap;
		gap: 0 0.375rem;
		justify-content: space-between;
		font-size: 0.8125rem;
	}
	.temperature strong {
		font-weight: 600;
		white-space: nowrap;
	}
	@container page (min-width: 761px) {
		.summary {
			gap: 1rem;
		}
	}
</style>
