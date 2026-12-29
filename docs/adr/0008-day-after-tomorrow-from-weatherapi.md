# The day after tomorrow comes from WeatherAPI, never from TMD

Since #114 (2026-12-29) the page has no forecast cards. The chart alone shows the day after tomorrow, and the source moved there, to a note under the legend such as `15 ธ.ค.: ที่มา WeatherAPI.com`. The note shows also when the day has no value. The text below describes the page before #114, where the card named the source and the chart had no mark.

TMD's forecast for the day after tomorrow usually ends before the afternoon, so its highest Heat Index was a morning value. The page then read too low and hid danger from the public (#87). On 2026-12-23 at 13:04, TMD announced data to 2026-12-25 19:00, but in the five Provinces checked every hour after 08:00 that morning came as `"data": []`. The label `ข้อมูลถึง HH:00 น.` of ADR 0007 says that such a value is a floor. It does not make the value right.

The forecast card and the chart point of the day after tomorrow therefore come from WeatherAPI.com, the first version's provider, on its Free plan. They come from it always, even when TMD has the whole day, and TMD never fills the day in when WeatherAPI has no value. Today, the map, the dangerous-Province lists, tomorrow and the Trend stay with TMD. The Heat Index is still ours (ADR 0001): the NWS formula on WeatherAPI's hourly `temp_c` and `humidity`, never its `heatindex_c`.

A Point has a value for that day only when one answer holds every hour from 10:00 to 18:00. An hour outside −50 to 60 °C or 0 to 100 % counts as missing, so one absurd number cannot set the national value. An answer that lacks an hour is a failed Point: it stores nothing, and the slot's next attempt asks again. The table `weatherapi_point_day` holds one row per Point with the day's highest Heat Index and temperature, so an incomplete day cannot be stored. The attempts are in `weatherapi_fetch_run`. The fetch job runs the WeatherAPI job beside the TMD job, with the slot rules of ADR 0002 and its own deadline, 2 minutes for an attempt.

A failure of WeatherAPI changes nothing for TMD: not its values, its Fetch Runs, the Data Time, the no-data banner, `/health` or the job's exit code. It shows only in the log and as ไม่มีข้อมูล on the card.

This replaces two decisions, for the day after tomorrow only: the single source of ADR 0006, and the Partial Day of ADR 0007, which now applies to tomorrow alone.

## Considered options

- **TMD as a fallback when WeatherAPI has no value.** The card would fall back to the low morning value this change removes, and it would change source from one hour to the next.
- **Keep the Partial Day** (ADR 0007). Honest about the gap, but the number people read is still too low.
- **Merge the two sources**, with TMD's hours first and WeatherAPI's for the rest, or adjust one to the other. The day's highest value would mix two models with different errors, and nobody could say where it came from. The owner also chose not to store the difference between them.
- **A separate SQLite file for WeatherAPI.** It would keep the values out of the backup by itself, but the page could no longer read everything in one transaction, and there would be a second file to migrate. The backup deletes the rows from its copy instead.
- **A separate Compose service and timer.** The Dashboard Image follows the fetch job, so it would need to wait for two jobs. One process has one end.
- **Ask WeatherAPI inside the TMD attempt.** A slow WeatherAPI could then push a TMD attempt past its deadline, and a failed Point of one source would make the other ask again.

## Consequences

- **After midnight the new day after tomorrow has no value** until the 00:00 fetch stores one. The Free plan gives three days, today included, so no earlier fetch can have it.
- **A value can jump at midnight** with no change in the forecast, when a day moves from WeatherAPI to TMD. In ADR 0006's comparison, WeatherAPI read lower than TMD. The owner accepts the jump.
- **WeatherAPI's terms allow a forecast to be kept for at most 24 hours.** A value is shown for 24 hours after its fetch, and every fetch job starts by deleting older rows. A row can therefore stay in the file, not shown, until the next job, and for longer while the timer is stopped. The values never enter History, and `ops/backup.sh` removes them from its copy.
- **The nightly vzdump snapshot still holds them.** It copies the whole LXC with the live database, so a snapshot keeps WeatherAPI values for its own retention, 7 nights in the runbook. The change to the backup does not cover this. The owner must decide on it.
- **A slot sends at most 134 requests**, counted across its attempts. The quota is 100,000 a month, and a month of 31 days has 744 slots, so the total stays at or below 99,696 whatever fails. A slot that needs no retry sends 77, about 57,000 a month. The bound holds for one deployment: two servers on one account can pass the quota.
- **A WeatherAPI outage delays the hour's Dashboard Image**, because the image waits for the fetch job. Three attempts of 2 minutes and two waits of 5 minutes add up to about 16 minutes, against about 3 for a healthy slot. A smaller failure delays it too: one Point that lacks an hour on every attempt holds the image to about 10 minutes after the hour.
- **The page must name the source.** The card shows `ที่มา: WeatherAPI.com`, also when it has no data, and the footer credits both sources in plain text. The chart has no mark.
- There is a second key to keep, `WEATHERAPI_KEY`. Without it the day after tomorrow has no data and TMD works as before.
