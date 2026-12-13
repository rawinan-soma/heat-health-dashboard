# Runbook: สร้าง Heat Health Dashboard ตาม ticket

สำหรับ agent ที่หยิบ ticket ของ spec #14 ไปทำ อ่านไฟล์นี้ให้จบก่อนเริ่มงานทุกครั้ง

## แหล่งความจริง

เรียงจากสำคัญที่สุด ถ้าขัดกัน ให้เชื่อข้อที่อยู่บนกว่า แล้วแจ้งเจ้าของ repo ในคอมเมนต์ของ ticket

1. body ของ ticket ที่หยิบ (#15–#24)
2. spec #14
3. `docs/adr/` (ตอนนี้มี ADR 0001: คำนวณ Heat Index เองด้วย NWS)
4. `GLOSSARY.md`: ใช้คำตามนี้ทั้งในโค้ด, test และข้อความ (Point, Province, Heat Index, Daily Max Heat Index, Province Heat Index, National Heat Index, Risk Level)
5. `docs/research/` และ Map #1: ที่มาของการตัดสินใจ อ่านเมื่อต้องการเหตุผล

ห้ามตัดสินใจเรื่องที่ spec ไม่ได้ระบุแล้วทำเงียบ ๆ ถ้าทางเลือกนั้นย้อนกลับยาก ให้ถามในคอมเมนต์ของ ticket ถ้าย้อนกลับง่าย ให้เลือกแบบที่เรียบง่ายที่สุด แล้วเขียนเหตุผลไว้ใน PR

## ลำดับงาน

```
#15 Walking skeleton
 ├─ #16 Heat Index + ข้อมูลอ้างอิง
 │   └─ #17 Tracer bullet: forecast → แผนที่วันนี้   (รอ #15 และ #16)
 │        ├─ #18 ความทนทานของ fetch + สถานะข้อมูล
 │        │    └─ #23 Deploy และ operations
 │        ├─ #19 การ์ดระดับประเทศ + คาดการณ์
 │        ├─ #20 History + กราฟแนวโน้ม
 │        └─ #21 รายชื่อจังหวัด + interaction แผนที่
 └─ #22 Design system, layout, คำแนะนำ, footer
#24 ประตูคุณภาพ  (รอ #19, #20, #21, #22)
```

ticket ที่ทำพร้อมกันได้: #16 กับ #22 หลัง #15 เสร็จ และ #18, #19, #20, #21 หลัง #17 เสร็จ (#22 ยังทำคู่ได้ตลอด)

## ขั้นตอนต่อหนึ่ง ticket

1. **หา ticket ที่หยิบได้**: ticket ลูกของ #14 ที่ยังเปิด ไม่มี blocker ที่เปิดอยู่ และยังไม่มีคนรับ เลือกเลขน้อยสุดก่อน
   ```sh
   gh api repos/rawinan-soma/heat-health-dashboard/issues/14/sub_issues \
     --jq '.[] | select(.state=="open" and .issue_dependencies_summary.blocked_by==0 and (.assignees|length)==0) | "#\(.number) \(.title)"'
   ```
   ถ้าไม่มี ticket ที่หยิบได้ ให้หยุดและรายงานว่ารออะไรอยู่
2. **รับงาน**: `gh issue edit <n> --add-assignee @me` ทำเป็นอย่างแรกก่อนเขียนอะไร เพื่อไม่ให้ agent อื่นหยิบซ้ำ
3. **แตก branch จาก `main` ล่าสุด** ชื่อ `ticket/<n>-<slug-สั้น>` ใน worktree ของตัวเอง ห้ามทำบน `main` ตรง ๆ
4. **เขียน test ก่อน** ที่ seam ที่ spec กำหนด:
   - `loadDashboard(db, now)` บน SQLite ไฟล์ชั่วคราวจริง (ห้าม mock drizzle)
   - `runFetch(...)` กับ fake WeatherAPI HTTP server ที่ตอบด้วย fixture จาก `docs/research/weatherapi-samples/`
   - Playwright บน build จริง ตรวจผ่าน DOM ไม่มี screenshot test
   - ฟังก์ชัน Heat Index ทดสอบตรงด้วยตารางค่าอ้างอิง (ADR 0001)
   - test ทดสอบพฤติกรรมที่มองเห็นได้ ไม่ใช่รายละเอียดภายใน
5. **ทำให้ผ่าน** แล้วรันทุกอย่างที่ CI รัน ด้วย `TZ=UTC`: `pnpm check`, `pnpm lint`, `pnpm test`, `pnpm test:e2e` (หลัง #15 มีคำสั่งเหล่านี้แล้ว)
6. **เปิด PR เข้า `main`** body มี `Closes #<n>` สรุปว่าทำอะไร, test อะไรพิสูจน์ acceptance criteria ข้อไหน และสิ่งที่ตัดสินใจเองพร้อมเหตุผล ติ๊ก checkbox ใน ticket เฉพาะข้อที่มี test หรือหลักฐานจริง
7. **ห้าม merge เอง** เจ้าของ repo เป็นคน review และ merge ticket ถัดไปที่ขึ้นกับ ticket นี้จะเปิดให้หยิบได้หลัง merge (ticket ปิดอัตโนมัติจาก `Closes`)

## กติกาที่ห้ามพลาด

- **API key ของ WeatherAPI** อ่านจาก environment `WEATHERAPI_KEY` เท่านั้น ห้ามเขียนลงไฟล์, fixture, log, PR หรือคอมเมนต์ CI ไม่มี key และไม่ยิง API จริง
- **`heatindex_c` ของ WeatherAPI** เก็บไว้อย่างเดียว ห้ามแสดงและห้ามใช้จัดระดับ
- **เวลา**: logic ฝั่ง server รับ `now` เป็น dependency, คำนวณ `date_bkk` จาก timezone `Asia/Bangkok` ห้ามบวก 7 ชั่วโมงเอง
- **forecast อายุเกิน 24 ชั่วโมงห้ามแสดง** (terms ของ WeatherAPI) แนวโน้มย้อนหลังใช้ history เท่านั้น
- **ปัดเศษ**: ปัดครึ่งขึ้นเป็นทศนิยม 1 ตำแหน่งก่อนจัดระดับ National Heat Index เฉลี่ยค่าก่อนปัดแล้วจึงปัด
- **migration แบบเพิ่มอย่างเดียว** ห้ามลบหรือเปลี่ยนชื่อคอลัมน์
- **ข้อความใน footer และคำแนะนำของกรมอนามัย** ใช้ถ้อยคำตาม #14 ห้ามแก้เอง
- **ไม่มีลิงก์ในหน้าเว็บ** รวมถึง 1669 ที่เป็นข้อความ ไม่ใช่ `tel:`

## หมายเหตุราย ticket

- **#16**: ไฟล์พิกัดต้นฉบับอยู่ที่ `data/thai_mueang_and_bkk_khet_coordinates.csv` (126 แถว: อำเภอเมือง 76 + เขตกรุงเทพฯ 50, 77 จังหวัด, `dist_code` ไม่ซ้ำ) แปลงเป็นข้อมูลอ้างอิงที่โค้ดใช้ เก็บเฉพาะ `prov_code`, `iso`, `prov_th`, `dist_code`, `lat`, `lon` (ใส่ `prov_en`, `dist_th` ได้ถ้าจำเป็น) ใช้ `lat`/`lon` ซึ่งเป็น centroid ของอำเภอหรือเขต **ไม่ใช้** `town_lat`/`town_lon` คอลัมน์ `flags` บอกจังหวัดที่จุดกลางห่างตัวเมืองมาก (น่าน, กาญจนบุรี, สตูล) ไม่ต้องทำอะไรในเวอร์ชันแรก ให้ CSV ต้นฉบับอยู่ใน repo ต่อไป TopoJSON สร้างด้วยคำสั่ง mapshaper ใน `docs/research/thai-province-geojson.md` (join ด้วย `adm1_srcid` ห้ามใช้ `adm1_pcode`) แล้ว commit ไฟล์ที่ได้
- **#17**: fixture ของ fake WeatherAPI มาจาก `docs/research/weatherapi-samples/` ถ้าต้องการ response ของทุก Point ให้สร้างจาก sample ที่มี ห้ามยิง API จริงเพื่อเก็บ fixture ใหม่
- **#22**: ทำคู่กับงานด้านข้อมูลได้ ใช้ข้อมูลจำลองแสดงตำแหน่งของส่วนที่ ticket อื่นจะเติม prototype layout เก่าอยู่ที่ `prototypes/dashboard-layout/index.html` (variant A) ใช้ดูหน้าตาเท่านั้น ห้ามคัดโค้ดมาตรง ๆ
- **#23**: agent ทำเฉพาะไฟล์ใน repo (Compose, systemd unit, สคริปต์ backup, `pnpm smoke:fetch`, runbook ของ operations) ขั้นบนเครื่องจริง เช่น สร้าง LXC, ตั้ง Cloudflare Tunnel, ตั้ง UptimeRobot และใส่ key เป็นงานของเจ้าของ repo ให้เขียนเป็นขั้นตอนใน runbook ของ operations
- **#24**: ถ้าไม่ผ่านงบขนาดหรือ WCAG ให้แก้หน้าเว็บ ห้ามขยับเกณฑ์

## เมื่อไหร่ต้องหยุดและถาม

ถามในคอมเมนต์ของ ticket แล้วหยุดรอเมื่อ:

- acceptance criteria ขัดกับ spec #14 หรือ ADR
- ต้องเปลี่ยน schema, contract ของ `/health` หรือ interface ของ seam ที่ ticket อื่นใช้
- ต้องเพิ่ม dependency ที่ไม่อยู่ใน stack ของ #14
- ต้องใช้ API key หรือยิง WeatherAPI จริง (ยกเว้น `pnpm smoke:fetch` ที่เจ้าของ repo รันเอง)
- ticket ใหญ่เกินกว่าจะเสร็จใน PR เดียว: เสนอวิธีแตก ticket แทนการทำครึ่งเดียว

## ข้อมูลที่ต้องรู้

- key ของ WeatherAPI ยังอยู่ในช่วงทดลองใช้ Business จนประมาณ 20 ธ.ค. 2569 ระหว่างนี้ smoke test จะเห็นวันคาดการณ์และ history มากกว่าแพ็กเกจฟรีจริง (#8 ยังเปิดอยู่ แต่ไม่ขวางงานใด)
- Bot Document-writer ดูแล `CHANGELOG.md` ให้ PR ไม่ต้องแก้ CHANGELOG เอง
