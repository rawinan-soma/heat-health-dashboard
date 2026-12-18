# Compute the Heat Index ourselves with the NWS algorithm

WeatherAPI returns an hourly `heatindex_c`, but its formula is undocumented and could change without notice. The Department of Health thresholds rest on กรมอุตุนิยมวิทยา values, which use the NOAA/NWS heat index. We therefore compute the Heat Index ourselves from hourly `temp_c` and `humidity` with the full NWS algorithm (simple formula below 80 °F, otherwise Rothfusz with the low- and high-humidity adjustments), so every Risk Level can be explained as "the same method TMD uses". We round the Daily Max Heat Index half-up to one decimal place before classifying, so the number shown always matches its colour.

## Consequences

- We store hourly `temp_c` and `humidity` per Point, so values can be recomputed if the formula is fixed. WeatherAPI's `heatindex_c` was stored too, for comparison only, until the move to TMD (ADR 0006), whose answer has no heat index.
- Tests pin the formula to the DoH Phrae example (35.8 °C, RH 79 % → 59.5 °C), NOAA table cells covering each branch, and rounding at band edges.

See research: https://github.com/rawinan-soma/heat-health-dashboard/issues/3
