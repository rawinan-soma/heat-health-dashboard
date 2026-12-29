/**
 * The layout's breakpoints in CSS pixels (DESIGN.md, Layout), on the width of the `page`
 * container of `DashboardPage.svelte`: the viewport's less any classic scrollbar, or 1280 px on the
 * Dashboard Image's page. CSS container queries cannot read a variable, so the styles of
 * `DashboardPage.svelte`, `LevelCards.svelte`, `SummaryCards.svelte`, `ProvinceMap.svelte`,
 * `AdviceTable.svelte`, `Modal.svelte` and `+page.svelte` repeat these numbers; the e2e
 * tests and the verify skill import them from here.
 */
export const PHONE_MAX_WIDTH = 760;
export const WIDE_MIN_WIDTH = 1180;
