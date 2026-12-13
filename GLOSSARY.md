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
The mean of all 77 Province Heat Indexes for one day.
_Avoid_: National max, country heat index

### Risk

**Risk Level** (ระดับความเสี่ยง):
The Department of Health category a Province Heat Index falls into: เฝ้าระวัง (27.0–32.9), เตือนภัย (33.0–41.9), อันตราย (42.0–51.9), อันตรายมาก (≥ 52.0). Below 27.0 has no Risk Level and the Province is shown as normal (ปกติ). Classified on the Province Heat Index rounded to one decimal place.
_Avoid_: Alert level, severity, danger level

### Fetching

**Scheduled Slot** (รอบดึงข้อมูล):
The scheduled time of a fetch, 06:00 or 18:00 Asia/Bangkok. The retries within the same hour belong to the same slot.
_Avoid_: Run time, batch

**Fetch Run**:
One attempt of the fetch job for a Scheduled Slot, recorded with its status: ok, partial or failed. A Fetch Run with no status is still running or stopped before it could record its result.
_Avoid_: Job, sync

**Forecast Set** (ชุด forecast):
The forecast hours fetched for one Scheduled Slot, from all its Fetch Runs. A Forecast Set may be shown for 24 hours after it was fetched; the page shows the set of the latest Scheduled Slot within that time.
_Avoid_: Batch, snapshot
