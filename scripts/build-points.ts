// Writes src/lib/reference/points.json from data/thai_mueang_and_bkk_khet_coordinates.csv: one Point
// per Province, at the town coordinate, or for Bangkok at the centre of Phra Nakhon khet. It fails,
// naming the Province, when one is missing, repeated or has no coordinate.
// Run: node scripts/build-points.ts
import { readFileSync, writeFileSync } from 'node:fs';
import type { Point } from '../src/lib/reference/index.ts';
import topology from '../src/lib/reference/provinces.topo.json' with { type: 'json' };

export const POINTS_CSV = new URL(
	'../data/thai_mueang_and_bkk_khet_coordinates.csv',
	import.meta.url
);
export const POINTS_JSON = new URL('../src/lib/reference/points.json', import.meta.url);

const BANGKOK = '10';
const PHRA_NAKHON = '1001';

function pointsFromCsv(csv: string): Point[] {
	const [header, ...rows] = parseCsv(csv.replace(/^\uFEFF/, ''));
	const column = (name: string) => {
		const i = header.indexOf(name);
		if (i < 0) throw new Error(`points CSV has no ${name} column`);
		return i;
	};
	const [dist, prov, iso, provTh] = ['dist_code', 'prov_code', 'iso', 'prov_th'].map(column);
	const town = { name: 'town coordinate', lat: column('town_lat'), lon: column('town_lon') };
	const centre = { name: 'centre coordinate', lat: column('lat'), lon: column('lon') };

	const points = rows
		.filter((r) => r[prov] !== BANGKOK || r[dist] === PHRA_NAKHON)
		.map((r): Point => {
			const source = r[prov] === BANGKOK ? centre : town;
			const degrees = (cell: number) => {
				const text = r[cell].trim();
				// Number('') is 0, a valid latitude.
				if (text === '' || !Number.isFinite(Number(text))) {
					throw new Error(
						`points CSV: Province ${r[prov]} ${r[provTh]} has no ${source.name}: ${header[cell]} is "${text}"`
					);
				}
				return Number(text);
			};
			return {
				dist_code: r[dist],
				prov_code: r[prov],
				iso: r[iso],
				prov_th: r[provTh],
				lat: degrees(source.lat),
				lon: degrees(source.lon)
			};
		});

	for (const { properties: province } of topology.objects.provinces.geometries) {
		const found = points.filter((point) => point.prov_code === province.prov_code).length;
		if (found !== 1) {
			throw new Error(
				`points CSV: Province ${province.prov_code} ${province.name_th} has ${found} Points, not 1`
			);
		}
	}
	return points;
}

/** RFC 4180 records: quoted fields may hold commas, line breaks and doubled quotes. */
function parseCsv(text: string): string[][] {
	const records: string[][] = [];
	let record: string[] = [];
	let field = '';
	let quoted = false;
	for (let i = 0; i < text.length; i++) {
		const c = text[i];
		if (quoted) {
			if (c === '"' && text[i + 1] === '"') field += text[i++];
			else if (c === '"') quoted = false;
			else field += c;
		} else if (c === '"') quoted = true;
		else if (c === ',') {
			record.push(field);
			field = '';
		} else if (c === '\n' || c === '\r') {
			if (c === '\r' && text[i + 1] === '\n') i++;
			record.push(field);
			records.push(record);
			record = [];
			field = '';
		} else field += c;
	}
	if (field || record.length) records.push([...record, field]);
	return records;
}

export function pointsJson(csv: string): string {
	return JSON.stringify(pointsFromCsv(csv), null, '\t') + '\n';
}

if (import.meta.url === `file://${process.argv[1]}`) {
	writeFileSync(POINTS_JSON, pointsJson(readFileSync(POINTS_CSV, 'utf8')));
}
