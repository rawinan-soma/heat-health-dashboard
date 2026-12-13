"""Write the tier-1 Heat Index reference fixture used by src/lib/heat-index.test.ts.

Run: python3 docs/research/heat_index_reference.py
The values come from nws_c in heat_index_compare.py, a Python transcription of the NWS SR 90-23
equations written apart from the TypeScript code, so the test checks the code against them.
Standard library only.
"""

import json
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
from heat_index_compare import c2f, nws_c  # noqa: E402

SOURCE = "NWS SR 90-23 (Rothfusz 1990) via nws_c in docs/research/heat_index_compare.py"
OUT = os.path.join(os.path.dirname(__file__), "..", "..", "src", "lib", "heat-index.reference.json")

# (temp_c, humidity) inputs chosen to land in each branch of the NWS algorithm.
CASES = {
    "simple": [(15, 90), (20, 50), (25, 40), (26.5, 60)],
    "rothfusz": [(28, 45), (30, 60), (35, 50), (35.8, 79), (40, 40)],
    "low-humidity adjustment": [(30, 12), (35, 10), (40, 5), (44, 8)],
    "high-humidity adjustment": [(27, 88), (28, 90), (29, 95), (30, 100)],
}


def branch(tc, rh):
    t = c2f(tc)
    simple = 0.5 * (t + 61.0 + (t - 68.0) * 1.2 + rh * 0.094)
    if (simple + t) / 2 < 80:
        return "simple"
    if rh < 13 and 80 <= t <= 112:
        return "low-humidity adjustment"
    if rh > 85 and 80 <= t <= 87:
        return "high-humidity adjustment"
    return "rothfusz"


rows = []
for name, cases in CASES.items():
    for tc, rh in cases:
        assert branch(tc, rh) == name, (tc, rh, branch(tc, rh), name)
        rows.append({"temp_c": tc, "humidity": rh, "heat_index_c": round(nws_c(tc, rh), 6),
                     "branch": name, "source": SOURCE})

with open(OUT, "w", encoding="utf-8") as f:
    json.dump(rows, f, ensure_ascii=False, indent="\t")
    f.write("\n")
print(f"wrote {len(rows)} rows to {os.path.normpath(OUT)}")
