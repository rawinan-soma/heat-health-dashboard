"""Compare heat-index formulas against the DOH (กรมอนามัย) Heat Index Chart.

Run: python3 docs/research/heat_index_compare.py
Evidence for docs/research/doh-heat-index-formula.md. Standard library only.
"""

# DOH 2568 guideline, ตารางที่ 2 (adapted from NOAA). Rows = RH %, columns start at 27 °C.
DOH_TABLE = {
    40: [27, 27, 28, 29, 31, 33, 34, 36, 37, 38, 41, 43, 46, 48, 51, 54, 58, 60, 63],
    45: [27, 28, 29, 31, 32, 34, 36, 38, 39, 40, 43, 46, 48, 51, 54, 58],
    50: [27, 28, 29, 31, 33, 35, 37, 39, 41, 42, 45, 48, 51, 55, 58],
    55: [27, 29, 30, 32, 34, 36, 38, 41, 43, 44, 47, 51, 54, 58],
    60: [28, 29, 31, 33, 35, 38, 41, 43, 45, 47, 51, 54, 58],
    65: [28, 29, 32, 34, 37, 39, 42, 46, 48, 49, 53, 58],
    70: [28, 30, 32, 35, 38, 41, 44, 48, 50, 52, 57],
    75: [29, 31, 33, 36, 39, 43, 47, 51, 53, 56],
    80: [29, 32, 34, 38, 41, 45, 49, 54, 57],
    85: [29, 32, 36, 39, 43, 47, 52, 57],
    90: [30, 33, 37, 41, 45, 50, 55],
    95: [30, 34, 38, 42, 47, 53],
    100: [31, 35, 39, 44, 49, 56],
}

BANDS = [(52.0, "อันตรายมาก"), (42.0, "อันตราย"), (33.0, "เตือนภัย"), (27.0, "เฝ้าระวัง")]


def band(hi_c):
    for lo, name in BANDS:
        if hi_c >= lo:
            return name
    return "-"


def c2f(c):
    return c * 9 / 5 + 32


def f2c(f):
    return (f - 32) * 5 / 9


def rothfusz_f(t, rh):
    return (-42.379 + 2.04901523 * t + 10.14333127 * rh - 0.22475541 * t * rh
            - 0.00683783 * t * t - 0.05481717 * rh * rh + 0.00122874 * t * t * rh
            + 0.00085282 * t * rh * rh - 0.00000199 * t * t * rh * rh)


def nws_c(tc, rh):
    """Full NWS/WPC algorithm (simple formula first, then Rothfusz + adjustments)."""
    t = c2f(tc)
    simple = 0.5 * (t + 61.0 + (t - 68.0) * 1.2 + rh * 0.094)
    if (simple + t) / 2 < 80:
        return f2c((simple + t) / 2)
    hi = rothfusz_f(t, rh)
    if rh < 13 and 80 <= t <= 112:
        hi -= ((13 - rh) / 4) * ((17 - abs(t - 95)) / 17) ** 0.5
    elif rh > 85 and 80 <= t <= 87:
        hi += ((rh - 85) / 10) * ((87 - t) / 5)
    return f2c(hi)


def rothfusz_only_c(tc, rh):
    """Bare 9-term polynomial, no simple-formula gate, no adjustments."""
    return f2c(rothfusz_f(c2f(tc), rh))


def steadman_simple_c(tc, rh):
    """NWS 'simple' Steadman-consistent formula used alone (no averaging)."""
    t = c2f(tc)
    return f2c(0.5 * (t + 61.0 + (t - 68.0) * 1.2 + rh * 0.094))


def check_doh_table():
    diffs = []
    for rh, row in DOH_TABLE.items():
        for i, doh in enumerate(row):
            tc = 27 + i
            diffs.append((round(nws_c(tc, rh)) - doh, tc, rh, doh, nws_c(tc, rh)))
    exact = sum(1 for d in diffs if d[0] == 0)
    within1 = sum(1 for d in diffs if abs(d[0]) <= 1)
    print(f"DOH chart vs full NWS algorithm (rounded): {exact}/{len(diffs)} exact, "
          f"{within1}/{len(diffs)} within ±1 °C")
    for d, tc, rh, doh, v in diffs:
        if d:
            print(f"  T={tc} RH={rh}: DOH {doh}, NWS {v:.1f}")


def compare_grid():
    print("\nThai grid T 30–42 °C, RH 40–90 %: alternative minus full NWS (°C)")
    for name, fn in [("bare Rothfusz", rothfusz_only_c), ("Steadman simple only", steadman_simple_c)]:
        ds, flips = [], 0
        for tc in range(30, 43):
            for rh in range(40, 91, 5):
                ref, alt = nws_c(tc, rh), fn(tc, rh)
                ds.append(alt - ref)
                flips += band(ref) != band(alt)
        n = len(ds)
        print(f"  {name:22s} mean {sum(ds)/n:+6.2f}  min {min(ds):+6.2f}  max {max(ds):+6.2f}  "
              f"band changes {flips}/{n}")
    print("\nSample cells (°C): T, RH -> NWS | bare Rothfusz | Steadman simple")
    for tc, rh in [(30, 40), (30, 90), (33, 60), (35, 50), (35.8, 79), (38, 40), (40, 60), (42, 40)]:
        print(f"  {tc:>4}, {rh:>2} -> {nws_c(tc, rh):5.1f} [{band(nws_c(tc, rh))}] | "
              f"{rothfusz_only_c(tc, rh):5.1f} | {steadman_simple_c(tc, rh):5.1f} [{band(steadman_simple_c(tc, rh))}]")


if __name__ == "__main__":
    check_doh_table()
    compare_grid()
