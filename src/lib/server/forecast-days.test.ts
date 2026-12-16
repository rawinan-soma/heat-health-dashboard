import { describe, expect, it } from 'vitest';
import { forecastDaysFromEnv } from './forecast-days.ts';

describe('forecastDaysFromEnv', () => {
	it.each(['0', '1', '2'])('accepts %s', (value) => {
		expect(forecastDaysFromEnv({ FORECAST_DAYS: value })).toBe(Number(value));
	});

	it.each([undefined, ''])('is 2 when FORECAST_DAYS is %j', (value) => {
		expect(forecastDaysFromEnv({ FORECAST_DAYS: value })).toBe(2);
	});

	it.each(['3', '14', '-1', '1.5', 'two'])('refuses %s and names the variable', (value) => {
		expect(() => forecastDaysFromEnv({ FORECAST_DAYS: value })).toThrow(
			`FORECAST_DAYS must be a whole number of days from 0 to 2, got ${value}`
		);
	});
});
