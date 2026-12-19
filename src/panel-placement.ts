// Where the picker's panel goes beside the pointer: at its bottom right by
// default, on the other side of it when that edge is too near, and kept
// inside the overlay.

/** A point in the overlay's points. */
export interface At {
	x: number;
	y: number;
}

/** A width and a height in points. */
export interface Extent {
	width: number;
	height: number;
}

/** The gap between the pointer and the panel. */
export const GAP = 24;

/** The least margin the panel keeps from the overlay's edges. */
export const MARGIN = 12;

/** One axis' place: `start + GAP`, or on the pointer's other side when the
 * panel would pass the edge, or against the edge when neither side has room. */
function along(start: number, panel: number, extent: number): number {
	if (extent <= 0) return start + GAP;
	if (start + GAP + panel <= extent - MARGIN) return start + GAP;
	const flipped = start - GAP - panel;
	if (flipped >= MARGIN) return flipped;
	return Math.max(MARGIN, extent - panel - MARGIN);
}

/**
 * Where the panel's top left corner goes, the pointer being at `pointer` in an
 * overlay of `area`, for a panel of `size`: `GAP` points below the pointer and
 * `GAP` to its right, moved to its left and above it when the panel would pass
 * the right or bottom edge. An axis with no room on either side keeps the
 * panel at the edge, over the pointer rather than off screen.
 */
export function placePanel(pointer: At, area: Extent, size: Extent): At {
	return {
		x: Math.round(along(pointer.x, size.width, area.width)),
		y: Math.round(along(pointer.y, size.height, area.height)),
	};
}
