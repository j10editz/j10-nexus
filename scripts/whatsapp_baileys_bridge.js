const fs = require('fs');
const path = require('path');
const pino = require('pino');
const QRCode = require('qrcode');
const { default: makeWASocket, useMultiFileAuthState, DisconnectReason } = require('@whiskeysockets/baileys');

const authDir = path.join(__dirname, '..', 'baileys_auth_info');
if (!fs.existsSync(authDir)) {
  fs.mkdirSync(authDir, { recursive: true });
}

// Read .env.local for Gemini API key
const envPath = path.join(__dirname, '..', '.env.local');
const env = {};
if (fs.existsSync(envPath)) {
  const content = fs.readFileSync(envPath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx !== -1) {
      env[line.slice(0, eqIdx).trim()] = line.slice(eqIdx + 1).trim();
    }
  }
}
const GEMINI_KEY = env.GEMINI_API_KEY || process.env.GEMINI_API_KEY;

const stateFilePath = path.join(authDir, 'qr_state.json');

function saveState(state) {
  try {
    fs.writeFileSync(stateFilePath, JSON.stringify(state, null, 2));
  } catch (err) {
    console.error('[Baileys] Error saving state:', err);
  }
}

// Initial state
saveState({
  status: 'initializing',
  qr: null,
  qrSvg: null,
  connected: false,
  user: null,
  updatedAt: Date.now(),
});

console.log('[Baileys Bridge] Starting genuine WhatsApp Web multi-device client...');
console.log('[Baileys Bridge] Gemini AI Key present:', Boolean(GEMINI_KEY));

async function generateAIReply(userText, userName) {
  if (!GEMINI_KEY) {
    return `Hello ${userName || 'there'}! I am your J10 NEXUS WhatsApp AI Receptionist. How can I assist your business today?`;
  }

  const systemInstruction = `You are the J10 NEXUS 24/7 AI Business Receptionist and Concierge on WhatsApp.
You speak on behalf of J10 NEXUS, an enterprise AI platform that provides automated client receptionists, CRM integrations, and omnichannel messaging.
Your tone is professional, warm, executive, and helpful.
Keep replies concise (2-4 sentences max), polite, and direct.
Never output raw markdown like asterisks or hashtags that look broken. Use clean, plain text or simple bullet points.`;

  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent?key=${GEMINI_KEY}`;
    const body = {
      contents: [
        {
          role: 'user',
          parts: [{ text: `User message from "${userName}": "${userText}"` }],
        },
      ],
      systemInstruction: {
        parts: [{ text: systemInstruction }],
      },
      generationConfig: {
        temperature: 0.7,
        maxOutputTokens: 250,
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
    console.warn('[Baileys Bridge] Gemini generation error, using fallback:', err.message);
  }

  return `Hello ${userName || 'there'}! Thank you for reaching out to J10 NEXUS. How can our AI assistant help your business today?`;
}

async function startSock() {
  const { state, saveCreds } = await useMultiFileAuthState(authDir);

  const sock = makeWASocket({
    auth: state,
    printQRInTerminal: false,
    logger: pino({ level: 'silent' }),
    browser: ['J10 NEXUS', 'Desktop', '2.0.0'],
    connectTimeoutMs: 60000,
    keepAliveIntervalMs: 30000,
  });

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', async (update) => {
    const { connection, lastDisconnect, qr } = update;

    if (qr) {
      console.log('[Baileys Bridge] Received real WhatsApp Web QR pairing token!');
      try {
        const qrSvg = await QRCode.toString(qr, {
          type: 'svg',
          margin: 1,
          color: {
            dark: '#25D366',
            light: '#00000000',
          },
        });

        saveState({
          status: 'qr_ready',
          qr,
          qrSvg,
          connected: false,
          user: null,
          updatedAt: Date.now(),
        });
      } catch (err) {
        console.error('[Baileys Bridge] Failed to render QR SVG:', err);
      }
    }

    if (connection === 'close') {
      const statusCode = lastDisconnect?.error?.output?.statusCode;
      const shouldReconnect = statusCode !== DisconnectReason.loggedOut;
      console.log(`[Baileys Bridge] Connection closed (status: ${statusCode}). Reconnect: ${shouldReconnect}`);

      saveState({
        status: 'disconnected',
        qr: null,
        qrSvg: null,
        connected: false,
        user: null,
        updatedAt: Date.now(),
      });

      if (shouldReconnect) {
        setTimeout(startSock, 3000);
      }
    } else if (connection === 'open') {
      const userJid = sock.user?.id || '';
      const userPhone = userJid.split(':')[0] || userJid.split('@')[0];
      console.log(`[Baileys Bridge] Connected successfully as: +${userPhone}!`);

      saveState({
        status: 'connected',
        qr: null,
        qrSvg: null,
        connected: true,
        user: {
          phone: `+${userPhone}`,
          name: sock.user?.name || 'WhatsApp Business',
        },
        updatedAt: Date.now(),
      });
    }
  });

  // Handle incoming messages for AI Receptionist
  sock.ev.on('messages.upsert', async (m) => {
    const msg = m.messages[0];
    if (!msg || msg.key.fromMe || !msg.message) return;

    const fromJid = msg.key.remoteJid;
    const body = msg.message.conversation || msg.message.extendedTextMessage?.text || '';
    if (!body || !fromJid) return;

    const isGroup = fromJid.endsWith('@g.us');
    // For groups: only reply if mentioned or triggered by keyword/command
    if (isGroup) {
      const isMentioned = body.toLowerCase().includes('nexus') || body.toLowerCase().includes('ai') || body.startsWith('/');
      if (!isMentioned) {
        return; // Silent observer in group chats unless spoken to
      }
    }

    const senderName = msg.pushName || fromJid.split('@')[0];
    console.log(`[Baileys Bridge] Incoming WhatsApp message from ${senderName} (${fromJid}): "${body}"`);

    try {
      // 1. Send typing indicator
      await sock.sendPresenceUpdate('composing', fromJid);

      // 2. Generate Gemini 3.8 Flash AI Receptionist reply
      const reply = await generateAIReply(body, senderName);

      // 3. Dispatch reply back to customer
      console.log(`[Baileys Bridge] Dispatching AI reply to ${fromJid}: "${reply.slice(0, 80)}..."`);
      await sock.sendMessage(fromJid, { text: reply });

      // 4. Reset typing state
      await sock.sendPresenceUpdate('paused', fromJid);
    } catch (err) {
      console.error('[Baileys Bridge] Error processing incoming WhatsApp message:', err);
    }
  });

  return sock;
}

startSock().catch((err) => {
  console.error('[Baileys Bridge] Fatal startup error:', err);
});
