
import express from 'express';
import makeWASocket, {
  useMultiFileAuthState,
  DisconnectReason
} from '@whiskeysockets/baileys';

import P from 'pino';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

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

// ===============================
// WEBSITE
// ===============================

app.get('/', (req, res) => {
  res.sendFile(PAIR_PAGE);
});

app.get('/api/status', (req, res) => {
  res.json({
    bot: 'HASHI X MD MINI BOT',
    connected: Boolean(sock?.user),
    name: sock?.user?.name || null
  });
});

// ===============================
// PAIRING SYSTEM
// ===============================

app.post('/api/pair', async (req, res) => {

  const number = String(req.body.number || '').replace(/\D/g, '');

  if (!/^[0-9]{10,15}$/.test(number)) {
    return res.status(400).json({
      error: 'Invalid phone number. Use country code.'
    });
  }

  if (sock?.user) {
    return res.status(409).json({
      error: 'Bot is already connected.'
    });
  }

  if (pairingInProgress) {
    return res.status(409).json({
      error: 'Another pairing request is processing.'
    });
  }

  if (Date.now() < pairCooldown) {
    return res.status(429).json({
      error: 'Please wait before trying again.'
    });
  }

  pairingInProgress = true;
  pairCooldown = Date.now() + 30000;

  try {

    if (!fs.existsSync(SESSION_DIR)) {
      fs.mkdirSync(SESSION_DIR, { recursive: true });
    }

    const { state } = await useMultiFileAuthState(SESSION_DIR);

    if (state.creds.registered) {
      return res.status(409).json({
        error: 'Existing session found. Check bot status.'
      });
    }

    await startBot();

    const code = await sock.requestPairingCode(number);

    res.json({
      success: true,
      bot: 'HASHI X MD',
      code: code
    });

  } catch (error) {

    console.error('PAIR ERROR:', error);

    res.status(500).json({
      error: 'Pairing failed. Please check server logs.'
    });

  } finally {
    pairingInProgress = false;
  }

});

// ===============================
// BOT START
// ===============================

async function startBot() {

  if (connecting || sock?.user) return;

  connecting = true;

  try {

    fs.mkdirSync(SESSION_DIR, { recursive: true });

    const { state, saveCreds } =
      await useMultiFileAuthState(SESSION_DIR);

    sock = makeWASocket({
      auth: state,
      logger: P({ level: 'silent' }),
      browser: ['HASHI X MD', 'Chrome', '1.0.0'],
      markOnlineOnConnect: false,
      syncFullHistory: false
    });

    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('connection.update', async (update) => {

      const { connection, lastDisconnect } = update;

      if (connection === 'open') {

        connecting = false;

        console.log('============================');
        console.log(' HASHI X MD CONNECTED!');
        console.log('============================');

      }

      if (connection === 'close') {

        connecting = false;
        sock = null;

        const statusCode =
          lastDisconnect?.error?.output?.statusCode;

        console.log('Connection closed:', statusCode);

        if (statusCode !== DisconnectReason.loggedOut) {

          clearTimeout(reconnectTimer);

          reconnectTimer = setTimeout(() => {
            startBot();
          }, 5000);

        } else {

          console.log('Session logged out. New pairing required.');

        }

      }

    });

    // ===============================
    // MESSAGE HANDLER
    // ===============================

    sock.ev.on('messages.upsert', async ({ messages }) => {

      for (const msg of messages) {

        try {

          if (!msg.message || msg.key.fromMe) continue;

          const jid = msg.key.remoteJid;

          if (!jid || jid === 'status@broadcast') continue;

          const text =
            msg.message.conversation ||
            msg.message.extendedTextMessage?.text ||
            msg.message.imageMessage?.caption ||
            msg.message.videoMessage?.caption ||
            '';

          if (!text.startsWith('.')) continue;

          const args = text.trim().split(/\s+/);
          const command = args[0].slice(1).toLowerCase();

          switch (command) {

            case 'menu':

              await sock.sendMessage(jid, {
                text: `
╭━━〔 HASHI X MD 〕━━╮
┃
┃  👑 MINI WHATSAPP BOT
┃
┃  .menu
┃  .alive
┃  .ping
┃  .jid
┃
╰━━━━━━━━━━━━━━━━━━╯

⚡ POWERED BY HASHI X MD
`
              });

              break;

            case 'alive':

              await sock.sendMessage(jid, {
                text: '✅ HASHI X MD MINI BOT IS ALIVE!'
              });

              break;

            case 'ping': {

              const start = Date.now();

              await sock.sendMessage(jid, {
                text: `🏓 PONG: ${Date.now() - start}ms`
              });

              break;
            }

            case 'jid':

              await sock.sendMessage(jid, {
                text: `📌 JID: ${jid}`
              });

              break;

            default:
              break;

          }

        } catch (error) {

          console.error('MESSAGE ERROR:', error.message);

        }

      }

    });

  } catch (error) {

    connecting = false;

    console.error('BOT START ERROR:', error);

    throw error;

  }

}

// ===============================
// SERVER
// ===============================

app.listen(PORT, () => {

  console.log('==============================');
  console.log(' HASHI X MD MINI BOT');
  console.log(' SERVER PORT:', PORT);
  console.log('==============================');

  if (fs.existsSync(SESSION_DIR)) {
    startBot().catch(console.error);
  }

});
