# Heat Health Dashboard

A public Thai-language dashboard that warns about heat-related health risk per province, using the Department of Health (กรมอนามัย) heat index criteria.

## Language

### Places

**Point** (จุดพิกัด):
The single latitude/longitude location whose weather stands for a Province: the town centre of its Mueang district (for Phra Nakhon Si Ayutthaya, of Phra Nakhon Si Ayutthaya district), or for Bangkok the centre of Phra Nakhon khet.
_Avoid_: Station, location, site

**Province** (จังหวัด):
One of the 77 provinces of Thailand, including Bangkok. Each has exactly one Point.
_Avoid_: Region, area

**Region** (ภาค):
One of the six geographic groups of Provinces: เหนือ (9), กลาง (22, with Bangkok, สุโขทัย, พิษณุโลก and นครสวรรค์), อีสาน (20), ตะวันออก (7), ตะวันตก (5) and ใต้ (14). Every Province is in exactly one. It is neither กรมอุตุนิยมวิทยา's forecast region nor a health region (เขตสุขภาพ).
_Avoid_: Zone, area, เขต

### Heat measures

**Heat Index** (ดัชนีความร้อน):
The apparent temperature in °C computed from air temperature and relative humidity using the NOAA/NWS heat index, the same method กรมอุตุนิยมวิทยา uses for the Department of Health criteria. Computed per hour at a Point.
_Avoid_: Feels-like, apparent temp, the provider's heat index

**Daily Max Heat Index**:
The highest hourly Heat Index at a Point over one calendar day (Asia/Bangkok). A day has a value only when every hour from 10:00 to 18:00 is present, or when it is a Partial Day; otherwise it has no reading. For the day after tomorrow the hours are WeatherAPI.com's, and for every other day TMD's.

**Province Heat Index**:
A Province's Daily Max Heat Index: the value at its Point. It describes that Point, so another part of the Province, or another Bangkok khet, may be hotter.

**National Heat Index** (ค่าเฉลี่ยทั้งประเทศ):
The mean of the Province Heat Indexes for one day, over the Provinces that have a reading that day (all 77 when none is missing). It averages the unrounded values, then rounds half up to one decimal place and is classified like a Province Heat Index. A Province with no reading is left out, never counted as zero.
_Avoid_: National max, country heat index

**Region Heat Index** (ค่าเฉลี่ยรายภาค):
The mean of today's Province Heat Indexes in one Region, over its Provinces with a reading, averaged, rounded and classified as for the National Heat Index. A Region has a value only when at least half of its Provinces have a reading; otherwise it has no value.
_Avoid_: Regional max, zone average

**Trend** (แนวโน้ม 5 วัน):
The National Heat Index of each of the five days before today, from History only, over the Provinces with a reading that day (unrounded values averaged, then rounded, as for the National Heat Index). A day has a value only when at most 10 Provinces lack a reading for it; otherwise it has no value and no point on the chart.
_Avoid_: History chart, past forecast

**Outlook** (การคาดการณ์):
The National Heat Index of today and the next two days. Today and tomorrow come from the Current Forecast. Today has a value only when the Current Forecast covers it from 10:00 to 18:00. Tomorrow also has a value when it is a Partial Day. Its forecast card then shows its Covered Until, and the chart does not. The day after tomorrow comes from WeatherAPI.com only, never from TMD, and its card names that source. A Point has a value for it only when WeatherAPI.com gave every hour from 10:00 to 18:00, and for at most 24 hours after that fetch. At midnight a day passes from WeatherAPI.com to the Current Forecast, so its value can change although the weather forecast did not.
_Avoid_: Forecast trend, prediction, ค่าพยากรณ์

**Partial Day** (วันที่ข้อมูลยังไม่ครบ):
Tomorrow at a Point, when the Current Forecast for it stops before 18:00 with no hour missing before its last one. Its Daily Max Heat Index is the highest Heat Index of the hours it has, so the day's true maximum can only be the same or higher. It stops being a Partial Day once a fetch covers it to 18:00. A day with an hour missing in between has no reading. The day after tomorrow is never a Partial Day.
_Avoid_: Provisional value, ค่าเบื้องต้น, preliminary forecast

**Covered Until** (ข้อมูลถึง):
The last hour of a Partial Day that the Current Forecast holds. For tomorrow's Outlook, the earliest Covered Until among the Provinces in its National Heat Index.
_Avoid_: Forecast horizon, cut-off

### Risk

**Risk Level** (ระดับความเสี่ยง):
The Department of Health category a Province Heat Index falls into: เฝ้าระวัง (27.0–32.9), เตือนภัย (33.0–41.9), อันตราย (42.0–51.9), อันตรายมาก (≥ 52.0). Below 27.0 has no Risk Level and the Province is shown as normal (ปกติ). Classified on the Province Heat Index rounded to one decimal place.
_Avoid_: Alert level, severity, danger level

**Dangerous Province** (จังหวัดระดับอันตรายมากและอันตราย):
A Province whose Risk Level today is อันตรายมาก or อันตราย. The page does not count them as one group: two cards count the Provinces at the two highest Risk Levels present today, which may be lower ones, a chart counts them at every level, and the Province Ranking names the hottest.
_Avoid_: Hot province, alert province

**Province Ranking** (อันดับจังหวัด):
The Provinces with a reading today, the highest Province Heat Index first. The page shows the first ten, whatever their Risk Level, and the whole ranking on request.
_Avoid_: Top list, hottest provinces

### Fetching

**Scheduled Slot** (รอบดึงข้อมูล):
The scheduled time of a fetch: every hour on the hour, Asia/Bangkok. The retries of a fetch belong to its slot.
_Avoid_: Run time, batch

**Fetch Run**:
One attempt to fetch every Point still missing in a Scheduled Slot, recorded with its status: ok when the slot has every Point, failed when it has none, partial otherwise. A slot has at most three attempts, five minutes apart, and a retry asks only for the Points the slot still lacks. The word means a fetch from TMD. The attempts to fetch the day after tomorrow from WeatherAPI.com are recorded apart and never change a Fetch Run or the Data Time.
_Avoid_: Job, sync

**Current Forecast** (พยากรณ์ปัจจุบัน):
The TMD forecast the page shows for today and tomorrow: for each Point and hour, the value from the latest fetch that had that hour. It also holds the hours TMD has for the day after tomorrow, which the page shows only once that day is tomorrow. Hours already past keep their last value, so a newer forecast that starts later in the day never lowers today's Daily Max Heat Index. A Point's forecast expires 24 hours after its last successful fetch.
_Avoid_: Forecast Set, batch, snapshot

**Data Time** (ข้อมูล ณ):
The time of the latest Scheduled Slot that fetched at least 67 of the 77 Points from TMD. It says when the data was last fetched, not when the forecast was issued.
_Avoid_: Forecast time, issue time

**History** (ข้อมูลย้อนหลัง):
The last Current Forecast value of each hour of a past day at a Point, kept for good. It never holds a WeatherAPI.com value. It is an archived forecast, not a measurement.
_Avoid_: Actuals, observations

### Sharing

**Dashboard Image** (ภาพแดชบอร์ด):
A JPG of the whole dashboard page in its wide-screen layout, made once after each fetch job ends and tied to the latest Fetch Run with a status at that moment. It carries the time of its data and the site's address, and no visitor's pinned tooltip or highlight, so it is the same for everyone. It may be downloaded only while that Fetch Run is still the latest one with a status, and is removed once the first value in it expires, whether from TMD or from WeatherAPI.com.
_Avoid_: Snapshot, screenshot, infographic, export
