<script lang="ts">
	import X from '@lucide/svelte/icons/x';
	import type { Snippet } from 'svelte';

	/** A modal dialog, open for as long as it is rendered. */
	let {
		title,
		opener,
		onclose,
		children
	}: {
		title: string;
		/** The button that opened it, which gets the focus back. */
		opener: HTMLElement | undefined;
		/** Asks to stop rendering it. */
		onclose: () => void;
		/** Gets the id of the title, for what it draws to be named by. */
		children: Snippet<[titleId: string]>;
	} = $props();

	const id = $props.id();
	let dialog = $state<HTMLDialogElement>();
	/** Whether the press now in progress has stayed on the backdrop. */
	let onBackdrop = false;

	function modal(node: HTMLDialogElement) {
		node.showModal();
		return () => {
			// Everything outside an open modal dialog is inert, so its opener could not take the focus.
			node.close();
			// Safari does not focus a button on a click, so the browser alone would not come back to it.
			opener?.focus();
		};
	}
</script>

<!--
	The Escape that closes the dialog must not reach the page, where it drops the pinned Province.
	A press on the backdrop has the dialog itself as its target. So has the click of a drag that
	leaves the dialog, which must not close it.
-->
<svelte:window
	onkeydowncapture={(event) => {
		if (event.key === 'Escape') event.stopPropagation();
	}}
	onpointerdown={(event) => (onBackdrop = event.target === dialog)}
	onpointerup={(event) => (onBackdrop &&= event.target === dialog)}
	onclick={(event) => {
		if (onBackdrop && event.target === dialog) onclose();
	}}
/>

<dialog bind:this={dialog} {@attach modal} aria-labelledby={id} {onclose}>
	<div class="bar">
		<h2 {id}>{title}</h2>
		<button type="button" onclick={onclose}>
			<X size={18} aria-hidden="true" />
			ปิด
		</button>
	</div>
	<div class="scroll">{@render children(id)}</div>
</dialog>

<style>
	/* The page behind the dialog stays where it is and as wide as it is. */
	:global(html:has(dialog[open])) {
		overflow: hidden;
		scrollbar-gutter: stable;
	}
	/* The text styles of the place it opens from do not reach into it. */
	dialog[open] {
		display: flex;
		flex-direction: column;
		width: min(36rem, 100vw - 2rem);
		max-width: none;
		max-height: 85dvh;
		margin: auto;
		overflow: hidden;
		border-radius: var(--radius-box);
		background: var(--color-base-100);
		color: var(--color-base-content);
		font-size: 1rem;
		font-weight: 400;
		line-height: 1.5;
		text-align: left;
		white-space: normal;
	}
	dialog::backdrop {
		background: rgb(0 0 0 / 0.45);
	}
	.bar {
		display: flex;
		flex: none;
		gap: 0.5rem;
		align-items: center;
		justify-content: space-between;
		padding: 0.25rem 0.5rem 0.25rem 1rem;
		background: var(--color-primary);
		color: var(--color-primary-content);
		font-weight: 600;
	}
	.bar button {
		display: inline-flex;
		flex: none;
		gap: 0.25rem;
		align-items: center;
		min-height: 2.75rem;
		padding: 0 0.75rem;
		border-radius: var(--radius-field);
		cursor: pointer;
	}
	.bar button:hover {
		text-decoration: underline;
	}
	.bar button:focus-visible {
		outline-color: var(--color-primary-content);
		outline-offset: -4px;
	}
	/* The scroll padding keeps a focused name clear of the sticky column headings of a table. */
	.scroll {
		overflow-y: auto;
		overscroll-behavior: contain;
		padding: 0 1rem 1rem;
		scroll-padding: 5rem 0 1rem;
	}
	/* The widest row of the 77 Provinces fits beside a classic scrollbar at 360 px. */
	@container page (max-width: 760px) {
		dialog[open] {
			width: calc(100vw - 1rem);
		}
		.scroll {
			padding-inline: 0.5rem;
		}
	}
</style>
