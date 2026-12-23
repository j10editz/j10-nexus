import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

const directory = resolve(process.cwd(), "supabase/migrations");
const db = new PGlite();
const count = async (sql: string) => (await db.query<{ n: number }>(`select count(*)::int n from ${sql}`)).rows[0].n;

/** Replays every migration with Supabase's default grants, then checks what a logged-out caller can reach. */
describe("public access lockdown", () => {
  beforeAll(async () => {
    await db.exec(`
      create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth; create schema extensions;
      create table auth.users (id uuid primary key default gen_random_uuid(), email text,
        raw_user_meta_data jsonb default '{}', raw_app_meta_data jsonb default '{}',
        email_confirmed_at timestamptz, created_at timestamptz default now(), updated_at timestamptz default now());
      create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      create function auth.role() returns text language sql stable as $$ select nullif(current_setting('request.jwt.claim.role', true), '') $$;
      create function auth.jwt() returns jsonb language sql stable as $$ select '{}'::jsonb $$;
      create function extensions.digest(text, text) returns bytea language sql immutable as $$ select sha256(convert_to($1, 'UTF8')) $$;
      create function extensions.digest(bytea, text) returns bytea language sql immutable as $$ select sha256($1) $$;
      create function extensions.gen_random_bytes(int) returns bytea language sql as $$ select decode(repeat('00', $1), 'hex') $$;
      create publication supabase_realtime;
      grant usage on schema public, auth to anon, authenticated, service_role;
      alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
      alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
      set search_path = public, extensions;
    `);
    for (const file of readdirSync(directory).filter((name) => name.endsWith(".sql")).sort()) {
      const sql = readFileSync(resolve(directory, file), "utf8").replace(/^\uFEFF/, "").replace(/create\s+extension[^;]*;/gi, "");
      await db.exec(sql).catch((error) => {
        throw new Error(`${file}: ${error.message}`);
      });
    }
  }, 90_000);

  it("has RLS on every public table and gives anon no table or privileged function", async () => {
    const tables = "pg_class where relnamespace = 'public'::regnamespace and relkind in ('r','p','v')";
    expect(await count(`${tables} and relkind <> 'v' and not relrowsecurity`)).toBe(0);
    expect(await count(`${tables} and has_table_privilege('anon', oid, 'select, insert, update, delete')`)).toBe(0);
    expect(
      await count("pg_proc where pronamespace = 'public'::regnamespace and prosecdef and has_function_privilege('anon', oid, 'execute')"),
    ).toBe(0);
  });

  it("lets only the server activate a paid plan", async () => {
    const allowed = (role: string) =>
      count(`pg_proc where proname = 'activate_founders3_enrollment_atomic' and has_function_privilege('${role}', oid, 'execute')`);
    expect(await allowed("authenticated")).toBe(0);
    expect(await allowed("service_role")).toBe(1);
  });

  it("stores credentials and an inbound SMS lead in the right workspace", async () => {
    const user = (await db.query<{ id: string }>("insert into auth.users (email) values ('o@example.test') returning id")).rows[0].id;
    const workspace = (
      await db.query<{ id: string }>("insert into workspaces (name, slug, brand_name, owner_user_id) values ('W', 'w', 'W', $1) returning id", [user])
    ).rows[0].id;
    await db.query("select record_lead_intake($1, 'twilio', 'sms', 'k', 'N', null, '+15551112233', 'Hi')", [workspace]);
    expect(await count(`inbox_messages where workspace_id = '${workspace}' and content = 'Hi'`)).toBe(1);

    await db.query("select set_config('request.jwt.claim.role', 'service_role', false)");
    const integration = (
      await db.query<{ id: string }>(
        "insert into integrations (workspace_id, user_id, provider, status) values ($1, $2, 'twilio', 'pending') returning id",
        [workspace, user],
      )
    ).rows[0].id;
    await db.query("select store_integration_credential_envelope($1, 'YWJj', 'YWJjYWJjYWJjYWJj', 'YWJjYWJjYWJjYWJjYWJjYQ==', 'aes-256-gcm', 1)", [integration]);
    expect(await count(`integration_credentials where workspace_id = '${workspace}'`)).toBe(1);
  });
});
