import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

const migration = readFileSync(resolve(process.cwd(), "supabase/migrations/20261231_real_booking.sql"), "utf8");
const one = "00000000-0000-4000-8000-000000000001";
const two = "00000000-0000-4000-8000-000000000002";
const chat = "00000000-0000-4000-8000-0000000000aa";
const texts = "00000000-0000-4000-8000-0000000000bb";

describe("the database takes a time only once", () => {
  const db = new PGlite();
  beforeAll(async () => {
    await db.exec(`
      create role authenticated; create role anon; create role service_role;
      create table bot_configurations (workspace_id uuid primary key);
      create table inbox_threads (id uuid primary key, channel text);
      create table inbox_messages (workspace_id uuid, thread_id uuid, direction text, content text, delivery_status text default 'sent', metadata jsonb default '{}', created_at timestamptz default now());
      create table workspace_subscriptions (workspace_id uuid, plan_id text, provenance text, monthly_message_limit int, current_period_start timestamptz, updated_at timestamptz);
      create table crm_bookings (
        id uuid primary key default gen_random_uuid(), workspace_id uuid not null, contact_id uuid, thread_id uuid, proposal_id uuid, title text not null,
        booking_type text not null default 'executive_walkthrough', scheduled_at timestamptz not null, duration_minutes int not null default 30, meeting_url text,
        status text not null default 'scheduled', notes text, host_user_id uuid, metadata jsonb not null default '{}', created_at timestamptz default now(), updated_at timestamptz default now(),
        constraint chk_crm_bookings_status check (status in ('scheduled','completed','canceled','rescheduled','no_show')),
        constraint chk_crm_bookings_type check (booking_type in ('executive_walkthrough','onboarding')));
      insert into workspace_subscriptions values ('${one}', 'growth', 'stripe', 1000, now() - interval '3 days', now()), ('${two}', 'growth', 'trial', 250, now(), now());
      insert into inbox_threads values ('${chat}', 'telegram'), ('${texts}', 'sms');`);
    await db.exec(migration);
    await db.exec(migration);
  });

  const reserve = async (at: string, options: { minutes?: number; capacity?: number; workspace?: string; replace?: string; key?: string; status?: string } = {}) => {
    const booking = { title: "Visit", status: options.status ?? "scheduled", metadata: options.key ? { request_key: options.key } : {} };
    const { rows } = await db.query<{ id: string | null }>("select reserve_booking($1, $2, $3, $4, $5, $6) as id", [
      options.workspace ?? one, `2027-01-05T${at}Z`, options.minutes ?? 60, options.capacity ?? 1, JSON.stringify(booking), options.replace ?? null,
    ]);
    return rows[0].id;
  };
  const read = async (id: string) => (await db.query<{ status: string; calendar_sync: string }>("select status, calendar_sync from crm_bookings where id = $1", [id])).rows[0];

  it("refuses an overlap, allows the next minute, and keeps businesses apart", async () => {
    expect(await reserve("09:00")).toBeTruthy();
    expect(await reserve("09:00")).toBeNull();
    expect(await reserve("09:30")).toBeNull();
    expect(await reserve("08:30")).toBeNull();
    expect(await reserve("08:00")).toBeTruthy();
    expect(await reserve("10:00")).toBeTruthy();
    expect(await reserve("09:00", { workspace: two })).toBeTruthy();
  });

  it("counts places at the same moment", async () => {
    const places = { capacity: 2 };
    expect(await reserve("12:00", places)).toBeTruthy();
    expect(await reserve("13:00", places)).toBeTruthy();
    // Two short ones after each other fill only one place.
    expect(await reserve("12:00", { ...places, minutes: 120 })).toBeTruthy();
    expect(await reserve("12:30", { ...places, minutes: 15 })).toBeNull();
  });

  it("holds a time that waits for approval and frees it when declined", async () => {
    const id = await reserve("15:00", { status: "pending" });
    expect(await read(id!)).toEqual({ status: "pending", calendar_sync: "none" });
    expect(await reserve("15:00")).toBeNull();
    await db.query("update crm_bookings set status = 'canceled' where id = $1", [id]);
    const next = await reserve("15:00");
    expect(await read(next!)).toEqual({ status: "scheduled", calendar_sync: "add" });
  });

  it("gives the same booking when one message is processed twice", async () => {
    const first = await reserve("17:00", { key: "chat:1" });
    expect(await reserve("17:00", { key: "chat:1" })).toBe(first);
    expect(await reserve("17:00", { key: "chat:2" })).toBeNull();
  });

  it("moves a booking in one step, and loses nothing when the new time is full", async () => {
    const id = (await reserve("19:00"))!;
    await reserve("21:00");
    expect(await reserve("21:00", { replace: id })).toBeNull();
    expect((await read(id)).status).toBe("scheduled");
    await db.query("update crm_bookings set calendar_sync = 'added' where id = $1", [id]);
    const moved = await reserve("19:30", { replace: id });
    expect(moved).toBeTruthy();
    expect(await read(id)).toEqual({ status: "rescheduled", calendar_sync: "remove" });
    await expect(reserve("23:00", { replace: id })).rejects.toThrow("no longer open");
    await expect(reserve("22:30", { replace: moved!, workspace: two })).rejects.toThrow("no longer open");
  });

  it("is closed to browsers", async () => {
    for (const role of ["anon", "authenticated"]) {
      const { rows } = await db.query<{ ok: boolean }>(
        "select has_function_privilege($1, 'reserve_booking(uuid,timestamptz,integer,integer,jsonb,uuid)', 'execute') or has_function_privilege($1, 'workspace_plan_usage(uuid,uuid)', 'execute') as ok", [role]);
      expect(rows[0].ok).toBe(false);
    }
  });

  it("raises only the paid plan's safety stop", async () => {
    const { rows } = await db.query<{ monthly_message_limit: number }>("select monthly_message_limit from workspace_subscriptions order by workspace_id");
    expect(rows.map((row) => row.monthly_message_limit)).toEqual([5000, 250]);
  });

  it("counts one conversation per customer per day, and texts the way carriers do", async () => {
    const add = (thread: string, content: string, extra = "", when = "now()") => db.exec(
      `insert into inbox_messages (workspace_id, thread_id, direction, content, metadata, created_at) values ('${one}', '${thread}', 'outbound', '${content}', '{${extra}}', ${when})`);
    const ai = '"isAiGenerated": true';
    await add(chat, "hi", ai);
    await add(chat, "again", ai);
    await add(chat, "yesterday", ai, "now() - interval '1 day'");
    await add(chat, "last period", ai, "now() - interval '10 days'");
    await add(chat, "typed by a person");
    await add(texts, "a".repeat(160), '"is_ai_generated": true');
    await add(texts, "a".repeat(161));
    await add(texts, `${"a".repeat(70)}😀`);
    const { rows } = await db.query<{ usage: unknown }>("select workspace_plan_usage($1, $2) as usage", [one, chat]);
    expect(rows[0].usage).toEqual({ conversations: 3, sms_segments: 5, thread_counted: true });
  });
});
