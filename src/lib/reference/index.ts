/**
 * Reference data shared by the whole system: the 126 Points weather is fetched for and the 77
 * Provinces they belong to. The database refers to a Point by point_id = dist_code.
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
	/** One Point, or 50 for Bangkok. */
	points: readonly Point[];
}

export const points: readonly Point[] = pointRows;

export const provinces: readonly Province[] = [
	...Map.groupBy(points, (point) => point.prov_code).values()
]
	.map((group) => ({
		prov_code: group[0].prov_code,
		iso: group[0].iso,
		prov_th: group[0].prov_th,
		points: group
	}))
	.sort((a, b) => a.prov_code.localeCompare(b.prov_code));
