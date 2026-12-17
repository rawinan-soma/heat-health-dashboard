# TMD hourly forecast samples

Response bodies of the real TMD Weather Forecast API, recorded on 2026-12-16 at 22:31 Asia/Bangkok for #61. They hold no token. The fake TMD (`src/lib/server/testing/fake-tmd.ts`) answers from them.

The base URL is `https://data.tmd.go.th/nwpapi/v1/forecast/location/hourly`. Every `/at` request had `lat=13.56888&lon=100.65173&fields=tc,rh` (Point `1101`) and `accept: application/json`.

| File                               | Request                                  | Status | What it shows                                                            |
| ---------------------------------- | ---------------------------------------- | ------ | ------------------------------------------------------------------------ |
| `range.json`                       | the base URL                             | 200    | The first and last hour available. It costs no datapoint.                |
| `hourly-2026-12-16-48h.json`       | `/at?date=2026-12-16&hour=0&duration=48`  | 200    | 40 hours: a request that starts before the first hour gets what there is |
| `hourly-2026-12-18-24h.json`       | `/at?date=2026-12-18&hour=0&duration=24`  | 200    | A complete day                                                           |
| `hourly-2026-12-19-48h.json`       | `/at?date=2026-12-19&hour=0&duration=48`  | 200    | 8 hours: a request that ends after the last day is not refused            |
| `hourly-2026-12-19-12h-empty.json` | `/at?date=2026-12-19&hour=12&duration=1`  | 200    | No hours: on the last day, after the last hour                           |
| `error-422-after-last-day.json`    | `/at?date=2026-12-20&hour=0&duration=24`  | 422    | A day after the last day of the range                                    |
| `error-401.json`                   | the base URL with a made-up token        | 401    | A token TMD does not accept                                              |

- `location` is the model's nearest grid point, not the requested coordinates, except in the answer with no hours.
- Every answer had `X-RateLimit-Limit: 60` and `X-RateLimit-Remaining`, which fell by one per request. The range check and the request with the made-up token counted too.
- The 429 answer was not provoked, so its body and its `Retry-After` are not known.
