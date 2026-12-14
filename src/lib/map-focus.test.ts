import { describe, expect, it } from 'vitest';
import { nextFocus, type Anchor, type MapEvent, type MapFocus } from './map-focus.ts';

const bangkok: Anchor = { provCode: '10', x: 100, y: 200 };
const bangkokElsewhere: Anchor = { provCode: '10', x: 104, y: 207 };
const chonburi: Anchor = { provCode: '20', x: 120, y: 220 };

const run = (...events: MapEvent[]) => events.reduce<MapFocus>(nextFocus, null);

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
		const tap = (anchor: Anchor): MapEvent => ({ kind: 'tap', anchor, pointer: 'touch' });
		expect(run(tap(bangkok))).toEqual({ anchor: bangkok, pinned: false });
		expect(run(tap(bangkok), tap(bangkokElsewhere))).toEqual({
			anchor: bangkokElsewhere,
			pinned: true
		});
		expect(run(tap(bangkok), tap(bangkok), tap(bangkok))).toBeNull();
	});

	it('shows, without pinning, another Province touched after the first', () => {
		const tap = (anchor: Anchor): MapEvent => ({ kind: 'tap', anchor, pointer: 'touch' });
		expect(run(tap(bangkok), tap(chonburi))).toEqual({ anchor: chonburi, pinned: false });
		expect(run(tap(bangkok), tap(bangkok), tap(chonburi))).toEqual({
			anchor: chonburi,
			pinned: false
		});
	});

	it('pins a Province selected from the list, moves the pin to another and unpins on a second selection', () => {
		const select = (anchor: Anchor): MapEvent => ({ kind: 'select', anchor });
		expect(run(select(bangkok))).toEqual({ anchor: bangkok, pinned: true });
		expect(run({ kind: 'hover', anchor: chonburi }, select(bangkok))).toEqual({
			anchor: bangkok,
			pinned: true
		});
		expect(run(select(bangkok), select(chonburi))).toEqual({ anchor: chonburi, pinned: true });
		expect(run(select(bangkok), select(bangkok))).toBeNull();
	});

	it('drops a pinned or shown tooltip on dismiss', () => {
		expect(run({ kind: 'select', anchor: bangkok }, { kind: 'dismiss' })).toBeNull();
		expect(run({ kind: 'hover', anchor: bangkok }, { kind: 'dismiss' })).toBeNull();
	});
});
