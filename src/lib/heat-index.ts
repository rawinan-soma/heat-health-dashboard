/**
 * Heat Index and Risk Level (ADR 0001): the full NWS algorithm, rounding half up to one decimal
 * place, and the Department of Health bands. No I/O, so the server and the page share it.
 */

/** Heat Index in °C from air temperature (°C) and relative humidity (%), by the NWS algorithm. */
export function heatIndexC(tempC: number, humidity: number): number {
	return fToC(heatIndexF(cToF(tempC), humidity));
}

function heatIndexF(t: number, rh: number): number {
	const simple = 0.5 * (t + 61 + (t - 68) * 1.2 + rh * 0.094);
	if ((simple + t) / 2 < 80) return (simple + t) / 2;

	const rothfusz =
		-42.379 +
		2.04901523 * t +
		10.14333127 * rh -
		0.22475541 * t * rh -
		0.00683783 * t * t -
		0.05481717 * rh * rh +
		0.00122874 * t * t * rh +
		0.00085282 * t * rh * rh -
		0.00000199 * t * t * rh * rh;
	if (rh < 13 && t >= 80 && t <= 112) {
		return rothfusz - ((13 - rh) / 4) * Math.sqrt((17 - Math.abs(t - 95)) / 17);
	}
	if (rh > 85 && t >= 80 && t <= 87) {
		return rothfusz + ((rh - 85) / 10) * ((87 - t) / 5);
	}
	return rothfusz;
}

const cToF = (c: number) => (c * 9) / 5 + 32;
const fToC = (f: number) => ((f - 32) * 5) / 9;

/** A Heat Index rounded half up to one decimal place: the value shown and the value classified. */
export type RoundedHeatIndex = number & { readonly __brand: 'RoundedHeatIndex' };

export function roundHeatIndex(heatIndex: number): RoundedHeatIndex {
	return roundTenth(heatIndex) as RoundedHeatIndex;
}

/**
 * Rounds half up to one decimal place, for values the page computes: Heat Indexes and national
 * means. Temperatures read from WeatherAPI already come in tenths and are shown as they are.
 */
export function roundTenth(value: number): number {
	// toPrecision drops binary noise such as 32.95 * 10 = 329.49999999999994 before rounding.
	return Math.floor(Number((value * 10).toPrecision(12)) + 0.5) / 10;
}

/** The Department of Health bands, highest first. Below the lowest band there is no Risk Level. */
export const riskLevels = [
	{ level: 'extreme-danger', min: 52 },
	{ level: 'danger', min: 42 },
	{ level: 'warning', min: 33 },
	{ level: 'watch', min: 27 }
] as const;

export type RiskLevel = (typeof riskLevels)[number]['level'];

/** The Risk Levels of a Dangerous Province, highest first: the page lists Provinces at each. */
export const dangerousRiskLevels = [
	'extreme-danger',
	'danger'
] as const satisfies readonly RiskLevel[];
export type DangerousRiskLevel = (typeof dangerousRiskLevels)[number];

export function riskLevel(heatIndex: RoundedHeatIndex): RiskLevel | null {
	return riskLevels.find((band) => heatIndex >= band.min)?.level ?? null;
}
