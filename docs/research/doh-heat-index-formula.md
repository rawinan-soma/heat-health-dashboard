# กรมอนามัยใช้สูตรดัชนีความร้อนแบบไหน (DOH heat index formula)

Research for issue #3. Checked December 2026. The thresholds and advice texts (27.0 / 33.0 / 42.0 / 52.0 °C) stay as they are. This note covers only how the Heat Index (HI) number is computed.

## Answer

- **กรมอนามัย (DOH) does not compute HI itself.** It defines HI as a value "คำนวณจากค่าอุณหภูมิอากาศและค่าความชื้นสัมพัทธ์" (computed from air temperature and relative humidity), in °C, and takes forecast and observed HI from กรมอุตุนิยมวิทยา (TMD). DOH publishes no equation. [1][2]
- **The formula is the NOAA/NWS heat index**, meaning the Rothfusz (1990) regression fitted to Steadman's (1979) apparent-temperature tables. TMD's HI page labels its chart "ดัดแปลงจาก ... NOAA"; DOH's 2026 seminar summary says TMD "อ้างอิงสมการของ (NOAA) เป็นหลัก". [3][4][5]
- **Inputs:** air temperature and relative humidity only. No wind, no sun. The NWS values assume shade. [1][5]
- **Numeric check:** DOH reports Phrae (แพร่) in 2025 at HI 59.5 °C from T 35.8 °C and RH 79 %. The NWS algorithm gives exactly **59.5 °C** for those inputs. Steadman's "simple" formula gives 37.5 °C. [4] (script below)
- **WeatherAPI `heatindex_c` is undocumented.** The docs list `heatindex_c` / `heatindex_f` only as "Heat index in celcius", on `current` and `forecastday.hour`. They name no formula and no source. The `forecastday.day` object has **no heat-index field**, only `maxtemp_c` and `avghumidity`. [6][7]
- **Recommendation:** compute HI ourselves from hourly `temp_c` + `humidity` with the full NWS algorithm, and take the daily max over hours. Then it matches TMD/DOH by construction and does not depend on WeatherAPI's undocumented formula. `heatindex_c` can serve as a cross-check.

## The NWS algorithm (as published by NOAA WPC [5])

T in °F, RH in %:

1. Compute the simple formula `HI = 0.5·(T + 61 + (T−68)·1.2 + RH·0.094)` and average it with T. If that average is below 80 °F, it is the result.
2. Otherwise use Rothfusz:
   `HI = −42.379 + 2.04901523T + 10.14333127RH − 0.22475541T·RH − 0.00683783T² − 0.05481717RH² + 0.00122874T²RH + 0.00085282T·RH² − 0.00000199T²RH²`
3. If RH < 13 % and 80 ≤ T ≤ 112 °F, subtract `((13−RH)/4)·√((17−|T−95|)/17)`. If RH > 85 % and 80 ≤ T ≤ 87 °F, add `((RH−85)/10)·((87−T)/5)`.

Convert °C → °F before step 1 and convert the result back to °C.

## How much the candidates differ over Thai conditions

Script: [`heat_index_compare.py`](heat_index_compare.py) (stdlib only, `python3 docs/research/heat_index_compare.py`). Grid: T 30–42 °C, RH 40–90 % in 5 % steps (143 cells), compared with the full NWS algorithm:

| Variant | Mean diff | Range | DOH band changes |
|---|---|---|---|
| Bare Rothfusz polynomial (no gate, no adjustments) | −0.00 °C | −0.06 … 0.00 °C | 0 / 143 |
| Steadman "simple" formula alone | −16.5 °C | −64.4 … +0.4 °C | 116 / 143 |

- If WeatherAPI uses any Rothfusz-based implementation, the gap is negligible in Thai conditions. The adjustments and the low-HI gate almost never trigger at T ≥ 30 °C and RH 40–90 %.
- If it used a simple or Steadman-style apparent temperature instead, the dashboard would under-warn badly. For example, 40 °C / 60 % gives NWS 62.6 °C (อันตรายมาก) but simple 41.6 °C (เตือนภัย).
- **The DOH printed chart** (guideline 2568, ตารางที่ 2, "ดัดแปลงจาก NOAA") is a whole-degree lookup table converted from NOAA's °F chart. It matches the NWS algorithm within ±1 °C in 133 of 146 cells (max ~2 °C, mostly at RH ≥ 90 %). Read it as a rounding of the same formula, not a different one. [2]

## Pitfall for a daily-max dashboard

HI is not monotonic in "max temp + average humidity". Computing HI from `day.maxtemp_c` and `day.avghumidity` pairs the afternoon temperature with the night-inflated humidity. Example: 36 °C at 70 % gives 54.2 °C (อันตรายมาก), while the realistic afternoon pair 36 °C at 45 % gives 41.0 °C (เตือนภัย). Take the max of the hourly HI. TMD's own daily-max product is also built from 3-hourly forecasts. [3]

## Side note: origin of the band thresholds

The DOH 2567 announcement and the 2568 guideline cite the 4-band table (27 / 33 / 42 / 52 °C) to PAGASA (Philippines) ("ที่มา: การบริหารบริการบรรยากาศ ธรณีฟิสิกส์ และดาราศาสตร์ของฟิลิปปินส์"). Those bands are themselves the NOAA °F caution levels expressed in °C. This is consistent with using the NWS HI number. [1][2]

## Sources

1. ประกาศกรมอนามัย เรื่อง ค่าเฝ้าระวังผลกระทบต่อสุขภาพจากค่าดัชนีความร้อน (Heat Index) พ.ศ. 2567 (signed 30 Aug 2024), pp. 1–2. https://laws.anamai.moph.go.th/en/practices/219070 (PDF: https://laws.anamai.moph.go.th/en/practices/download/?did=219070&id=121824&reload=)
2. กองประเมินผลกระทบต่อสุขภาพ กรมอนามัย, แนวทางเฝ้าระวังและสื่อสารเตือนภัยสุขภาพจากความร้อน ปี 2568, §3.1–3.3 (pp. 9–12). https://hia.anamai.moph.go.th/web-upload/12xb1c83353535e43f224a05e184d8fd75a/m_magazine/35644/5451/file_download/04cb3f6093f5faa10e1e9226c4781df4.pdf
3. TMD R&D, การวิเคราะห์ค่าดัชนีความร้อน (Heat Index Analysis). http://www.rnd.tmd.go.th/heatindexanalysis/ ("ที่มา : ดัดแปลงจาก U.S. National Oceanic and Atmospheric Administration (NOAA)", "ข้อมูลจากกรมอนามัย"). The live site timed out on 13 Dec 2026, so it was read via the Wayback snapshot of 13 Aug 2026: https://web.archive.org/web/20260813023243/http://www.rnd.tmd.go.th/heatindexanalysis/
4. กองประเมินผลกระทบต่อสุขภาพ กรมอนามัย, สรุปสัมมนาวิชาการ … มลพิษทางอากาศและการเปลี่ยนแปลงสภาพภูมิอากาศ, §4 (p. 12), "อ้างอิงสมการของ (NOAA) เป็นหลัก"; Phrae 59.5 °C from 35.8 °C / 79 %. https://hia.anamai.moph.go.th/web-upload/12xb1c83353535e43f224a05e184d8fd75a/m_magazine/35644/6072/file_download/ad798b31aa3dfb02ef3aa8399e113e89.pdf
5. NOAA/NWS Weather Prediction Center, The Heat Index Equation. https://www.wpc.ncep.noaa.gov/html/heatindex_equation.shtml (Rothfusz 1990, NWS Technical Attachment SR 90-23: https://www.weather.gov/media/wrh/online_publications/TAs/ta9024.pdf)
6. WeatherAPI.com, Realtime API docs (`current` fields). https://www.weatherapi.com/docs/realtime-api/
7. WeatherAPI.com, Forecast API docs (`day` and `hour` elements). https://www.weatherapi.com/docs/forecast-api/

## Not verified

- WeatherAPI's actual `heatindex_c` behaviour, because no API key was available. To check: fetch hourly data for a Thai city and compare `heatindex_c` with `nws_c(temp_c, humidity)` from the script. A gap of 0.1 °C or less means Rothfusz.
