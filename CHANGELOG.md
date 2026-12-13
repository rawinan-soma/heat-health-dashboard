# Changelog

สิ่งที่เปลี่ยนในแต่ละ PR ของ heat-health-dashboard / What changed in each pull request of heat-health-dashboard.

## Unreleased

### 2026-12-14 · [#27](https://github.com/rawinan-soma/heat-health-dashboard/pull/27) · ปิด / closes #16 (ส่วนหนึ่งของ / part of #14)

**ภาษาไทย**

Added

- คำนวณดัชนีความร้อนเป็น °C จากอุณหภูมิและความชื้นสัมพัทธ์ ด้วยวิธีของ NWS แบบเต็มตาม ADR 0001 และปัดครึ่งขึ้นเป็นทศนิยม 1 ตำแหน่งครั้งเดียวตอนท้าย
- จัดระดับความเสี่ยงตามเกณฑ์กรมอนามัยจากค่าที่ปัดแล้ว ระดับจึงตรงกับตัวเลขที่แสดงเสมอ: เฝ้าระวัง 27.0–32.9, เตือนภัย 33.0–41.9, อันตราย 42.0–51.9, อันตรายมาก ตั้งแต่ 52.0 ขึ้นไป ค่าต่ำกว่า 27.0 ไม่มีระดับ
- ข้อมูลอ้างอิงที่ทั้งระบบใช้ร่วมกัน: 126 จุด (อำเภอเมือง 76 แห่ง และเขตของกรุงเทพฯ 50 เขต) และ 77 จังหวัด
- ขอบเขตจังหวัดสำหรับแผนที่ จากชุดข้อมูล `tha_admin1` ของ OCHA HDX (กรมแผนที่ทหาร, สัญญาอนุญาต CC BY-IGO) ขนาดราว 80 KB หรือ 29 KB เมื่อบีบอัด
- ทดสอบกับค่าอ้างอิงที่เผยแพร่และตารางดัชนีความร้อนของ NWS: 128 ช่องต้องคลาดไม่เกิน 0.6 °F อีก 7 ช่องที่สูตรของ NWS เองให้ค่าไม่ตรงตาราง เจ้าของโปรเจกต์ตัดสินให้ตรึงไว้ที่ค่าที่คำนวณได้ ซึ่งห่างจากตารางไม่เกิน 2.3 °F
- หน้าเว็บและงานดึงข้อมูลยังไม่ได้ใช้ส่วนนี้ หน้าเว็บจึงยังเหมือนเดิม

**English**

Added

- The Heat Index in °C from air temperature and relative humidity, by the full NWS algorithm as ADR 0001 says. It is rounded half up to one decimal place once, at the end.
- The Risk Level by the Department of Health bands, taken from the rounded value, so the level always matches the number shown: watch 27.0–32.9, warning 33.0–41.9, danger 42.0–51.9, extreme danger 52.0 and above. A value below 27.0 has no level.
- Reference data that the whole system shares: 126 Points (76 Mueang districts and 50 Bangkok khet) and 77 Provinces.
- Province boundaries for the map, from the OCHA HDX `tha_admin1` data set (Royal Thai Survey Department, CC BY-IGO licence). About 80 KB, or 29 KB compressed.
- Tested against published reference values and the NWS heat index chart. 128 chart cells must be within 0.6 °F. The other 7 are cells that the NWS formula itself misses; by the owner's decision they are pinned at their computed values, each within 2.3 °F of the chart.
- The web page and the fetch job do not use this yet, so the page looks the same as before.

### 2026-12-14 · [#25](https://github.com/rawinan-soma/heat-health-dashboard/pull/25) · ปิด / closes #15 (ส่วนหนึ่งของ / part of #14)

**ภาษาไทย**

Added

- โครงแรกของแดชบอร์ด: เว็บที่ build, ทดสอบ และส่งเป็น Docker image ได้ ยังไม่มีข้อมูลดัชนีความร้อนจริง
- หน้าแรกแสดงแถบเตือนบนสุดว่า "ไม่มีข้อมูลดัชนีความร้อนในขณะนี้" เมื่อยังไม่มีชุด forecast ที่ใช้ได้
- `/health` ตอบ 503 พร้อม `{"status":"no-forecast"}` เมื่อไม่มีชุด forecast ที่ดึงมาไม่เกิน 24 ชั่วโมง เมื่อมีจะตอบ 200 พร้อมเวลาที่ดึงข้อมูล
- ฐานข้อมูล SQLite ไฟล์เดียว ระบุตำแหน่งด้วย `DATABASE_PATH` (ใน image คือ `/data/heat-health.db`)
- งานดึงข้อมูลแบบรันครั้งเดียวแล้วจบ ใช้ image เดียวกับเว็บ ตอนนี้แค่เตรียมฐานข้อมูล ยังไม่เรียก WeatherAPI
- เว็บและงานดึงข้อมูลสร้างตารางในฐานข้อมูลเองตอนเริ่มทำงาน เริ่มพร้อมกันบนฐานข้อมูลใหม่ได้โดยไม่ชนกัน
- CI ตรวจโค้ดและรันเทสต์ทุก push และทุก PR และส่ง image ขึ้น GHCR เฉพาะ push เข้า `main` ที่ผ่านทุกขั้น branch `dev` และ PR ไม่ส่ง image

**English**

Added

- The first skeleton of the dashboard: a web app that builds, runs its tests and ships as a Docker image. It has no real heat index data yet.
- The home page shows a banner at the top, "ไม่มีข้อมูลดัชนีความร้อนในขณะนี้" (no heat index data right now), when there is no usable forecast set.
- `/health` returns 503 with `{"status":"no-forecast"}` when no forecast set was fetched in the last 24 hours. When one was, it returns 200 with the fetch time.
- One SQLite database file, set by `DATABASE_PATH` (`/data/heat-health.db` in the image).
- A fetch job that runs once and exits, from the same image as the web app. For now it only prepares the database and does not call WeatherAPI.
- The web app and the fetch job each create the database tables when they start. They can start at the same time on a new database without a clash.
- CI checks the code and runs the tests on every push and pull request. It publishes the image to GHCR only for a push to `main` that passes every step. The `dev` branch and pull requests publish nothing.
