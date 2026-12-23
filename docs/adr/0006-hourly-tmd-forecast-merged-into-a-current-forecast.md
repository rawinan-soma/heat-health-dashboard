# Take the forecast from TMD every hour, and merge it into one Current Forecast

The page showed values below the real weather. The owner first saw it in Chon Buri: 33 °C and 57 % at noon, a Heat Index of 38.5 °C, while the page gave 36.9 °C as the highest value of the day. For 2026-12-16 we compared both forecasts with 49 TMD stations at most 10 km from a Point (#60):

| Mean difference from the stations | WeatherAPI | TMD hourly |
| --------------------------------- | ---------- | ---------- |
| Heat Index at 19:00               | −2.9 °C    | −0.8 °C    |
| Highest temperature of the day    | −2.7 °C    | −1.7 °C    |

All weather data, except the day after tomorrow since ADR 0008, therefore comes from the hourly endpoint of the TMD Weather Forecast API (กรมอุตุนิยมวิทยา), fetched every hour on the hour for all 77 Points, so that today's value follows the forecast as it changes before the hottest hours. The Points moved at the same time: the centre of a Mueang district can be far from its town (22.6 km in Kanchanaburi), so each of 76 Provinces is read at its town, and Bangkok at Phra Nakhon khet, like any other Province (#62).

A TMD forecast starts part-way through a day. Shown alone, a forecast that starts at 19:00 would drop the afternoon and lower today's Daily Max Heat Index. We therefore keep one value per Point and hour. A fetch replaces the hours it brings, and every other hour keeps its last value. That is the **Current Forecast**. The same rows become **History** when their day has passed, and nothing deletes them. Three rules go with it:

- A day has a value only with every hour from 10:00 to 18:00, so a part of a day never shows as a value that is too low (#63). For the next two days, ADR 0007 replaces this rule with the Partial Day. Since ADR 0008 that holds for tomorrow only.
- A Point's forecast expires 24 hours after its last successful fetch, each Point by itself. A failed Point keeps its values until then, in place of a gap on the map (#64, #65).
- The page shows the **Data Time**, the latest Scheduled Slot that fetched at least 67 of the 77 Points. `/health` answers 503 when it is more than 3 hours old (#65, #66).

## Considered options

- **TMD's daily endpoint.** Its humidity is the mean of the whole day, which cannot be paired with the highest temperature to compute a Heat Index.
- **Keep WeatherAPI as a fallback, or to fill the trend at the start.** A line on the chart that moves must mean weather, not a change of source, and one source is less to maintain. ADR 0008 brings WeatherAPI back for the day after tomorrow only, and not as a fallback.
- **Carry the old history into the trend.** Refused for the same reason: the migration `0003_drop_weatherapi` deletes the old forecasts, history and Fetch Runs.
- **Show each fetch as a set of its own**, the Forecast Set of the first version. The newest set would lower today's value in the evening, and one failed Point would be a gap until the next fetch.
- **Separate tables for forecast and history.** Both are the same value at two ages, so one table holds them.
- **Ask first whether TMD has a new forecast.** Every slot fetches every Point instead. When TMD publishes a new forecast is not known.
- **The highest of Bangkok's 50 khet.** Phra Nakhon was near the middle of the 50 in two days of forecasts (37.9 against 37.8 °C, and 37.8 against 38.0 °C), and Bangkok is now worked out like every other Province.

## Consequences

- **Deploying the version with this change deletes the old data.** The migration runs when `web` or a fetch job starts, so the deploy needs the owner's order. The way back is the backup with the old image (`docs/runbook.md`, section 8).
- The trend starts empty and gains one day a day. TMD has no past days to fill it with, so an hour that was never fetched stays missing.
- There is no second source for today and tomorrow (ADR 0008 has the day after). When TMD is down, each Point keeps its values for 24 hours, and then the page shows the no-data banner.
- TMD allows an account 60 requests a minute. A slot needs 155, one range check and two for each Point, because one request covers at most 48 hours. A healthy fetch therefore takes about 2.6 minutes, and nothing else may use the account meanwhile. The attempts that fit in the hour are in ADR 0002.
- The card of the last forecast day can show no data after midnight, until a fetch covers that day from 10:00 to 18:00. ADR 0008 changes where that day comes from, not this gap.
- The evidence for TMD is one day, and the Heat Index could be compared at 19:00 only. Some khet can be 1 to 2 °C hotter than Phra Nakhon.
- The life of a TMD token and TMD's terms for publishing the data were not known when this was written. The owner checks both before the switch.
