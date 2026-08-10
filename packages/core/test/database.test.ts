import { describe, expect, it } from 'vitest';
import { parseDatabaseTarget } from '../src/persistence/database.js';

describe('local PostgreSQL configuration', () => {
  it('derives a maintenance connection without changing credentials or host', () => {
    const target = parseDatabaseTarget('postgresql://local_user:p%40ss@127.0.0.1:5433/visual_test');
    expect(target.databaseName).toBe('visual_test');
    expect(target.maintenanceConnectionString).toContain('/postgres');
    expect(target.maintenanceConnectionString).toContain('127.0.0.1:5433');
    expect(target.displayAddress).toBe('127.0.0.1:5433/visual_test');
  });

  it('requires an explicit PostgreSQL database URL', () => {
    expect(() => parseDatabaseTarget('mysql://localhost/visual_test')).toThrow(/postgresql/);
    expect(() => parseDatabaseTarget('')).toThrow(/DATABASE_URL/);
  });
});
