// Writes src/lib/reference/points.json from data/thai_mueang_and_bkk_khet_coordinates.csv, keeping
// the six fields the app uses. Run: node scripts/build-points.ts
import { readFileSync, writeFileSync } from 'node:fs';

export const POINTS_CSV = new URL(
	'../data/thai_mueang_and_bkk_khet_coordinates.csv',
	import.meta.url
);
export const POINTS_JSON = new URL('../src/lib/reference/points.json', import.meta.url);

export interface PointRow {
	dist_code: string;
	prov_code: string;
	iso: string;
	prov_th: string;
	lat: number;
	lon: number;
}

export function pointsFromCsv(csv: string): PointRow[] {
	const [header, ...rows] = parseCsv(csv.replace(/^\uFEFF/, ''));
	const column = (name: string) => {
		const i = header.indexOf(name);
		if (i < 0) throw new Error(`points CSV has no ${name} column`);
		return i;
	};
	const [dist, prov, iso, provTh, lat, lon] = [
		'dist_code',
		'prov_code',
		'iso',
		'prov_th',
		'lat',
		'lon'
	].map(column);
	return rows.map((r) => ({
		dist_code: r[dist],
		prov_code: r[prov],
		iso: r[iso],
		prov_th: r[provTh],
		lat: Number(r[lat]),
		lon: Number(r[lon])
	}));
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
