# WeatherAPI.com Free plan: what it gives a 126-point daily heat-index job

Research for issue #2. **The design target is the Free plan.** The user has confirmed the account is on Free. [Starter differences](#starter-differences-upgrade-option) covers the upgrade option. Sources were read on 2026-12-13. The claims come from weatherapi.com's own pricing page, docs, terms and changelog. Claims marked **unverified** need one live call to confirm. A live check came later and is reported in [Live check (2026-12-13)](#live-check-2026-12-13). The user says the account is on Free, but on 2026-12-13 the key still returned Business-level data. So the Free limits were still untested then. A check on 2026-12-23 confirmed those that the dashboard needs: see [Live check on the Free plan (2026-12-23)](#live-check-on-the-free-plan-2026-12-23).

Workload assumed: one run a day at 06:00 Asia/Bangkok, 126 lat/lon points (76 provincial Mueang districts and 50 Bangkok khet). Each run needs the daily max heat index for today plus the next 3 days, and yesterday's value for a 5-day trend.

## Short answers

| Question | Answer on Free |
|---|---|
| Forecast days | **3 days, and day 1 is today.** So Free gives today + 2 days. The dashboard wants today + 3 days, which is **1 day short**. Starter ($7/mo) gives 7 days. |
| Hourly `temp_c`, `humidity`, `feelslike_c`, `heatindex_c` | **Yes.** All four are in the `forecastday.hour` element of both forecast and history. The `day` element has **no** max heat index, so compute it as the max of the 24 hourly `heatindex_c` values. |
| Yesterday via History API | **Yes, but only the past day.** History data is **archived forecast data, not observations.** |
| Quota / rate limit | **100,000 calls/month** and **10 requests/second** per account. Going over the quota gives HTTP 403, code 2007, until the 1st of the month (UTC). Going over the rate gives HTTP 429, code 2012, and is not counted. |
| Bulk | **Not on Free** (Pro+ and above only). Bulk saves no quota anyway: each location counts as 1 call. The maximum is 50 locations per request. |
| Attribution / public display | Public and commercial display is **allowed**. On Free you **must credit WeatherAPI.com** by name or logo. All plans must **show an end-user disclaimer**. Forecast data may be cached for **at most 24 h**. |

## Details and sources

### Forecast length and "today"

- Pricing table, Free plan: "Forecast & future: 3 days". Starter: 7 days. Pro+: 300 days ahead. [pricing](https://www.weatherapi.com/pricing.aspx)
- `days` parameter: "days parameter value ranges between 1 and 14 … If no days parameter is provided then only today's weather is returned." So `days=1` means today, and the 3-day Free limit covers today, tomorrow and the day after. [request-parameters](https://www.weatherapi.com/docs/request-parameters/)
- **Unverified:** the docs do not say whether `days=4` on Free returns an error or quietly returns only 3 days.
- **Testing trap:** every new account first gets a **7-day Business trial** and drops to Free afterwards. Tests run during the first week will show more forecast days and more history than production will get. [pricing](https://www.weatherapi.com/pricing.aspx), [changelog Oct 2026](https://www.weatherapi.com/api-changelog.html)

### Hourly fields

- Forecast `hour` element lists `temp_c`, `humidity` (int %), `feelslike_c`, `heatindex_c`, `dewpoint_c`, `windchill_c` and more. [forecast-api](https://www.weatherapi.com/docs/forecast-api/)
- History `hour` element lists the same fields. [history-api](https://www.weatherapi.com/docs/history-api/)
- Forecast and history `day` elements have `maxtemp_c`, `avgtemp_c` and `avghumidity`, but no heat index or feels-like field. Daily max heat index has to be computed from the hours.
- New (Jul 2026): `wetbulb_c` / `wetbulb_f` "is now returned across Realtime and Forecast responses". It is not yet in the field tables, and the changelog does not mention History. [changelog](https://www.weatherapi.com/api-changelog.html)
- `hour_fields=temp_c,humidity,feelslike_c,heatindex_c` and `day_fields=…` can trim the response. The docs do not say which plans support them, so this is **unverified** on Free. [request-parameters](https://www.weatherapi.com/docs/request-parameters/)
- Paid-only hourly fields (`short_rad`, `dni`, `et0`, …) do not matter for this project.

### History (yesterday)

- Free: "Historical weather: Past day". Starter: past 7 days. Pro+: past 365 days. Business and up: since 1 Jan 2010. [pricing](https://www.weatherapi.com/pricing.aspx)
- Call: `history.json?q=lat,lon&dt=yyyy-MM-dd`. One date per call. Date ranges (`end_dt`) are "Only … on Pro+ plan and above". [request-parameters](https://www.weatherapi.com/docs/request-parameters/)
- **History is not observed data:** "Our historical weather data is made up of forecast data and not from actuals. Data is archived just after midnight for the previous day." So "yesterday's actual" is really WeatherAPI's archived forecast for yesterday. [pricing FAQ](https://www.weatherapi.com/pricing.aspx)
- **Timing risk (unverified):** the FAQ does not say which timezone "just after midnight" means. If it means UTC midnight, then at 06:00 ICT (23:00 UTC) yesterday's Bangkok date has not been archived yet. It would only be ready after about 07:00 ICT. Confirm with a live call, or schedule the history fetch later in the morning.
- A 5-day trend on Free means: history gives yesterday, and forecast gives today, D+1 and D+2. That is 4 values. To get older days, keep each day's history result yourself. The terms put no limit on caching historical data (see below).

### Quota, rate limit, bulk

- Free: 100,000 calls/month and 10 requests/second. The rate limit is "per account and shared by all its API keys". [pricing](https://www.weatherapi.com/pricing.aspx)
- Over the rate limit: "HTTP 429 with error code 2012 and a Retry-After header, and is not counted against your monthly calls". Responses carry `X-RateLimit-Limit` and `X-RateLimit-Remaining` headers. [pricing FAQ](https://www.weatherapi.com/pricing.aspx), [error-codes](https://www.weatherapi.com/docs/error-codes/)
- Over the monthly quota: 403 / 2007, and the API "stops returning data until the quota resets at midnight UTC on the 1st of the month". Free has no top-ups beyond manual ones. [pricing](https://www.weatherapi.com/pricing.aspx)
- Budget: 126 forecast calls + 126 history calls = 252 calls a day, which is about 7,800 a month (about 8% of quota). Running at 10 rps or slower, a full pass takes at least 13 s per endpoint.
- Bulk: "If you are on Pro+, Business or Enterprise plan … Each location sent in bulk operation is counted as 1 call." It uses `q=bulk` with a POST JSON body `{"locations":[{"q":"lat,lon","custom_id":"…"}]}` and accepts at most 50 locations (error 9001). [bulk-request](https://www.weatherapi.com/docs/bulk-request/), [error-codes](https://www.weatherapi.com/docs/error-codes/)
- Free-plan uptime target: 95.5%. [pricing](https://www.weatherapi.com/pricing.aspx)

### Terms: attribution, public display, caching

All from the [Terms and Conditions](https://www.weatherapi.com/terms.aspx) unless noted.

- **Use and display:** "You may access, view and make copies of the data in the API for your personal or commercial use, including making the data in the API available in online and/or mobile applications/services (a single API key/subscription may be used in respect of one online or mobile application/service only)". Selling the data to third parties is not allowed.
- **Attribution is required on Free:** "If you are a Free API user then for all uses of the data, you will credit WeatherAPI.com by name or brand logo as the source of the data." The pricing and docs pages use softer wording ("we'd appreciate a link back"), but the terms are binding. Suggested snippet: `Powered by <a href="https://www.weatherapi.com/" title="Free Weather API">WeatherAPI.com</a>`. [attribution](https://www.weatherapi.com/docs/attribution/)
- **End-user disclaimer (marked "New"):** anyone who shows the data to end users "must display a clear, conspicuous, and intelligible disclaimer". It must at least say the data is for general information only and probabilistic, that it "should not be used as the sole basis for decisions involving personal safety … emergency planning", and that users should consult official meteorological services. A heat-health dashboard is exactly this case, so plan for the disclaimer and point users to the Thai Meteorological Department / Department of Disease Control. If the disclaimer is missing, the terms make you indemnify WeatherAPI.
- **Caching (marked "New"):** "current conditions data — maximum 60 minutes; forecast data — maximum 24 hours; historical data — no restriction. Caching beyond these limits or storing data beyond your subscription term constitutes a breach". So a daily refresh of forecast values fits. Store past-day trend values from **history** responses, not from old forecasts.

## Recent changes (2026) that matter here

- New accounts get a 7-day Business trial, then move to Free. This includes accounts created with Google sign-in (Oct 2026). [changelog](https://www.weatherapi.com/api-changelog.html)
- Up to 5 API keys per account (Oct 2026). The rate limit is still shared per account.
- `wetbulb_c` was added to Realtime and Forecast (Jul 2026).
- The terms now include the end-user disclaimer obligation, the caching limits, and a 12-month no-breaking-change versioning commitment, all marked "New".
- The documented rate limit is 10 rps on Free, with 429/2012 responses that are not counted against quota.

## Starter differences (upgrade option)

This section is kept as an upgrade option; the design target is Free. Starter costs $7/month, or $75.6/year with 10% off. Sources are the [pricing page](https://www.weatherapi.com/pricing.aspx) (plan cards, feature table, FAQ), [request-parameters](https://www.weatherapi.com/docs/request-parameters/), [bulk-request](https://www.weatherapi.com/docs/bulk-request/), [forecast-api](https://www.weatherapi.com/docs/forecast-api/) and the [terms](https://www.weatherapi.com/terms.aspx).

| Item | Free | **Starter** | Effect on this project |
|---|---|---|---|
| Forecast | 3 days (today + 2) | **7 days (today + 6)** | Today + 3 fits, with room to spare. Use `days=4`. |
| History | Past day | **Past 7 days** | Yesterday works. A missed run can be backfilled up to 7 days. |
| History date range (`end_dt`) | No | **No**: "Only works for API on Pro+ plan and above" | Still one `dt` per call. |
| Bulk requests | No | **No**: the feature table shows "—" for Starter; bulk starts at Pro+ | Still 126 single calls per endpoint. Bulk would save no quota anyway ("Each location sent in bulk operation is counted as 1 call"). |
| Calls/month | 100K | **3 million** | 252 calls/day ≈ 7.8K/month ≈ 0.26% of quota. |
| Rate limit | 10 req/s | **20 req/s** per account, shared by all keys. Over the limit: 429, code 2012, not counted. | A 126-point pass takes at least about 6.3 s. |
| Over quota | Pauses until 1st (UTC); manual top-up | Pauses, or **manual or automatic top-up** | Optional safety net. |
| Hourly data | Daily, hourly | Daily, hourly | Same. |
| Solar irradiance (`short_rad`, `diff_rad`, `dni`, `gti`) | No | **Yes**: "Available for paid plan users only" | Not needed. |
| Minutely rain, pollen (realtime) | No | Yes | Not needed. |
| Weather alerts, air quality | Limited | Full (feature table ✓) | Government heat alerts may be worth showing. Thai coverage is not checked here. |
| Uptime target | 95.5% | **99%** | — |
| Team members | 1 | 3 | — |
| Attribution | **Required**: terms say "If you are a Free API user … you will credit WeatherAPI.com by name or brand logo" | **Not required by the terms.** The credit clause names Free users only. | A credit is still good practice, but no longer a contractual duty. |
| End-user disclaimer | Required | **Required** (applies to anyone showing data to end users) | Unchanged. The dashboard must show it. |
| Caching limits | Forecast ≤ 24 h, history unlimited | **Same** (terms apply to all plans) | Unchanged. |
| Commercial use, 1 key = 1 app | Yes | Yes | Unchanged. |

Not changed by Starter: the hourly fields, the need to compute daily max `heatindex_c` from the hours, the fact that history is archived forecast and not observations, the 06:00 archive-timing question, and grid-point snapping.

## Live check (2026-12-13)

On 2026-12-13 at 15:19 UTC (22:19 Asia/Bangkok), seven GET calls were made with the project key against a Phitsanulok Mueang point (16.82481,100.26139) and a Bangkok point (13.7563,100.5018). Trimmed, key-free samples are in [`weatherapi-samples/`](weatherapi-samples/).

**Main caveat: this key is not on the Free plan yet. It is still in the 7-day Business trial.** The evidence:

- `days=10` returned 10 `forecastday` entries. Free allows 3.
- `history.json` for 2 days ago (2026-12-11) returned 200 with data. Free allows the past day only.
- Hourly forecast data includes `short_rad`, `dni` and `gti` with real values (e.g. `short_rad` 774.76 W/m² at 13:00). The docs mark these "paid plan users only".
- The header `x-ratelimit-limit: 100` matches the Business limit of 100 req/s. Free is 10.

The response body does not name the plan. So these calls **cannot confirm or refute the Free limits** on forecast days, history depth or rate. Re-run the same calls (each sample file's `request` field lists one) after the trial ends (the docs say 7 days after signup) to see real Free behaviour, including what `days=4` returns.

Each documented claim against what the live calls showed:

| Claim | Live result | Status |
|---|---|---|
| Day 1 of forecast is today | `days=4` returned 2026-12-13 … 2026-12-16; local date at call time was 2026-12-13 | **Confirmed** |
| Free = 3 forecast days | Got 4 (`days=4`) and 10 (`days=10`), because of the trial | **Not testable yet** |
| Hourly `temp_c`, `humidity`, `feelslike_c`, `heatindex_c` exist | Present in every forecast hour and every history hour. 24 hours per day. | **Confirmed** |
| No daily heat-index field | `day` has `maxtemp_c`, `avghumidity`, `maxwetbulb_c`, `avgwetbulb_c`, but no heat index or feels-like | **Confirmed**: compute max from hours |
| `wetbulb_c` in Forecast (Jul 2026 changelog) | Present in forecast hours. `day` also has `maxwetbulb_c` / `avgwetbulb_c`, which the field docs don't list. **Absent from history hours.** | **Confirmed, with detail added** |
| History works for yesterday | `dt=2026-12-12` → 200, 24 hours, both points | **Confirmed** (on trial) |
| Free history = past day only | `dt=2026-12-11` also returned 200 | **Not testable yet** |
| Rate limit headers | `x-ratelimit-limit: 100`, `x-ratelimit-remaining: 99`, plus an undocumented `x-weatherapi-qpm-left: 9999999`. Also `cache-control: public, max-age=180` (BunnyCDN edge). | **Confirmed** (headers exist; value is Business) |

Sample values for Phitsanulok on 2026-12-13 at 13:00: `temp_c` 32.8, `humidity` 56, `feelslike_c` 37.6, `heatindex_c` 37.9, `wetbulb_c` 25.5.

Daily max of the 24 hourly `heatindex_c` values:

| Point | 12-12 (history) | 12-13 (today) | 12-14 | 12-15 | 12-16 |
|---|---|---|---|---|---|
| Phitsanulok | 37.4 | 37.9 | 38.3 | 36.8 | 36.6 |
| Bangkok | 38.5 | 38.6 | 38.8 | 39.0 | 38.4 |

Daily max heat index runs about 4–5 °C above `maxtemp_c`. The peak hour is 13:00–16:00.

Other observations:

- **Location snapping:** both requests resolved to a nearby grid point, not the exact coordinates. 16.82481,100.26139 became "Ban Wat Tha Maprang" at 16.817,100.25. 13.7563,100.5018 became "Bangkok" at 13.75,100.517. Points closer together than about 0.01–0.02° may return identical data. Check this for the 50 Bangkok khet points.
- **History for today** (`dt=2026-12-13`) also returned a full 24-hour day. Its max `heatindex_c` was 37.5, while the forecast for the same day said 37.9. This fits the docs' description of history as archived forecast data and not observations.

How these results should differ on **Free**, the design target, once the key gets Free-level access:

- `days=4` should return only 3 days (today + 2), or an error. **Unverified**: which of the two.
- History 2 days ago (and 8 or 400 days ago) should fail, probably with 403 / 2009 "does not have access to the resource". Only yesterday should work. **Unverified.**
- `x-ratelimit-limit` should read 10 instead of 100.
- `short_rad` / `dni` / `gti` should disappear, because they are paid-plan fields.
- On Starter, for comparison: 7 forecast days, 7 days of history, 20 rps.
- Hourly heat fields, `wetbulb_c`, location snapping and history behaviour should be the same.

**Re-check at 15:21 UTC, after the user said the account is on Free.** `days=10` still returned 10 days. `history.json` for 8 days ago (2026-12-05) and 400 days ago (2025-11-08) both returned 200 with data. 400 days back is beyond even Pro+ (365 days); only Business and up have history back to 2010. `x-ratelimit-limit` was still 100. **The key behaves like a Business-level account, not Free.** The likely cause is that the 7-day Business trial is still running, with the account set to drop to Free when it ends. That is an inference: the API does not report the plan. Check the plan and trial end date in the dashboard. Until the trial ends, a pipeline tested with this key will not hit Free limits, so cap `days` and history depth in code.

What the history timing result does and doesn't prove:

- It proves that yesterday's (2026-12-12) history was available at 15:19 UTC on 2026-12-13. That is about 15 h after UTC midnight and 22 h after Bangkok midnight.
- It does **not** settle the 06:00 Bangkok question. 06:00 ICT on day D+1 is 23:00 UTC on day D. Those calls were not made. Also, `dt=today` returned data, so history.json may serve the current forecast for dates that are not archived yet. In that case a request at 06:00 ICT could succeed, but return a forecast instead of the post-midnight archive.
- To settle it, call `history.json?dt=<yesterday>` at 06:00 ICT and again at 08:00 ICT on the same day, and compare the hourly values.

## Live check on the Free plan (2026-12-23)

On 2026-12-23 at 13:19 Asia/Bangkok, `forecast.json?days=3` was called once for each of the 77 Points of the dashboard (#87).

| Question left open above | Live result | Status |
|---|---|---|
| Does the key have Free limits now? | `x-ratelimit-limit: 10`, the Free limit. On 2026-12-13 it was 100. | **Confirmed** |
| Free = 3 forecast days | All 77 Points got 2026-12-23, 24 and 25, 24 hours each | **Confirmed** |
| What does `days=4` do on Free? | It returns 3 days, with no error | **Settled** |
| Is the afternoon of the third day complete? | `temp_c` and `humidity` were there for every hour from 10:00 to 18:00, for all 77 Points | **Confirmed**, on one day |

History on Free, the answer when the quota is used up and a real 429 were not checked. These calls went to the API directly, not through the project's code. ADR 0008 uses this result: the day after tomorrow comes from WeatherAPI.

## Implications for the design (for #5 / #6), Free plan

1. On Free the dashboard can show **today + 2 days**, not today + 3. Call `forecast.json?days=3`. The options are: accept 3 forecast days, upgrade to Starter ($7/mo, 7 days), or get D+3 from another source. Don't trust the live key's output here: until the trial ends it returns more days than Free allows.
2. Compute daily max heat index as `max(hour[].heatindex_c)` for each `forecastday`. There is no daily field for it.
3. Call `history.json?dt=<yesterday ICT>` once a day and store the result. Only yesterday is available on Free, so a missed day cannot be backfilled. Store history yourself to build the 5-day trend; historical data has no caching limit. Check when the archive becomes available before fixing 06:00 as the history fetch time.
4. Make 252 single calls a day (about 8% of the 100K monthly quota). Throttle to 10 rps or slower and back off on 429. Bulk is not available on Free.
5. The UI must show the "Powered by WeatherAPI.com" credit (required on Free by the terms) and the safety disclaimer (required on all plans).
6. Check whether neighbouring Bangkok khet points snap to the same WeatherAPI grid point.
