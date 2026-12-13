# WeatherAPI.com Free plan: what it gives a 126-point daily heat-index job

Research for issue #2. Sources were read on 2026-12-13. No API key was available, so nothing here was tested against the live API. The claims come from weatherapi.com's own pricing page, docs, terms and changelog. Claims marked **unverified** need one live call to confirm.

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

## Implications for the design (for #5 / #6)

1. On Free, the dashboard can show **today + 2 days**, not today + 3. The options are: accept 3 forecast days, pay for Starter ($7/mo, 7 days of forecast and history), or get D+3 from another source.
2. Compute daily max heat index as `max(hour[].heatindex_c)` for each `forecastday`.
3. Call History for yesterday and store the result. A 5-day trend will come from stored history plus the forecast. Check when the archive becomes available before fixing 06:00 as the history fetch time.
4. Throttle to 10 rps or slower and back off on 429. 252 calls a day is well within quota.
5. The UI must show the "Powered by WeatherAPI.com" credit and the safety disclaimer.
