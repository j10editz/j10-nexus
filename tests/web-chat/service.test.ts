import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const answer = vi.hoisted(() => vi.fn());
const alert = vi.hoisted(() => vi.fn());
vi.mock("server-only", () => ({}));
vi.mock("@/lib/ai/whatsapp-assistant", () => ({ generateAndSendWhatsAppAIResponse: answer }));
vi.mock("@/lib/notifications/owner-alerts", () => ({ alertWorkspaceOwners: alert }));

import { chatPath, chatRange } from "@/lib/web-chat/link";
import { openChat, readReach, receiveChat } from "@/lib/web-chat/service";

const chat = { id: "c", workspaceId: "w", business: "Glow", privacyUrl: "/privacy", services: ["Haircut"] };
const visitor = "a".repeat(64);
const key = "11111111-1111-4111-8111-111111111111";

/** Answers each query by table and records what was written. */
function database({ known = false, thread = null as object | null, messages = 0, threads = 0, duplicate = false } = {}) {
  const written: Array<{ table: string; row: Record<string, unknown> }> = [];
  const from = (table: string) => {
    let verb = "read";
    let counting = false;
    const result = () => {
      if (counting) return { count: table === "inbox_threads" ? threads : messages, error: null };
      if (verb === "insert") {
        if (table === "inbox_messages" && duplicate) return { data: null, error: { code: "23505", message: "duplicate" } };
        return { data: { id: `new-${table}`, contact_id: "new-contacts", metadata: {}, unread_count: 0 }, error: null };
      }
      if (verb === "read" && table === "contacts") return { data: known ? [{ id: "real-customer" }] : [], error: null };
      return { data: thread, error: null };
    };
    const query: Record<string, unknown> = new Proxy({}, {
      get: (_, name: string) => {
        if (name === "then") return (done: (value: unknown) => void) => done(result());
        return (...args: [Record<string, unknown>, { head?: boolean }?]) => {
          if (name === "select" && args[1]?.head) counting = true;
          if (name === "insert" || name === "update" || name === "delete") {
            verb = name;
            if (name !== "delete") written.push({ table, row: args[0] });
          }
          return query;
        };
      },
    });
    return query;
  };
  return { client: { from } as never, written };
}

beforeEach(() => {
  answer.mockReset().mockResolvedValue({ deliveryStatus: "sent" });
  alert.mockReset();
});

describe("website chat", () => {
  it("reads a phone number or an email, and nothing else", () => {
    expect(readReach("(305) 555-0177")).toEqual({ phone: "+13055550177" });
    expect(readReach("+44 20 7946 0958")).toEqual({ phone: "+442079460958" });
    expect(readReach(" Ana@Example.com ")).toEqual({ email: "ana@example.com" });
    for (const bad of ["", "call me", "12345", "ana@", "305-555-0177 or 1=1"]) expect(readReach(bad)).toBeNull();
  });

  it("never joins a visitor to the customer whose number they typed", async () => {
    const { client, written } = database({ known: true });
    await receiveChat(client, chat, { visitor, key, text: "hi", name: "Ana", reach: "305-555-0177" });
    const contact = written.find((item) => item.table === "contacts")!.row;
    expect(contact.name).toBe("Ana");
    expect(contact).not.toHaveProperty("phone");
    const thread = written.find((item) => item.table === "inbox_threads")!.row;
    expect(thread.contact_id).toBe("new-contacts");
    expect(thread.metadata).toMatchObject({ visitorContact: "+13055550177" });
    expect(JSON.stringify(written)).not.toContain(visitor);
  });

  it("saves a new number on the new contact, and answers as website chat", async () => {
    const { client, written } = database();
    await receiveChat(client, chat, { visitor, key, text: "hi", name: "Ana", reach: "305-555-0177" });
    expect(written[0].row).toMatchObject({ phone: "+13055550177", source: "webchat" });
    expect(answer).toHaveBeenCalledWith(expect.objectContaining({ channel: "webchat", inboundText: "hi" }));
  });

  it("sends a quote request to the owner, never to the AI", async () => {
    const { client, written } = database();
    const person = { visitor, key, name: "Ana", reach: "305-555-0177" };
    await receiveChat(client, chat, { ...person, text: "Long hair", quote: { service: "Haircut" } });
    expect(written.find((item) => item.table === "inbox_messages")!.row.content).toBe("Quote request: Haircut\nLong hair");
    expect(answer).not.toHaveBeenCalled();
    expect(alert).toHaveBeenCalledWith(client, expect.objectContaining({ title: "New quote request" }));
    // Alerts leave J10, so they never carry what the customer wrote.
    expect(JSON.stringify(alert.mock.calls[0][1])).not.toMatch(/Ana|0177|Long hair/);

    const other = database();
    await receiveChat(other.client, chat, { ...person, text: "Hi", quote: { service: "Something made up" } });
    expect(other.written.find((item) => item.table === "inbox_messages")!.row.content).toBe("Quote request\nHi");
    await expect(receiveChat(client, chat, { ...person, text: " ", quote: { service: "Haircut" } })).rejects.toThrow("message");
  });

  it("asks who is writing before it saves anything", async () => {
    const { client, written } = database();
    await expect(receiveChat(client, chat, { visitor, key, text: "hi", reach: "a@b.co" })).rejects.toThrow("name");
    await expect(receiveChat(client, chat, { visitor, key, text: "hi", name: "Ana", reach: "x" })).rejects.toThrow("phone number or an email");
    await expect(receiveChat(client, chat, { visitor: "short", key, text: "hi" })).rejects.toThrow("Reload");
    expect(written).toEqual([]);
  });

  it("stops floods", async () => {
    await expect(receiveChat(database({ threads: 60 }).client, chat, { visitor, key, text: "hi", name: "Ana", reach: "a@b.co" })).rejects.toMatchObject({ status: 429 });
    const old = { id: "t", contact_id: "c", metadata: {}, unread_count: 0 };
    await expect(receiveChat(database({ thread: old, messages: 40 }).client, chat, { visitor, key, text: "hi" })).rejects.toMatchObject({ status: 429 });
    expect(answer).not.toHaveBeenCalled();
  });

  it("answers a repeated message once, and tells the team when no reply goes out", async () => {
    const old = { id: "t", contact_id: "c", metadata: {}, unread_count: 0 };
    await receiveChat(database({ thread: old, duplicate: true }).client, chat, { visitor, key, text: "hi" });
    expect(answer).not.toHaveBeenCalled();
    answer.mockRejectedValue(new Error("down"));
    await receiveChat(database({ thread: old }).client, chat, { visitor, key, text: "hi" });
    expect(alert).toHaveBeenCalledOnce();
  });

  it("does not look up an address that is not a chat", async () => {
    expect(await openChat({ from: () => { throw new Error("queried"); } } as never, "nope")).toBeNull();
  });

  describe("short address", () => {
    const id = "2852561e-5b32-4439-9846-f567870e707d";
    const row = { web_chat_id: id, web_chat_on: true, workspace_id: "w", business_name: "Glow", services: [], workspaces: null };
    const find = (rows: object[], used: unknown[] = []) => {
      const query: Record<string, unknown> = { select: () => query, gte: (_: string, value: string) => (used.push(value), query), lte: (_: string, value: string) => (used.push(value), query), limit: async () => ({ data: rows, error: null }) };
      return { from: () => query } as never;
    };

    it("carries the business name and the code", () => {
      expect(chatPath(id, "Peluquería Ñandú & Co.")).toBe("/chat/peluqueria-nandu-co-2852561e");
      expect(chatPath(id, "美容院")).toBe("/chat/2852561e");
      for (const name of ["Glow", "A very long business name that keeps going", "", "Dead Beef"]) {
        expect(chatRange(chatPath(id, name).slice("/chat/".length))?.from).toBe("2852561e-0000-0000-0000-000000000000");
      }
    });

    it("opens the same chat as the full id", async () => {
      const used: unknown[] = [];
      expect((await openChat(find([row], used), "glow-2852561e"))?.id).toBe(id);
      expect(used).toEqual(["2852561e-0000-0000-0000-000000000000", "2852561e-ffff-ffff-ffff-ffffffffffff"]);
      expect((await openChat(find([row]), id))?.id).toBe(id);
    });

    it("opens nothing when two businesses share the code or the chat is off", async () => {
      expect(await openChat(find([row, { ...row, web_chat_id: "2852561e-1" }]), "glow-2852561e")).toBeNull();
      expect(await openChat(find([{ ...row, web_chat_on: false }]), "glow-2852561e")).toBeNull();
    });
  });

  it("is off until the business turns it on", () => {
    const sql = readFileSync("supabase/migrations/20270102_website_chat.sql", "utf8");
    expect(sql).toContain("web_chat_on boolean not null default false");
  });
});
