<script lang="ts">
	/** The last press, and whether a dialog was open when it began. */
	let press: { open: boolean; at: number; x: number; y: number } | undefined;
	let stopping = false;

	/**
	 * The first click of a double click may open or close a dialog. The second must not reach what
	 * has come under the pointer: a Province nobody chose. A press is judged once, when it begins.
	 */
	function stopSecondPress(event: MouseEvent) {
		if (event.type === 'pointerdown') {
			const { timeStamp: at, clientX: x, clientY: y } = event;
			const open = document.querySelector('dialog[open]') !== null;
			stopping =
				press !== undefined &&
				press.open !== open &&
				at - press.at <= 500 &&
				Math.hypot(x - press.x, y - press.y) <= 24;
			press = { open: stopping ? !open : open, at, x, y };
		}
		const byKeyboard = event.type === 'click' && event.detail === 0;
		if (!stopping || byKeyboard) return;
		event.stopPropagation();
		event.preventDefault();
	}
</script>

<svelte:window
	onpointerdowncapture={stopSecondPress}
	onmousedowncapture={stopSecondPress}
	onclickcapture={stopSecondPress}
	onkeydown={(event) => {
		// Held down, Enter would open and close a dialog again and again.
		if (event.key === 'Enter' && event.repeat) event.preventDefault();
	}}
/>
