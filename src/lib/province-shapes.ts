import { geoMercator, geoPath } from 'd3-geo';
import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import topology from './reference/provinces.topo.json';

/** The map's size in map units: its SVG viewBox. */
export const MAP_WIDTH = 360;
export const MAP_HEIGHT = 640;

type ProvinceProperties = { prov_code: string; name_th: string };
const topo = topology as unknown as Topology<{
	provinces: GeometryCollection<ProvinceProperties>;
}>;
const features = feature(topo, topo.objects.provinces).features;
const path = geoPath(
	geoMercator().fitSize([MAP_WIDTH, MAP_HEIGHT], { type: 'FeatureCollection', features })
);

/** Each Province's outline and the centre its tooltip points to when chosen from a list. */
export const provinceShapes: readonly {
	provCode: string;
	d: string;
	centre: { x: number; y: number };
}[] = features.map((f) => {
	const [x, y] = path.centroid(f);
	return { provCode: f.properties.prov_code, d: path(f) ?? '', centre: { x, y } };
});

export const provinceShape = new Map(provinceShapes.map((shape) => [shape.provCode, shape]));
