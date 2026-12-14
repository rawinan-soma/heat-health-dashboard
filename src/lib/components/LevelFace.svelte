<script lang="ts">
	import FaceNeutral from '@lucide/svelte/icons/face-neutral';
	import FaceSlightlyFrowning from '@lucide/svelte/icons/face-slightly-frowning';
	import FaceSlightlySmiling from '@lucide/svelte/icons/face-slightly-smiling';
	import type { RiskLevel } from '../heat-index.ts';
	import { mapLevelStyle } from '../map-level.ts';

	let { level, size = 40 }: { level: RiskLevel; size?: number } = $props();

	const faces = {
		watch: FaceSlightlySmiling,
		warning: FaceNeutral,
		danger: FaceSlightlyFrowning
	} as const;
</script>

<!-- The face is filled with its level's colour, as in the mockup's advice table. -->
<span
	class="face"
	style:--face-color={mapLevelStyle[level].color}
	style:width="{size}px"
	style:height="{size}px"
>
	{#if level === 'extreme-danger'}
		<!-- Lucide has no face with crossed-out eyes; this one follows its grid and stroke. -->
		<svg
			xmlns="http://www.w3.org/2000/svg"
			width={size}
			height={size}
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			stroke-width="1.5"
			stroke-linecap="round"
			stroke-linejoin="round"
			aria-hidden="true"
		>
			<circle cx="12" cy="12" r="10" />
			<path d="m7.5 8 3 3m0-3-3 3m6-3 3 3m0-3-3 3" />
			<path d="M16 16.5s-1.5-2-4-2-4 2-4 2" />
		</svg>
	{:else}
		{@const Face = faces[level]}
		<Face {size} strokeWidth={1.5} aria-hidden="true" />
	{/if}
</span>

<style>
	.face {
		display: inline-grid;
		flex: none;
		place-items: center;
		border-radius: 50%;
		background: radial-gradient(circle closest-side, var(--face-color) 0 83%, transparent 84%);
		color: var(--color-base-content);
	}
</style>
