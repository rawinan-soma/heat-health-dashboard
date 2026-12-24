import { regionOf, type Region } from './reference/regions.ts';

/** A Province and the point on the map, in map units, where its tooltip points. */
export type Anchor = { provCode: string; x: number; y: number };

/**
 * The Province the map shows a tooltip for and highlights, or null. A pinned tooltip stays until
 * the same Province is tapped or selected again, or the user presses Escape.
 */
export type MapFocus = { anchor: Anchor; pinned: boolean } | null;

export type MapFocusEvent =
	/** A mouse moves over a Province. Touch has no hover. */
	| { kind: 'hover'; anchor: Anchor }
	| { kind: 'leave' }
	/** A press on a Province. A mouse has already shown it by hovering; a touch shows it first. */
	| { kind: 'tap'; anchor: Anchor; pointer: 'mouse' | 'touch' }
	/**
	 * A Province chosen from the Province Ranking, by tap, click or keyboard. In the table a second
	 * choice unpins it. The dialog closes on a choice, which always ends with the Province pinned.
	 */
	| { kind: 'select'; anchor: Anchor; from: 'table' | 'dialog' }
	| { kind: 'dismiss' };

export function nextFocus(focus: MapFocus, event: MapFocusEvent): MapFocus {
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
			if (!pinnedHere) return { anchor: event.anchor, pinned: true };
			return event.from === 'dialog' ? focus : null;
		case 'dismiss':
			return null;
	}
}

/** What the map shows: one Region, or the whole country when `region` is null, and its focus. */
export type MapView = { region: Region | null; focus: MapFocus };

export type MapEvent = MapFocusEvent | { kind: 'zoom'; region: Region | null };

/**
 * A change of Region keeps a pin inside the new view and drops every other focus: a hover belongs to
 * the place the mouse was at before the map moved. A Province pinned from the ranking that lies
 * outside the zoomed Region brings the whole country back. One pinned on the map does not, because
 * the reader sees it where they pressed.
 */
export function nextView({ region, focus }: MapView, event: MapEvent): MapView {
	if (event.kind === 'zoom') {
		const kept = focus?.pinned && inView(event.region, focus.anchor.provCode);
		return { region: event.region, focus: kept ? focus : null };
	}
	const next = nextFocus(focus, event);
	const leaves = event.kind === 'select' && next && !inView(region, next.anchor.provCode);
	return { region: leaves ? null : region, focus: next };
}

/** Whether a Province belongs to what the map is zoomed to. */
export const inView = (region: Region | null, provCode: string) =>
	region === null || regionOf.get(provCode) === region;
