/** A Province and the point on the map, in map units, where its tooltip points. */
export type Anchor = { provCode: string; x: number; y: number };

/**
 * The Province the map shows a tooltip for and highlights, or null. A pinned tooltip stays until
 * the same Province is tapped or selected again, or the user presses Escape.
 */
export type MapFocus = { anchor: Anchor; pinned: boolean } | null;

export type MapEvent =
	/** A mouse moves over a Province. Touch has no hover. */
	| { kind: 'hover'; anchor: Anchor }
	| { kind: 'leave' }
	/** A press on a Province. A mouse has already shown it by hovering; a touch shows it first. */
	| { kind: 'tap'; anchor: Anchor; pointer: 'mouse' | 'touch' }
	/** A Province chosen from the list of dangerous Provinces, by tap, click or keyboard. */
	| { kind: 'select'; anchor: Anchor }
	| { kind: 'dismiss' };

export function nextFocus(focus: MapFocus, event: MapEvent): MapFocus {
	const pinnedHere =
		focus?.pinned === true && 'anchor' in event && focus.anchor.provCode === event.anchor.provCode;
	switch (event.kind) {
		case 'hover':
			return focus?.pinned ? focus : { anchor: event.anchor, pinned: false };
		case 'leave':
			return focus?.pinned ? focus : null;
		case 'tap':
			if (event.pointer === 'mouse') return { anchor: event.anchor, pinned: !pinnedHere };
			if (pinnedHere) return null;
			return {
				anchor: event.anchor,
				pinned: focus?.anchor.provCode === event.anchor.provCode
			};
		case 'select':
			return pinnedHere ? null : { anchor: event.anchor, pinned: true };
		case 'dismiss':
			return null;
	}
}
