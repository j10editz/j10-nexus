const fs = require('fs');
const path = require('path');

// 1. Read environment variables from .env.local
const envPath = path.join(__dirname, '..', '.env.local');
const env = {};
if (fs.existsSync(envPath)) {
  const content = fs.readFileSync(envPath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx !== -1) {
      const key = line.slice(0, eqIdx).trim();
      const val = line.slice(eqIdx + 1).trim();
      env[key] = val;
    }
  }
}

const BOT_TOKEN = env.TELEGRAM_BOT_TOKEN || process.env.TELEGRAM_BOT_TOKEN;
const GEMINI_KEY = env.GEMINI_API_KEY || process.env.GEMINI_API_KEY;
const WEBHOOK_SECRET = env.TELEGRAM_WEBHOOK_SECRET || 'j10_telegram_webhook_secret_2026';

if (!BOT_TOKEN) {
  console.error('[Telegram Daemon] Fatal: TELEGRAM_BOT_TOKEN is missing.');
  process.exit(1);
}

console.log('[Telegram Daemon] Starting J10 Telegram Bot Polling Daemon...');
console.log('[Telegram Daemon] Bot Token prefix:', BOT_TOKEN.slice(0, 15) + '...');
console.log('[Telegram Daemon] Gemini AI Key present:', Boolean(GEMINI_KEY));

let offset = 0;
let isRunning = true;

async function callTelegram(method, body = {}) {
  const url = `https://api.telegram.org/bot${BOT_TOKEN}/${method}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return res.json();
}

async function generateAIReply(userText, userName) {
  if (!GEMINI_KEY) {
    return `Hello ${userName || 'there'}! I am your J10 NEXUS AI Receptionist. How can I assist you with your business today?`;
  }

  const systemInstruction = `You are the J10 NEXUS 24/7 AI Business Receptionist and Concierge.
You speak on behalf of J10 NEXUS, an enterprise AI platform that provides automated client receptionists, CRM integrations, and omnichannel messaging (Telegram, WhatsApp, SMS, Web).
Your tone is professional, warm, executive, and helpful.
Keep replies concise (2-4 sentences max), polite, and direct.
Never output raw markdown like asterisks or hashtags that look broken. Use clean, plain text or simple bullet points.`;

  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent?key=${GEMINI_KEY}`;
    const body = {
      system_instruction: { parts: [{ text: systemInstruction }] },
      contents: [{ role: 'user', parts: [{ text: `User (${userName || 'Visitor'}): ${userText}` }] }],
      generationConfig: {
        temperature: 0.6,
        maxOutputTokens: 500,
      },
    };

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    const data = await res.json();
    const candidateText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (candidateText && typeof candidateText === 'string') {
      return candidateText.trim();
    }
  } catch (err) {
    console.warn('[Telegram Daemon] Gemini generation error, using fallback:', err.message);
  }

  return `Hello ${userName || 'there'}! I received your message. As your J10 NEXUS AI Receptionist, I am here to assist with services, appointments, or questions. What would you like help with?`;
}

async function handleUpdate(update) {
  const msg = update.message || update.edited_message;
  if (!msg || !msg.chat || !msg.chat.id) return;

  const chatId = msg.chat.id;
  const text = (msg.text || '').trim();
  const fromName = [msg.from?.first_name, msg.from?.last_name].filter(Boolean).join(' ') || msg.from?.username || 'Client';

  console.log(`[Telegram Daemon] Received message from ${fromName} (${chatId}): "${text}"`);

  // Send "typing..." action so Telegram UI shows the bot is preparing a response
  void callTelegram('sendChatAction', { chat_id: chatId, action: 'typing' }).catch(() => {});

  let replyText = '';

  if (text.startsWith('/start')) {
    replyText = `👋 Hello ${fromName}!\n\nWelcome to J10 NEXUS AI!\n\nI am your 24/7 AI Receptionist & Business Assistant. I help automatically qualify inbound leads, schedule appointments, and assist clients anytime.\n\nHow can I help you today? Feel free to ask a question or explore our services!`;
  } else {
    replyText = await generateAIReply(text, fromName);
  }

  console.log(`[Telegram Daemon] Sending reply to ${chatId}: "${replyText.slice(0, 80)}..."`);
  const sendRes = await callTelegram('sendMessage', {
    chat_id: chatId,
    text: replyText,
  });

  if (sendRes.ok) {
    console.log(`[Telegram Daemon] Successfully delivered reply to ${fromName} (msg ID: ${sendRes.result?.message_id})`);
  } else {
    console.error(`[Telegram Daemon] Failed to send message:`, sendRes.description);
  }

  // Forward to local Next.js webhook if server is up
  try {
    await fetch('http://localhost:3000/api/webhooks/telegram', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-telegram-bot-api-secret-token': WEBHOOK_SECRET,
      },
      body: JSON.stringify(update),
    }).catch(() => {});
  } catch {
    // Non-blocking
  }
}

async function poll() {
  // Ensure webhook is cleared so getUpdates receives updates
  try {
    const delRes = await callTelegram('deleteWebhook', { drop_pending_updates: false });
    console.log('[Telegram Daemon] deleteWebhook status:', delRes.description || (delRes.ok ? 'OK' : 'Error'));
  } catch (err) {
    console.warn('[Telegram Daemon] deleteWebhook warning:', err.message);
  }

  console.log('[Telegram Daemon] Polling loop active. Listening for new messages...');

  while (isRunning) {
    try {
      const res = await callTelegram('getUpdates', {
        offset,
        timeout: 20,
        allowed_updates: ['message', 'edited_message'],
      });

      if (res.ok && Array.isArray(res.result)) {
        for (const update of res.result) {
          offset = update.update_id + 1;
          await handleUpdate(update);
        }
      } else {
        await new Promise((r) => setTimeout(r, 2000));
      }
    } catch (err) {
      console.warn('[Telegram Daemon] Poll error:', err.message);
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
}

poll().catch(console.error);

process.on('SIGINT', () => {
  console.log('[Telegram Daemon] Stopping...');
  isRunning = false;
  process.exit(0);
});
