import { migrateDatabase, parseDatabaseTarget } from './database.js';

const target = parseDatabaseTarget();
await migrateDatabase(target);
console.log(`Application database migration complete at ${target.displayAddress}`);
