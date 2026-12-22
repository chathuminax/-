
import express from 'express';
import makeWASocket, {
  useMultiFileAuthState,
  DisconnectReason
} from '@whiskeysockets/baileys';
import P from 'pino';
import fs from 'fs';

const app = express();
app.use(express.json());

const PORT = process.env.PORT || 3000;
const PREFIX = '.';

let sock;
let connecting = false;
let pendingPair = null;
let pairCooldown = 0;
let reconnectTimer;

const SESSION = './session';

app.get('/', (req, res) => {
  res.send(`
    <h1>HASHI X MD MINI BOT</h1>
    <p>WhatsApp Bot Server is Running!</p>
    <p>Status: ${sock?.user ? 'Connected' : 'Waiting'}</p>
  `);
});

app.get('/api/status', (req, res) => {
  res.json({
    bot: 'HASHI X MD MINI BOT',
    connected: !!sock?.user,
    name: sock?.user?.name || null
  });
});

async function startBot() {
  if (connecting || sock?.user) return;

  connecting = true;

  try {
    const { state, saveCreds } =
      await useMultiFileAuthState(SESSION);

    sock = makeWASocket({
      auth: state,
      logger: P({ level: 'silent' }),
      browser: ['HASHI X MD', 'Chrome', '1.0.0'],
      markOnlineOnConnect: false,
      syncFullHistory: false
    });

    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('connection.update', async (update) => {
      const { connection, lastDisconnect, qr } = update;

      if (qr && pendingPair && !state.creds.registered) {
        const request = pendingPair;
        pendingPair = null;

        try {
          const code = await sock.requestPairingCode(
            request.number
          );

          request.resolve(code);
        } catch (error) {
          request.reject(error);
        }
      }

      if (connection === 'open') {
        connecting = false;
        console.log('HASHI X MD CONNECTED!');
      }

      if (connection === 'close') {
        connecting = false;
        sock = null;

        const statusCode =
          lastDisconnect?.error?.output?.statusCode;

        if (statusCode !== DisconnectReason.loggedOut) {
          clearTimeout(reconnectTimer);
          reconnectTimer = setTimeout(startBot, 5000);
        } else {
          console.log('Session logged out. New pairing required.');
        }
      }
    });

    sock.ev.on('messages.upsert', async ({ messages }) => {
      for (const msg of messages) {
        try {
          if (!msg.message || msg.key.fromMe) continue;

          const jid = msg.key.remoteJid;
          if (!jid || jid === 'status@broadcast') continue;

          const text =
            msg.message.conversation ||
            msg.message.extendedTextMessage?.text ||
            '';

          if (!text.startsWith(PREFIX)) continue;

          const command = text
            .slice(PREFIX.length)
            .trim()
            .split(/\s+/)[0]
            .toLowerCase();

          if (command === 'menu') {
            await sock.sendMessage(jid, {
              text: `
╭━━━〔 HASHI X MD 〕━━━╮
┃
┃  .menu
┃  .alive
┃  .ping
┃  .jid
┃
╰━━━━━━━━━━━━━━━━━━╯
              `
            });
          }

          else if (command === 'alive') {
            await sock.sendMessage(jid, {
              text: '✅ HASHI X MD MINI BOT IS ALIVE!'
            });
          }

          else if (command === 'ping') {
            const start = Date.now();

            await sock.sendMessage(jid, {
              text: `🏓 PONG! ${Date.now() - start}ms`
            });
          }

          else if (command === 'jid') {
            await sock.sendMessage(jid, {
              text: `JID: ${jid}`
            });
          }

        } catch (error) {
          console.error('Message error:', error.message);
        }
      }
    });

  } catch (error) {
    connecting = false;
    console.error('Bot error:', error);
    setTimeout(startBot, 5000);
  }
}

app.post('/api/pair', async (req, res) => {
  const number = String(req.body.number || '');

  if (!/^[0-9]{10,15}$/.test(number)) {
    return res.status(400).json({
      error: 'Enter a valid number with country code.'
    });
  }

  if (Date.now() < pairCooldown) {
    return res.status(429).json({
      error: 'Please wait before requesting another code.'
    });
  }

  if (pendingPair) {
    return res.status(409).json({
      error: 'A pairing request is already running.'
    });
  }

  try {
    const { state } =
      await useMultiFileAuthState(SESSION);

    if (state.creds.registered) {
      return res.status(409).json({
        error: 'Bot is already paired.'
      });
    }

    pairCooldown = Date.now() + 30000;

    const code = await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        pendingPair = null;
        reject(new Error('Pairing request timed out.'));
      }, 60000);

      pendingPair = {
        number,
        resolve: (value) => {
          clearTimeout(timeout);
          resolve(value);
        },
        reject: (error) => {
          clearTimeout(timeout);
          reject(error);
        }
      };

      startBot();
    });

    res.json({
      success: true,
      code
    });

  } catch (error) {
    pendingPair = null;

    res.status(500).json({
      error: error.message
    });
  }
});

app.listen(PORT, () => {
  console.log(`HASHI X MD SERVER: ${PORT}`);
  
  if (fs.existsSync(SESSION)) {
    startBot();
  }
});
