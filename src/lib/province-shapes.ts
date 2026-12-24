import { geoMercator, geoPath } from 'd3-geo';
import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import topology from './reference/provinces.topo.json';
import { regions, type Region } from './reference/regions.ts';

/** The part of the map a view shows, in map units: the SVG's viewBox. */
export type MapFrame = { x: number; y: number; width: number; height: number };

export const wholeCountry: MapFrame = { x: 0, y: 0, width: 360, height: 640 };

type ProvinceProperties = { prov_code: string; name_th: string };
const topo = topology as unknown as Topology<{
	provinces: GeometryCollection<ProvinceProperties>;
}>;
const features = feature(topo, topo.objects.provinces).features;
const path = geoPath(
	geoMercator().fitSize([wholeCountry.width, wholeCountry.height], {
		type: 'FeatureCollection',
		features
	})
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

/** The space left free on each side of a Region, as a share of its frame. */
const MARGIN = 0.04;

/** The smallest frame of the whole country's shape around every Province of a Region, centred. */
function frameAround(provCodes: readonly string[]): MapFrame {
	const members = features.filter((f) => provCodes.includes(f.properties.prov_code));
	const [[left, top], [right, bottom]] = path.bounds({
		type: 'FeatureCollection',
		features: members
	});
	const scale =
		Math.max((right - left) / wholeCountry.width, (bottom - top) / wholeCountry.height) /
		(1 - 2 * MARGIN);
	const width = wholeCountry.width * scale;
	const height = wholeCountry.height * scale;
	return { x: (left + right - width) / 2, y: (top + bottom - height) / 2, width, height };
}

export const regionFrames = Object.fromEntries(
	regions.map(({ region, provCodes }) => [region, frameAround(provCodes)])
) as Record<Region, MapFrame>;
