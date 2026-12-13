import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { POINTS_CSV, POINTS_JSON, pointsJson } from '../../../scripts/build-points.ts';
import { points, provinces } from './index.ts';
import topology from './provinces.topo.json' with { type: 'json' };

const BANGKOK = '10';
const topoProvinces = topology.objects.provinces.geometries.map((g) => g.properties);

describe('reference data', () => {
	it('has 126 Points: 76 Mueang districts and 50 Bangkok khet', () => {
		expect(points).toHaveLength(126);
		expect(points.filter((p) => p.prov_code === BANGKOK)).toHaveLength(50);
		expect(new Set(points.map((p) => p.dist_code)).size).toBe(126);
	});

	it('has 77 Provinces, each with one Point except Bangkok with 50', () => {
		expect(provinces).toHaveLength(77);
		for (const province of provinces) {
			expect(province.points.length, province.prov_th).toBe(
				province.prov_code === BANGKOK ? 50 : 1
			);
		}
	});

	it('gives every Point a coordinate inside Thailand', () => {
		for (const p of points) {
			expect(p.lat, p.dist_code).toBeGreaterThan(5.5);
			expect(p.lat, p.dist_code).toBeLessThan(20.5);
			expect(p.lon, p.dist_code).toBeGreaterThan(97.3);
			expect(p.lon, p.dist_code).toBeLessThan(105.7);
		}
	});

	it('keeps points.json in step with the coordinates CSV', () => {
		expect(readFileSync(POINTS_JSON, 'utf8')).toBe(pointsJson(readFileSync(POINTS_CSV, 'utf8')));
	});

	it('has a TopoJSON with 77 features, one per Province', () => {
		expect(topoProvinces).toHaveLength(77);
		expect(new Set(topoProvinces.map((p) => p.prov_code))).toEqual(
			new Set(provinces.map((p) => p.prov_code))
		);
	});

	it('matches every Province to its TopoJSON feature by prov_code, iso and Thai name', () => {
		const byCode = new Map(topoProvinces.map((p) => [p.prov_code, p]));
		for (const province of provinces) {
			const feature = byCode.get(province.prov_code);
			expect(feature?.iso, province.prov_th).toBe(province.iso);
			expect(feature?.name_th, province.prov_code).toBe(province.prov_th);
		}
	});
});
