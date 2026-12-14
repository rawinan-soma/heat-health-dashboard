/**
 * The layout's breakpoints in CSS pixels (DESIGN.md, Layout), on the width of the `page` container
 * of `DashboardPage.svelte`, which is the viewport's except on the Dashboard Image's page. CSS
 * container queries cannot read a variable, so the styles of `DashboardPage.svelte`,
 * `ProvinceMap.svelte`, `AdviceTable.svelte` and `+page.svelte` repeat these numbers; the e2e tests
 * and the verify skill import them from here.
 */
export const PHONE_MAX_WIDTH = 760;
export const WIDE_MIN_WIDTH = 1024;
