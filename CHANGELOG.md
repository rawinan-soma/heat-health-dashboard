# Changelog

สิ่งที่เปลี่ยนในแต่ละ PR ของ heat-health-dashboard / What changed in each pull request of heat-health-dashboard.

## Unreleased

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
