# Local PostgreSQL setup

Docker is not required. The API connects directly to the PostgreSQL service installed on the host through TCP port 5432.

## Windows

Install PostgreSQL 16 using the official Windows installer. Keep the default port `5432`, remember the password assigned to the `postgres` user, and allow the installer to register the PostgreSQL Windows service.

Confirm the service is running:

```powershell
Get-Service postgresql*
```

If it is stopped:

```powershell
Get-Service postgresql* | Start-Service
```

Copy and edit the project configuration:

```powershell
Copy-Item .env.example .env
```

```env
DATABASE_URL=postgresql://postgres:YOUR_PASSWORD@localhost:5432/visual_test
```

Initialize the database and schema:

```powershell
pnpm db:setup
```

The command is idempotent: it creates `visual_test` only when missing and can safely reapply `CREATE TABLE IF NOT EXISTS` migrations.

## Existing PostgreSQL users

The configured user needs permission to connect to the `postgres` maintenance database and create a database. If the target database is already created by an administrator, the application user only needs connection and schema/table privileges; use `pnpm db:migrate` instead of `pnpm db:setup`.

## Password encoding

Characters such as `@`, `:`, `/`, `#`, `%` and spaces must be URL-encoded in `DATABASE_URL`. For example, password `abc@123` becomes `abc%40123`.

## Connection check

After starting the application:

```powershell
Invoke-RestMethod http://localhost:3001/api/health
```

Expected result:

```json
{ "ok": true, "service": "visual-test-api" }
```

If startup reports `Cannot connect to local PostgreSQL`, check the Windows service, port, username, password and database privileges. Do not run a Docker PostgreSQL container on the same port.
