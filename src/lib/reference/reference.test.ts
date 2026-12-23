import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { POINTS_CSV, POINTS_JSON, pointsJson } from '../../../scripts/build-points.ts';
import { points, provinces } from './index.ts';
import { regionOf, regions } from './regions.ts';
import topology from './provinces.topo.json' with { type: 'json' };

const topoProvinces = topology.objects.provinces.geometries.map((g) => g.properties);

describe('reference data', () => {
	it('has 77 Points and 77 Provinces, exactly one Point each', () => {
		expect(points).toHaveLength(77);
		expect(provinces).toHaveLength(77);
		expect(new Set(points.map((p) => p.dist_code)).size).toBe(77);
		expect(new Set(provinces.map((p) => p.prov_code)).size).toBe(77);
		for (const { prov_code, point } of provinces) expect(point.prov_code).toBe(prov_code);
	});

	it('puts a Province’s Point at its town, not at the centre of its district', () => {
		const kanchanaburi = provinces.find((p) => p.prov_code === '71')?.point;
		expect(kanchanaburi).toMatchObject({ dist_code: '7101', lat: 14.02278, lon: 99.53281 });
		const nan = provinces.find((p) => p.prov_code === '55')?.point;
		expect(nan).toMatchObject({ dist_code: '5501', lat: 18.77563, lon: 100.77304 });
	});

	it('puts Bangkok’s Point at the centre of Phra Nakhon khet', () => {
		const bangkok = provinces.find((p) => p.prov_code === '10')?.point;
		expect(bangkok).toMatchObject({ dist_code: '1001', lat: 13.75542, lon: 100.4982 });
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

describe('Regions', () => {
	/** The Provinces of each Region as #92 lists them, in the order of the page. */
	const expected = [
		['เหนือ', 9, 'เชียงราย เชียงใหม่ น่าน พะเยา แพร่ แม่ฮ่องสอน ลำปาง ลำพูน อุตรดิตถ์'],
		[
			'กลาง',
			22,
			'กรุงเทพมหานคร กำแพงเพชร ชัยนาท นครนายก นครปฐม นครสวรรค์ นนทบุรี ปทุมธานี พระนครศรีอยุธยา พิจิตร พิษณุโลก เพชรบูรณ์ ลพบุรี สมุทรปราการ สมุทรสงคราม สมุทรสาคร สระบุรี สิงห์บุรี สุโขทัย สุพรรณบุรี อ่างทอง อุทัยธานี'
		],
		[
			'อีสาน',
			20,
			'กาฬสินธุ์ ขอนแก่น ชัยภูมิ นครพนม นครราชสีมา บึงกาฬ บุรีรัมย์ มหาสารคาม มุกดาหาร ยโสธร ร้อยเอ็ด เลย ศรีสะเกษ สกลนคร สุรินทร์ หนองคาย หนองบัวลำภู อำนาจเจริญ อุดรธานี อุบลราชธานี'
		],
		['ตะวันออก', 7, 'จันทบุรี ฉะเชิงเทรา ชลบุรี ตราด ปราจีนบุรี ระยอง สระแก้ว'],
		['ตะวันตก', 5, 'กาญจนบุรี ตาก ประจวบคีรีขันธ์ เพชรบุรี ราชบุรี'],
		[
			'ใต้',
			14,
			'กระบี่ ชุมพร ตรัง นครศรีธรรมราช นราธิวาส ปัตตานี พังงา พัทลุง ภูเก็ต ยะลา ระนอง สงขลา สตูล สุราษฎร์ธานี'
		]
	] as const;

	it('puts every Province in exactly one Region', () => {
		expect(regions.flatMap(({ provCodes }) => [...provCodes]).sort()).toEqual(
			provinces.map((p) => p.prov_code)
		);
	});

	it.each(expected.map((row, index) => [...row, index] as const))(
		'gives %s its %i Provinces',
		(name, size, names, index) => {
			const { region } = regions[index];
			expect(regions[index].name).toBe(name);
			const members = provinces.filter((p) => regionOf.get(p.prov_code) === region);
			expect(members).toHaveLength(size);
			expect(members.map((p) => p.prov_th).sort()).toEqual(names.split(' ').sort());
		}
	);

	it('has six Regions', () => expect(regions).toHaveLength(expected.length));
});

describe('building points.json', () => {
	const csv = readFileSync(POINTS_CSV, 'utf8');
	const rowOf = (distCode: string) =>
		csv.split('\r\n').find((line) => line.split(',')[5] === distCode)!;
	const replaced = (text: string, replacement: string) => {
		expect(csv).toContain(text);
		return csv.replace(text, replacement);
	};

	it.each([
		['town_lat', ',14.02278,99.53281,', ',,99.53281,'],
		['town_lon', ',14.02278,99.53281,', ',14.02278, ,'],
		['town_lat', ',14.02278,99.53281,', ',n/a,99.53281,']
	])('fails, naming the Province, when %s is not a number', (column, town, broken) => {
		expect(() => pointsJson(replaced(town, broken))).toThrow(
			new RegExp(`Province 71 กาญจนบุรี has no town coordinate: ${column} `)
		);
	});

	it('fails when Phra Nakhon khet has no centre coordinate', () => {
		expect(() => pointsJson(replaced(',13.75542,', ',,'))).toThrow(
			/Province 10 กรุงเทพมหานคร has no centre coordinate: lat /
		);
	});

	it('fails, naming the Province, when one is missing or repeated', () => {
		const nan = rowOf('5501');
		expect(() => pointsJson(replaced(nan + '\r\n', ''))).toThrow(/Province 55 น่าน has 0 Points/);
		expect(() => pointsJson(replaced(nan, `${nan}\r\n${nan}`))).toThrow(
			/Province 55 น่าน has 2 Points/
		);
		expect(() => pointsJson(replaced(rowOf('1001') + '\r\n', ''))).toThrow(
			/Province 10 กรุงเทพมหานคร has 0 Points/
		);
	});
});
