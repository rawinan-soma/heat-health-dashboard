# Changelog

สิ่งที่เปลี่ยนในแต่ละ PR ของ heat-health-dashboard / What changed in each pull request of heat-health-dashboard.

## Unreleased

### 2026-12-14 · [#29](https://github.com/rawinan-soma/heat-health-dashboard/pull/29) · ส่วนหนึ่งของ / part of #14 (ไม่ได้ปิด ticket / closes no ticket)

**ภาษาไทย**

Added

- เครื่องมือตรวจแอปแบบที่ผู้ใช้เห็นจริง สำหรับนักพัฒนาและ agent: build แอป เปิดบนฐานข้อมูล SQLite ชั่วคราว เติมข้อมูลด้วยงานดึงข้อมูลตัวจริงที่ชี้ไปยัง WeatherAPI ปลอม แล้วเปิดหน้าเว็บใน Chromium หรือ Firefox
- ตรวจแผนที่ระดับความเสี่ยง กล่องข้อมูลจังหวัด แถบแจ้งเมื่อไม่มีข้อมูล และ `/health` แล้วเก็บภาพหน้าจอและผลไว้เป็นหลักฐาน
- เลือกชุดข้อมูลทดสอบได้: ชุดเดียวกับเทสต์ e2e, ครบทั้ง 126 จุด, ดึงไม่สำเร็จทุกจุด หรือไม่ดึงเลยเหมือนตอน deploy ครั้งแรก และตรึงนาฬิกาไว้ที่เวลาที่กำหนดได้
- ไม่เรียก WeatherAPI จริงและไม่ใช้ key จริง แม้ใน shell จะตั้ง `WEATHERAPI_KEY` ไว้ก็ตาม
- มีคำแนะนำวิธีต่อยอดเครื่องมือนี้สำหรับงาน #18 ถึง #24
- ผู้ใช้หน้าเว็บไม่เห็นอะไรเปลี่ยน

**English**

Added

- A tool for developers and agents that checks the app the way a user sees it. It builds the app, serves it on a throwaway SQLite database filled by the real fetch job against a fake WeatherAPI, and opens the page in Chromium or Firefox.
- It checks the Risk Level map, the Province tooltip, the no-data banner and `/health`, and keeps screenshots and results as proof.
- You can choose the test data: the same set as the e2e tests, all 126 Points, every Point failing, or no fetch at all as on a first deploy. You can also stop the clock at a chosen time.
- It never calls the real WeatherAPI or uses a real key, even when `WEATHERAPI_KEY` is set in your shell.
- It explains how to extend the tool for #18 to #24.
- Users of the web page see no change.

### 2026-12-14 · [#28](https://github.com/rawinan-soma/heat-health-dashboard/pull/28) · ปิด / closes #17 (ส่วนหนึ่งของ / part of #14)

**ภาษาไทย**

Added

- งานดึงข้อมูลเรียก WeatherAPI จริงแล้ว: ดึง forecast รายชั่วโมงของทั้ง 126 จุด สำหรับวันนี้และอีก `FORECAST_DAYS` วัน (ค่าเริ่มต้น 2 ซึ่งเป็นค่าที่แพ็กเกจฟรีให้) แล้วเก็บลงฐานข้อมูล
- ทุกครั้งที่ดึงจะบันทึกผลไว้: สำเร็จครบทุกจุด, สำเร็จบางจุด หรือล้มเหลว เมื่อไม่ได้ข้อมูลเลยงานจะจบด้วยรหัสผิดพลาด
- ต้องตั้ง `WEATHERAPI_KEY` ใน environment ก่อนรันงานดึงข้อมูล ถ้าไม่ได้ตั้ง งานจะหยุดพร้อมข้อความ "WEATHERAPI_KEY is not set" key ไม่ถูกพิมพ์ลง log
- หน้าแรกแสดงแผนที่ประเทศไทย ระบายสีแต่ละจังหวัดตามระดับความเสี่ยงของวันนี้ พร้อมคำอธิบายสี 6 แบบ: 4 ระดับความเสี่ยง, "ปกติ" (ต่ำกว่า 27.0 °C) และ "ไม่มีข้อมูล"
- ชี้หรือแตะจังหวัดเพื่อดูดัชนีความร้อน ระดับความเสี่ยง และอุณหภูมิสูงสุดของวันนี้
- กรุงเทพฯ ใช้ค่าของเขตที่ดัชนีความร้อนสูงสุดของวันนี้ และแสดงอุณหภูมิสูงสุดของเขตเดียวกันนั้น
- หลังดึงข้อมูลสำเร็จ `/health` ตอบ 200
- สีบนแผนที่ยังเป็นสีชั่วคราว จะเปลี่ยนเมื่อมีระบบดีไซน์ ยังไม่มีการลองใหม่เมื่อดึงไม่สำเร็จ ส่วนนั้นอยู่ใน #18

Changed

- CI ตรวจว่า image ที่ build แล้วหยุดที่ key ที่หายไป เพราะ CI ไม่มี key และเทสต์ทั้งหมดใช้ WeatherAPI ปลอม จึงไม่เรียก API จริง

**English**

Added

- The fetch job now calls WeatherAPI. It pulls the hourly forecast of all 126 Points for today plus `FORECAST_DAYS` days (default 2, which the free plan allows) and stores it in the database.
- Each fetch is recorded as ok (all Points), partial (some Points) or failed. When it gets no data at all, the job exits with an error code.
- Set `WEATHERAPI_KEY` in the environment before you run the fetch job. Without it the job stops with "WEATHERAPI_KEY is not set". The key is never written to the log.
- The home page shows a map of Thailand with each Province coloured by today's Risk Level, and a legend of 6 entries: the 4 Risk Levels, "ปกติ" (normal, below 27.0 °C) and "ไม่มีข้อมูล" (no data).
- Point at or tap a Province to see its Heat Index, Risk Level and today's highest temperature.
- Bangkok takes the khet with the highest Heat Index today, and shows the highest temperature of that same khet.
- `/health` returns 200 after a successful fetch.
- The map colours are placeholders until the design system comes. A failed fetch is not retried yet; that is in #18.

Changed

- CI checks that the built image stops at the missing key, because CI holds no key. All tests use a fake WeatherAPI, so they never call the real API.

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
