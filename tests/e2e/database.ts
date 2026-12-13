import { resolve } from 'node:path';

/** The web server on this database starts empty and stays empty, as on a first deploy. */
export const E2E_DATABASE_PATH = resolve('.e2e/heat-health.db');

/** The global setup fills this database by running the real fetch entry against a fake WeatherAPI. */
export const FETCHED_DATABASE_PATH = resolve('.e2e/fetched.db');
export const FETCHED_PORT = 4174;
export const FETCHED_URL = `http://127.0.0.1:${FETCHED_PORT}`;
