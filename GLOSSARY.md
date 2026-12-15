# Heat Health Dashboard

A public Thai-language dashboard that warns about heat-related health risk per province, using the Department of Health (กรมอนามัย) heat index criteria.

## Language

### Places

**Point** (จุดพิกัด):
A single latitude/longitude location for which weather is fetched: the Mueang district of a province, or one Bangkok khet.
_Avoid_: Station, location, site

**Province** (จังหวัด):
One of the 77 provinces of Thailand, including Bangkok. Every province except Bangkok has exactly one Point; Bangkok has 50.
_Avoid_: Region, area

### Heat measures

**Heat Index** (ดัชนีความร้อน):
The apparent temperature in °C computed from air temperature and relative humidity using the NOAA/NWS heat index, the same method กรมอุตุนิยมวิทยา uses for the Department of Health criteria. Computed per hour at a Point.
_Avoid_: Feels-like, apparent temp, the provider's heat index

**Daily Max Heat Index**:
The highest hourly Heat Index at a Point over one calendar day (Asia/Bangkok).

**Province Heat Index**:
A Province's Daily Max Heat Index: its single Point's value, or for Bangkok the highest value among its 50 Points.

**National Heat Index** (ค่าเฉลี่ยทั้งประเทศ):
The mean of the Province Heat Indexes for one day, over the Provinces that have a reading that day (all 77 when none is missing). It averages the unrounded values, then rounds half up to one decimal place and is classified like a Province Heat Index. A Province with no reading is left out, never counted as zero.
_Avoid_: National max, country heat index

**Trend** (แนวโน้ม 5 วัน):
The National Heat Index of each of the five days before today, from History only, over the Provinces with History that day (unrounded values averaged, then rounded, as for the National Heat Index). A day has a value only when at most 10 Provinces lack History for it, the same bound as `/health`; a day without History, or with 11 or more Provinces lacking it, has no value and no point on the chart. A forecast never fills it.
_Avoid_: History chart, past forecast

**Outlook** (การคาดการณ์):
The National Heat Index of today and the next two days, from the Forecast Set the page shows. When that set has expired or is missing, the Outlook has no values. History never fills it, and it never fills a day of the Trend.
_Avoid_: Forecast trend, prediction, ค่าพยากรณ์

### Risk

**Risk Level** (ระดับความเสี่ยง):
The Department of Health category a Province Heat Index falls into: เฝ้าระวัง (27.0–32.9), เตือนภัย (33.0–41.9), อันตราย (42.0–51.9), อันตรายมาก (≥ 52.0). Below 27.0 has no Risk Level and the Province is shown as normal (ปกติ). Classified on the Province Heat Index rounded to one decimal place.
_Avoid_: Alert level, severity, danger level

**Dangerous Province** (จังหวัดระดับอันตรายมากและอันตราย):
A Province whose Risk Level today is อันตรายมาก or อันตราย. The page lists them per Risk Level, the highest Province Heat Index first, and a Risk Level no Province reaches has an empty list.
_Avoid_: Hot province, alert province

### Fetching

**Scheduled Slot** (รอบดึงข้อมูล):
The scheduled time of a fetch, 06:00 or 18:00 Asia/Bangkok. The retries within the same hour belong to the same slot.
_Avoid_: Run time, batch

**Fetch Run**:
One attempt of the fetch job for a Scheduled Slot, recorded with its status: ok, partial or failed. The status and point count describe the slot's Forecast Set after the attempt: ok when every Point is in it, failed when none is or when the monthly quota stopped its forecast requests, partial otherwise. A slot has at most four attempts, all within the hour after it, and a retry asks only for the Points the set still lacks. A Fetch Run with no status is still running or stopped before it could record its result. A slot runs one attempt at a time: a Fetch Run with no status holds the slot for 15 minutes after it started, so no other job starts an attempt or calls WeatherAPI meanwhile. An older one counts as crashed, so the next attempt may start, and it still counts toward the four.
_Avoid_: Job, sync

**Forecast Set** (ชุด forecast):
The forecast hours fetched for one Scheduled Slot, from all its Fetch Runs. A set is as old as its oldest fetch and may be shown until that fetch is 24 hours old; then it expires as a whole. The page shows the set of the latest Scheduled Slot while it has not expired, and never falls back to an earlier set for the Points it lacks.
_Avoid_: Batch, snapshot

**History** (ข้อมูลย้อนหลัง):
The hours WeatherAPI recorded for a past day at a Point, kept for good. Each Fetch Run asks yesterday's History of the Points that do not yet have all 24 hours of it and keeps an answer only when it holds all 24. History never changes a Fetch Run's status or causes a retry. A monthly quota stop while asking History still ends the attempt and the slot's retries, and is recorded in the Fetch Run's error, but the status still describes the Forecast Set.
_Avoid_: Actuals, observations (WeatherAPI's history is its archived forecast)

### Sharing

**Dashboard Image** (ภาพแดชบอร์ด):
A JPG of the whole dashboard page in its wide-screen layout, made once after each fetch job ends and tied to the latest Fetch Run with a status at that moment. It carries the time of its data and the site's address, and no visitor's pinned tooltip or highlight, so it is the same for everyone. It may be downloaded only while that Fetch Run is still the latest one with a status, and is removed once its Forecast Set expires.
_Avoid_: Snapshot, screenshot, infographic, export
