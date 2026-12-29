# The next two days show a value from part of a day, marked with how far it is covered

ADR 0008 replaces this decision for the day after tomorrow, which now comes from WeatherAPI and is never a Partial Day. It still holds for tomorrow.

Since #114 (2026-12-29) the page has no forecast cards. The chart is now the only place that shows tomorrow's value, so its Covered Until moved there, to a note under the legend such as `14 ธ.ค.: ข้อมูลถึง 11.00 น.`. The rule for the value did not change. The text below describes the page before #114.

ADR 0006 gave a day a value only with every hour from 10:00 to 18:00 (#63), so the last forecast card said ไม่มีข้อมูล every morning: TMD's forecast ends part-way through the day after tomorrow (on 2026-12-21 at 08:42, it reached 2026-12-23 13:00, with values only to 11:00). For the next two days, and for them only, a Point's day whose Current Forecast stops before 18:00 with no hour missing before its last one is a **Partial Day** (#82). Its Daily Max Heat Index is the highest Heat Index of the hours it has, with no minimum number of hours, and the forecast card shows it with its Risk Level and `ข้อมูลถึง HH:00 น.`, its **Covered Until**. The Outlook chart shows the value with no label or mark. The value can only rise as later fetches fill the day, so the label tells the reader it is a floor, not the day's maximum. The National Heat Index of such a day averages the Provinces with a reading as before, the rule of at most 10 missing Provinces holds, and its Covered Until is the earliest among them. The Dashboard Image shows the same as the page.

This replaces, for the next two days only, the first rule of ADR 0006. Today, the map, the dangerous-Province lists and the Trend keep it: a day with an hour missing from 10:00 to 18:00 has no reading.

## Considered options

- **Keep ไม่มีข้อมูล until the day is covered to 18:00** (ADR 0006). Never too low, but the card staff post is empty every morning.
- **Show `อย่างน้อย XX.X °C`.** States the floor in the number itself; the owner chose the plain value with the Covered Until label.
- **A minimum of 10:00 before a value shows.** Hides values made of night hours only; the owner chose no minimum, so a card can show a value covered only to 07:00.
- **Take the highest of whatever hours exist, gaps included.** A missing 13:00 to 14:00 could then sit behind `ข้อมูลถึง 18:00 น.`, which would read as complete.

## Consequences

- A Partial Day's value, and its Risk Level, can be lower than the day turns out, most of all when it is covered only to the morning. The Dashboard Image carries such a value under the department's name, with its label.
- One late Province, for example one that failed its fetch and keeps an older, shorter forecast, sets the Covered Until of the whole card.
- The card stays at the last good fetch while fetches fail, so #81 must be fixed for the value to follow TMD.
