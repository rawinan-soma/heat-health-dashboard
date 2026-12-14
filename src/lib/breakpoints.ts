/**
 * The layout's breakpoints in CSS pixels (DESIGN.md, Layout). CSS media queries cannot read a
 * variable, so the styles of `+page.svelte`, `ProvinceMap.svelte` and `AdviceTable.svelte` repeat
 * these numbers; the e2e tests and the verify skill import them from here.
 */
export const PHONE_MAX_WIDTH = 760;
export const WIDE_MIN_WIDTH = 1024;
