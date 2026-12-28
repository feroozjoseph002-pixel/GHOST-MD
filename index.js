const express = require('express');
const pino = require('pino');
const {
  default: makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion
} = require('@whiskeysockets/baileys');

const app = express();
app.get('/', (req, res) => res.send('GHOST-MD iko hai'));
app.listen(process.env.PORT || 3000, () => console.log('Server imewaka'));

async function startBot() {
  const { state, saveCreds } = await useMultiFileAuthState('auth');
  const { version } = await fetchLatestBaileysVersion();

  const sock = makeWASocket({
    version,
    auth: state,
    logger: pino({ level: 'silent' }),
    printQRInTerminal: false
  });

  if (!sock.authState.creds.registered) {
    const phone = process.env.PHONE_NUMBER;
    if (phone) {
      setTimeout(async () => {
        try {
          const code = await sock.requestPairingCode(phone);
          console.log('PAIRING CODE YAKO:', code);
        } catch (e) {
          console.log('Pairing imeshindikana:', e.message);
        }
      }, 3000);
    } else {
      console.log('Weka PHONE_NUMBER kwenye Railway Variables');
    }
  }

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', (update) => {
    const { connection, lastDisconnect } = update;
    if (connection === 'open') console.log('BOT IMEUNGANIKA NA WHATSAPP');
    if (connection === 'close') {
      const code = lastDisconnect?.error?.output?.statusCode;
      if (code !== DisconnectReason.loggedOut) startBot();
      else console.log('Umetolewa, futa auth uanze upya');
    }
  });

  sock.ev.on('messages.upsert', async ({ messages }) => {
    const msg = messages[0];
    if (!msg.message || msg.key.fromMe) return;
    const from = msg.key.remoteJid;
    const text = (msg.message.conversation ||
      msg.message.extendedTextMessage?.text || '').trim().toLowerCase();

    if (text === '.ping') {
      await sock.sendMessage(from, { text: 'Pong! GHOST-MD iko hai' });
    } else if (text === '.menu') {
      await sock.sendMessage(from, { text: '*GHOST-MD*\n\n.ping - Jaribu bot\n.menu - Orodha hii\n.hi - Salamu' });
    } else if (text === '.hi') {
      await sock.sendMessage(from, { text: 'Habari! Mimi ni GHOST-MD' });
    }
  });
}

startBot();
