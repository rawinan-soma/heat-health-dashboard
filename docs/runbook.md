# Runbook: deploy และดูแล Heat Health Dashboard

runbook นี้สำหรับผู้ดูแลเซิร์ฟเวอร์ (operator) และ bot ที่ช่วย deploy ครอบคลุมการติดตั้งครั้งแรก, การ deploy เวอร์ชันใหม่, งานดึงข้อมูล, backup, การทดสอบกู้คืน, การเฝ้าดู, checklist ก่อน release และการรับมือเมื่อมีปัญหา โครงสร้างเดียวกับ runbook ของ `rawinan-soma/as-dashboard` แต่ระบบนี้ใช้ SQLite ไม่มี Postgres และไม่มีระบบล็อกอิน

operator ทำทุกขั้นบน Proxmox, Cloudflare และ UptimeRobot เอง ไม่มีอะไรใน repo นี้ล็อกอินเข้าเซิร์ฟเวอร์ และ GitHub ไม่ถือ key ของเซิร์ฟเวอร์

> ⚠️ **runbook นี้เขียนก่อนมีโค้ด** ไฟล์ที่อ้างถึง (`compose.yaml`, `.env.example`, `ops/`, unit ของ systemd) สร้างใน #23 ตาม spec #14 ถ้า #23 ตั้งชื่อหรือคำสั่งต่างจากที่เขียนไว้ ให้แก้ runbook นี้ใน PR เดียวกัน ยังไม่มีขั้นไหนในนี้ที่เคยรันจริง การติดตั้งครั้งแรกจึงเป็นการรันจริงครั้งแรก ให้ตรวจทุกข้อที่ระบุ คำสั่งของ Proxmox (`pct`, `vzdump`, `pvesm`) ให้เทียบกับเวอร์ชัน Proxmox ที่ใช้

## สำหรับ bot ที่ช่วย deploy

- **บทบาท**: พา operator ทำตาม runbook ทีละขั้น บอกคำสั่งที่ต้องรัน อ่านผลที่ operator ส่งกลับมา แล้วเทียบกับ "ผลที่ต้องได้" ของขั้นนั้น ห้ามข้ามไปขั้นถัดไปถ้าผลไม่ตรง
- **ความลับ**: ห้ามขอ, รับ, พิมพ์ หรือเก็บ `WEATHERAPI_KEY`, `CLOUDFLARE_TUNNEL_TOKEN` หรือรหัสผ่านใด ๆ operator พิมพ์ลง `.env` เอง ถ้า operator วางความลับมาในแชต ให้บอกให้เปลี่ยนค่านั้น (rotate) และไม่ทำซ้ำค่านั้นในข้อความใด ๆ
- **ห้ามทำเอง**: ห้ามแก้ `compose.yaml`, ห้ามลบ volume, ห้ามรัน `docker compose down -v`, ห้ามลบ snapshot ถ้าขั้นไหนต้องทำสิ่งเหล่านี้ ให้ operator ยืนยันก่อนทุกครั้ง
- **บันทึกผล**: ผลของการติดตั้ง, การ deploy, การทดสอบกู้คืน และ checklist ก่อน release บันทึกตามที่ [บันทึก](#บันทึก) กำหนด ใส่แค่วันที่ บทบาท และ image tag ห้ามใส่ IP จริง ชื่อโดเมนจริง หรืออีเมล
- **เมื่อเจอสิ่งที่ runbook ไม่ได้เขียนไว้**: หยุด อธิบายสิ่งที่เห็น แล้วให้ operator ตัดสินใจ อย่าเดา

## ชื่อที่ใช้ในเอกสาร

ทุกชื่อเป็นตัวอย่าง ให้ใช้ของจริงแทน

| ตัวอย่าง | หมายถึง |
|---|---|
| `https://heat.example.org` | ที่อยู่สาธารณะของ dashboard บน subdomain ของโดเมนเดียวกับ as-dashboard ให้บริการผ่าน tunnel |
| LXC `220` | LXC ของระบบจริง |
| LXC `290` | LXC ชั่วคราวสำหรับทดสอบกู้คืน |
| `192.0.2.20` | IP ใน LAN ของ LXC ระบบจริง |
| `192.0.2.90` | IP ใน LAN ของ LXC ชั่วคราว |
| `backup-store` | storage ของ Proxmox ที่เก็บ snapshot ทุกคืน |
| `/opt/heat-health-dashboard` | โฟลเดอร์โปรเจกต์ใน LXC |

คำสั่งที่ขึ้นต้นด้วย **LXC** รันเป็น root ใน `/opt/heat-health-dashboard` ภายใน LXC ส่วน **host** รันเป็น root บน Proxmox host

## ภาพรวมของระบบ

| ส่วน | รันอย่างไร | หน้าที่ |
|---|---|---|
| `web` | Compose service รันตลอด `restart: unless-stopped` | SvelteKit (`adapter-node`) ให้บริการหน้า `/` และ `/health` อ่าน SQLite รัน migration ตอนเริ่ม |
| `fetch` | `docker compose run --rm fetch` สั่งโดย systemd timer ตอน 06:00 และ 18:00 เวลาไทย | ดึง forecast ของ 126 Point และ history ของเมื่อวานจาก WeatherAPI เขียนลง SQLite ลบ forecast ที่อายุเกิน 24 ชั่วโมง รัน migration ตอนเริ่ม ลองใหม่สูงสุด 3 ครั้งภายในชั่วโมงเดียวกัน |
| `cloudflared` | Compose service รันตลอด | Cloudflare Tunnel ส่ง traffic ไปที่ `http://web:3000` ไม่เปิด port บน router หรือ LXC |
| volume `data` | Docker volume | ไฟล์ SQLite (WAL) ใช้ร่วมกันระหว่าง `web` และ `fetch` |
| volume `backups` | Docker volume | ไฟล์ backup ทุกคืนจาก `ops/backup.sh` |

`web` และ `fetch` ใช้ image เดียวกันจาก GHCR: `ghcr.io/rawinan-soma/heat-health-dashboard:sha-<7 ตัวแรกของ commit>` CI publish image ให้ทุก commit บน `main` ที่ผ่าน CI ครบ ไม่มีการ build บนเซิร์ฟเวอร์

## 1. ติดตั้งครั้งแรก

### 1.1 สร้าง LXC

**host.** สร้าง unprivileged LXC ที่เปิด nesting และ keyctl ซึ่ง Docker ต้องใช้ เช่น จาก template ของ Debian

```sh
pct create 220 local:vztmpl/<debian template>.tar.zst --hostname heat-health \
  --unprivileged 1 --features nesting=1,keyctl=1 \
  --cores 2 --memory 1024 --rootfs local-lvm:10 \
  --net0 name=eth0,bridge=vmbr0,ip=192.0.2.20/24,gw=192.0.2.1 --onboot 1
pct start 220
```

**LXC.** ตั้ง timezone แล้วติดตั้ง Docker Engine พร้อม Compose plugin จาก apt repository ของ Docker (ตามคู่มือติดตั้งของ Docker สำหรับ Debian)

```sh
timedatectl set-timezone Asia/Bangkok
docker compose version
```

ผลที่ต้องได้: `timedatectl` แสดง `Time zone: Asia/Bangkok` และ `docker compose version` พิมพ์เวอร์ชันได้

### 1.2 คัดลอกไฟล์ของโปรเจกต์

LXC ต้องมีไฟล์เหล่านี้จาก repo โดยเอามาจาก commit เดียวกับ image ที่จะรัน: `compose.yaml`, `compose.restore-test.yaml`, `.env.example`, `ops/` (รวม unit ของ systemd) และ runbook นี้ไว้อ่าน ใส่ไว้ที่ `/opt/heat-health-dashboard`

### 1.3 เขียน `.env`

**LXC.**

```sh
cd /opt/heat-health-dashboard
cp .env.example .env
chmod 600 .env
```

operator กรอกเอง:

- `WEATHERAPI_KEY`: key ของ WeatherAPI (แพ็กเกจฟรี) ใช้กับ dashboard นี้เท่านั้น เพราะ terms อนุญาต 1 key ต่อ 1 บริการ
- `CLOUDFLARE_TUNNEL_TOKEN`: token ของ tunnel จากขั้น 1.5
- `ORIGIN`: `https://heat.example.org` ไม่มี path และไม่มี `/` ปิดท้าย

`.env` เก็บความลับทั้งหมด ต้องเป็น mode 600 ตรวจด้วย `stat -c '%a %U' .env` ผลที่ต้องได้คือ `600 root`

### 1.4 เขียน image tag

`compose.yaml` ระบุ image ไว้ที่เดียว เป็น `sha-0000000` ซึ่งเป็นค่าตัวอย่างที่ไม่ตรงกับ image ใด แทนด้วย tag ที่ publish แล้ว คือ `sha-` ตามด้วย 7 ตัวแรกของ commit บน `main` ที่ CI ผ่าน

GHCR ตั้ง package ใหม่เป็น private หลัง CI publish ครั้งแรก เจ้าของ repo ต้องเปิด package `heat-health-dashboard` บน GitHub แล้วไปที่ Package settings → Change visibility → Public ก่อนหน้านั้น `docker compose pull` จะล้มเหลวถ้าไม่ได้ล็อกอิน

### 1.5 สร้าง tunnel

ใน Cloudflare Zero Trust สร้าง tunnel ใหม่ชนิด cloudflared **แยกจาก tunnel ของ as-dashboard** แล้วคัดลอก token ไปใส่ `CLOUDFLARE_TUNNEL_TOKEN` เพิ่ม public hostname `heat.example.org` service type HTTP, URL `web:3000` ไม่เปิด port ใดบน router หรือ LXC

### 1.6 เริ่มระบบ

**LXC.**

```sh
docker compose pull
docker compose up -d
docker compose ps -a
```

ผลที่ต้องได้:

- `web` และ `cloudflared` เป็น healthy
- `https://heat.example.org/` เปิดได้ และแสดงแถบเตือนว่าไม่มีข้อมูล (ยังไม่เคย fetch)
- `curl -s -o /dev/null -w '%{http_code}\n' https://heat.example.org/health` ได้ `503` (ยังไม่มีชุด forecast จึงถูกต้อง)

### 1.7 ดึงข้อมูลครั้งแรก

**LXC.**

```sh
docker compose run --rm fetch 2>&1 | tee /root/first-fetch.log
grep -cF -- "$(sed -n 's/^WEATHERAPI_KEY=//p' .env)" /root/first-fetch.log
rm /root/first-fetch.log
```

ผลที่ต้องได้:

- fetch จบโดยไม่มี error และ log สรุปว่าได้ forecast ครบ 126 Point
- `grep -c` พิมพ์ `0` แปลว่าไม่มี key อยู่ใน log
- `/health` ตอบ `200` และ body บอกจำนวนจังหวัดที่ไม่มีข้อมูลเป็น 0
- หน้าเว็บแสดงแผนที่มีสี แถบเตือนหายไป

ถ้า history ของเมื่อวานยังไม่ครบ 24 ชั่วโมง ถือว่าปกติ รอบถัดไปจะเติมเอง

### 1.8 ติดตั้ง systemd timer ของ fetch

**LXC.** ติดตั้ง unit ที่มากับ `ops/` แล้วเปิด timer

```sh
cp ops/systemd/heat-fetch.service ops/systemd/heat-fetch.timer /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now heat-fetch.timer
systemctl list-timers heat-fetch.timer
```

ผลที่ต้องได้: `list-timers` แสดงรอบถัดไปเป็น 06:00 หรือ 18:00 เวลาไทย (timer ใช้ `OnCalendar` ที่ระบุ `Asia/Bangkok`)

### 1.9 ติดตั้ง backup ทุกคืน

**LXC.** รันครั้งแรกด้วยมือ แล้วติดตั้ง cron

```sh
/opt/heat-health-dashboard/ops/backup.sh
echo '0 2 * * * root /opt/heat-health-dashboard/ops/backup.sh >>/var/log/heat-health-backup.log 2>&1' >/etc/cron.d/heat-health-backup
```

`ops/backup.sh` ใช้ `sqlite3 .backup` ซึ่งปลอดภัยขณะ `web` หรือ `fetch` กำลังเขียน เขียนไฟล์ลง volume `backups` ด้วยชื่อที่มีเวลา UTC เก็บไฟล์ล่าสุด 7 ไฟล์ ทุกรอบพิมพ์บรรทัด `start`, ขนาดไฟล์ และ `done` รอบที่ล้มเหลวจะไม่มี `done`

ผลที่ต้องได้: รันด้วยมือแล้วมีบรรทัด `done` และไฟล์ backup เปิดด้วย `sqlite3 <file> 'pragma integrity_check'` ได้ `ok`

### 1.10 ตั้ง snapshot ทุกคืน

**host.** ใน Datacenter → Backup เพิ่ม job ของ LXC `220`: เวลา 03:00, mode Snapshot, storage `backup-store`, เก็บล่าสุด 7 ชุด snapshot 03:00 จึงมีไฟล์ backup ของ 02:00 อยู่ข้างใน ตรวจว่า host ใช้ timezone Asia/Bangkok ด้วย (`timedatectl`) ถ้าไม่ใช่ให้เลื่อนเวลาให้ตรง

### 1.11 ตั้ง UptimeRobot

ใน UptimeRobot (แพ็กเกจฟรี) สร้าง monitor ชนิด HTTP(s) ที่ `https://heat.example.org/health` เช็กทุก 5 นาที แจ้งเตือนทางอีเมล อีเมลผู้รับตั้งใน UptimeRobot เท่านั้น ห้ามเขียนลง repo

`/health` ตอบ 503 เมื่อชุด forecast ล่าสุดอายุเกิน 13 ชั่วโมง (พลาดไป 1 รอบ) หรือมีจังหวัดที่ไม่มีข้อมูลเกิน 10 จังหวัด นอกนั้นตอบ 200

### 1.12 ตรวจหลังติดตั้ง

- **ไม่มี port เปิด. LXC.** `docker compose ps --format '{{.Name}} {{.Ports}}'` ต้องไม่มี `0.0.0.0:`, `127.0.0.1:` หรือ `->` และจากเครื่องอื่นใน LAN `curl -m 5 http://192.0.2.20:3000/` ต้องล้มเหลว
- **ไม่มีความลับใน image.** `docker image inspect <image ใน compose.yaml> --format '{{json .Config.Env}}'` ต้องไม่มี key หรือ token
- **`.env`** ยังเป็น `600 root`

บันทึกผลการติดตั้งใน [บันทึก](#บันทึก)

## 2. Deploy เวอร์ชันใหม่

1. **ดูว่าอะไรเปลี่ยน** ระหว่าง commit ที่รันอยู่กับ commit ใหม่ ถ้า `compose.yaml`, `compose.restore-test.yaml`, `.env.example` หรือ `ops/` เปลี่ยน ให้คัดลอกไฟล์เหล่านั้นใหม่และเขียน image tag อีกครั้ง เก็บ `.env` เดิมไว้ ถ้า `.env.example` มีตัวแปรใหม่ ให้เพิ่มลง `.env`
2. **ถ้าเวอร์ชันนี้เปลี่ยน UI หรืองาน fetch** ต้องทำ [checklist ก่อน release](#6-checklist-ก่อน-release) ให้ผ่านก่อน
3. **อย่า deploy ช่วง 05:45–07:00 หรือ 17:45–19:00** เพื่อไม่ให้ชนกับรอบ fetch
4. **LXC.** backup ด้วยมือ

   ```sh
   ops/backup.sh
   ```

5. แทน tag เดิมใน `compose.yaml` ด้วย tag `sha-` ใหม่
6. **LXC.** pull แล้วเริ่มใหม่

   ```sh
   docker compose pull
   docker compose up -d
   docker compose ps -a
   ```

   `web` รัน migration ตอนเริ่ม migration เป็นแบบเพิ่มอย่างเดียว image เก่าจึงยังอ่านฐานข้อมูลได้

7. ผลที่ต้องได้: `web` และ `cloudflared` healthy, หน้าเว็บเปิดได้ และ `/health` ตอบ 200 (ถ้ามีข้อมูลอยู่แล้ว) unit ของ systemd ไม่ต้องติดตั้งใหม่ เว้นแต่ `ops/systemd/` เปลี่ยน

**ถ้า `web` ไม่ขึ้น** อ่าน `docker compose logs web` เพื่อย้อนกลับ ให้เขียน tag เดิมกลับใน `compose.yaml` แล้วรัน `docker compose up -d` เพราะ migration เพิ่มอย่างเดียว image เก่าจึงรันบนฐานข้อมูลที่ migrate แล้วได้ ถ้าฐานข้อมูลเสียจริง ให้กู้จาก backup ของขั้นที่ 4 ตาม [การกู้คืน](#4-การกู้คืนฐานข้อมูล)

## 3. งาน fetch

### ตรวจรอบล่าสุด

**LXC.**

```sh
systemctl list-timers heat-fetch.timer
journalctl -u heat-fetch.service --since today
```

journal มี error ราย Point และสรุปของแต่ละ attempt สถานะของแต่ละครั้งที่ลองอยู่ในตาราง `fetch_run` (`ok` / `partial` / `failed`)

### รันเองนอกรอบ

ใช้เมื่อพลาดรอบและไม่อยากรอรอบถัดไป: `docker compose run --rm fetch` ทุกครั้งที่รันใช้โควตาราว 126–252 call โควตาของแพ็กเกจฟรีคือ 100,000 call ต่อเดือน ใช้ปกติราว 11.7% จึงรันเพิ่มได้ แต่อย่ารันวน

### อาการและสาเหตุ

| อาการ | น่าจะเป็น | ทำอะไร |
|---|---|---|
| journal มี HTTP 401 หรือ 403 code 2006/2008 | key ผิดหรือถูกปิด | operator ตรวจ key ในบัญชี WeatherAPI แล้วแก้ `.env` |
| HTTP 403 code 2007 | เกินโควตาของเดือน | ระบบจะหยุดได้ข้อมูลจนวันที่ 1 ของเดือนถัดไป (เวลา UTC) หาสาเหตุที่ใช้เกิน เช่น รันวนหรือ timer ซ้ำ |
| HTTP 429 code 2012 | เกิน 10 request/วินาที | fetch รอตาม `Retry-After` เอง ถ้าเกิดบ่อย ตรวจว่าไม่มี fetch สองตัวรันพร้อมกัน |
| `partial` ทุกรอบที่ Point เดิม | พิกัดของ Point นั้นมีปัญหา | ดู error ของ Point นั้นใน journal แล้วเปิด issue |
| `database is locked` | มีตัวเขียนค้าง | ตรวจ `docker ps` ว่ามี fetch ค้างอยู่หรือไม่ |
| หน้าเว็บมีแถบเตือน "ดึงข้อมูลไม่สำเร็จ" | ไม่มี forecast ที่อายุไม่เกิน 24 ชั่วโมงเหลือ (พลาดติดกัน 2 รอบ) | อ่าน journal ของ 2 รอบล่าสุด แก้สาเหตุ แล้วรัน fetch เอง |

ข้อควรรู้: history ของ WeatherAPI คือค่าคาดการณ์ที่เก็บไว้ ไม่ใช่ค่าวัดจริง และ forecast เก็บได้ไม่เกิน 24 ชั่วโมงตาม terms ห้ามแก้ระบบให้แสดง forecast เก่ากว่านั้น

## 4. การกู้คืนฐานข้อมูล

ใช้เมื่อไฟล์ SQLite เสีย ข้อมูลที่สำคัญที่สุดคือ `history_hour` ซึ่งเก็บตลอดและเป็นแหล่งเดียวของกราฟแนวโน้ม ส่วน forecast จะกลับมาเองในรอบ fetch ถัดไป

**LXC.**

```sh
systemctl stop heat-fetch.timer
docker compose stop web
ops/restore.sh                      # ไม่ใส่ชื่อไฟล์: แสดงรายการไฟล์ backup
ops/restore.sh <ชื่อไฟล์ backup>
docker compose up -d
systemctl start heat-fetch.timer
docker compose run --rm fetch
```

`ops/restore.sh` ตรวจ `integrity_check` ของไฟล์ backup ก่อน แล้วจึงแทนไฟล์ฐานข้อมูลใน volume `data` ผลที่ต้องได้: หน้าเว็บมีกราฟแนวโน้มเหมือนก่อนเสีย (ยกเว้นวันหลังเวลาของ backup) และ `/health` ตอบ 200 หลัง fetch

ถ้าไฟล์ backup ใน volume ใช้ไม่ได้ ให้กู้ทั้ง LXC จาก snapshot ตาม [การทดสอบกู้คืน](#5-ทดสอบกู้คืน) แต่ทำบน LXC `220`

## 5. ทดสอบกู้คืน

พิสูจน์ว่า snapshot และไฟล์ backup ข้างในกู้ระบบคืนได้ ทำหลังติดตั้งครั้งแรก และหลังการเปลี่ยนแปลงใหญ่ ใช้ LXC ชั่วคราว `290` ที่กู้จาก snapshot ล่าสุดของ `220`

LXC ที่กู้มาเป็นสำเนาของระบบจริง มีทั้ง tunnel token และ API key ถ้า `cloudflared` ต่อ Cloudflare ได้ จะเข้าร่วม tunnel จริงและรับผู้ใช้จริง และถ้า timer ทำงาน จะใช้โควตาของ WeatherAPI ซ้ำ จึงต้องเริ่มโดยปิด network และเอาทั้งสองค่าออกก่อนเปิด network

1. **host.** กู้ snapshot ล่าสุดเป็น LXC `290` ด้วย MAC ใหม่ ปิด network และใช้ IP ใหม่

   ```sh
   pvesm list backup-store --vmid 220
   pct restore 290 backup-store:backup/<archive ล่าสุดของ vzdump-lxc-220> --unique 1 --storage local-lvm
   pct set 290 --onboot 0 --net0 name=eth0,bridge=vmbr0,ip=192.0.2.90/24,gw=192.0.2.1,link_down=1
   pct start 290
   pct enter 290
   ```

2. **LXC 290.** หยุดทุกอย่างที่เริ่มขึ้นมาพร้อมกัน

   ```sh
   systemctl disable --now heat-fetch.timer
   rm -f /etc/cron.d/heat-health-backup
   cd /opt/heat-health-dashboard
   docker compose down
   ```

   ใน `.env` ลบค่าของ `CLOUDFLARE_TUNNEL_TOKEN` และ `WEATHERAPI_KEY` ตั้ง `ORIGIN=http://localhost:3000` และเพิ่มบรรทัด `COMPOSE_FILE=compose.yaml:compose.restore-test.yaml` ซึ่งทำให้ `cloudflared` ไม่เริ่ม และ `web` ฟังที่ `127.0.0.1:3000` ของ LXC

3. **LXC 290.** กู้จากไฟล์ backup ล่าสุดของ 02:00 ตาม [การกู้คืน](#4-การกู้คืนฐานข้อมูล) แต่ข้ามคำสั่ง timer และ fetch
4. **host.** เปิด network: `pct set 290 --net0 name=eth0,bridge=vmbr0,ip=192.0.2.90/24,gw=192.0.2.1,link_down=0`
5. บนเครื่องของ operator: `ssh -L 3000:127.0.0.1:3000 root@192.0.2.90` แล้วเปิด `http://localhost:3000`
   - **กราฟแนวโน้มมีข้อมูล** ตรงกับระบบจริง ณ เวลาของ backup
   - **แผนที่**: ถ้า forecast ใน backup อายุเกิน 24 ชั่วโมงแล้ว แผนที่จะเป็นสีเทาและมีแถบเตือน ซึ่งถูกต้อง
6. **host.** ลบ LXC ชั่วคราว: `pct stop 290 && pct destroy 290 --purge`
7. บันทึกวันที่, snapshot และผลใน [บันทึก](#บันทึก)

## 6. Checklist ก่อน release

ทำทุกครั้งก่อน deploy เวอร์ชันที่เปลี่ยน UI หรืองาน fetch บันทึกผลใน GitHub Release ของเวอร์ชันนั้น

1. **Smoke fetch**: บนเครื่อง developer ที่มี repo ที่ commit นั้น ตั้ง `WEATHERAPI_KEY` ใน environment แล้วรัน `pnpm smoke:fetch` (ยิง API จริง 1 Point) ผลที่ต้องได้: ผ่าน และไม่มี key ใน output ระหว่างช่วงทดลองใช้ Business ของ key (ถึงประมาณ 20 ธ.ค. 2569) จะเห็นวันคาดการณ์และ history มากกว่าแพ็กเกจฟรีจริง
2. **Lighthouse**: ตั้งค่าจำลอง Moto G Power บน 4G ผลที่ต้องได้: LCP ไม่เกิน 2.5 วินาที
3. **การเข้าถึงด้วยมือ**: ใช้งานทั้งหน้าด้วยคีย์บอร์ดอย่างเดียว และอ่านด้วย VoiceOver หรือ TalkBack ผลที่ต้องได้: เข้าถึงระดับของทุกจังหวัดได้จากรายชื่อ
4. **CI** ของ commit นั้นผ่านครบ และ image tag `sha-<commit>` มีใน GHCR

## 7. ตรวจประจำสัปดาห์

สัปดาห์ละครั้ง UptimeRobot เฝ้าดูเฉพาะ `/health` ไม่เห็น backup ล้มเหลวหรือดิสก์เต็ม การตรวจนี้จึงเป็นวิธีเดียวที่จะเจอปัญหาเหล่านั้น

1. **fetch. LXC.** `journalctl -u heat-fetch.service --since -7d | grep -iE 'failed|partial'` ไม่ควรมี `failed` ติดกันหลายรอบ
2. **backup log. LXC.** `tail -n 21 /var/log/heat-health-backup.log` มี `start`, ขนาด และ `done` ครบทุกคืน
3. **snapshot. host.** `pvesm list backup-store --vmid 220` มี 7 ชุด ชุดล่าสุดเป็นของเช้านี้
4. **ดิสก์.** **LXC** `df -h /` และ `docker system df` **host** `pvesm status` ของ `backup-store` ลงมือก่อนเกิน 80% และทบทวน retention ของ `history_hour` เมื่อไฟล์ฐานข้อมูลเกิน 1 GB
5. **สถานะ. LXC.** `docker compose ps -a`: `web` และ `cloudflared` healthy
6. **โควตา WeatherAPI**: ดูยอดใช้ในบัญชี ปกติราว 11.7% ต่อเดือน ถ้าเกิน 30% ให้หาสาเหตุ

## บันทึก

ตารางในไฟล์นี้บน repo คือฉบับจริง บันทึกด้วย PR ใส่แค่วันที่ บทบาท และ image tag

### การติดตั้งและ deploy

| วันที่ | Image tag | ขั้นที่ทำ | ผล | ผู้ทำ (บทบาท) |
|---|---|---|---|---|
| | | | | |

### ทดสอบกู้คืน

| วันที่ | Snapshot ที่กู้ | Image tag | กราฟแนวโน้มครบ | ผล | ผู้ทำ (บทบาท) |
|---|---|---|---|---|---|
| | | | | | |

### ตรวจหลังติดตั้ง (ขั้น 1.12)

| วันที่ | Image tag | ไม่มี port เปิด | ไม่มีความลับใน image | `.env` เป็น 600 | ผู้ตรวจ (บทบาท) |
|---|---|---|---|---|---|
| | | | | | |
