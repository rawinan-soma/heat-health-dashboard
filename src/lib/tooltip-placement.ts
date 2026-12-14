type Size = { width: number; height: number };

/**
 * Where a tooltip's top-left corner goes, in the same units as `box`, so that it points at
 * `anchor` and stays inside `box`. It sits `gap` above the anchor, centred on it, moves below the
 * anchor when there is no room above, and slides sideways at the left and right edges.
 */
export function placeTooltip(
	anchor: { x: number; y: number },
	tooltip: Size,
	box: Size,
	gap = 12
): { left: number; top: number } {
	const clamp = (value: number, max: number) => Math.max(0, Math.min(value, max));
	const above = anchor.y - gap - tooltip.height;
	const top = above >= 0 ? above : anchor.y + gap;
	return {
		left: clamp(anchor.x - tooltip.width / 2, box.width - tooltip.width),
		top: clamp(top, box.height - tooltip.height)
	};
}
