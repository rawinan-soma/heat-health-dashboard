<script lang="ts">
	import Download from '@lucide/svelte/icons/download';
	import DashboardPage from '../../src/lib/components/DashboardPage.svelte';
	import { scenarios } from './mock.ts';

	const start = new URLSearchParams(location.hash.slice(1));
	let day = $state<keyof typeof scenarios>(start.get('day') === 'cool' ? 'cool' : 'hot');
	$effect(() => {
		location.replace(`#day=${day}`);
	});
</script>

{#key day}<DashboardPage data={scenarios[day].data}>{#snippet headerEnd()}<button class="save" type="button" aria-label="บันทึกเป็นภาพ"><Download size={18} /><span>บันทึกเป็นภาพ (รอบ 11.00 น.)</span></button>{/snippet}</DashboardPage>{/key}
<div class="spacer"></div>
<div class="switcher">
	<span>Prototype</span>
	<button type="button" class="day" onclick={() => (day = day === 'hot' ? 'cool' : 'hot')}>
		ข้อมูลสมมุติ: {scenarios[day].label} ⇄
	</button>
</div>

<style>
	.spacer {
		height: 6rem;
	}
	.switcher {
		position: fixed;
		bottom: 0.75rem;
		left: 50%;
		z-index: 10;
		display: flex;
		flex-wrap: wrap;
		gap: 0 0.5rem;
		align-items: center;
		justify-content: center;
		width: max-content;
		max-width: calc(100vw - 1rem);
		padding: 0.25rem 0.75rem;
		border-radius: 1.5rem;
		background: #111;
		color: #fff;
		box-shadow: 0 4px 16px rgb(0 0 0 / 0.4);
		transform: translateX(-50%);
	}
	button {
		min-width: 2.5rem;
		min-height: 2.5rem;
		cursor: pointer;
	}
	.save {
		display: inline-flex;
		gap: 0.375rem;
		align-items: center;
		margin-left: auto;
		padding: 0.375rem 0.875rem;
		border-radius: 999px;
		background: var(--color-primary);
		color: #fff;
		font-weight: 600;
	}
	@container page (max-width: 760px) {
		.save {
			padding: 0.5rem;
		}
		.save span {
			display: none;
		}
	}
	.day {
		color: #ffd54f;
	}
</style>
