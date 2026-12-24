import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

const migration = readFileSync(resolve(process.cwd(), "supabase/migrations/20270101_follow_ups.sql"), "utf8");
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const shop = id(1);

describe("follow-ups in the database", () => {
  const db = new PGlite();
  beforeAll(async () => {
    await db.exec(`
      create role authenticated; create role anon; create role service_role;
      create table workspaces (id uuid primary key);
      create table bot_configurations (workspace_id uuid primary key);
      create table contacts (id uuid primary key, workspace_id uuid, deal_stage text default 'proposal');
      create table inbox_threads (id uuid primary key, workspace_id uuid, contact_id uuid, status text default 'active', unread_count int default 0, metadata jsonb default '{}', created_at timestamptz default now());
      create table inbox_messages (workspace_id uuid, thread_id uuid, direction text, created_at timestamptz default now());
      create table crm_bookings (id uuid primary key default gen_random_uuid(), workspace_id uuid, thread_id uuid, status text default 'scheduled', scheduled_at timestamptz default now(), created_at timestamptz default now());
      insert into workspaces values ('${shop}'), ('${id(2)}');`);
    await db.exec(migration);
    await db.exec(migration);
  });

  let next = 100;
  /** One customer with an estimate sent some days ago. */
  async function estimate(days: number, options: { stage?: string; meta?: object; followUps?: number; last?: number } = {}) {
    const key = id(next++);
    await db.query("insert into contacts values ($1, $2, $3)", [key, shop, options.stage ?? "proposal"]);
    await db.query("insert into inbox_threads (id, workspace_id, contact_id, metadata, created_at) values ($1, $2, $1, $3, now() - interval '90 days')", [key, shop, JSON.stringify(options.meta ?? {})]);
    await db.query(
      "insert into estimate_follow_ups values ($1, $2, now() - make_interval(hours => $3), $4, now() - make_interval(hours => $5))",
      [key, shop, Math.round(days * 24), options.followUps ?? 0, Math.round((options.last ?? 99) * 24)],
    );
    return key;
  }
  const message = (thread: string, direction: string, hoursAgo: number) =>
    db.query("insert into inbox_messages values ($1, $2, $3, now() - make_interval(hours => $4))", [shop, thread, direction, hoursAgo]);
  const action = async (thread: string) => (await db.query<{ action: string }>("select action from estimates_to_act() where thread_id = $1", [thread])).rows[0]?.action;

  it("checks in after 2 and 5 days, then never again", async () => {
    expect(await action(await estimate(1.9))).toBeUndefined();
    expect(await action(await estimate(2.1))).toBe("write");
    expect(await action(await estimate(4, { followUps: 1, last: 2 }))).toBeUndefined();
    expect(await action(await estimate(5.1, { followUps: 1, last: 3 }))).toBe("write");
    expect(await action(await estimate(6, { followUps: 1, last: 0.5 }))).toBeUndefined();
    expect(await action(await estimate(9, { followUps: 2 }))).toBeUndefined();
    expect(await action(await estimate(22, { followUps: 2 }))).toBe("close");
  });

  it("stops when the customer answers, books, says STOP, or the deal is decided", async () => {
    const answered = await estimate(3);
    await message(answered, "inbound", 80);
    expect(await action(answered)).toBe("write");
    await message(answered, "inbound", 1);
    expect(await action(answered)).toBe("answered");
    const booked = await estimate(3);
    await db.query("insert into crm_bookings (workspace_id, thread_id) values ($1, $2)", [shop, booked]);
    expect(await action(booked)).toBe("close");
    expect(await action(await estimate(3, { meta: { optedOut: true } }))).toBe("close");
    expect(await action(await estimate(3, { stage: "won" }))).toBe("close");
  });

  it("waits when somebody wrote to the customer today", async () => {
    const thread = await estimate(3);
    await message(thread, "outbound", 5);
    expect(await action(thread)).toBeUndefined();
  });

  it("dates a booking only when it is marked done, and old ones stay undated", async () => {
    const { rows } = await db.query<{ id: string }>("insert into crm_bookings (workspace_id) values ($1) returning id", [id(2)]);
    const done = async () => (await db.query<{ completed_at: Date | null }>("select completed_at from crm_bookings where id = $1", [rows[0].id])).rows[0].completed_at;
    expect(await done()).toBeNull();
    await db.query("update crm_bookings set status = 'completed' where id = $1", [rows[0].id]);
    const first = await done();
    expect(first).toBeTruthy();
    await db.query("update crm_bookings set thread_id = null where id = $1", [rows[0].id]);
    expect(await done()).toEqual(first);
  });

  it("counts one business's day only", async () => {
    const two = id(2);
    await db.query("insert into inbox_threads (id, workspace_id, unread_count, metadata, created_at) values ($1, $2, 1, '{\"humanHandoff\":true}', '2030-01-01T15:00Z')", [id(50), two]);
    await db.query("insert into inbox_messages values ($1, $2, 'inbound', '2030-01-01T15:00Z'), ($1, $2, 'inbound', '2030-01-02T15:00Z')", [two, id(50)]);
    await db.query(`insert into crm_bookings (workspace_id, status, scheduled_at, created_at) values
      ($1, 'scheduled', '2030-01-02T14:00Z', '2030-01-01T15:00Z'), ($1, 'scheduled', '2030-01-02T16:00Z', '2029-12-01'), ($1, 'canceled', '2030-01-02T10:00Z', '2030-01-01T15:00Z'),
      ($1, 'pending', '2030-01-05T10:00Z', '2029-12-01'), ($1, 'scheduled', '2030-01-01T10:00Z', '2029-12-01'), ($2, 'scheduled', '2030-01-02T09:00Z', '2030-01-01T15:00Z')`, [two, shop]);
    const { rows } = await db.query<{ d: Record<string, unknown> }>("select owner_digest($1, '2030-01-01T05:00Z', '2030-01-02T05:00Z', '2030-01-03T05:00Z') as d", [two]);
    expect(rows[0].d).toMatchObject({ visits: 2, new_customers: 1, messages: 1, booked: 1, to_approve: 1, waiting: 1, not_closed: 1 });
    expect(Date.parse(String(rows[0].d.first_visit))).toBe(Date.parse("2030-01-02T14:00Z"));
  });

  it("is closed to browsers", async () => {
    const { rows } = await db.query<{ open: boolean }>(`select has_table_privilege('authenticated', 'estimate_follow_ups', 'select')
      or has_function_privilege('anon', 'owner_digest(uuid, timestamptz, timestamptz, timestamptz)', 'execute') or has_function_privilege('authenticated', 'estimates_to_act()', 'execute') as open`);
    expect(rows[0].open).toBe(false);
  });
});
