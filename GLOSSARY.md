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
The Department of Health category a Province Heat Index falls into: เฝ้าระวัง (27.0–32.9), เตือนภัย (33.0–41.9), อันตราย (42.0–51.9), อันตรายมาก (≥ 52.0). Below 27.0 has no Risk Level. Classified on the Province Heat Index rounded to one decimal place.
_Avoid_: Alert level, severity, danger level
