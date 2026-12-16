/**
 * Reference data shared by the whole system: the 77 Provinces and the one Point weather is fetched
 * for in each. The database refers to a Point by point_id = dist_code, and may still hold rows of
 * the 49 other Bangkok khet, which were Points before #62.
 * points.json is generated from data/thai_mueang_and_bkk_khet_coordinates.csv by
 * scripts/build-points.ts; provinces.topo.json by scripts/build-provinces-topojson.sh.
 */
import pointRows from './points.json' with { type: 'json' };

export interface Point {
	/** Thai district code (เขต/อำเภอ), the point_id stored with each fetched hour. */
	dist_code: string;
	/** Two-digit province code, the same as the ISO 3166-2:TH number and the TopoJSON prov_code. */
	prov_code: string;
	iso: string;
	prov_th: string;
	lat: number;
	lon: number;
}

export interface Province {
	prov_code: string;
	iso: string;
	prov_th: string;
	point: Point;
}

export const points: readonly Point[] = pointRows;

export const provinces: readonly Province[] = points
	.map((point) => ({
		prov_code: point.prov_code,
		iso: point.iso,
		prov_th: point.prov_th,
		point
	}))
	.sort((a, b) => a.prov_code.localeCompare(b.prov_code));
