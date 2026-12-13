# แหล่งขอบเขตจังหวัดไทย (GeoJSON/TopoJSON) สำหรับ choropleth

Issue: #4 · ค้นคว้าเมื่อ 2026-12-13 · ทุกตัวเลขในตารางได้จากการดาวน์โหลดไฟล์จริงและตรวจด้วย Python/mapshaper ไม่ได้อ่านจาก README อย่างเดียว

## สรุป

**แนะนำ: OCHA HDX COD-AB Thailand (`cod-ab-tha`) ไฟล์ `tha_admin1`** ต้นทางคือกรมแผนที่ทหาร (Royal Thai Survey Department) ใช้สัญญาอนุญาต CC BY-IGO จึงใช้บนเว็บสาธารณะได้ แต่ต้องแสดงที่มา มีครบ 77 จังหวัดและมีชื่อภาษาไทย ฟิลด์ `adm1_srcid` (`TH10`…`TH96`) map ตรงกับ `prov_code` และ `iso` ของเราได้ครบ 77/77 เมื่อ simplify เหลือ 0.5% จะได้ TopoJSON 78 KB (gzip 28 KB)

ข้อควรระวัง: HDX เปลี่ยน `adm1_pcode` เป็นรูปแบบ `THA.001` (เรียงตามลำดับ ไม่ใช่รหัสจังหวัด) เราต้อง join ด้วย `adm1_srcid` ห้าม join ด้วย `adm1_pcode`

ตัวสำรอง: geoBoundaries gbOpen THA ADM1 มี `shapeISO` = `TH-xx` ครบ 77 แต่ใช้สัญญา ODbL (มาจาก OSM) และไม่มีชื่อภาษาไทย

## ตารางเปรียบเทียบ

| แหล่ง | License / ใช้บนเว็บสาธารณะ | จำนวน (บึงกาฬ?) | ฟิลด์รหัส → match `prov_code`/`iso` | ชื่อไทย | ขนาดไฟล์ดิบ | หลัง simplify (TopoJSON, ฟิลด์ prov_code/iso/name) |
|---|---|---|---|---|---|---|
| **HDX COD-AB `cod-ab-tha`** | CC BY-IGO: ใช้ได้ ต้องแสดงที่มา | 77 (มี) | `adm1_srcid` `TH10` → 77/77 | มี (`adm1_name1`) | 77.6 MB (admin1 geojson); zip ทุกระดับ 372 MB | 0.2% → 43 KB · **0.5% → 78 KB (gz 28)** · 1% → 132 KB |
| geoBoundaries gbOpen THA ADM1 | ODbL 1.0 (OSM): ใช้ได้ ต้องแสดงที่มา "© OpenStreetMap contributors" และมีเงื่อนไข share-alike กับ database ที่ดัดแปลง | 77 (มี) | `shapeISO` `TH-45` → 77/77 | ไม่มี | 4.0 MB (ไฟล์ simplified 1.0 MB) | 2% → 40 KB · 5% → 76 KB · 10% → 129 KB |
| Natural Earth 10m admin-1 | Public domain: ใช้ได้ ไม่บังคับให้แสดงที่มา | 77 (มี) | `iso_3166_2` `TH-32` → 77/77 | ไม่มี (`name_th`) | 40.7 MB ทั้งโลก | 2–10% → 19–31 KB; geometry หยาบ พื้นที่บางจังหวัดคลาดเคลื่อนจาก HDX สูงสุด 21% (อำนาจเจริญ) |
| GADM 4.1 `gadm41_THA_1` | **ใช้ได้เฉพาะงานวิชาการหรือไม่แสวงกำไร ห้ามเผยแพร่ต่อหากไม่ได้รับอนุญาต** จึงไม่เหมาะกับเว็บสาธารณะ | 77 (มี) | `ISO_1` ขาด TH-10 (กทม. ว่าง); `CC_1` ขาด 22, 38 | มี (`NL_NAME_1`) | 1.0 MB | ไม่ได้ทดสอบ (ตัดออกเพราะ license) |
| chingchai/OpenGISData-Thailand `provinces.geojson` | ระบุว่า CC BY 4.0 แต่ไม่ได้ระบุที่มาของ geometry ระดับจังหวัด | 77 (มี) | `pro_code` `56` → 77/77 | มี (`pro_th`) | 1.65 MB | ไม่ได้ทดสอบ |
| apisit/thailand.json | MIT ใน README (ปี 2012) ไม่มีไฟล์ LICENSE; ที่มาเดิมคือ shapefile `gi_changwatv7308` | 77 (มี) | ไม่มีรหัส มีแค่ `name` (เช่น "Bangkok Metropolis") | ไม่มี | 1.19 MB / 167 KB | — |
| cvibhagool/thailand-map | ไม่มี license; geometry มาจาก GADM รุ่นเก่า | 78 ชิ้น (76 จังหวัด + "Songkhla Lake" 2 ชิ้น, **ไม่มีบึงกาฬ**) | `ID_1` (เรียงตามลำดับ) ไม่ใช่รหัสจังหวัด | ไม่มี | 4.6 MB topojson | — |

## รายละเอียดการตรวจ

- **วิธีตรวจรหัส:** ดึงตัวเลข 2 หลักท้ายของฟิลด์รหัส แล้วเทียบกับชุดรหัส ISO 3166-2:TH ระดับจังหวัด 77 รหัส (10–27, 30–58, 60–67, 70–77, 80–86, 90–96) โดยไม่นับ TH-S (พัทยา) รหัสเหล่านี้ตรงกับ `prov_code` ของเรา เช่น 10 กรุงเทพฯ, 11 สมุทรปราการ, 38 บึงกาฬ
- **HDX:** metadata จาก CKAN API ระบุ license "CC BY-IGO", source "Royal Thai Survey Department", แก้ไขล่าสุด 2026-12-08, `valid_from` 2022-01-22 ตัวอย่าง feature: `{adm1_pcode: THA.001, adm1_name: Bangkok, adm1_name1: กรุงเทพมหานคร, adm1_srcid: TH10}` และ `{adm1_pcode: THA.027, adm1_name: Bueng Kan, adm1_srcid: TH38}` ซึ่งแสดงว่า pcode ไม่ใช่รหัสจังหวัด ไฟล์ดิบละเอียดมาก (77 MB) จึงต้อง simplify แรง (0.5%) ถึงจะได้ขนาดใกล้ไฟล์ geoBoundaries 5%
- **geoBoundaries:** API ระบุ `admUnitCount` 77, license ODbL 1.0, source "OpenStreetMap, Wambacher", ปีข้อมูล 2017, build 2026-11-02
- **Natural Earth:** กรองจากไฟล์ทั้งโลกด้วย `adm0_a3 == THA` ได้ 77 feature เหมาะกับแผนที่ขนาดเล็ก แต่ขอบเขตหยาบเกินไปเมื่อซูมเข้า
- **ขนาดไฟล์:** คำนวณด้วย mapshaper 0.6.x ใช้ `-simplify <pct> weighting=0.7 keep-shapes` แล้ว `-o format=topojson quantization=1e5` เก็บไว้เพียง 3–4 ฟิลด์ topology รักษาเส้นเขตที่จังหวัดติดกันใช้ร่วมกัน จึงไม่เกิดช่องว่างระหว่างจังหวัด

## คำสั่งสร้างไฟล์จากแหล่งที่แนะนำ (สำหรับงาน map)

```sh
# ดาวน์โหลด tha_admin_boundaries.geojson.zip จาก HDX แล้ว unzip เฉพาะ tha_admin1.geojson
mapshaper -i tha_admin1.geojson \
  -simplify 0.5% weighting=0.7 keep-shapes \
  -each "prov_code=adm1_srcid.slice(2), iso='TH-'+adm1_srcid.slice(2), name_th=adm1_name1, name_en=adm1_name" \
  -filter-fields prov_code,iso,name_th,name_en \
  -o format=topojson quantization=1e5 provinces.topojson   # ~78 KB, gzip ~28 KB
```

ข้อความแสดงที่มา (attribution) ที่แนะนำ: "ขอบเขตจังหวัด: Royal Thai Survey Department ผ่าน OCHA/HDX (CC BY-IGO), ทำให้เรียบง่ายลง"

## แหล่งอ้างอิง

- HDX COD-AB Thailand: https://data.humdata.org/dataset/cod-ab-tha · API: https://data.humdata.org/api/3/action/package_show?id=cod-ab-tha
- CC BY-IGO 3.0: https://creativecommons.org/licenses/by/3.0/igo/
- geoBoundaries THA ADM1 API: https://www.geoboundaries.org/api/current/gbOpen/THA/ADM1/ · ODbL: https://opendatacommons.org/licenses/odbl/1-0/ · OSM attribution: https://www.openstreetmap.org/copyright
- Natural Earth terms: https://www.naturalearthdata.com/about/terms-of-use/ · data: https://github.com/nvkelso/natural-earth-vector/blob/master/geojson/ne_10m_admin_1_states_provinces.geojson
- GADM license: https://gadm.org/license.html · data: https://geodata.ucdavis.edu/gadm/gadm4.1/json/gadm41_THA_1.json.zip
- https://github.com/chingchai/OpenGISData-Thailand · https://github.com/apisit/thailand.json · https://github.com/cvibhagool/thailand-map
- ISO 3166-2:TH: https://www.iso.org/obp/ui/#iso:code:3166:TH
- mapshaper: https://github.com/mbloch/mapshaper
