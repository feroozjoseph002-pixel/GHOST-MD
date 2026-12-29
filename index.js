global.crypto = require('crypto').webcrypto;const express = require('express');
const fs = require('fs');
const QRCode = require('qrcode');
const {
  default: makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion,
  Browsers
} = require('@whiskeysockets/baileys');

let settings = {};
try { settings = JSON.parse(fs.readFileSync('./settings.json', 'utf8')); } catch {}
const prefix = settings.prefix || '.';

const app = express();
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

let sock = null;
let currentQR = null;
let pairingCode = null;
let connectionStatus = 'starting';

app.get('/', async (req, res) => {
  let qrImg = '<p>QR inakuja, subiri...</p>';
  if (currentQR) {
    const dataUrl = await QRCode.toDataURL(currentQR);
    qrImg = `<img src="${dataUrl}" width="280">`;
  }
  if (connectionStatus === 'open') qrImg = '<h2>✅ Bot imeconnect</h2>';

  res.send(`
    <html><head><meta name="viewport" content="width=device-width, initial-scale=1">
    <title>GHOST-MD</title></head>
    <body style="font-family:sans-serif;text-align:center;background:#111;color:#fff;padding:20px">
      <h1>👻 GHOST-MD</h1>
      <p>Status: <b>${connectionStatus}</b></p>
      ${qrImg}
      ${pairingCode ? `<h2>Pairing code: ${pairingCode}</h2>` : ''}
      <form method="POST" action="/pair" style="margin-top:20px">
        <input name="phone" placeholder="2557XXXXXXXX" style="padding:10px">
        <button style="padding:10px">Pata pairing code</button>
      </form>
      <script>setTimeout(() => location.reload(), 10000)</script>
    </body></html>
  `);
});

app.post('/pair', async (req, res) => {
  const phone = (req.body.phone || '').replace(/\D/g, '');
  if (!phone) return res.send('Weka namba');
  if (!sock) return res.send('Bot bado inawaka, subiri');
  if (sock.authState.creds.registered) return res.send('Bot tayari imeconnect');
  try {
    pairingCode = await sock.requestPairingCode(phone);
    res.redirect('/');
  } catch (e) {
    res.send('Error: ' + e.message);
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log('Dashboard iko port', PORT));

function getText(msg) {
  return msg.message?.conversation ||
    msg.message?.extendedTextMessage?.text ||
    msg.message?.imageMessage?.caption ||
    msg.message?.videoMessage?.caption || '';
}

async function handleCommand(m, text) {
  const chat = m.key.remoteJid;
  const reply = (t) => sock.sendMessage(chat, { text: t }, { quoted: m });
  if (!text.startsWith(prefix)) return;

  const args = text.slice(prefix.length).trim().split(/\s+/);
  const cmd = args.shift().toLowerCase();
  const q = args.join(' ');

  switch (cmd) {
    case 'ping': {
      const start = Date.now();
      await reply('Pong! 🏓');
      await reply(`Speed: ${Date.now() - start}ms`);
      break;
    }
    case 'menu':
      await reply(
        `👻 *GHOST-MD*\n\n` +
        `${prefix}ping - angalia bot iko hai\n` +
        `${prefix}menu - menu hii\n` +
        `${prefix}dl <link> - download file`
      );
      break;
    case 'dl':
    case 'download': {
      if (!q.startsWith('http')) return reply(`Weka link. Mfano: ${prefix}dl https://example.com/file.pdf`);
      await reply('Nadownload, subiri...');
      try {
        const r = await fetch(q);
        if (!r.ok) return reply('Imeshindwa: ' + r.status);
        const buffer = Buffer.from(await r.arrayBuffer());
        if (buffer.length > 50 * 1024 * 1024) return reply('File ni kubwa mno, zaidi ya 50MB');
        const fileName = q.split('/').pop().split('?')[0] || 'file';
        await sock.sendMessage(chat, {
          document: buffer,
          fileName,
          mimetype: r.headers.get('content-type') || 'application/octet-stream'
        }, { quoted: m });
      } catch (e) {
        reply('Error: ' + e.message);
      }
      break;
    }
  }
}

async function startBot() {
  console.log('Naanzisha bot...');
  const { state, saveCreds } = await useMultiFileAuthState('auth2');
  const { version } = await fetchLatestBaileysVersion();
  console.log('Baileys version:', version.join('.'));

  sock = makeWASocket({
    version,
    auth: state,
    printQRInTerminal: false,
    browser: Browsers.macOS('Chrome'),
    logger: require('pino')({ level: 'silent' })
  });

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', (update) => {
    const { connection, lastDisconnect, qr } = update;
    if (qr) { currentQR = qr; console.log('QR mpya imetengenezwa'); }
    if (connection) {
      connectionStatus = connection;
      console.log('Connection:', connection);
    }

    if (connection === 'open') {
      currentQR = null;
      pairingCode = null;
      console.log('✅ Bot imeconnect WhatsApp');
    }

    if (connection === 'close') {
      const err = lastDisconnect?.error;
      const code = err?.output?.statusCode;
      console.log('Connection closed, code:', code, 'error:', err?.message);
      if (code === DisconnectReason.loggedOut) {
        console.log('Session mfu, naifuta...');
        fs.rmSync('auth2', { recursive: true, force: true });
      }
      setTimeout(startBot, 5000);
    }
  });

  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return;
    for (const m of messages) {
      if (!m.message || m.key.fromMe) continue;
      if (m.key.remoteJid === 'status@broadcast') continue;
      try { await handleCommand(m, getText(m)); }
      catch (e) { console.log('Command error:', e.message); }
    }
  });
}

startBot().catch(e => {
  console.log('Start error:', e.message);
  setTimeout(startBot, 5000);
});
