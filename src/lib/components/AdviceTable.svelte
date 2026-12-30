<script lang="ts">
	import HardHat from '@lucide/svelte/icons/hard-hat';
	import Users from '@lucide/svelte/icons/users';
	import { advice, type AdviceItem } from '../advice.ts';
	import type { RiskLevel } from '../heat-index.ts';
	import { mapLevelStyle } from '../map-level.ts';
	import Card from './Card.svelte';
	import LevelFace from './LevelFace.svelte';

	const PUBLIC = 'คำแนะนำสำหรับประชาชนทั่วไป';
	const AT_RISK = 'คำแนะนำสำหรับผู้ปฏิบัติงานกลางแจ้งและกลุ่มเสี่ยง';
</script>

{#snippet levelName(level: RiskLevel, faceSize: number)}
	<LevelFace {level} size={faceSize} />
	<span>
		<span class="name">{mapLevelStyle[level].label}</span>
		<span class="range">{mapLevelStyle[level].range}</span>
	</span>
{/snippet}

{#snippet items(list: readonly AdviceItem[])}
	<ul>
		{#each list as { strong, text } (text)}
			<li>
				{#if strong}<strong>{strong}</strong>{/if}{text}
			</li>
		{/each}
	</ul>
{/snippet}

<!-- One of the two forms shows at a time: the table on a wide screen, a card per level on a phone. -->
<Card tag="section" class="advice" aria-labelledby="advice-heading">
	<h2 id="advice-heading">คำแนะนำการป้องกันผลกระทบต่อสุขภาพจากความร้อน</h2>
	<table class="wide" aria-labelledby="advice-heading">
		<thead>
			<tr>
				<th scope="col">ระดับ</th>
				<th scope="col"><Users size={20} aria-hidden="true" /> {PUBLIC}</th>
				<th scope="col"><HardHat size={20} aria-hidden="true" /> {AT_RISK}</th>
			</tr>
		</thead>
		<tbody>
			{#each advice as row (row.level)}
				{@const style = mapLevelStyle[row.level]}
				<tr data-level={row.level} style:background={style.tint}>
					<th scope="row">
						<span class="level">{@render levelName(row.level, 40)}</span>
					</th>
					<td>{@render items(row.public)}</td>
					<td>{@render items(row.atRisk)}</td>
				</tr>
			{/each}
		</tbody>
	</table>
	<ol class="narrow">
		{#each advice as row (row.level)}
			{@const style = mapLevelStyle[row.level]}
			<li
				class="level-card"
				data-level={row.level}
				style:background={style.tint}
				style:--level-color={style.color}
			>
				<h3 class="level">{@render levelName(row.level, 36)}</h3>
				<p>{PUBLIC}:</p>
				{@render items(row.public)}
				<p>{AT_RISK}:</p>
				{@render items(row.atRisk)}
			</li>
		{/each}
	</ol>
</Card>

<style>
	h2 {
		margin: 0 0 0.75rem;
		color: var(--color-primary);
		font-size: 1rem;
		font-weight: 600;
	}
	table {
		width: 100%;
		table-layout: fixed;
		border-collapse: separate;
		border-spacing: 0 0.25rem;
	}
	thead th {
		padding: 0.5rem 0.75rem;
		background: var(--color-primary);
		color: var(--color-primary-content);
		font-weight: 600;
		text-align: left;
	}
	thead th:first-child {
		width: 14rem;
		border-radius: var(--radius-field) 0 0 var(--radius-field);
	}
	thead th:last-child {
		border-radius: 0 var(--radius-field) var(--radius-field) 0;
	}
	thead :global(svg) {
		display: inline-block;
		margin-right: 0.25rem;
		vertical-align: -0.25rem;
	}
	tbody th,
	td {
		padding: 0.5rem 0.75rem;
		text-align: left;
		vertical-align: middle;
	}
	tbody th {
		font-weight: 400;
	}
	td:last-child {
		border-left: 1px solid rgb(0 0 0 / 0.08);
	}
	.level {
		display: flex;
		gap: 0.625rem;
		align-items: center;
		margin: 0;
	}
	.name {
		display: block;
		font-size: 1.0625rem;
		font-weight: 600;
	}
	.range {
		font-size: 0.875rem;
	}
	ol {
		display: grid;
		gap: 0.5rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.level-card {
		padding: 0.625rem 0.75rem;
		border-left: 4px solid var(--level-color);
		border-radius: var(--radius-field);
	}
	.level-card p {
		margin: 0.375rem 0 0;
		font-weight: 600;
	}
	ul {
		margin: 0;
		padding-left: 1.25rem;
		list-style: disc;
	}
	strong {
		color: var(--color-error);
		font-weight: 600;
	}
	@container page (max-width: 760px) {
		.wide {
			display: none;
		}
	}
	@container page (min-width: 761px) {
		.narrow {
			display: none;
		}
	}
</style>
