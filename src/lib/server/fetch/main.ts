import { databasePath, openDb } from '../db/client.ts';

openDb(databasePath());
console.log('fetch: database is ready; calling WeatherAPI is not implemented yet');
