/**
 * PILOT ONLY. Links one test number to one workspace through WhatsApp Web.
 * This is unofficial: WhatsApp can ban the number. Customers use the Meta Cloud API.
 *
 * .env.local: WHATSAPP_WEB_WORKSPACE_ID      workspace that owns the session
 *             WHATSAPP_WEB_ALLOWED_NUMBERS   optional, comma separated; only these get AI replies
 * Run: node scripts/whatsapp_baileys_bridge.mjs
 */
import fs from "node:fs";
import { createRequire } from "node:module";
import { createClient } from "@supabase/supabase-js";
import * as baileys from "@whiskeysockets/baileys";
import pino from "pino";
import QRCode from "qrcode";
import { clearSession, loadSupabaseAuthState, writeBridgeState } from "../lib/whatsapp/web-session-store.mjs";

const { redactPii } = createRequire(import.meta.url)("./lib/redact-pii.js");
const envFile = new URL("../.env.local", import.meta.url);
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);

const {
  NEXT_PUBLIC_SUPABASE_URL: supabaseUrl,
  SUPABASE_SECRET_KEY: supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY,
  WHATSAPP_WEB_WORKSPACE_ID: workspaceId,
  GEMINI_API_KEY: geminiKey,
} = process.env;
const allowed = new Set(
  (process.env.WHATSAPP_WEB_ALLOWED_NUMBERS ?? "").split(",").map((n) => n.replace(/\D/g, "")).filter(Boolean),
);

if (!supabaseUrl || !supabaseKey || !workspaceId) {
  console.error("[WhatsApp pilot] Missing Supabase settings or WHATSAPP_WEB_WORKSPACE_ID.");
  process.exit(1);
}

const logger = pino({ level: "silent" });
const supabase = createClient(supabaseUrl, supabaseKey, { auth: { persistSession: false } });
const report = (state) =>
  writeBridgeState(supabase, workspaceId, { connected: false, qrSvg: null, user: null, ...state }).catch((error) =>
    console.error("[WhatsApp pilot]", error.message),
  );

async function aiReply(text) {
  if (!geminiKey) return null;
  const response = await fetch(
    "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent",
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": geminiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: "You are a business receptionist. Reply in 2 to 4 short plain-text sentences." }] },
        contents: [{ role: "user", parts: [{ text: redactPii(text) }] }],
        generationConfig: { maxOutputTokens: 250 },
      }),
      signal: AbortSignal.timeout(20_000),
    },
  );
  const data = await response.json();
  return data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || null;
}

async function start() {
  const { state, saveCreds } = await loadSupabaseAuthState(supabase, workspaceId, baileys);
  const { version } = await baileys.fetchLatestWaWebVersion(); // WhatsApp refuses outdated versions (405)
  const sock = baileys.makeWASocket({
    version,
    auth: { creds: state.creds, keys: baileys.makeCacheableSignalKeyStore(state.keys, logger) },
    logger,
    browser: ["J10 NEXUS", "Desktop", "2.0.0"],
  });

  sock.ev.on("creds.update", () => saveCreds().catch((error) => console.error("[WhatsApp pilot]", error.message)));

  sock.ev.on("connection.update", async ({ connection, lastDisconnect, qr }) => {
    if (qr) {
      await report({ status: "qr_ready", qrSvg: await QRCode.toString(qr, { type: "svg", margin: 1 }) });
      console.log("[WhatsApp pilot] QR ready. Scan it in the dashboard.");
    }
    if (connection === "open") {
      const phone = `+${sock.user?.id.split(/[:@]/)[0]}`;
      await report({ status: "connected", connected: true, user: { phone, name: sock.user?.name ?? null } });
      console.log("[WhatsApp pilot] Connected.");
    }
    if (connection === "close") {
      const code = lastDisconnect?.error?.output?.statusCode;
      if (code === baileys.DisconnectReason.loggedOut) await clearSession(supabase, workspaceId);
      await report({ status: "disconnected" });
      console.log(`[WhatsApp pilot] Closed (${code}). Reconnecting.`);
      setTimeout(() => start().catch(fail), 3000);
    }
  });

  sock.ev.on("messages.upsert", async ({ messages, type }) => {
    if (type !== "notify") return;
    for (const { key, message } of messages) {
      const text = message?.conversation || message?.extendedTextMessage?.text;
      if (key.fromMe || !text) continue;
      const sender = [key.remoteJid, key.remoteJidAlt].find((jid) => jid?.endsWith("@s.whatsapp.net"));
      if (!sender || !allowed.has(sender.split(/[:@]/)[0])) continue;
      try {
        const reply = await aiReply(text);
        if (reply) await sock.sendMessage(key.remoteJid, { text: reply });
      } catch (error) {
        console.error("[WhatsApp pilot] Reply failed:", error.name);
      }
    }
  });
}

function fail(error) {
  console.error("[WhatsApp pilot] Fatal:", error.message);
  process.exit(1);
}

start().catch(fail);
