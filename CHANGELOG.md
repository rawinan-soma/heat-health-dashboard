# Changelog

สิ่งที่เปลี่ยนในแต่ละ PR ของ heat-health-dashboard / What changed in each pull request of heat-health-dashboard.

## Unreleased

### 2026-12-30 · [#120](https://github.com/rawinan-soma/heat-health-dashboard/pull/120)

**ภาษาไทย**

Added

- สั่ง deploy จาก GitHub ได้โดยไม่ต้องเข้า server: workflow Deploy ชี้ tag `production` ไปที่เวอร์ชันที่เลือก แล้ว server ดึงไปรันเองภายใน 5 นาที สำรองข้อมูลก่อน และกลับไปใช้เวอร์ชันเดิมเมื่อเวอร์ชันใหม่ไม่ผ่านการตรวจ ต้องติดตั้งบน server หนึ่งครั้งตาม runbook ส่วนที่ 4

Changed

- ไฟล์สำรองข้อมูลเก็บไว้ 30 วัน เดิมเก็บ 7 ชุดล่าสุด

**English**

Added

- A deploy can be ordered on GitHub, with no login to the server: the Deploy workflow points the `production` tag at the chosen version, and the server pulls it within 5 minutes, makes a backup first, and goes back to the version before when the new one fails its check. Section 4 of the runbook has the one-time install on the server.

Changed

- Backups are kept for 30 days. Before, the newest 7 were kept.

### 2026-12-30 · [#119](https://github.com/rawinan-soma/heat-health-dashboard/pull/119)

**ภาษาไทย**

Changed

- คำแนะนำระดับอันตรายและอันตรายมากมีข้อ "ดื่มน้ำสะอาดบ่อยๆ" เป็นข้อแรก ทั้งสำหรับประชาชนทั่วไป และสำหรับผู้ปฏิบัติงานกลางแจ้งและกลุ่มเสี่ยง ทั้งบนหน้าเว็บและในภาพที่บันทึก

**English**

Changed

- The advice at the levels อันตราย and อันตรายมาก now starts with "ดื่มน้ำสะอาดบ่อยๆ", for the public and for outdoor workers and at-risk groups, on the page and in the saved image.

### 2026-12-30 · [#118](https://github.com/rawinan-soma/heat-health-dashboard/pull/118)

**ภาษาไทย**

Changed

- คำแนะนำทุกระดับใช้ข้อความในภาพของกรมอนามัย เป็นข้อย่อย และเน้นคำสำคัญด้วยสีแดง ทั้งบนหน้าเว็บและในภาพที่บันทึก ข้อความดื่มน้ำของ #117 จึงเหลือแบบสั้น และมีเฉพาะระดับเตือนภัย
- คอลัมน์ที่สองใช้ชื่อ "คำแนะนำสำหรับผู้ปฏิบัติงานกลางแจ้งและกลุ่มเสี่ยง"

**English**

Changed

- The advice at every level has the text of the Department of Health's infographic, as bullets with the key words in red, on the page and in the saved image. The advice to drink water of #117 is short again, and only the level เตือนภัย has it.
- The second column is now named "คำแนะนำสำหรับผู้ปฏิบัติงานกลางแจ้งและกลุ่มเสี่ยง".

### 2026-12-30 · [#117](https://github.com/rawinan-soma/heat-health-dashboard/pull/117)

**ภาษาไทย**

Changed

- ภาพที่บันทึกบอกเวลาของข้อมูลที่เดียว ที่มุมขวาบนข้างชื่อหน้า เหนือที่อยู่ของเว็บไซต์ เดิมบอกสองที่
- คำแนะนำให้ดื่มน้ำสำหรับประชาชนทั่วไปเขียนใหม่ว่า "ดื่มน้ำสะอาดบ่อยๆ(ไม่ดื่มเฉพาะตอนกระหายน้ำ ให้จิบน้ำบ่อยๆ)" และเพิ่มในระดับอันตรายและอันตรายมาก ทั้งบนหน้าเว็บและในภาพ

**English**

Changed

- The saved image gives the time of the data once, at the top right beside the page's name, over the site's address. Before, it gave the time twice.
- The advice to drink water for the public now reads "ดื่มน้ำสะอาดบ่อยๆ(ไม่ดื่มเฉพาะตอนกระหายน้ำ ให้จิบน้ำบ่อยๆ)", and the levels อันตราย and อันตรายมาก have it too, on the page and in the image.

### 2026-12-29 · [#116](https://github.com/rawinan-soma/heat-health-dashboard/pull/116) · ปิด / closes #114

**ภาษาไทย**

Added

- การ์ดสี่ใบบอกจำนวนจังหวัดในแต่ละระดับ คือ อันตรายมาก อันตราย เตือนภัย และเฝ้าระวัง แสดงครบทุกระดับแม้จำนวนเป็น 0
- ปุ่ม "i" ที่เวลาของข้อมูล การ์ด กราฟ ตารางอันดับ และแผนที่ เปิดหน้าต่างที่อธิบายว่าค่านั้นมาจากไหน
- การ์ดจังหวัดที่ร้อนที่สุดบอกอุณหภูมิสูงสุดของจังหวัดนั้นด้วย
- หน้าต่างรายชื่อครบ 77 จังหวัดปิดได้ด้วยการกดพื้นที่นอกหน้าต่าง

Changed

- หน้าเว็บใช้ชื่อใหม่ว่า "สถานการณ์ดัชนีความร้อนและการแจ้งเตือนภัยสุขภาพ (Heat Index Dashboard)"
- บรรทัดเวลาบอกเวลาของข้อมูลอย่างเดียว เช่น "ข้อมูล ณ วันที่ 13 ธ.ค. 2569 เวลา 11.00 น."
- แผนที่และกราฟแนวโน้มใหญ่ขึ้น และคำอธิบายสีอยู่ใต้แผนที่ในทุกขนาดหน้าจอ
- ตารางอันดับแสดง 5 จังหวัด แทน 10 จังหวัด และอยู่ข้างกราฟรายภาค ปุ่ม "ดูเพิ่มเติม" ยังแสดงครบ 77 จังหวัด
- ค่าของวันพรุ่งนี้และวันมะรืนอยู่บนกราฟแนวโน้ม ข้อความใต้กราฟบอกว่าข้อมูลของพรุ่งนี้มีถึงกี่โมงเมื่อยังมาไม่ครบ และบอกว่าค่าของวันมะรืนมาจาก WeatherAPI.com
- เมื่อวันนี้ไม่มีข้อมูล การ์ดทั้งสี่ระดับและการ์ดจังหวัดที่ร้อนที่สุดเป็นสีเทา

Removed

- การ์ดคาดการณ์ของวันพรุ่งนี้และวันมะรืน
- กราฟจำนวนจังหวัดตามระดับ หน้าเว็บจึงไม่บอกจำนวนจังหวัดที่ปกติและที่ไม่มีข้อมูลแล้ว

**English**

Added

- Four cards show how many Provinces are at each level: อันตรายมาก, อันตราย, เตือนภัย and เฝ้าระวัง. Every level shows, also when its number is 0.
- An "i" button at the data time, each card and chart, the ranking and the map opens a dialog that says where the value comes from.
- The card of the hottest Province also gives its maximum temperature.
- The list of all 77 Provinces also closes with a press outside it.

Changed

- The page has a new name, "สถานการณ์ดัชนีความร้อนและการแจ้งเตือนภัยสุขภาพ (Heat Index Dashboard)".
- The time line gives only the time of the data, such as "ข้อมูล ณ วันที่ 13 ธ.ค. 2569 เวลา 11.00 น.".
- The map and the trend chart are larger, and the map's legend is under the map on every screen.
- The ranking shows 5 Provinces instead of 10 and is beside the chart of the Regions. "ดูเพิ่มเติม" still shows all 77.
- The values of tomorrow and the day after are on the trend chart. Notes under the chart say how far the data of tomorrow goes when it is not complete, and that the day after tomorrow comes from WeatherAPI.com.
- With no data today, the four level cards and the card of the hottest Province are grey.

Removed

- The forecast cards of tomorrow and the day after.
- The chart of the Provinces at each level. The page no longer says how many Provinces are normal or have no data.

### 2026-12-29 · [#113](https://github.com/rawinan-soma/heat-health-dashboard/pull/113) · ปิด / closes #112

**ภาษาไทย**

Added

- การ์ด "ดัชนีความร้อนสูงสุด" บอกชื่อจังหวัดที่ร้อนที่สุดวันนี้พร้อมค่าและระดับ และบอกว่ามีอีกกี่จังหวัดที่ค่าเท่ากัน
- ใต้คำอธิบายสีของแผนที่มีหมายเหตุว่าดัชนีความร้อนเป็นค่าในที่ร่ม หากอยู่กลางแดดจัดอาจสูงขึ้นได้ถึง 7.5 °C

Changed

- การ์ดนับจังหวัดสองใบแสดงสองระดับสูงสุดที่วันนี้มีจังหวัดอยู่ แทนที่จะเป็นอันตรายมากและอันตรายเสมอ ตัวอักษรใหญ่ขึ้น
- อุณหภูมิสูงสุดเฉลี่ยและดัชนีความร้อนสูงสุดเฉลี่ยอยู่ในการ์ดใบเดียวกัน
- บรรทัดเวลาบอกว่าค่าบนหน้าเว็บคาดการณ์ของวันใด และข้อมูลเป็นของเวลาใด เช่น "คาดการณ์สูงสุดวันนี้ 13 ธ.ค. 2569 (ข้อมูล ณ 11.00 น.)"
- เวลาบนปุ่มบันทึกภาพ ในป้าย "ข้อมูลถึง" และที่มุมขวาบนของภาพที่บันทึก เขียนด้วยจุดเหมือนบรรทัดเวลา เช่น "06.00 น."
- ระดับ "ปกติ" เป็นสีฟ้าอ่อน ไม่ใช่สีเทา จึงแยกจาก "ไม่มีข้อมูล" ได้ง่ายขึ้น
- ข้อความฉุกเฉินท้ายหน้าบอกอาการที่ควรโทร 1669 และตัวเลขใหญ่ขึ้น
- คำแนะนำระดับเตือนภัยสำหรับประชาชนทั่วไปเป็นข้อความใหม่ของกรมอนามัย

**English**

Added

- The card "ดัชนีความร้อนสูงสุด" names today's hottest Province with its value and level, and says how many others have the same value.
- A note under the map's legend says that the Heat Index is a value in the shade, and that strong sun can add up to 7.5 °C.

Changed

- The two cards that count Provinces show the two highest levels that have a Province today, not always อันตรายมาก and อันตราย. Their text is larger.
- The mean maximum temperature and the mean Heat Index share one card.
- The time line says which day the values forecast and when the data was fetched, such as "คาดการณ์สูงสุดวันนี้ 13 ธ.ค. 2569 (ข้อมูล ณ 11.00 น.)".
- The times on the save button, in the label "ข้อมูลถึง" and at the top right of the saved image have a dot, like the time line, such as "06.00 น.".
- The level "ปกติ" (normal) is pale blue instead of grey, so it is easier to tell from "ไม่มีข้อมูล" (no data).
- The emergency text at the bottom of the page names the symptoms to call 1669 for, and the number is larger.
- The advice for the general public at เตือนภัย is a newer text of the Department of Health.

### 2026-12-29 · [#108](https://github.com/rawinan-soma/heat-health-dashboard/pull/108)

**ภาษาไทย**

Added

- ตราสัญลักษณ์กองโรคจากการประกอบอาชีพและสิ่งแวดล้อมอยู่ด้านซ้ายของชื่อหน้า และอยู่ในภาพแดชบอร์ดที่ดาวน์โหลดด้วย

**English**

Added

- The logo of the Division of Occupational and Environmental Diseases is left of the page title, and in the downloaded Dashboard Image too.

### 2026-12-24 · [#106](https://github.com/rawinan-soma/heat-health-dashboard/pull/106)

**ภาษาไทย**

Fixed

- หน้าเว็บไม่เลื่อนกระโดดเองบน WebKit ตอนคลิกจังหวัดบนแผนที่

**English**

Fixed

- The page no longer jumps to another scroll position on WebKit when a Province on the map is clicked.

### 2026-12-24 · [#103](https://github.com/rawinan-soma/heat-health-dashboard/pull/103) · ปิด / closes #97

**ภาษาไทย**

Added

- หัวการ์ดแผนที่มีตัวเลือก "ทั่วประเทศ" และหกภาค เมื่อเลือกภาค แผนที่ซูมไปที่ภาคนั้น จังหวัดเล็กจึงดูและแตะได้ง่ายขึ้น จังหวัดนอกภาคยังเห็นแบบจาง และส่วนอื่นของหน้าไม่เปลี่ยน
- ถ้าเลือกภาคที่ไม่มีจังหวัดที่ปักหมุดอยู่ หมุดจะหายไป ถ้าปักหมุดจังหวัดนอกภาคจากรายชื่อ แผนที่จะกลับมาแสดงทั่วประเทศ

Fixed

- จังหวัดที่ชี้หรือปักหมุดมีแค่เส้นตามรูปจังหวัด ไม่มีกรอบสี่เหลี่ยมล้อมรอบแล้ว

**English**

Added

- The title of the map card has a choice of "ทั่วประเทศ" (the whole country) and the six Regions. The map zooms to the chosen Region, so small Provinces are easier to see and tap. The other Provinces stay visible but faded, and the rest of the page does not change.
- Choosing a Region without the pinned Province removes the pin. Pinning a Province outside the Region from a list brings the whole country back.

Fixed

- A Province that is pointed at or pinned has only a line along its shape. The box around it is gone.

### 2026-12-24 · [#102](https://github.com/rawinan-soma/heat-health-dashboard/pull/102) · ปิด / closes #96

**ภาษาไทย**

Added

- กราฟแท่ง "จำนวนจังหวัดจำแนกตามระดับความเสี่ยง" บอกว่าวันนี้แต่ละระดับมีกี่จังหวัด ตั้งแต่ปกติถึงอันตรายมาก ด้วยสีเดียวกับแผนที่ และโปรแกรมอ่านหน้าจออ่านจำนวนของทุกระดับได้
- ถ้ามีจังหวัดที่ไม่มีข้อมูล บรรทัดใต้กราฟจะบอกจำนวน เช่น "ไม่มีข้อมูล 3 จังหวัด"
- ภาพสำหรับบันทึก (Dashboard Image) มีกราฟนี้ด้วย

Changed

- บนจอใหญ่ กราฟรายภาค กราฟจำนวนจังหวัด และตารางอันดับจังหวัดอยู่แถวเดียวกันและกว้างเท่ากัน บนแท็บเล็ต กราฟทั้งสองอยู่ข้างกัน

**English**

Added

- The bar chart "จำนวนจังหวัดจำแนกตามระดับความเสี่ยง" (number of Provinces at each risk level) shows how many Provinces are at each level today, from normal to extreme danger, in the colours of the map. A screen reader can read each level's number.
- When Provinces have no data, a line under the chart says how many, for example "ไม่มีข้อมูล 3 จังหวัด" (3 Provinces without data).
- The Dashboard Image has the chart too.

Changed

- On a wide screen the chart of the Regions, the chart of the Provinces and the ranking share one row, equally wide. On a tablet the two charts are side by side.

### 2026-12-24 · [#101](https://github.com/rawinan-soma/heat-health-dashboard/pull/101) · ปิด / closes #95

**ภาษาไทย**

Added

- กราฟแท่ง "ดัชนีความร้อนเฉลี่ยรายภาค" เปรียบเทียบค่าเฉลี่ยของวันนี้ของทั้งหกภาค สีของแท่งบอกระดับความเสี่ยงเหมือนบนแผนที่ และโปรแกรมอ่านหน้าจออ่านค่าของทุกภาคได้
- ภาคที่มีข้อมูลไม่ถึงครึ่งหนึ่งของจังหวัดแสดง "ไม่มีข้อมูล" แทนแท่ง
- ภาพสำหรับบันทึก (Dashboard Image) มีกราฟนี้ด้วย

Changed

- บนจอใหญ่ ตารางอันดับจังหวัดอยู่ข้างกราฟรายภาค ไม่เต็มความกว้างแล้ว

**English**

Added

- The bar chart "ดัชนีความร้อนเฉลี่ยรายภาค" (mean heat index by Region) compares today's mean of the six Regions. The colour of a bar is its risk level, as on the map, and a screen reader can read each Region's value.
- A Region where fewer than half of the Provinces have data shows "ไม่มีข้อมูล" (no data) in place of a bar.
- The Dashboard Image has the chart too.

Changed

- On a wide screen the ranking of Provinces is beside the chart of the Regions, no longer at full width.

### 2026-12-23 · [#100](https://github.com/rawinan-soma/heat-health-dashboard/pull/100) · ปิด / closes #94

**ภาษาไทย**

Added

- ปุ่ม "ดูเพิ่มเติม" ใต้ตาราง 10 จังหวัด เปิดรายชื่อครบ 77 จังหวัดเรียงตามดัชนีความร้อน จังหวัดที่ไม่มีข้อมูลอยู่ท้ายรายชื่อโดยไม่มีอันดับ
- เลือกจังหวัดในรายชื่อแล้วรายชื่อปิดและปักหมุดจังหวัดนั้นบนแผนที่ ปิดรายชื่อด้วยปุ่มปิดหรือ Escape โดยหมุดเดิมยังอยู่
- ภาพสำหรับบันทึก (Dashboard Image) ไม่มีปุ่มนี้

**English**

Added

- The button "ดูเพิ่มเติม" (see more) under the table of ten Provinces opens a list of all 77, hottest first. Provinces without data come last, without a rank.
- Choosing a Province in the list closes it and pins that Province on the map. The close button and Escape close the list and keep the pin that was there.
- The Dashboard Image does not have this button.

### 2026-12-23 · [#99](https://github.com/rawinan-soma/heat-health-dashboard/pull/99) · ปิด / closes #93

**ภาษาไทย**

Changed

- ตาราง "10 จังหวัดที่มีดัชนีความร้อนสูงสุด" แทนรายชื่อจังหวัดระดับอันตรายมากและอันตราย มีสิบจังหวัดเสมอเมื่อข้อมูลพอ แม้ในวันที่ไม่มีจังหวัดระดับอันตราย กดชื่อเพื่อปักหมุดจังหวัดบนแผนที่ได้เหมือนเดิม
- การ์ดใหม่สองใบบอกจำนวนจังหวัดระดับอันตรายมากและอันตรายของวันนี้ ถ้าไม่มีจังหวัดใดมีข้อมูล การ์ดแสดง "—" ไม่ใช่ 0
- การ์ดอุณหภูมิและดัชนีความร้อนของประเทศมีหัวข้อว่า "อุณหภูมิสูงสุดเฉลี่ย" และ "ดัชนีความร้อนสูงสุดเฉลี่ย"
- จัดหน้าใหม่ บนโทรศัพท์ ตารางอันดับอยู่ถัดจากแผนที่ บนจอใหญ่ กราฟแนวโน้มกว้างขึ้น และตารางอันดับเต็มความกว้าง
- การ์ดคาดการณ์ทุกวันใช้ไอคอนเทอร์โมมิเตอร์ เพราะระบบไม่มีข้อมูลเมฆหรือฝน
- ภาพสำหรับบันทึก (Dashboard Image) เปลี่ยนเหมือนหน้าเว็บ

**English**

Changed

- A table of the ten hottest Provinces, "10 จังหวัดที่มีดัชนีความร้อนสูงสุด", replaces the lists of Provinces at อันตรายมาก (extreme danger) and อันตราย (danger). It has ten rows whenever ten Provinces have data, also on a day with no dangerous Province. A press on a name still pins that Province on the map.
- Two new cards show how many Provinces are at extreme danger and at danger today. When no Province has data they show "—", not 0.
- The cards for the country's temperature and heat index are now titled "อุณหภูมิสูงสุดเฉลี่ย" (mean highest temperature) and "ดัชนีความร้อนสูงสุดเฉลี่ย" (mean highest heat index).
- The page has a new layout. On a phone the ranking comes right after the map. On a wide screen the trend chart is wider and the ranking takes the full width.
- Every forecast day has the thermometer icon, because the system has no data on clouds or rain.
- The Dashboard Image changes in the same way as the page.

### 2026-12-23 · [#98](https://github.com/rawinan-soma/heat-health-dashboard/pull/98) · ปิด / closes #89

**ภาษาไทย**

Fixed

- ตัวเลขผิดปกติเพียงชั่วโมงเดียวจาก TMD ไม่กลายเป็นค่าสูงสุดของจังหวัดและไม่ทำให้ค่าเฉลี่ยทั้งประเทศเพี้ยนอีกแล้ว ระบบข้ามชั่วโมงที่อุณหภูมิอยู่นอกช่วง −50 ถึง 60 °C หรือความชื้นอยู่นอกช่วง 0 ถึง 100 % เหมือนที่ทำกับ WeatherAPI.com อยู่แล้ว ยังไม่เคยพบว่า TMD ส่งค่าเช่นนี้มา
- ชั่วโมงอื่นของจุดนั้นยังเก็บตามปกติ และชั่วโมงที่ข้ามไปใช้ค่าเดิมต่อ ถ้ามี ถ้าไม่มี และเป็นชั่วโมงตั้งแต่ 10:00 ถึง 18:00 น. จังหวัดนั้นขึ้น "ไม่มีข้อมูล" ของวันนี้
- จุดที่ทุกชั่วโมงผิดปกตินับว่าล้ม และใช้ค่าเดิมต่อจนหมดอายุ

**English**

Fixed

- One absurd hour from TMD no longer becomes a Province's highest value or distorts the national value. An hour with a temperature outside −50 to 60 °C or a humidity outside 0 to 100 % is left out, as already happens with WeatherAPI.com. TMD has not been seen to send such a value.
- The point's other hours are stored as usual, and the hour left out keeps the value it had, if any. If it had none and the hour is from 10:00 to 18:00, the Province says "ไม่มีข้อมูล" (no data) for today.
- A point whose every hour is absurd fails, and keeps its old values until they expire.

### 2026-12-23 · [#88](https://github.com/rawinan-soma/heat-health-dashboard/pull/88) · ปิด / closes #87

**ภาษาไทย**

Changed

- การ์ดคาดการณ์และจุดบนกราฟของวันมะรืนใช้ข้อมูลจาก WeatherAPI.com แทนกรมอุตุนิยมวิทยา เดิมพยากรณ์ของกรมอุตุนิยมวิทยาสำหรับวันนั้นมักหมดก่อนช่วงบ่าย ค่าที่แสดงจึงต่ำกว่าความจริง
- วันมะรืนมีค่าเฉพาะเมื่อข้อมูลครบทุกชั่วโมง 10:00 ถึง 18:00 น. จึงไม่มีป้าย `ข้อมูลถึง HH:00 น.` อีก ถ้า WeatherAPI.com ไม่มีค่า การ์ดขึ้น "ไม่มีข้อมูล" และไม่ใช้ค่าของกรมอุตุนิยมวิทยาแทน
- การ์ดวันมะรืนแสดง `ที่มา: WeatherAPI.com` และท้ายหน้าเขียนว่า `ข้อมูลพยากรณ์อากาศ: กรมอุตุนิยมวิทยา และ WeatherAPI.com` ภาพสำหรับบันทึก (Dashboard Image) แสดงเหมือนหน้าเว็บ
- วันนี้ พรุ่งนี้ แผนที่ รายชื่อจังหวัดอันตราย และแนวโน้มของวันที่ผ่านมา ยังใช้ข้อมูลของกรมอุตุนิยมวิทยาเหมือนเดิม
- หลังเที่ยงคืน วันมะรืนวันใหม่ขึ้น "ไม่มีข้อมูล" จนกว่ารอบ 00:00 น. จะดึงข้อมูลเสร็จ และค่าของวันเดิมอาจขยับเมื่อเปลี่ยนไปใช้ข้อมูลของกรมอุตุนิยมวิทยา

สำหรับผู้ดูแลระบบ

- เพิ่ม `WEATHERAPI_KEY` ใน `.env` ใช้เฉพาะงานดึงข้อมูล ถ้าไม่ใส่ วันมะรืนไม่มีข้อมูล ส่วนอื่นทำงานตามปกติ ตรวจ key ได้ด้วย `pnpm smoke:weatherapi`
- WeatherAPI ล่ม key ผิด หรือโควตาหมด ไม่กระทบข้อมูลของกรมอุตุนิยมวิทยา แถบเตือน และ `/health` แต่เห็นได้ใน log ที่ขึ้นต้นด้วย `fetch: weatherapi`
- ไฟล์สำรองรายคืนไม่มีข้อมูลของ WeatherAPI เพราะเงื่อนไขการใช้ให้เก็บค่าพยากรณ์ได้ไม่เกิน 24 ชั่วโมง ส่วน snapshot ของ vzdump ยังมีอยู่ เจ้าของต้องตัดสินใจเรื่องนี้
- migration `weatherapi_point_day` เพิ่มสองตาราง ไม่ลบหรือแก้ข้อมูลเดิม

**English**

Changed

- The forecast card and the chart point of the day after tomorrow now come from WeatherAPI.com instead of the Thai Meteorological Department (TMD). TMD's forecast for that day usually ended before the afternoon, so the value shown was too low.
- The day after tomorrow has a value only with every hour from 10:00 to 18:00, so it no longer has the label `ข้อมูลถึง HH:00 น.` (data until HH:00). When WeatherAPI.com has no value, the card says "ไม่มีข้อมูล" (no data). TMD's value never takes its place.
- That card shows `ที่มา: WeatherAPI.com` (source), and the footer reads `ข้อมูลพยากรณ์อากาศ: กรมอุตุนิยมวิทยา และ WeatherAPI.com`. The Dashboard Image shows the same as the page.
- Today, tomorrow, the map, the dangerous-Province lists and the past days of the trend still come from TMD.
- After midnight, the new day after tomorrow says "ไม่มีข้อมูล" until the 00:00 fetch has ended. The value of the day before it can change when that day moves to TMD's data.

For the operator

- Add `WEATHERAPI_KEY` to `.env`. Only the fetch job uses it. Without it the day after tomorrow has no data, and the rest works as before. `pnpm smoke:weatherapi` checks the key.
- A WeatherAPI outage, a wrong key or a used-up quota does not touch TMD's data, the banner or `/health`. It shows in the log lines that start with `fetch: weatherapi`.
- The nightly backup holds no WeatherAPI data, because the terms allow a forecast to be kept for at most 24 hours. The vzdump snapshots still hold it, and the owner must decide on that.
- The migration `weatherapi_point_day` adds two tables. It deletes and changes no existing data.

### 2026-12-21 · [#84](https://github.com/rawinan-soma/heat-health-dashboard/pull/84) · ปิด / closes #82

**ภาษาไทย**

Changed

- การ์ดคาดการณ์ของพรุ่งนี้และวันมะรืนมีค่าแล้ว แม้พยากรณ์ของวันนั้นยังมาไม่ถึง 18:00 น. ขอเพียงไม่มีชั่วโมงหายตรงกลาง การ์ดแสดงค่า ระดับความเสี่ยง และ `ข้อมูลถึง HH:00 น.` เดิมการ์ดของวันมะรืนขึ้น "ไม่มีข้อมูล" ทุกเช้า
- ค่าของวันนั้นคือค่าสูงสุดของชั่วโมงที่มี จึงอาจต่ำกว่าค่าจริงของทั้งวัน และจะสูงขึ้นได้เมื่อการดึงข้อมูลรอบต่อไปได้ชั่วโมงที่เหลือ ป้ายหายไปเมื่อข้อมูลครบถึง 18:00 น.
- ค่าเฉลี่ยทั้งประเทศของวันนั้นใช้ทุกจังหวัดที่มีค่า ป้ายบนการ์ดใช้ชั่วโมงที่เร็วที่สุดในบรรดาจังหวัดเหล่านั้น
- กราฟแนวโน้มแสดงค่าของวันนั้นโดยไม่มีป้าย ภาพสำหรับบันทึก (Dashboard Image) แสดงป้ายเหมือนหน้าเว็บ
- วันนี้ แผนที่ รายชื่อจังหวัดอันตราย และกราฟแนวโน้มของวันที่ผ่านมา ยังต้องมีข้อมูลครบ 10:00 ถึง 18:00 น. เหมือนเดิม

**English**

Changed

- The forecast cards for tomorrow and the day after now show a value even when that day's forecast stops before 18:00, as long as no hour is missing in between. The card shows the value, the Risk Level and `ข้อมูลถึง HH:00 น.` (data until HH:00). Before, the card for the day after tomorrow said "ไม่มีข้อมูล" (no data) every morning.
- Such a day's value is the highest of the hours it has, so it can be lower than the whole day turns out, and it can rise when a later fetch brings the remaining hours. The label goes away once the day is covered to 18:00.
- The national mean for such a day uses every Province with a value. The card's label shows the earliest hour among those Provinces.
- The trend chart shows the value of such a day without a label. The Dashboard Image shows the label as the page does.
- Today, the map, the dangerous-Province lists and the past days of the trend chart still need every hour from 10:00 to 18:00.

### 2026-12-21 · [#83](https://github.com/rawinan-soma/heat-health-dashboard/pull/83) · ปิด / closes #81

**ภาษาไทย**

Fixed

- การดึงข้อมูลไม่ล้มทั้งรอบอีกแล้ว เมื่อ TMD ส่งชั่วโมงท้าย ๆ ของช่วงพยากรณ์มาเป็น `"data":[]` ระบบข้ามชั่วโมงนั้นไปเหมือนชั่วโมงที่ TMD ไม่มีข้อมูล ตั้งแต่ 04:00 น. ของวันที่ 21 ธ.ค. 2569 ทุกรอบล้มทั้ง 77 จุด และหน้าเว็บค้างอยู่ที่ข้อมูลรอบเก่า
- ชั่วโมงที่ค่าไม่ใช่ตัวเลข เช่น `"-"` ก็ถูกข้ามด้วย เดิมทำให้จุดนั้นล้ม คำตอบที่รูปแบบผิด หรือชั่วโมงที่ไม่มีเวลาถูกต้อง ยังทำให้จุดนั้นล้มเหมือนเดิม

**English**

Fixed

- A fetch no longer fails as a whole when TMD sends the last hours of its range with `"data":[]`. Such an hour is left out, like an hour TMD does not have. From 04:00 on 2026-12-21, every run failed for all 77 points, and the page stayed at older data.
- An hour whose values are not numbers, such as `"-"`, is left out too. Before, it failed its point. An answer of the wrong shape, or an hour without a valid time, still fails its point.

### 2026-12-17 · [#79](https://github.com/rawinan-soma/heat-health-dashboard/pull/79) · ปิด / closes #76

**ภาษาไทย**

มีผลเฉพาะกับนักพัฒนา หน้าเว็บและงานของผู้ดูแลระบบไม่เปลี่ยน

Changed

- push ไปที่ branch งานที่มี PR เปิดอยู่ ได้ CI ชุดเดียว เดิมได้สองชุดบน commit เดียวกัน จึงรอนานขึ้นและเสี่ยงเจอเทสต์ที่ล้มแบบสุ่มเป็นสองเท่า
- CI รันกับทุก PR และทุก push ไปที่ `main`, `dev` และ `spec/**` ส่วน branch งานที่ยังไม่มี PR และการ push tag ไม่รัน CI แล้ว ถ้าอยากให้ CI ตรวจ ให้เปิด PR
- push ไปที่ `dev` หรือ `spec/**` ขณะที่มี PR เปิดจาก branch นั้น ยังได้สองชุด
- สิ่งที่ CI ตรวจ และการเผยแพร่ image จาก `main` เหมือนเดิม

**English**

This affects developers only. The page and the operator's work do not change.

Changed

- A push to a work branch with an open PR now starts one CI run. Before, it started two on the same commit, which meant a longer wait and twice the chance of a random test failure.
- CI runs on every PR, and on every push to `main`, `dev` and `spec/**`. It no longer runs on a work branch without a PR, or on a pushed tag. To have CI check your work, open a PR.
- A push to `dev` or `spec/**` while a PR from that branch is open still starts two runs.
- What CI checks, and how images are published from `main`, stay the same.

### 2026-12-17 · [#78](https://github.com/rawinan-soma/heat-health-dashboard/pull/78) · ปิด / closes #60, #61, #62, #63, #64, #65, #66, #67, #68

**ภาษาไทย**

> ⚠️ **BREAKING: การ deploy เวอร์ชันนี้ลบข้อมูลเดิมจาก WeatherAPI ทั้งหมด** บน server ที่เคยรันเวอร์ชันเก่า พยากรณ์ ข้อมูลย้อนหลัง และบันทึกการดึงข้อมูลจะถูกลบทันทีที่เวอร์ชันใหม่เปิดฐานข้อมูล ต้องให้เจ้าของสั่งก่อน แล้วทำตาม [`docs/runbook.md`](docs/runbook.md) หัวข้อ 8 ซึ่งเริ่มด้วยการสำรองข้อมูลและมีวิธีย้อนกลับ ห้าม deploy ตามขั้นตอนปกติ การติดตั้งใหม่ไม่มีข้อมูลเดิมให้ลบ

Added

- `ops/restore.sh --check` ตรวจว่าไฟล์ backup ใช้กู้คืนได้หรือไม่ โดยไม่เปลี่ยนข้อมูลใด
- คู่มือมีขั้นตอนสลับจาก WeatherAPI ไป TMD และวิธีย้อนกลับ (หัวข้อ 8)
- คู่มือมีสองเรื่องที่เจ้าของต้องตรวจก่อนเปิดหน้าเว็บให้คนทั่วไปดู คือ อายุของ token และเงื่อนไขการใช้ข้อมูลของ TMD (หัวข้อ 1)

Changed

- พยากรณ์ทั้งหมดมาจากกรมอุตุนิยมวิทยา (TMD) แบบรายชั่วโมง แทน WeatherAPI และท้ายหน้าเว็บระบุที่มาใหม่นี้
- แต่ละจังหวัดใช้ค่าจากจุดเดียวที่ตัวเมือง กรุงเทพมหานครใช้เขตพระนคร รวม 77 จุด
- วันหนึ่งมีค่าเมื่อมีข้อมูลครบทุกชั่วโมงตั้งแต่ 10:00 ถึง 18:00 น. ถ้าไม่ครบจะแสดง "ไม่มีข้อมูล"
- ค่าสูงสุดของวันนี้ไม่ลดลงเพียงเพราะพยากรณ์ชุดใหม่เริ่มในตอนเย็น
- จังหวัดที่ดึงข้อมูลไม่สำเร็จยังแสดงค่าเดิมได้ถึง 24 ชั่วโมงหลังการดึงสำเร็จครั้งล่าสุด
- กราฟแนวโน้มเริ่มจากว่าง และมีวันย้อนหลังเพิ่มวันละหนึ่งวัน
- ปุ่มบันทึกภาพบอกรอบที่ดึงข้อมูล คือ "บันทึกเป็นภาพ (รอบ HH:MM น.)"
- ผู้ดูแลระบบ: ระบบดึงข้อมูลทุกชั่วโมง แทนวันละ 2 รอบ และลองได้รอบละไม่เกิน 3 ครั้ง
- ผู้ดูแลระบบ: งานดึงข้อมูลจบด้วย exit 1 เมื่อการลองของงานนั้นไม่ได้ข้อมูลเลยและไม่เหลือเวลาลองใหม่ในรอบนั้น
- ผู้ดูแลระบบ: `/health` ตอบ 503 เมื่อข้อมูลเก่ากว่า 3 ชั่วโมง จากเดิม 13 ชั่วโมง และบอกทุกสาเหตุที่พบ
- ผู้ดูแลระบบ: ใน `.env` ให้ตั้ง `TMD_NWP_TOKEN` แทน `WEATHERAPI_KEY` และตั้ง `FORECAST_DAYS` ได้ไม่เกิน `2` ถ้ามากกว่านั้นเว็บจะไม่เริ่มทำงาน
- ผู้ดูแลระบบ: `ops/restore.sh` ไม่รับไฟล์ backup จากก่อนการสลับมา TMD

Removed

- การดึงข้อมูลจาก WeatherAPI และการตั้งค่าทั้งหมดของมัน
- คำสั่ง `pnpm backfill:history` TMD ไม่มีข้อมูลของวันที่ผ่านมาให้เติม
- คำสั่ง `pnpm fetch` และ `pnpm smoke:fetch` ใช้ `pnpm fetch:tmd` และ `pnpm smoke:tmd` แทน

**English**

> ⚠️ **BREAKING: deploying this version deletes all the old WeatherAPI data.** On a server that has run the old version, the forecasts, the past days and the fetch log are deleted as soon as the new version opens the database. The owner must order it first. Then follow section 8 of [`docs/runbook.md`](docs/runbook.md), which starts with a backup and includes the way back. Do not use the normal deploy steps. A new install has no old data to delete.

Added

- `ops/restore.sh --check` says whether a backup file can be restored, and changes nothing.
- The runbook has the steps to switch from WeatherAPI to TMD, and the way back (section 8).
- The runbook lists two things that the owner must check before the page is public: how long the token lasts, and TMD's terms for using its data (section 1).

Changed

- Every forecast now comes from the hourly data of the Thai Meteorological Department (TMD) instead of WeatherAPI. The foot of the page names the new source.
- Each Province is read at one point, at its town. Bangkok is read at Phra Nakhon khet. There are 77 points in all.
- A day has a value only with data for every hour from 10:00 to 18:00. Otherwise it shows "ไม่มีข้อมูล" (no data).
- Today's maximum does not fall just because a new forecast starts in the evening.
- A Province whose fetch fails keeps its values for up to 24 hours after its last successful fetch.
- The trend chart starts empty and gains one past day per day.
- The save-as-image button names the fetch round: "บันทึกเป็นภาพ (รอบ HH:MM น.)".
- For operators: data is fetched every hour instead of twice a day, with up to three attempts an hour.
- For operators: a fetch job exits 1 when its own attempt got no data and it is too late to try again in that hour.
- For operators: `/health` answers 503 when the data is over 3 hours old. The limit was 13 hours. It also names every cause it finds.
- For operators: in `.env`, set `TMD_NWP_TOKEN` in place of `WEATHERAPI_KEY`. `FORECAST_DAYS` can be at most `2`. With a higher number the site does not start.
- For operators: `ops/restore.sh` refuses a backup from before the switch to TMD.

Removed

- Fetching from WeatherAPI, and all its settings.
- The command `pnpm backfill:history`. TMD has no past days to fill in.
- The commands `pnpm fetch` and `pnpm smoke:fetch`. Use `pnpm fetch:tmd` and `pnpm smoke:tmd` instead.

### 2026-12-15 · [#59](https://github.com/rawinan-soma/heat-health-dashboard/pull/59) · ไม่มี ticket: เจ้าของขอให้กราฟมีข้อมูลย้อนหลังครบ / no ticket: the owner asked for the past days on the chart

**ภาษาไทย**

Added

- ผู้ดูแลระบบ: คำสั่ง `pnpm backfill:history` เติมข้อมูลย้อนหลัง 5 วันก่อนวันนี้ให้กราฟแนวโน้ม เดิมกราฟหลังติดตั้งใหม่ได้จุดเพิ่มแค่วันละจุด **คำสั่งนี้ถูกลบแล้วใน [#78](https://github.com/rawinan-soma/heat-health-dashboard/pull/78) ห้ามรัน**
- ผู้ดูแลระบบ: คำสั่งนี้ขอเฉพาะข้อมูลที่ยังขาด วิธีรันถูกนำออกจาก `docs/runbook.md` แล้วใน [#78](https://github.com/rawinan-soma/heat-health-dashboard/pull/78)

Changed

- หน้าเว็บแสดงข้อมูลย้อนหลังที่เติมเข้ามาเมื่อโหลดหน้าครั้งถัดไป ไม่ต้องรองานดึงข้อมูลรอบใหม่

**English**

Added

- For operators: the command `pnpm backfill:history` fills the trend chart's five days before today. Before, a new install gained only one point per day. **[#78](https://github.com/rawinan-soma/heat-health-dashboard/pull/78) removed this command. Do not run it.**
- For operators: the command asked only for what was missing. [#78](https://github.com/rawinan-soma/heat-health-dashboard/pull/78) removed its instructions from `docs/runbook.md`.

Changed

- The page shows added past days on its next load, without waiting for the next data fetch.

### 2026-12-15 · [#58](https://github.com/rawinan-soma/heat-health-dashboard/pull/58) · ไม่มี ticket: เจ้าของพบหัวการ์ดตัดบรรทัดผิดที่ / no ticket: the owner saw the heading break at the wrong place

**ภาษาไทย**

Fixed

- หัวการ์ดแนวโน้มตัดบรรทัดเฉพาะระหว่างวลี คือ "แนวโน้ม 5 วันที่ผ่านมา" แล้วตามด้วย "และการคาดการณ์ 3 วัน" เมื่อที่ไม่พอ เดิมบนจอกว้าง 1440 px ขึ้นไปคำว่า "วัน" ตกลงมาบรรทัดล่างคำเดียว ข้อความไม่เปลี่ยน และยังเป็นบรรทัดเดียวเมื่อที่พอ
- ภาพ dashboard ที่ดาวน์โหลดได้เปลี่ยนตามหน้าเว็บ เพราะใช้การ์ดเดียวกัน

**English**

Fixed

- The trend card's heading now breaks only between its phrases, "แนวโน้ม 5 วันที่ผ่านมา" and "และการคาดการณ์ 3 วัน", when they do not fit on one line. Before, on screens 1440 px and wider, the word "วัน" dropped to the next line alone. The text is unchanged, and it stays on one line where it fits.
- The downloadable dashboard image changes with the page, because it uses the same card.

### 2026-12-15 · [#57](https://github.com/rawinan-soma/heat-health-dashboard/pull/57) · ไม่มี ticket: มาจากการรีวิวของเจ้าของใน #54 / no ticket: from the owner's review of #54

**ภาษาไทย**

Changed

- การ์ดพยากรณ์วันมะรืนแสดงแค่วันที่ เช่น "15 ธ.ค." แทน "มะรืนนี้ 15 ธ.ค." ตามที่เจ้าของขอในการรีวิว #54
- ถ้าตั้ง `FORECAST_DAYS=3` การ์ดวันที่สามก็แสดงแค่วันที่ เช่น "16 ธ.ค." แทน "อีก 3 วัน 16 ธ.ค." การ์ดทุกใบหลังพรุ่งนี้จึงอ่านแบบเดียวกัน **ตั้งแต่ [#78](https://github.com/rawinan-soma/heat-health-dashboard/pull/78) ห้ามตั้งค่านี้เกิน `2` เพราะเว็บจะไม่เริ่มทำงาน**
- การ์ด "วันนี้" และ "พรุ่งนี้ 14 ธ.ค." เหมือนเดิม
- ภาพ dashboard ที่ดาวน์โหลดได้เปลี่ยนตามหน้าเว็บ เพราะใช้การ์ดชุดเดียวกัน

**English**

Changed

- The forecast card for the day after tomorrow now shows the date alone, such as "15 ธ.ค.", instead of "มะรืนนี้ 15 ธ.ค." (the day after tomorrow). The owner asked for this in the review of #54.
- With `FORECAST_DAYS=3`, the third card also shows the date alone, such as "16 ธ.ค.", instead of "อีก 3 วัน 16 ธ.ค." (in 3 days). Every card after tomorrow now reads the same way. **Since [#78](https://github.com/rawinan-soma/heat-health-dashboard/pull/78), do not set this above `2`: the site does not start.**
- The "วันนี้" (today) and "พรุ่งนี้ 14 ธ.ค." (tomorrow) cards are unchanged.
- The downloadable dashboard image changes with the page, because it uses the same cards.

### 2026-12-15 · [#56](https://github.com/rawinan-soma/heat-health-dashboard/pull/56) · ปิด / closes #51 (ส่วนหนึ่งของ / part of #48)

**ภาษาไทย**

Changed

- เมื่อภาพยังไม่ตรงกับข้อมูลรอบล่าสุด หรือข้อมูลพยากรณ์ในภาพหมดอายุแล้ว มุมขวาบนจะแสดงปุ่ม "ภาพยังไม่พร้อม" ที่กดไม่ได้ ในตำแหน่งเดิม แทนการซ่อนปุ่มแบบใน #53 ผู้ใช้จึงรู้ว่าภาพจะมา ไม่ใช่ว่าปุ่มหายไป
- บนจอแคบ (กว้างไม่เกิน 760 px) ปุ่มนี้เหลือแค่ไอคอน และโปรแกรมอ่านหน้าจออ่านว่า "ภาพยังไม่พร้อม" ลิงก์ดาวน์โหลดยังตอบว่าไม่พบ (404) เหมือนเดิม
- ถ้าไฟล์ข้อมูลกำกับภาพเสียหรืออ่านไม่ได้ ตอนนี้หน้าเว็บแสดงปุ่ม "ภาพยังไม่พร้อม" แทนการซ่อนปุ่ม หน้าเว็บยังไม่พัง
- server ที่ไม่ได้ตั้ง `DASHBOARD_IMAGE_DIR` ไม่สร้างภาพ และไม่แสดงปุ่มใดเลย เหมือนเดิม
- ผู้ดูแลระบบ: งานสร้างภาพเริ่มทุกรอบด้วยการลบภาพที่ข้อมูลพยากรณ์หมดอายุแล้ว แม้รอบนั้นจะล้มเหลวภายหลัง จึงไม่มีภาพที่มีค่าพยากรณ์เก่ากว่ากำหนดค้างให้ดาวน์โหลด
- ผู้ดูแลระบบ: ถ้าหน้าเว็บไม่มีข้อมูลพยากรณ์ให้แสดง งานจะไม่สร้างภาพ ลบภาพเก่าทิ้ง และจบแบบสำเร็จ (exit 0)
- ผู้ดูแลระบบ: ถ้าการสร้างภาพล้มเหลว งานจบด้วย exit 1 และเก็บภาพเดิมไว้ถ้ายังไม่หมดอายุ (ปุ่มจะขึ้น "ภาพยังไม่พร้อม" เพราะภาพไม่ตรงกับรอบล่าสุด)
- ผู้ดูแลระบบ: งานลบไฟล์ `.tmp` ที่ค้างจากการสร้างภาพที่หยุดกลางทางทุกครั้งที่ล้างโฟลเดอร์ งานลบเฉพาะไฟล์ที่ตัวเองเขียนในโฟลเดอร์ภาพ

**English**

Changed

- When the image does not match the latest data fetch, or its forecast data has expired, the top right now shows a disabled "ภาพยังไม่พร้อม" (image not ready) button in the same place. Before, #53 hid the button. People can now see the image is coming, not that the button is gone.
- On a narrow screen (760 px wide or less) this button shows only its icon, and screen readers read "ภาพยังไม่พร้อม". The download link still answers "not found" (404).
- If the image's details file is broken or unreadable, the page now shows the "ภาพยังไม่พร้อม" button instead of hiding the button. The page still works.
- A server without `DASHBOARD_IMAGE_DIR` makes no image and shows no button at all, as before.
- For operators: each run of the image job starts by removing an image whose forecast data has expired, even if the run then fails. So no image with out-of-date forecast values stays downloadable.
- For operators: when the page has no forecast data to show, the job makes no image, removes the old one, and ends successfully (exit 0).
- For operators: when making the image fails, the job ends with exit 1 and keeps the old image if it has not expired. The button then shows "ภาพยังไม่พร้อม", because that image does not match the latest fetch.
- For operators: every cleanup also removes `.tmp` files left by an image run that stopped halfway. The job removes only files it writes in the image folder.

### 2026-12-15 · [#55](https://github.com/rawinan-soma/heat-health-dashboard/pull/55) · ปิด / closes #52 (ส่วนหนึ่งของ / part of #48)

**ภาษาไทย**

Added

- บน server จริง ภาพ dashboard สร้างเองหลังการดึงข้อมูลทุกรอบ ไม่ว่ารอบนั้นสำเร็จหรือล้มเหลว ไม่ต้องสั่งด้วยมือ เมื่อ deploy แล้ว ปุ่ม "บันทึกเป็นภาพ" จึงขึ้นบน production ได้
- งานสร้างภาพมี container image ของตัวเอง ซึ่งมี Chromium อยู่ข้างใน image ของเว็บจึงยังไม่มี Chromium และขนาดแทบไม่เปลี่ยน
- งานสร้างภาพทำทีละรอบเสมอ ไม่ทับกัน และถ้าเกิน 5 นาทีระบบจะหยุดงานนั้น
- ถ้าสร้างภาพไม่สำเร็จ เว็บยังทำงานปกติ ปุ่มแค่บอกว่าภาพยังไม่พร้อม

Changed

- tag ของ image ตั้งที่เดียว คือ `IMAGE_TAG` ใน `.env` ทั้ง image ของเว็บและของงานสร้างภาพใช้ tag นี้ ไม่ต้องแก้ `compose.yaml` อีกแล้ว

สิ่งที่ผู้ดูแลระบบต้องทำตอน deploy ครั้งถัดไป (ขั้นตอนเต็มอยู่ใน runbook):

- ตั้ง `IMAGE_TAG` และ `SITE_URL` ใน `.env` ถ้า `SITE_URL` ว่าง จะไม่มีภาพ
- คัดลอก unit ของ systemd ชุดใหม่ แล้วรัน `systemctl daemon-reload` ไม่ต้อง enable unit ของงานสร้างภาพ เพราะ unit ของการดึงข้อมูลเป็นตัวสั่งให้ทำงาน
- หลัง CI publish ครั้งแรก เจ้าของ repo ต้องเปิด package ใหม่ `heat-health-dashboard/dashboard-image` บน GitHub ให้เป็น Public ไม่อย่างนั้น `docker compose pull` จะล้มเหลว
- ถ้าสั่งดึงข้อมูลด้วยมือ ให้สั่งสร้างภาพต่อด้วย `systemctl start heat-health-dashboard-image.service`

**English**

Added

- On the live server, the dashboard image is now made on its own after every data fetch, whether the fetch succeeded or failed. Nobody runs it by hand. Once deployed, the "บันทึกเป็นภาพ" (save as image) button can appear in production.
- The image job has its own container image, which holds Chromium. The web image stays without Chromium, and its size barely changes.
- Only one image job runs at a time, so runs never overlap. The system stops a job that takes longer than 5 minutes.
- If the image job fails, the site keeps working. The button only shows that the image is not ready.

Changed

- The image tag is set in one place: `IMAGE_TAG` in `.env`. The web image and the image job's image both use it. You no longer edit `compose.yaml`.

What the operator must do on the next deploy (the runbook has the full steps):

- Set `IMAGE_TAG` and `SITE_URL` in `.env`. While `SITE_URL` is empty, no image is made.
- Copy the new systemd units and run `systemctl daemon-reload`. Do not enable the image job's unit: the fetch unit starts it.
- After CI publishes for the first time, the repository owner must make the new `heat-health-dashboard/dashboard-image` package Public on GitHub. Until then `docker compose pull` fails.
- After a fetch you start by hand, make the image with `systemctl start heat-health-dashboard-image.service`.

### 2026-12-15 · [#53](https://github.com/rawinan-soma/heat-health-dashboard/pull/53) · ปิด / closes #50 (ส่วนหนึ่งของ / part of #48)

**ภาษาไทย**

Added

- เจ้าหน้าที่บันทึกหน้า dashboard เป็นภาพ JPG ได้ จากปุ่ม "บันทึกเป็นภาพ (ข้อมูล HH:MM น.)" ที่มุมขวาบน ภาพหน้าตาเหมือนกันไม่ว่าใครกดหรือใช้อุปกรณ์อะไร จึงนำไปโพสต์ต่อได้
- ภาพสร้างไว้ล่วงหน้าโดยงานแยกต่างหากหลังการดึงข้อมูลแต่ละรอบ ไม่ได้สร้างตอนกดปุ่ม ภาพใช้ layout จอใหญ่กว้าง 1280 px เสมอ และมีบรรทัด "ข้อมูล ณ …" กับที่อยู่ของเว็บ
- ไฟล์ที่ได้ชื่อตามเวลาไทยของรอบข้อมูล เช่น `heat-health-2026-12-13-0600.jpg`
- บนจอแคบ ปุ่มเหลือแค่ไอคอน แต่โปรแกรมอ่านหน้าจอยังอ่านชื่อเต็ม
- ปุ่มแสดงเฉพาะเมื่อภาพตรงกับข้อมูลรอบล่าสุด และข้อมูลพยากรณ์ในภาพยังไม่หมดอายุ ถ้าไม่ตรง ปุ่มจะซ่อน และลิงก์ดาวน์โหลดตอบว่าไม่พบ (404) จึงไม่มีใครได้ภาพเก่า
- ในภาพไม่มีข้อความ "แตะชื่อจังหวัดเพื่อดูบนแผนที่…" เพราะภาพแตะไม่ได้ หน้าเว็บยังมีข้อความนี้เหมือนเดิม
- ผู้ดูแลระบบ: ตั้ง `DASHBOARD_IMAGE_DIR` เพื่อให้เว็บอ่านภาพ และ `SITE_URL` เพื่อพิมพ์ที่อยู่เว็บในภาพ ถ้าไฟล์ภาพหรือข้อมูลกำกับเสียหรืออ่านไม่ได้ ปุ่มจะซ่อน หน้าเว็บไม่พัง

Changed

- layout ของหน้าเว็บอิงความกว้างของพื้นที่หน้าแทนความกว้างจอ บนคอมพิวเตอร์ที่มีแถบเลื่อน layout จึงเปลี่ยนที่หน้าต่างกว้างกว่าเดิมราว 15 px

ยังไม่มี: บน server จริงยังไม่มีอะไรสั่งให้งานสร้างภาพทำงาน จนกว่า #52 จะเพิ่ม service และ systemd ระหว่างนี้ปุ่มจะไม่ขึ้นบน production

**English**

Added

- Staff can save the dashboard as a JPG image with the "บันทึกเป็นภาพ (ข้อมูล HH:MM น.)" (save as image) button at the top right. The image looks the same whoever presses the button and on any device, so it is safe to post.
- A separate job makes the image ahead of time after each data fetch, not when someone presses the button. The image always uses the 1280 px wide-screen layout and adds a "ข้อมูล ณ …" (data as of) line and the site's address.
- The file is named by the Thai time of its data slot, for example `heat-health-2026-12-13-0600.jpg`.
- On a narrow screen the button shows only its icon, and screen readers still read its full name.
- The button shows only while the image matches the latest data fetch and its forecast data has not expired. Otherwise the button is hidden and the download link answers "not found" (404), so nobody gets an outdated image.
- The image leaves out the "แตะชื่อจังหวัดเพื่อดูบนแผนที่…" (tap a province to see it on the map) hint, because nothing in an image can be tapped. The web page keeps the hint.
- For operators: set `DASHBOARD_IMAGE_DIR` so the site can read the image, and `SITE_URL` to print the site's address in the image. If the image or its details file is broken or unreadable, the button is hidden and the page still works.

Changed

- The page layout now follows the width of the page area instead of the screen. On a computer with a visible scrollbar, the layout now changes at a window about 15 px wider than before.

Not yet: nothing starts the image job on the live server until #52 adds its service and systemd setup. Until then the button does not appear in production.

### 2026-12-14 · [#49](https://github.com/rawinan-soma/heat-health-dashboard/pull/49) · ปิด / closes #45 (ส่วนหนึ่งของ / part of #47)

**ภาษาไทย**

Added

- กราฟแนวโน้มระดับประเทศแสดง 8 วันต่อกัน: ค่าย้อนหลัง 5 วัน ตามด้วยค่าคาดการณ์ของวันนี้ พรุ่งนี้ และมะรืนนี้ ผู้ใช้จึงเห็นในกราฟเดียวว่าความร้อนกำลังขึ้นหรือลง
- ค่าย้อนหลังเป็นเส้นทึบและจุดทึบเหมือนเดิม ค่าคาดการณ์เป็นเส้นไข่ปลา จุดเป็นวงกลมกลวงขอบสีตามระดับความเสี่ยง และป้ายวันสีเทา
- คอลัมน์ของวันนี้มีแถบเน้นและป้าย "วันนี้" ใต้กราฟมีคำอธิบายเส้น: เส้นทึบคือ "ข้อมูลย้อนหลัง" เส้นไข่ปลาคือ "ค่าคาดการณ์"
- หัวการ์ดเปลี่ยนเป็น "แนวโน้ม 5 วันที่ผ่านมา และการคาดการณ์ 3 วัน" และใต้หัวเขียนว่า "ดัชนีความร้อนเฉลี่ยทั้งประเทศ"
- ค่าคาดการณ์บนกราฟเป็นค่าเดียวกับการ์ดวันนี้และการ์ดการคาดการณ์เสมอ ค่าคาดการณ์ไม่เคยถูกใช้แทนค่าของวันที่ผ่านมา
- เส้นไข่ปลาต่อจากเส้นทึบเฉพาะเมื่อเมื่อวานมีค่า ถ้าเมื่อวานไม่มีค่า เส้นไข่ปลาเริ่มที่วันนี้ เส้นคาดการณ์จึงไม่ลากผ่านวันที่ผ่านมาแล้ว
- เมื่อข้อมูลพยากรณ์หมดอายุหรือไม่มี กราฟยังแสดงครบ 8 วัน แต่ 3 วันคาดการณ์ขึ้น "—" ไม่มีจุดและไม่มีเส้นไข่ปลา
- ตารางสำหรับโปรแกรมอ่านหน้าจอยังเหมือนเดิม จะเพิ่มค่าคาดการณ์ใน #46

**English**

Added

- The national trend chart shows 8 days in a row: the past 5 days, then the forecast for today, tomorrow and the day after. People can see in one chart whether the heat is rising or falling.
- Past days keep the solid line and filled points. Forecast days have a dashed line, hollow points ringed in the colour of their Risk Level, and grey day labels.
- Today's column is shaded and labelled "วันนี้". A legend under the chart names the solid line "ข้อมูลย้อนหลัง" (past data) and the dashed line "ค่าคาดการณ์" (forecast).
- The card heading now reads "แนวโน้ม 5 วันที่ผ่านมา และการคาดการณ์ 3 วัน" (past 5 days and 3-day forecast), with "ดัชนีความร้อนเฉลี่ยทั้งประเทศ" (national average heat index) under it.
- The forecast values on the chart always match today's card and the forecast cards. A forecast value never stands in for a past day.
- The dashed line joins the solid line only when yesterday has a value. Otherwise it starts at today, so the forecast line never crosses a past day.
- When the forecast data has expired or is missing, the chart still shows all 8 days, but the 3 forecast days show "—", with no points and no dashed line.
- The screen-reader table is unchanged. #46 adds the forecast to it.

## heat-health-dashboard เวอร์ชัน 1.0.0 / version 1.0.0 · 2026-12-14 · [#44](https://github.com/rawinan-soma/heat-health-dashboard/pull/44) · ปิด / closes #14

**ภาษาไทย**

- เวอร์ชัน 1.0.0 ของ Heat Health Dashboard ตาม spec #14: หน้าเว็บสาธารณะภาษาไทยหน้าเดียว ไม่ต้องล็อกอิน บอกระดับความเสี่ยงต่อสุขภาพจากความร้อนของวันนี้ทั้ง 77 จังหวัด ตามเกณฑ์ดัชนีความร้อนของกรมอนามัย
- หน้าเว็บมีแผนที่ระบายสีตามระดับ การ์ดค่าระดับประเทศของวันนี้ คาดการณ์อีก 2 วัน แนวโน้มย้อนหลัง 5 วัน รายชื่อจังหวัดระดับอันตรายและอันตรายมาก ตารางคำแนะนำของกรมอนามัย และ "กรณีฉุกเฉิน โทร 1669"
- งานดึงข้อมูลดึงพยากรณ์รายชั่วโมงของ 126 Point จาก WeatherAPI วันละ 2 รอบ (06:00 และ 18:00 น.) แล้วคำนวณ Heat Index เองด้วยสูตร NWS ลองใหม่เมื่อได้ข้อมูลไม่ครบ และลบพยากรณ์ที่อายุเกิน 24 ชั่วโมง
- เมื่อไม่มีข้อมูลที่ใช้ได้ หน้าเว็บบอกตรง ๆ และ `/health` ตอบ 503 ให้ UptimeRobot แจ้งผู้ดูแล
- repo มีทุกอย่างสำหรับติดตั้งบนเครื่องจริงพร้อมคู่มือผู้ดูแล (`docs/runbook.md`) แต่ยังไม่เคยติดตั้งบนเครื่องจริง image ของแอปเผยแพร่จาก `main` เท่านั้น จึงต้อง merge `dev` เข้า `main` ก่อนติดตั้ง
- รายละเอียดของแต่ละ PR อยู่ด้านล่าง บทสรุปผู้บริหารอยู่ที่ `docs/executive-summary.th.md` และสไลด์อยู่ที่ `docs/slides/`

**English**

- Version 1.0.0 of the Heat Health Dashboard, as spec #14 describes: one public Thai web page, with no login, that shows today's heat-health Risk Level of all 77 Provinces by the Department of Health heat index criteria.
- The page has a map coloured by level, national cards for today, a forecast for the next 2 days, a 5-day trend, the lists of Provinces at อันตราย and อันตรายมาก, the Department of Health advice table, and "กรณีฉุกเฉิน โทร 1669".
- The fetch job pulls the hourly forecast of 126 Points from WeatherAPI twice a day (06:00 and 18:00) and works out the Heat Index itself with the NWS formula. It retries when data is missing, and deletes forecasts older than 24 hours.
- When no usable data is left, the page says so plainly, and `/health` answers 503 so UptimeRobot alerts the operator.
- The repository holds everything needed to install on the real server, with the operator runbook (`docs/runbook.md`), but it has not been installed there yet. The app's image is published only from `main`, so `dev` must be merged into `main` before the install.
- Each PR's details are below. The executive summary is in `docs/executive-summary.en.md` and the slides are in `docs/slides/`.

### 2026-12-14 · [#43](https://github.com/rawinan-soma/heat-health-dashboard/pull/43) · ปิด / closes #24 (ส่วนหนึ่งของ / part of #14)

**ภาษาไทย**

Added

- CI มีงานใหม่ชื่อ `gates` ที่ตรวจหน้าเว็บสามเรื่องก่อนเผยแพร่ image ของแอป ถ้าข้อใดไม่ผ่าน CI ล้มและไม่เผยแพร่ image
- ขนาด: หน้าเว็บที่บีบอัดแบบ gzip ต้องมี JavaScript ไม่เกิน 150 KB และรวมทั้งหน้าไม่เกิน 400 KB (นับ HTML ที่มีแผนที่ ฟอนต์ที่ใช้จริง และ CSS ด้วย)
- ความเร็ว: เซิร์ฟเวอร์ต้องสร้างหน้า `/` เสร็จภายใน 500 ms เมื่อมีข้อมูลครบทั้ง 126 Point ใช้ค่ากลางของหลายครั้ง เครื่อง CI ที่ช้าชั่วขณะจึงไม่ทำให้ล้มเอง
- การเข้าถึง: axe-core ต้องไม่พบจุดที่ผิด WCAG 2.2 AA ทั้งบนจอใหญ่และจอกว้าง 360 px ในห้าสถานะ: มีข้อมูลทุกระดับความเสี่ยง, มีข้อมูลครบ 126 Point, ปักหมุดจังหวัดจากรายการด้วยคีย์บอร์ด และแถบเตือนดึงข้อมูลไม่สำเร็จทั้งตอนฐานข้อมูลว่างและตอนข้อมูลหมดอายุ
- การตรวจใช้ข้อมูลทดสอบและ WeatherAPI จำลอง ไม่เรียก WeatherAPI จริง รันเองได้ด้วย `pnpm test:gates`
- หน้าเว็บผ่านทุกข้อตั้งแต่ก่อนเริ่ม (JavaScript ประมาณ 101 KB, ทั้งหน้าประมาณ 235 KB) จึงไม่มีการแก้หน้าเว็บและไม่ได้ขยับเกณฑ์ ผู้ใช้หน้าเว็บไม่เห็นอะไรเปลี่ยน
- การตรวจ Lighthouse และการทดสอบด้วยโปรแกรมอ่านหน้าจอใน checklist ก่อน release ยังต้องทำเอง

**English**

Added

- CI has a new `gates` job that checks the page on three points before the app's image is published. If any check fails, CI fails and no image is published.
- Size: gzipped, the page may load at most 150 KB of JavaScript and 400 KB in all (this counts the HTML with its map, the fonts it uses and the CSS).
- Speed: the server must build `/` within 500 ms with data for all 126 Points. The check uses the median of several requests, so one slow moment on a CI machine does not fail it.
- Accessibility: axe-core must find no WCAG 2.2 AA violation, on a large screen and at 360 px wide, in five states: data at every risk level, all 126 Points, a Province pinned from the list with the keyboard, and the fetch-failed banner on an empty database and on expired data.
- The checks use test data and a fake WeatherAPI, never the real WeatherAPI. Run them yourself with `pnpm test:gates`.
- The page already passed every check (about 101 KB of JavaScript, about 235 KB in all), so no page code changed and no limit moved. People using the page see no change.
- The Lighthouse check and the screen-reader test in the release checklist are still done by hand.

### 2026-12-14 · [#42](https://github.com/rawinan-soma/heat-health-dashboard/pull/42) · ปิด / closes #23 (ส่วนหนึ่งของ / part of #14)

**ภาษาไทย**

Added

- ตอนนี้ repo มีทุกอย่างที่ต้องใช้รันแดชบอร์ดบนเซิร์ฟเวอร์จริงแล้ว: Docker Compose รันหน้าเว็บ งานดึงข้อมูล งาน backup และ Cloudflare Tunnel ของแดชบอร์ดนี้เอง
- ยังติดตั้งจริงไม่ได้จนกว่า `dev` จะ merge เข้า `main` เพราะ image ของแอปเผยแพร่จาก `main` เท่านั้น
- ผู้ดูแลระบบทำตามคู่มือ "Operator runbook" (`docs/runbook.md`) ทีละขั้น: ติดตั้งครั้งแรก, Cloudflare Tunnel, UptimeRobot เช็ก `/health`, งานดึงข้อมูล, deploy และ upgrade, backup และกู้คืน, checklist ก่อน release และการตรวจรายสัปดาห์
- systemd timer สั่งดึงข้อมูลตอน 06:00 และ 18:00 และ backup ฐานข้อมูลทุกวันตอน 02:00 (เวลา Asia/Bangkok) ถ้างานดึงข้อมูลรันเกิน 90 นาที timer จะหยุดงานนั้นและลบ container ที่ค้างทิ้ง
- backup แต่ละไฟล์ผ่านการตรวจความสมบูรณ์ก่อนเก็บ และเก็บไว้ 7 ไฟล์ล่าสุด
- สคริปต์กู้คืนจะไม่ทำงานถ้าหน้าเว็บหรืองานดึงข้อมูลยังรันอยู่ หรือถ้ามีฐานข้อมูลอยู่แล้ว คู่มือบอกให้หยุด timer ทั้งสองก่อนกู้คืน
- สั่งดึงข้อมูลเองได้ข้างงานของ timer คู่มือหัวข้อ 3 แสดงว่าการรันที่ถูกปฏิเสธมีหน้าตาอย่างไร (จบแบบปกติ ไม่เรียก WeatherAPI)
- `pnpm smoke:fetch` ยิง WeatherAPI จริงหนึ่งครั้งเพื่อตรวจ key ผู้ดูแลระบบสั่งรันเองตาม checklist ก่อน release
- WeatherAPI key และ token ของ tunnel อยู่ในไฟล์ `.env` บนเซิร์ฟเวอร์เท่านั้น ไม่อยู่ใน repo `.env.example` มีแต่ชื่อค่า ไม่มีค่าจริง
- ยังไม่เคยรันบน Proxmox, Cloudflare หรือ UptimeRobot จริง การติดตั้งครั้งแรกคือการรันจริงครั้งแรก ให้ทำทุกการตรวจที่คู่มือระบุ

**English**

Added

- The repository now holds everything needed to run the dashboard on the real server: Docker Compose runs the web app, the fetch job, the backup job and this dashboard's own Cloudflare Tunnel.
- Nothing can be deployed until `dev` is merged into `main`, because the app's image is published only from `main`.
- Operators follow the "Operator runbook" (`docs/runbook.md`) step by step: first install, Cloudflare Tunnel, UptimeRobot checking `/health`, the fetch job, deploy and upgrade, backup and restore, the release checklist and the weekly check.
- systemd timers run the fetch at 06:00 and 18:00 and back up the database every day at 02:00 (Asia/Bangkok time). If a fetch runs longer than 90 minutes, the timer stops it and removes the container left behind.
- Each backup passes an integrity check before it is kept, and the newest 7 are kept.
- The restore script refuses while the web app or a fetch is running, or when a database already exists. The runbook says to stop both timers before a restore.
- You can run a fetch by hand next to the timer. Runbook section 3 shows what a refused run looks like (it ends normally and does not call WeatherAPI).
- `pnpm smoke:fetch` makes one real WeatherAPI call to check the key. Operators run it by hand as part of the release checklist.
- The WeatherAPI key and the tunnel token live only in the `.env` file on the server, never in the repository. `.env.example` lists the names with no values.
- None of this has run on the real Proxmox, Cloudflare or UptimeRobot yet. The first install is the first real run, so do every check the runbook lists.

### 2026-12-14 · [#41](https://github.com/rawinan-soma/heat-health-dashboard/pull/41) · ปิด / closes #36 (ส่วนหนึ่งของ / part of #14)

**ภาษาไทย**

Fixed

- หน้าเว็บเก็บผลที่คำนวณแล้วไว้ใช้ซ้ำ (cache) และคำนวณใหม่เมื่องานดึงข้อมูลจบรอบใหม่ ตอนนี้หน้าเว็บนับรอบที่จบแล้วในการอ่านครั้งเดียวกับข้อมูลที่แสดง ผลที่เก็บไว้จึงตรงกับรอบที่ใช้เป็นป้ายของมันเสมอ แม้งานดึงข้อมูลจะบันทึกเสร็จระหว่างที่หน้าเว็บกำลังอ่าน
- `/health` ไม่ตอบ 503 เพียงเพราะงานดึงข้อมูลบันทึกเสร็จระหว่างที่กำลังอ่าน มีการทดสอบใหม่ที่ยืนยันเรื่องนี้
- ไม่เปลี่ยนฐานข้อมูลและไม่มี migration ผู้ดูแลระบบไม่ต้องทำอะไรเพิ่ม

**English**

Fixed

- The page keeps the result it worked out (a cache) and works it out again when the fetch job finishes a new run. The page now counts the finished runs in the same read as the data it shows. So the stored result always matches the run it is stored under, even when the fetch job commits while the page reads.
- `/health` does not answer 503 only because the fetch job committed while it was reading. New tests prove this.
- No database change and no migration. Operators have nothing to do.

### 2026-12-14 · [#40](https://github.com/rawinan-soma/heat-health-dashboard/pull/40) · ปิด / closes #35 (ส่วนหนึ่งของ / part of #14)

**ภาษาไทย**

Fixed

- ชุดพยากรณ์ที่หมดอายุแล้ว (ครบ 24 ชั่วโมงหลังดึงจาก WeatherAPI) ไม่แสดงบนหน้าเว็บอีกต่อไป แม้เพียง 1 มิลลิวินาทีหลังหมดอายุ ก่อนหน้านี้ยังแสดงต่อได้นานสูงสุดเกือบ 1 วินาที ซึ่งเกินเวลาที่เงื่อนไขของ WeatherAPI อนุญาต
- ณ เวลาหมดอายุพอดี ชุดพยากรณ์ยังแสดงอยู่ตามกติกาเดิม
- `/health` ใช้กติกาเดียวกัน เมื่อไม่มีชุดพยากรณ์ที่ยังไม่หมดอายุเหลืออยู่ จะรายงาน `no-forecast` ตั้งแต่ 1 มิลลิวินาทีหลังหมดอายุ
- งานดึงข้อมูลตัดสินว่าชุดไหนหมดอายุตามกติกาเดียวกับหน้าเว็บ การดึงข้อมูลที่จบหลังเวลาหมดอายุแม้ 1 มิลลิวินาที จึงลบชุดนั้นทิ้ง ไม่ปล่อยค้างไว้อีก
- ไม่เปลี่ยนฐานข้อมูลและไม่มี migration ผู้ดูแลระบบไม่ต้องทำอะไรเพิ่ม

**English**

Fixed

- An expired forecast set (24 hours after it was fetched from WeatherAPI) no longer shows on the page, even 1 ms after it expires. Before, it could still show for up to almost 1 second, longer than WeatherAPI's terms allow.
- At the exact moment it expires, the set still shows, as before.
- `/health` follows the same rule. When no unexpired set is left, it reports `no-forecast` from 1 ms after expiry.
- The fetch job decides which sets have expired by the same rule as the page. An attempt that finishes even 1 ms after a set expires now deletes it instead of keeping it.
- No database change and no migration. Operators have nothing to do.

### 2026-12-14 · [#39](https://github.com/rawinan-soma/heat-health-dashboard/pull/39) · ปิด / closes #34 (ส่วนหนึ่งของ / part of #14)

**ภาษาไทย**

Fixed

- เมื่องานดึงข้อมูลสองงานทำงานในรอบเดียวกัน (งานตามเวลาของ timer กับงานที่สั่งรันเอง) รอบนั้นไม่ลองเกิน 4 ครั้งอีกต่อไป และไม่ขอข้อมูลจุดเดียวกันจาก WeatherAPI ซ้ำ จึงไม่เปลืองโควตารายเดือน
- รอบหนึ่งลองได้ทีละครั้ง ถ้ามีครั้งที่ยังไม่จบและเริ่มมาไม่ถึง 15 นาที งานอีกงานจะไม่เริ่ม ครั้งที่ค้างเกิน 15 นาที (เช่น container ถูกปิดกลางคัน) ถือว่าล้ม งานใหม่จึงลองต่อได้ แต่ครั้งที่ล้มยังนับรวมใน 4 ครั้ง
- ยังลองได้เฉพาะภายในหนึ่งชั่วโมงหลังเวลาของรอบเหมือนเดิม
- งานที่ถูกปฏิเสธเพราะรอบเต็ม อยู่นอกชั่วโมง หรือมีครั้งอื่นกำลังทำอยู่ จะเขียน log หนึ่งบรรทัดบอกเหตุผล แล้วจบโดยไม่เรียก WeatherAPI และไม่นับเป็นข้อผิดพลาด (exit 0) งานจบด้วย exit 1 เฉพาะเมื่องานนั้นไม่ถูกปฏิเสธ และครั้งสุดท้ายที่งานนั้นทำเองล้มเหลว

Changed

- คำขอแต่ละครั้งไป WeatherAPI หมดเวลาหลัง 30 วินาที และนับเป็นคำขอที่ล้มเหลว log ของคำขอที่หมดเวลาไม่มี URL
- การลองแต่ละครั้งหยุดขอข้อมูลเพิ่มหลังเริ่มไป 10 นาที แล้วปล่อยส่วนที่เหลือให้ครั้งถัดไป การลองหนึ่งครั้งจึงจบภายในราว 11.5 นาที ก่อนครบ 15 นาที
- ไม่เปลี่ยนฐานข้อมูลและไม่มี migration ผู้ดูแลระบบไม่ต้องทำอะไรเพิ่ม

**English**

Fixed

- When two fetch jobs run on the same slot (the timer's job and a manual run), the slot no longer gets more than 4 attempts and no longer asks WeatherAPI twice for the same Point. This keeps the monthly quota safe.
- A slot runs one attempt at a time. While an unfinished attempt is less than 15 minutes old, another job does not start one. An unfinished attempt older than 15 minutes (for example, its container was killed) counts as crashed, so a new attempt may start. The crashed attempt still counts toward the 4.
- Attempts still start only within the hour after the slot.
- A job turned away because the slot is full, outside its hour, or busy logs one line that says why, then ends without calling WeatherAPI. This is not an error (exit 0). A job exits 1 only when it was not turned away and its own last attempt failed.

Changed

- Each WeatherAPI request times out after 30 seconds and counts as a failed request. Its log line has no URL.
- An attempt asks for nothing more 10 minutes after it started and leaves the rest to the next attempt. So an attempt ends within about 11.5 minutes, inside the 15.
- No database change and no migration. Operators have nothing to do.

### 2026-12-14 · [#38](https://github.com/rawinan-soma/heat-health-dashboard/pull/38) · ปิด / closes #22 (ส่วนหนึ่งของ / part of #14)

**ภาษาไทย**

Added

- หน้าเว็บมีหน้าตาตาม mockup ของเจ้าของโปรเจกต์: ฟอนต์ Kanit สีหลักน้ำเงินกรมท่า และไอคอน lucide มีโหมดสว่างอย่างเดียว
- ฟอนต์ Kanit โหลดจากเว็บไซต์เอง ไม่เรียกบริการฟอนต์ภายนอก และมีไฟล์สัญญาอนุญาต (SIL OFL) ให้เปิดดูที่ `/licenses/kanit-OFL.txt`
- สีแดง ส้ม เหลือง เขียว ใช้บอกระดับความเสี่ยงเท่านั้น ส่วนอื่นของหน้าไม่ใช้สีเหล่านี้ ป้ายระดับทุกป้ายอ่านง่ายตามเกณฑ์ WCAG AA ป้ายอันตรายจึงใช้ตัวหนังสือสีเข้มแทนสีขาวใน mockup
- ตารางคำแนะนำของกรมอนามัยตามแต่ละระดับ ข้อความตรงกับ mockup ทุกคำ บนมือถือแสดงเป็นการ์ดทีละระดับ พร้อมหน้าคนสีตามระดับ
- ท้ายหน้ามีผู้จัดทำ แหล่งข้อมูล และข้อความเตือนตาม #14 ไม่มีลิงก์ "กรณีฉุกเฉิน โทร 1669" เป็นข้อความสีแดงของตัวเอง ไม่ใช่ปุ่ม และไม่ใช่สีของระดับใด

Changed

- จอกว้างแสดงเป็น grid 4 คอลัมน์ จอกว้าง 761–1023 px แสดง 2 คอลัมน์ และมือถือ (ไม่เกิน 760 px) แสดงคอลัมน์เดียวตามลำดับใน #14 โดยไม่มี scroll แนวนอน
- บนมือถือ คำอธิบายสีอยู่ใต้แผนที่ จอกว้างกว่า 760 px ย้ายไปอยู่ข้างแผนที่
- ทุกส่วนข้อมูล (แผนที่ แถบแจ้งเตือน การ์ดระดับประเทศและการ์ดคาดการณ์ กราฟแนวโน้ม และรายชื่อจังหวัดอันตราย) อยู่ใน grid นี้
- หน้าเว็บมีขนาดราว 235 KB เมื่อบีบอัด (JavaScript ราว 100 KB วัดบนเครื่องของผู้พัฒนา)
- deploy ครั้งนี้ไม่เปลี่ยนเซิร์ฟเวอร์ งานดึงข้อมูล หรือฐานข้อมูล

Fixed

- tooltip ที่ปักหมุดไว้ของจังหวัดที่อยู่ใกล้ขอบแผนที่ ไม่ล้นออกนอกแผนที่อีกต่อไป

**English**

Added

- The page now has the look of the owner's mockup: the Kanit font, a navy main colour and lucide icons. It is light only.
- The Kanit font is served by the site itself, with no call to an outside font service. Its licence (SIL OFL) is served at `/licenses/kanit-OFL.txt`.
- Red, orange, yellow and green mark Risk Levels only. Nothing else on the page uses them. Every level badge is easy to read by WCAG AA, so the อันตราย badge uses dark text instead of the mockup's white.
- The Department of Health advice table, one row per level, word for word from the mockup. On a phone it becomes one card per level, with a face in the level's colour.
- The footer gives the publisher, the data sources and the notice from #14, with no links. "กรณีฉุกเฉิน โทร 1669" is plain text in its own red, not a button, and not a level colour.

Changed

- A wide screen uses a 4-column grid. Screens from 761 to 1023 px wide use 2 columns. Phones (760 px or less) use one column in the order #14 gives, with no sideways scroll.
- On a phone, the legend sits under the map. Above 760 px it moves beside the map.
- Every data part (the map, the warning bar, the national and forecast cards, the trend chart and the dangerous-Province lists) sits in this grid.
- The page weighs about 235 KB compressed (JavaScript about 100 KB, measured on the developer's machine).
- This deploy does not change the server, the fetch job or the database.

Fixed

- A pinned tooltip for a Province near the map's edge no longer spills outside the map.

### 2026-12-14 · [#37](https://github.com/rawinan-soma/heat-health-dashboard/pull/37) · ปิด / closes #21 (ส่วนหนึ่งของ / part of #14)

**ภาษาไทย**

Added

- ใต้แผนที่มีรายชื่อจังหวัดระดับอันตรายมากและอันตรายของวันนี้ แยกตามระดับ เรียงจากจังหวัดที่ดัชนีความร้อนสูงสุดก่อน พร้อมค่าดัชนีความร้อนของแต่ละจังหวัด
- ระดับที่ไม่มีจังหวัดจะบอกว่าไม่มีจังหวัดในระดับนั้น ถ้าวันนี้ไม่มีข้อมูลเลยจะแสดงว่าไม่มีข้อมูล
- แตะหรือคลิกชื่อจังหวัดในรายชื่อ จังหวัดนั้นจะไฮไลต์และปักหมุด tooltip บนแผนที่ กดชื่อเดิมอีกครั้งเพื่อเลิกปักหมุด
- บนแผนที่ คลิกด้วยเมาส์จะปักหมุดทันที ส่วนการแตะบนจอสัมผัส แตะครั้งแรกแสดง tooltip แตะครั้งที่สองปักหมุด กดอีกครั้งเพื่อเลิกปักหมุด และกด Escape เพื่อปิด
- ผู้ใช้คีย์บอร์ดปักหมุดจังหวัดได้ผ่านรายชื่อ
- ตารางที่ซ่อนไว้สำหรับโปรแกรมอ่านหน้าจอ บอกระดับความเสี่ยง ดัชนีความร้อน และอุณหภูมิสูงสุดของทุกจังหวัด จึงอ่านได้ครบโดยไม่ต้องใช้แผนที่
- รายชื่ออ่านจากข้อมูลชุดเดียวกับส่วนอื่นของหน้าในครั้งเดียว จึงตรงกับแผนที่และการ์ดเสมอ
- deploy ครั้งนี้ไม่เปลี่ยนฐานข้อมูล

ยังไม่รองรับ: ผู้ใช้คีย์บอร์ดยังเปิด tooltip ของจังหวัดที่ไม่อยู่ในรายชื่อไม่ได้ เจ้าของโปรเจกต์จะเลือกแนวทางภายหลัง

**English**

Added

- Under the map, the page lists today's Provinces at อันตรายมาก and อันตราย, one list per level, hottest first, with each Province's Heat Index.
- A level with no Province says so. When there is no data today, the lists say there is no data.
- Tap or click a name in the list to highlight that Province and pin its tooltip on the map. Press the same name again to unpin it.
- On the map, a mouse click pins at once. On a touch screen, the first tap shows the tooltip and the second tap pins it. The next press unpins it, and Escape closes it.
- Keyboard users pin a Province through the list.
- A hidden table gives screen readers every Province's Risk Level, Heat Index and highest temperature, so they get all of it without the map.
- The lists come from the same single read as the rest of the page, so they always match the map and the cards.
- This deploy does not change the database.

Not yet supported: keyboard users cannot open the tooltip of a Province that is not in the lists. The owner will choose the design later.

### 2026-12-14 · [#33](https://github.com/rawinan-soma/heat-health-dashboard/pull/33) · ปิด / closes #20 (ส่วนหนึ่งของ / part of #14)

**ภาษาไทย**

Added

- หน้าแรกมีกราฟแนวโน้ม National Heat Index ของ 5 วันก่อนวันนี้ เรียงจากวันเก่าไปวันใหม่
- กราฟใช้เฉพาะข้อมูลที่วัดได้จริง (history) ไม่ใช้ค่าคาดการณ์ ค่าของแต่ละวันคิดแบบเดียวกับการ์ด National Heat Index
- วันที่ไม่มีข้อมูล หรือมีจังหวัดที่ไม่มีข้อมูลเกิน 10 จังหวัด จะไม่มีจุดบนกราฟ และเส้นจะขาดตรงวันนั้น เกณฑ์ 10 จังหวัดเป็นเกณฑ์เดียวกับ `/health`
- กราฟมีตารางค่าเดียวกันซ่อนไว้สำหรับโปรแกรมอ่านหน้าจอ
- กราฟยังแสดงอยู่แม้ไม่มีชุดข้อมูลคาดการณ์เหลืออยู่
- งานดึงข้อมูลขอข้อมูลที่วัดได้ของเมื่อวานทุกรอบ เฉพาะจุดที่ยังเก็บไม่ครบ 24 ชั่วโมงของวันนั้น คำตอบที่ไม่ครบ 24 ชั่วโมงจะถูกทิ้งและรอขอใหม่รอบถัดไป ข้อมูลที่เก็บแล้วไม่ถูกบันทึกซ้ำ

Changed

- สำหรับผู้ดูแลระบบ: งานดึงข้อมูลส่งคำขอไปที่ WeatherAPI มากขึ้น (ขอ history เพิ่มต่อจุดที่ยังไม่ครบ) จึงใช้โควตามากขึ้น คำขอเหล่านี้ใช้การเว้นจังหวะและการรอเมื่อเจอ 429 แบบเดียวกับคำขอคาดการณ์
- ถ้าโควตาหมดระหว่างขอ history งานจะหยุดรอบนั้นและบันทึกเหตุไว้ในข้อผิดพลาดของรอบ แต่สถานะของรอบยังบอกผลของชุดข้อมูลคาดการณ์ตามเดิม และ history ที่ขอไม่สำเร็จไม่ทำให้ลองใหม่
- deploy ครั้งนี้ไม่เปลี่ยนฐานข้อมูล

Fixed

- หน้าเว็บอ่านข้อมูลทั้งหมดในครั้งเดียว จึงไม่เกิดกรณีที่เปิดหน้าตรงจังหวะที่งานดึงข้อมูลกำลังบันทึก แล้วเห็นชุดข้อมูลที่ถูกลบไปแล้ว ทุกจังหวัดไม่มีข้อมูล และไม่มีแถบแจ้งเตือน

**English**

Added

- The home page has a trend chart of the National Heat Index for the 5 days before today, oldest first.
- The chart uses only recorded data (history), never forecasts. Each day's value is worked out the same way as the National Heat Index card.
- A day with no data, or with more than 10 Provinces lacking data, has no point on the chart, and the line breaks at that day. The 10-Province limit is the same one `/health` uses.
- A hidden table with the same values serves screen readers.
- The chart still shows when no Forecast Set is left.
- On every run, the fetch job asks for yesterday's recorded data, only for Points that do not yet have all 24 hours of that day. An answer with fewer than 24 hours is dropped and asked for again on the next run. Data already stored is not written twice.

Changed

- For operators: the fetch job now sends more requests to WeatherAPI (one extra history request per incomplete Point), so it uses more quota. These requests share the same pacing and 429 waits as forecast requests.
- If the quota runs out while asking for history, the job stops that slot and records why in the run's error. The run status still describes the Forecast Set, and a failed history request causes no retry.
- This deploy does not change the database.

Fixed

- The page now reads all its data at once. A request that lands while the fetch job is saving can no longer show a deleted set, with every Province missing and no banner.

### 2026-12-14 · [#32](https://github.com/rawinan-soma/heat-health-dashboard/pull/32) · ปิด / closes #19 (ส่วนหนึ่งของ / part of #14)

**ภาษาไทย**

Added

- หน้าแรกแสดงการ์ดภาพรวมทั้งประเทศของวันนี้ 2 ใบ: อุณหภูมิสูงสุด และดัชนีความร้อนสูงสุด พร้อมป้ายระดับความเสี่ยง ทั้งสองใบเป็นค่าเฉลี่ยทั้งประเทศ
- การ์ดดัชนีความร้อนใช้ National Heat Index: เฉลี่ยดัชนีความร้อนของแต่ละจังหวัดจากค่าก่อนปัด แล้วจึงปัดผลเป็นทศนิยม 1 ตำแหน่ง การ์ดอุณหภูมิเฉลี่ยอุณหภูมิสูงสุดของแต่ละจังหวัดแบบเดียวกัน
- จังหวัดที่ไม่มีข้อมูลไม่ถูกนับในค่าเฉลี่ย ไม่ได้นับเป็นศูนย์
- การ์ดคาดการณ์ National Heat Index และระดับความเสี่ยง วันละใบ สำหรับวันหลังจากวันนี้ ตามจำนวนวันใน `FORECAST_DAYS`
- วันที่ชุดข้อมูลล่าสุดไม่มีข้อมูล การ์ดจะแสดง "—" และ "ไม่มีข้อมูล" และไม่ย้อนไปใช้ข้อมูลของชุดก่อน
- ใต้หัวเรื่องแสดงเวลาของข้อมูลที่แสดงอยู่ เช่น "ข้อมูลล่าสุด: 13 ธ.ค. 2569 06:01 น." (เวลาไทย ปี พ.ศ.)
- ป้ายระดับทุกอันเขียนชื่อระดับเป็นตัวหนังสือ จึงอ่านได้โดยไม่ต้องดูสี

Changed

- สำหรับผู้ดูแลระบบ: ตอนนี้ทั้งงานดึงข้อมูลและเว็บอ่าน `FORECAST_DAYS` (ค่าเริ่มต้น 2) ให้ตั้งค่าเดียวกันทั้งสองที่ เปลี่ยนเป็น 3 ได้โดยไม่ต้องแก้โค้ด ถ้าค่าไม่ใช่จำนวนเต็มตั้งแต่ 0 ขึ้นไป เว็บจะเริ่มทำงานไม่ได้ เหมือนที่งานดึงข้อมูลทำอยู่แล้ว
- deploy ครั้งนี้ไม่เปลี่ยนฐานข้อมูล
- ชุดตรวจสำหรับนักพัฒนา (skill `verify` และ `forecast-lifecycle`) ตรวจการ์ดใหม่ด้วย

**English**

Added

- The home page shows two national cards for today: the highest temperature and the highest Heat Index, with a Risk Level badge. Both are national means.
- The Heat Index card uses the National Heat Index: the mean of the Province Heat Indexes before rounding, then rounded to one decimal place. The temperature card takes the mean of each Province's highest temperature the same way.
- A Province with no data is left out of the mean. It is not counted as zero.
- Forecast cards show the National Heat Index and its Risk Level, one card per day after today, for the number of days in `FORECAST_DAYS`.
- When the latest set has no data for a day, its card shows "—" and "ไม่มีข้อมูล" (no data). The page does not fall back to an earlier set.
- The time of the data on show appears under the heading, for example "ข้อมูลล่าสุด: 13 ธ.ค. 2569 06:01 น." (latest data, Thai time, Buddhist-era year).
- Every level badge names its level in text, so it reads without the colour.

Changed

- For operators: the fetch job and the web app now both read `FORECAST_DAYS` (default 2). Set the same value for both. You can change it to 3 without a code change. If the value is not a whole number of 0 or more, the web app fails to start, as the fetch job already does.
- This deploy does not change the database.
- The developer checks (the `verify` and `forecast-lifecycle` skills) now cover the new cards.

### 2026-12-14 · [#31](https://github.com/rawinan-soma/heat-health-dashboard/pull/31) · ส่วนหนึ่งของ / part of #14 (ไม่ได้ปิด ticket / closes no ticket)

**ภาษาไทย**

Added

- ชุดตรวจสำหรับนักพัฒนาและ agent (skill `forecast-lifecycle`) ที่ไล่ตรวจกฎของงานดึงข้อมูล หน้าเว็บ และ `/health` จาก #18 ครบทุกกรณีภายในขอบเขตที่กำหนด ไม่ใช่แค่กรณีที่มีคนเขียนเทสต์ไว้ จึงบอกได้ว่าการแก้โค้ดครั้งต่อไปทำให้กฎข้อไหนเสีย
- ตรวจงานดึงข้อมูลตัวจริงกับทุกแบบคำตอบของ WeatherAPI (สำเร็จ, 500, 429, 403 โควตาหมด) และทุกลำดับเมื่อมีงานดึงข้อมูลหนึ่งหรือสองงานในรอบเดียวกัน: จำนวนครั้งที่ลอง ระยะห่างระหว่างครั้ง การรอเมื่อเจอ 429 การหยุดเมื่อเจอ 403 และการลบ forecast ที่หมดอายุ
- ตรวจสิ่งที่หน้าเว็บและ `/health` แสดงใน 125 สภาพข้อมูล ในทุกจังหวะที่กฎเปลี่ยนผล
- ตรวจหน้าเว็บที่อ่านฐานข้อมูลขณะงานดึงข้อมูลกำลังบันทึก ในทุกจังหวะที่การบันทึกแทรกเข้ามาได้
- ทุกการตรวจใช้ SQLite จริงกับ WeatherAPI ปลอม ไม่เรียก WeatherAPI จริง และรันไปกับ `pnpm test` ตามปกติ จึงรันใน CI ด้วย
- มีสคริปต์ที่ทำให้โค้ดผิดทีละกฎ 18 แบบ เพื่อพิสูจน์ว่าการตรวจจับความผิดของแต่ละกฎได้จริง

Changed

- `pnpm test` ใช้เวลานานขึ้น จากราว 4 วินาทีเป็นราว 17 วินาที บนเครื่องที่ใช้พัฒนา
- ผู้ใช้หน้าเว็บไม่เห็นอะไรเปลี่ยน Docker image ไม่มีอะไรใหม่ และผู้ดูแลระบบไม่ต้องทำอะไรเพิ่ม

**English**

Added

- Checks for developers and agents (the `forecast-lifecycle` skill) that test the #18 rules of the fetch job, the page and `/health` in every case within stated bounds, not only the cases someone wrote a test for. They tell the next change which rule it breaks.
- They run the real fetch job under every WeatherAPI answer (forecast, 500, 429, 403 quota exceeded) and every order of one or two fetch jobs on a slot. They check the number of attempts, the spacing between them, the wait after a 429, the stop after a 403, and the delete of expired forecasts.
- They check what the page and `/health` show in 125 data states, at every instant a rule turns.
- They check the page reading the database while the fetch job writes, at every point where a write can land.
- Every check uses real SQLite and a fake WeatherAPI. None calls the real WeatherAPI. They run with the normal `pnpm test`, so CI runs them too.
- A script breaks the code in 18 ways, one rule at a time, to prove each check catches a broken rule.

Changed

- `pnpm test` takes longer: about 17 seconds instead of about 4 on a development machine.
- Users of the web page see no change. The Docker image has nothing new, and operators have nothing to do.

### 2026-12-14 · [#30](https://github.com/rawinan-soma/heat-health-dashboard/pull/30) · ปิด / closes #18 (ส่วนหนึ่งของ / part of #14)

**ภาษาไทย**

Added

- งานดึงข้อมูลลองใหม่เองเมื่อได้ข้อมูลไม่ครบ: แต่ละรอบเวลาลองได้สูงสุด 4 ครั้ง ห่างกัน 15 นาที ทุกครั้งต้องเริ่มภายใน 1 ชั่วโมงหลังเวลาของรอบ และขอเฉพาะจุดที่ยังขาด
- ส่งคำขอถึง WeatherAPI ไม่เกิน 10 ครั้งต่อวินาที
- เมื่อ WeatherAPI ตอบ 429 งานจะรอตาม `Retry-After` แล้วขอใหม่ ถ้าในครั้งเดียวต้องรอเกิน 5 หน หรือ `Retry-After` นานเกิน 60 วินาที ครั้งนั้นจะหยุด แล้วให้ครั้งถัดไปขอจุดที่เหลือ
- เมื่อ WeatherAPI ตอบ 403 รหัส 2007 (โควตาหมด) งานหยุดทั้งรอบ เพราะโควตารีเซ็ตเฉพาะวันที่ 1 ของเดือน
- คำตอบที่ผิดรูปแบบนับเป็นจุดที่ดึงไม่สำเร็จ ไม่ทำให้งานล้ม
- งานดึงข้อมูลลบ forecast ที่หมดอายุ ชุด forecast หมดอายุทั้งชุดเมื่อการดึงที่เก่าที่สุดในชุดผ่านไปเกิน 24 ชั่วโมง
- ถ้ารันงานซ้ำหลังลองครบ 4 ครั้ง หรือรันเลยชั่วโมงของรอบไปแล้ว งานจะไม่เรียก WeatherAPI และพิมพ์ว่า `fetch: no attempt left for the slot ...`

Changed

- หน้าเว็บไม่แสดงชุด forecast ที่หมดอายุแล้ว ชุดที่ได้ไม่ครบยังแสดงอยู่ จังหวัดที่ขาดเป็น "ไม่มีข้อมูล" และไม่ย้อนไปใช้ข้อมูลของชุดก่อน
- ข้อความแถบเตือนต่างจากที่ entry ของ #25 บอกไว้ ตอนนี้คือ "ระบบดึงข้อมูลพยากรณ์อากาศไม่สำเร็จ จึงไม่มีข้อมูลดัชนีความร้อนในขณะนี้" และขึ้นเฉพาะเมื่อไม่มี forecast ที่ยังไม่หมดอายุเหลือเลย
- `/health` ต่างจากที่ entry ของ #25 และ #28 บอกไว้ ตอนนี้ตอบ 503 เมื่อไม่มีชุด forecast, ชุดล่าสุดเก่ากว่า 13 ชั่วโมง หรือมีมากกว่า 10 จังหวัดที่ไม่มีข้อมูล นอกนั้นตอบ 200
- body ของ `/health` เปลี่ยนจาก `{"status":"no-forecast"}` เป็น `{"status", "problems", "fetchedAt", "missingProvinces"}`: `status` เป็น `ok` หรือ `unavailable`, `problems` บอกเหตุ (`no-forecast`, `stale`, `missing-provinces`), `fetchedAt` คือเวลาของชุดล่าสุด (`null` เมื่อไม่มี) และ `missingProvinces` คือจำนวนจังหวัดที่ไม่มีข้อมูล ระบบเฝ้าดูที่อ่าน body ต้องปรับตาม ส่วน UptimeRobot ดูแค่รหัสสถานะ
- เวลาของชุด forecast คือเวลาของการดึงที่เก่าที่สุดในชุด การลองใหม่จึงไม่ทำให้ข้อมูลดูใหม่กว่าความจริง
- สำหรับผู้ดูแลระบบ: deploy ครั้งนี้ปรับฐานข้อมูล โดยเพิ่มคอลัมน์ในตารางบันทึกการดึงข้อมูล เว็บและงานดึงข้อมูลปรับให้เองตอนเริ่มทำงาน ไม่ต้องรันคำสั่งเพิ่ม การปรับนี้เพิ่มอย่างเดียว image รุ่นก่อนจึงยังใช้ฐานข้อมูลที่ปรับแล้วได้

**English**

Added

- The fetch job retries when it gets only part of the data. Each slot has at most 4 attempts, 15 minutes apart. Every attempt starts within the hour after the slot and asks only for the Points still missing.
- It sends WeatherAPI at most 10 requests a second.
- When WeatherAPI answers 429, the job waits as `Retry-After` says and asks again. If one attempt has to wait more than 5 times, or `Retry-After` is longer than 60 seconds, that attempt stops and the next attempt asks for the remaining Points.
- When WeatherAPI answers 403 with code 2007 (quota exceeded), the job stops the whole slot, because the quota resets only on the 1st of the month.
- A malformed answer counts as a failed Point. It does not crash the job.
- The fetch job deletes expired forecasts. A Forecast Set expires as a whole once its oldest fetch is more than 24 hours old.
- If you run the job again after 4 attempts, or after the slot's hour has passed, it does not call WeatherAPI and prints `fetch: no attempt left for the slot ...`.

Changed

- The page no longer shows an expired Forecast Set. A partial set still shows. Its missing Provinces are "no data", and the page does not fall back to an earlier set.
- The banner text differs from what the #25 entry says. It is now "ระบบดึงข้อมูลพยากรณ์อากาศไม่สำเร็จ จึงไม่มีข้อมูลดัชนีความร้อนในขณะนี้" (fetching the weather forecast failed, so there is no heat index data right now). It shows only when no unexpired forecast is left.
- `/health` differs from what the #25 and #28 entries say. It now returns 503 when there is no Forecast Set, when the latest set is older than 13 hours, or when more than 10 Provinces have no data. Otherwise it returns 200.
- The `/health` body changes from `{"status":"no-forecast"}` to `{"status", "problems", "fetchedAt", "missingProvinces"}`. `status` is `ok` or `unavailable`. `problems` lists the reasons (`no-forecast`, `stale`, `missing-provinces`). `fetchedAt` is the time of the latest set (`null` when there is none). `missingProvinces` is the number of Provinces with no data. Update any monitor that reads the body. UptimeRobot checks only the status code.
- A Forecast Set is dated by its oldest fetch, so a retry never makes the data look newer than it is.
- For operators: this deploy updates the database by adding a column to the table that records each fetch. The web app and the fetch job apply it when they start, so you run no extra command. The change only adds, so the previous image still works with the updated database.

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
