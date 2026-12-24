import { describe, expect, it } from 'vitest';
import {
	nextFocus,
	nextView,
	type Anchor,
	type MapEvent,
	type MapFocus,
	type MapFocusEvent,
	type MapView
} from './map-focus.ts';
import type { Region } from './reference/regions.ts';

const bangkok: Anchor = { provCode: '10', x: 100, y: 200 };
const bangkokElsewhere: Anchor = { provCode: '10', x: 104, y: 207 };
const chonburi: Anchor = { provCode: '20', x: 120, y: 220 };

const run = (...events: MapFocusEvent[]) => events.reduce<MapFocus>(nextFocus, null);

describe('nextFocus', () => {
	it('shows a hovered Province until the mouse leaves it', () => {
		expect(run({ kind: 'hover', anchor: bangkok })).toEqual({ anchor: bangkok, pinned: false });
		expect(run({ kind: 'hover', anchor: bangkok }, { kind: 'leave' })).toBeNull();
	});

	it('pins on a click after hover, keeps the pin when the mouse moves on, and unpins on a second click', () => {
		const pinned = run(
			{ kind: 'hover', anchor: bangkok },
			{ kind: 'tap', anchor: bangkok, pointer: 'mouse' }
		);
		expect(pinned).toEqual({ anchor: bangkok, pinned: true });
		expect(nextFocus(pinned, { kind: 'hover', anchor: chonburi })).toBe(pinned);
		expect(nextFocus(pinned, { kind: 'leave' })).toBe(pinned);
		expect(nextFocus(pinned, { kind: 'tap', anchor: bangkokElsewhere, pointer: 'mouse' })).toEqual({
			anchor: bangkokElsewhere,
			pinned: false
		});
	});

	it('moves the pin to another Province clicked while one is pinned', () => {
		expect(
			run(
				{ kind: 'tap', anchor: bangkok, pointer: 'mouse' },
				{ kind: 'tap', anchor: chonburi, pointer: 'mouse' }
			)
		).toEqual({ anchor: chonburi, pinned: true });
	});

	it('shows on the first touch, pins on the second and hides on the third', () => {
		const tap = (anchor: Anchor): MapFocusEvent => ({ kind: 'tap', anchor, pointer: 'touch' });
		expect(run(tap(bangkok))).toEqual({ anchor: bangkok, pinned: false });
		expect(run(tap(bangkok), tap(bangkokElsewhere))).toEqual({
			anchor: bangkokElsewhere,
			pinned: true
		});
		expect(run(tap(bangkok), tap(bangkok), tap(bangkok))).toBeNull();
	});

	it('shows, without pinning, another Province touched after the first', () => {
		const tap = (anchor: Anchor): MapFocusEvent => ({ kind: 'tap', anchor, pointer: 'touch' });
		expect(run(tap(bangkok), tap(chonburi))).toEqual({ anchor: chonburi, pinned: false });
		expect(run(tap(bangkok), tap(bangkok), tap(chonburi))).toEqual({
			anchor: chonburi,
			pinned: false
		});
	});

	it('pins a Province selected from the list, moves the pin to another and unpins on a second selection', () => {
		const select = (anchor: Anchor): MapFocusEvent => ({ kind: 'select', anchor, from: 'table' });
		expect(run(select(bangkok))).toEqual({ anchor: bangkok, pinned: true });
		expect(run({ kind: 'hover', anchor: chonburi }, select(bangkok))).toEqual({
			anchor: bangkok,
			pinned: true
		});
		expect(run(select(bangkok), select(chonburi))).toEqual({ anchor: chonburi, pinned: true });
		expect(run(select(bangkok), select(bangkok))).toBeNull();
	});

	it('keeps the pin, where it is, on a Province chosen again in the dialog', () => {
		const pinned = run({ kind: 'select', anchor: bangkok, from: 'table' });
		expect(nextFocus(pinned, { kind: 'select', anchor: bangkokElsewhere, from: 'dialog' })).toBe(
			pinned
		);
	});

	it('drops a pinned or shown tooltip on dismiss', () => {
		expect(run({ kind: 'select', anchor: bangkok, from: 'table' }, { kind: 'dismiss' })).toBeNull();
		expect(run({ kind: 'hover', anchor: bangkok }, { kind: 'dismiss' })).toBeNull();
	});
});

describe('nextView', () => {
	const view = (...events: MapEvent[]) =>
		events.reduce<MapView>(nextView, { region: null, focus: null });
	const zoom = (region: Region | null): MapEvent => ({ kind: 'zoom', region });
	const choose = (anchor: Anchor, from: 'table' | 'dialog' = 'table'): MapEvent => ({
		kind: 'select',
		anchor,
		from
	});
	const click = (anchor: Anchor): MapEvent => ({ kind: 'tap', anchor, pointer: 'mouse' });

	it('keeps a pin inside the chosen Region and over the whole country, and drops one outside', () => {
		const focus = { anchor: bangkok, pinned: true };
		expect(view(choose(bangkok), zoom('central'))).toEqual({ region: 'central', focus });
		expect(view(choose(bangkok), zoom('central'), zoom(null))).toEqual({ region: null, focus });
		expect(view(choose(bangkok), zoom('east'))).toEqual({ region: 'east', focus: null });
	});

	it('drops a highlight that is not a pin whenever the Region changes', () => {
		const hover: MapEvent = { kind: 'hover', anchor: bangkok };
		expect(view(hover, zoom('central'))).toEqual({ region: 'central', focus: null });
		expect(view(zoom('central'), hover, zoom(null))).toEqual({ region: null, focus: null });
	});

	it.each(['table', 'dialog'] as const)(
		'goes back to the whole country for a Province outside the Region pinned from the %s',
		(from) => {
			expect(view(zoom('east'), choose(bangkok, from))).toEqual({
				region: null,
				focus: { anchor: bangkok, pinned: true }
			});
			expect(view(zoom('east'), choose(chonburi, from))).toEqual({
				region: 'east',
				focus: { anchor: chonburi, pinned: true }
			});
		}
	);

	it('stays zoomed for a Province outside the Region pinned on the map', () => {
		const pinnedOutside = view(zoom('east'), click(bangkok));
		expect(pinnedOutside).toEqual({ region: 'east', focus: { anchor: bangkok, pinned: true } });
		expect(nextView(pinnedOutside, choose(bangkok, 'table'))).toEqual({
			region: 'east',
			focus: null
		});
		expect(nextView(pinnedOutside, choose(bangkok, 'dialog'))).toEqual({
			region: null,
			focus: { anchor: bangkok, pinned: true }
		});
	});

	it('stays zoomed when a pin is dropped', () => {
		expect(view(zoom('east'), choose(chonburi), { kind: 'dismiss' })).toEqual({
			region: 'east',
			focus: null
		});
		expect(view(zoom('east'), choose(chonburi), choose(chonburi))).toEqual({
			region: 'east',
			focus: null
		});
	});
});
