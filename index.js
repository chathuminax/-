
import express from 'express';
import makeWASocket, {
  useMultiFileAuthState,
  DisconnectReason
} from '@whiskeysockets/baileys';

import P from 'pino';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

import config from './config.js';
import { handleCommand } from './commands.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;

const SESSION_DIR = path.join(__dirname, 'session');
const PAIR_PAGE = path.join(__dirname, 'pair.html');

app.use(express.json({ limit: '10kb' }));

let sock = null;
let connecting = false;
let pairingInProgress = false;
let pairCooldown = 0;
let reconnectTimer = null;

// ==============================
// WEBSITE
// ==============================

app.get('/', (req, res) => {
  res.sendFile(PAIR_PAGE);
});

app.get('/api/status', (req, res) => {
  res.json({
    bot: config.botName,
    version: config.version,
    connected: Boolean(sock?.user),
    name: sock?.user?.name || null
  });
});

// ==============================
// PAIRING API
// ==============================

app.post('/api/pair', async (req, res) => {

  const number = String(req.body.number || '')
    .replace(/\D/g, '');

  if (!/^[0-9]{10,15}$/.test(number)) {
    return res.status(400).json({
      error: 'Enter a valid number with country code.'
    });
  }

  if (sock?.user) {
    return res.status(409).json({
      error: 'Bot is already connected.'
    });
  }

  if (pairingInProgress) {
    return res.status(409).json({
      error: 'Pairing request already running.'
    });
  }

  if (Date.now() < pairCooldown) {
    return res.status(429).json({
      error: 'Please wait before requesting again.'
    });
  }

  pairingInProgress = true;
  pairCooldown = Date.now() + 30000;

  try {

    await startBot();

    if (!sock || sock.user) {
      throw new Error('WhatsApp socket is unavailable.');
    }

    const { state } = await useMultiFileAuthState(SESSION_DIR);

    if (state.creds.registered) {
      return res.status(409).json({
        error: 'A WhatsApp session already exists.'
      });
    }

    const code = await sock.requestPairingCode(number);

    return res.json({
      success: true,
      bot: config.botName,
      code
    });

  } catch (error) {

    console.error('PAIR ERROR:', error);

    return res.status(500).json({
      error: error.message
    });

  } finally {
    pairingInProgress = false;
  }

});

// ==============================
// START WHATSAPP
// ==============================

async function startBot() {

  if (connecting || sock?.user) return;

  connecting = true;

  try {

    fs.mkdirSync(SESSION_DIR, { recursive: true });

    const { state, saveCreds } =
      await useMultiFileAuthState(SESSION_DIR);

    const socket = makeWASocket({
      auth: state,
      logger: P({ level: 'silent' }),
      browser: ['HASHI X MD', 'Chrome', '1.0.0'],
      markOnlineOnConnect: false,
      syncFullHistory: false
    });

    sock = socket;

    socket.ev.on('creds.update', saveCreds);

    socket.ev.on('connection.update', ({ connection, lastDisconnect }) => {

      if (connection === 'open') {

        connecting = false;

        console.log('================================');
        console.log(`${config.botName} CONNECTED!`);
        console.log('================================');

      }

      if (connection === 'close') {

        connecting = false;

        if (sock === socket) {
          sock = null;
        }

        const statusCode =
          lastDisconnect?.error?.output?.statusCode;

        console.log('WhatsApp disconnected:', statusCode);

        if (statusCode !== DisconnectReason.loggedOut) {

          clearTimeout(reconnectTimer);

          reconnectTimer = setTimeout(() => {
            startBot().catch(console.error);
          }, 5000);

        } else {

          console.log('Session logged out. Pair again.');

        }

      }

    });

    // ==============================
    // MESSAGE HANDLER
    // ==============================

    socket.ev.on('messages.upsert', async ({ messages }) => {

      for (const msg of messages) {

        try {

          if (!msg.message || msg.key.fromMe) continue;

          const jid = msg.key.remoteJid;

          if (!jid || jid === 'status@broadcast') continue;

          const message =
            msg.message.conversation ||
            msg.message.extendedTextMessage?.text ||
            msg.message.imageMessage?.caption ||
            msg.message.videoMessage?.caption ||
            '';

          if (!message.startsWith(config.prefix)) continue;

          const args = message.trim().split(/\s+/);

          const command = args.shift()
            .slice(config.prefix.length)
            .toLowerCase();

          await handleCommand(
            socket,
            msg,
            command,
            args
          );

        } catch (error) {

          console.error('COMMAND ERROR:', error);

        }

      }

    });

  } catch (error) {

    connecting = false;

    sock = null;

    console.error('BOT START ERROR:', error);

    throw error;

  }

}

// ==============================
// START SERVER
// ==============================

app.listen(PORT, () => {

  console.log('================================');
  console.log(config.botName);
  console.log('Server running on port:', PORT);
  console.log('================================');

  if (fs.existsSync(SESSION_DIR)) {
    startBot().catch(console.error);
  }

});
