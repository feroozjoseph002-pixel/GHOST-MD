global.crypto = require('crypto').webcrypto;
const express = require('express');
const QRCode = require('qrcode');
const pino = require('pino');
const fs = require('fs');
const {
  default: makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion,
  Browsers
} = require('baileys');

const app = express();
app.use(express.urlencoded({ extended: true }));

let sock = null;
let qrImage = null;
let pairingCode = null;
let status = 'starting';
let lastError = '';

async function startBot() {
  try {
    const { state, saveCreds } = await useMultiFileAuthState('auth3');
    const { version } = await fetchLatestBaileysVersion();
    console.log('WA version:', version.join('.'));

    sock = makeWASocket({
      version,
      auth: state,
      logger: pino({ level: 'silent' }),
      browser: Browsers.ubuntu('Chrome'),
      printQRInTerminal: false
    });

    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('connection.update', async (update) => {
      const { connection, lastDisconnect, qr } = update;

      if (qr) {
        qrImage = await QRCode.toDataURL(qr);
        status = 'waiting_qr';
        console.log('QR mpya imetengenezwa');
      }

      if (connection === 'open') {
        status = 'open';
        qrImage = null;
        pairingCode = null;
        console.log('Bot imeunganishwa');
      }

      if (connection === 'close') {
        status = 'close';
        const code = lastDisconnect?.error?.output?.statusCode;
        lastError = lastDisconnect?.error?.message || '';
        console.log('Connection closed:', code, lastError);

        if (code === DisconnectReason.loggedOut) {
          fs.rmSync('auth3', { recursive: true, force: true });
          console.log('Session imefutwa, anza upya');
        }
        setTimeout(startBot, 3000);
      }
    });

    sock.ev.on('messages.upsert', async ({ messages }) => {
      const msg = messages[0];
      if (!msg.message || msg.key.fromMe) return;
      const from = msg.key.remoteJid;
      const text = msg.message.conversation ||
        msg.message.extendedTextMessage?.text || '';

      if (text.toLowerCase() === 'ping') {
        await sock.sendMessage(from, { text: 'Pong' });
      }
    });
  } catch (e) {
    lastError = e.message;
    console.error('startBot error:', e);
    setTimeout(startBot, 5000);
  }
}

app.get('/', (req, res) => {
  res.send(`
    <html><head><meta name="viewport" content="width=device-width, initial-scale=1"></head>
    <body style="font-family:sans-serif;text-align:center;padding:20px">
      <h2>WhatsApp Bot</h2>
      <p>Status: <b>${status}</b></p>
      <p style="color:red">${lastError}</p>
      ${pairingCode ? `<h1>${pairingCode}</h1>` : ''}
      ${qrImage ? `<img src="${qrImage}" width="280">` : ''}
      <form method="POST" action="/pair">
        <input name="phone" placeholder="2557XXXXXXXX" style="padding:10px;font-size:16px">
        <button style="padding:10px">Pata pairing code</button>
      </form>
      <p><a href="/">Refresh</a></p>
    </body></html>
  `);
});

app.post('/pair', async (req, res) => {
  try {
    const phone = req.body.phone.replace(/\D/g, '');
    pairingCode = await sock.requestPairingCode(phone);
    console.log('Pairing code:', pairingCode);
  } catch (e) {
    lastError = e.message;
    console.error('Pairing error:', e);
  }
  res.redirect('/');
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log('Server on', PORT));
startBot();
