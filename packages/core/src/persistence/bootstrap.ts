import { ensureLocalDatabase, migrateDatabase, parseDatabaseTarget } from './database.js';

const target = parseDatabaseTarget();
const status = await ensureLocalDatabase(target);
console.log(status === 'created' ? `Created local database ${target.databaseName}` : `Local database ${target.databaseName} already exists`);
await migrateDatabase(target);
console.log(`Database schema is ready at ${target.displayAddress}`);
