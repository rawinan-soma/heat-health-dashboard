/**
 * The six Regions with the codes of their Provinces, in the order the page shows them. Kept apart
 * from index.ts so that the browser can load it without points.json.
 */
export const regions = [
	{
		region: 'north',
		name: 'เหนือ',
		provCodes: '50 51 52 53 54 55 56 57 58'.split(' ')
	},
	{
		region: 'central',
		name: 'กลาง',
		provCodes: '10 11 12 13 14 15 16 17 18 19 26 60 61 62 64 65 66 67 72 73 74 75'.split(' ')
	},
	{
		region: 'northeast',
		name: 'อีสาน',
		provCodes: '30 31 32 33 34 35 36 37 38 39 40 41 42 43 44 45 46 47 48 49'.split(' ')
	},
	{ region: 'east', name: 'ตะวันออก', provCodes: '20 21 22 23 24 25 27'.split(' ') },
	{ region: 'west', name: 'ตะวันตก', provCodes: '63 70 71 76 77'.split(' ') },
	{
		region: 'south',
		name: 'ใต้',
		provCodes: '80 81 82 83 84 85 86 90 91 92 93 94 95 96'.split(' ')
	}
] as const satisfies readonly { region: string; name: string; provCodes: readonly string[] }[];

export type Region = (typeof regions)[number]['region'];

/** Each Province's Region, by province code. */
export const regionOf: ReadonlyMap<string, Region> = new Map(
	regions.flatMap(({ region, provCodes }) =>
		provCodes.map((provCode): [string, Region] => [provCode, region])
	)
);
