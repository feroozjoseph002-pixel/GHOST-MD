global.crypto = require('crypto').webcrypto;
const express = require('express');
const QRCode = require('qrcode');
const pino = require('pino');
const fs = require('fs');
const { Sticker, StickerTypes } = require('wa-sticker-formatter');
const {
  default: makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion,
  Browsers,
  downloadMediaMessage
} = require('baileys');

const app = express();
app.use(express.urlencoded({ extended: true }));

const OWNER = '255687492887';
const PREFIX = '.';
let sock = null;
let qrImage = null;
let pairingCode = null;
let status = 'starting';
let lastError = '';
let autoViewStatus = true;
let autoLikeStatus = true;
const antilinkGroups = new Set();
const welcomeGroups = new Set();
const disabledCommands = new Set();
const startTime = Date.now();

const ALL_COMMANDS = [
  'menu','ping','runtime','owner','info','time','date','joke','quote','say',
  'sticker','ai','tiktok','autoview','autolike',
  'groupinfo','tagall','hidetag','kick','add','promote','demote',
  'antilink','welcome','link','close','open','broadcast','restart'
];

const jokes = [
  'Kwa nini kompyuta ilienda kwa daktari? Ilikuwa na virusi.',
  'Mwalimu: Taja kitu kisichoonekana. Mwanafunzi: Homework yangu ya jana.',
  'Kwa nini simu ilienda shule? Ilitaka kuwa smart zaidi.'
];
const quotes = [
  'Uvumilivu ni ufunguo wa mafanikio.',
  'Anza ulipo, tumia ulicho nacho, fanya unachoweza.',
  'Kushindwa ni somo, si mwisho.'
];

function getText(msg) {
  const m = msg.message;
  if (!m) return '';
  return m.conversation || m.extendedTextMessage?.text ||
    m.imageMessage?.caption || m.videoMessage?.caption || '';
}

function runtime() {
  let s = Math.floor((Date.now() - startTime) / 1000);
  const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60);
  return `${h}h ${m}m ${s % 60}s`;
}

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
        }
        setTimeout(startBot, 3000);
      }
    });

    sock.ev.on('group-participants.update', async ({ id, participants, action }) => {
      if (!welcomeGroups.has(id)) return;
      for (const p of participants) {
        const jid = typeof p === 'string' ? p : p.id;
        const name = '@' + jid.split('@')[0];
        const text = action === 'add'
          ? `Karibu ${name} kwenye group`
          : `Kwaheri ${name}`;
        await sock.sendMessage(id, { text, mentions: [jid] });
      }
    });

    sock.ev.on('messages.upsert', async ({ messages, type }) => {
      if (type !== 'notify') return;
      const msg = messages[0];
      if (!msg.message) return;
      const from = msg.key.remoteJid;

      if (from === 'status@broadcast') {
        if (msg.key.fromMe) return;
        const author = msg.key.participant;
        console.log('Status kutoka:', author);
        try {
          if (autoViewStatus && !disabledCommands.has('autoview')) {
            await sock.readMessages([msg.key]);
            console.log('Status imeangaliwa:', author);
          }
          if (autoLikeStatus && !disabledCommands.has('autolike')) {
            await sock.sendMessage('status@broadcast', {
              react: { text: '❤️', key: msg.key }
            }, { statusJidList: [author] });
            console.log('Status imelike-iwa:', author);
          }
        } catch (e) {
          console.error('Status error:', e.message);
        }
        return;
      }

      const sender = msg.key.participant || from;
      const senderNum = sender.split('@')[0].split(':')[0];
      const isOwner = msg.key.fromMe || senderNum === OWNER;
      const isGroup = from.endsWith('@g.us');
      const text = getText(msg).trim();
      console.log('Ujumbe:', sender, 'fromMe:', msg.key.fromMe, text);

      const reply = (t, extra = {}) =>
        sock.sendMessage(from, { text: t, ...extra }, { quoted: msg });

      if (isGroup && antilinkGroups.has(from) && !isOwner &&
          /(chat\.whatsapp\.com|https?:\/\/)/i.test(text)) {
        await sock.sendMessage(from, { delete: msg.key });
        return reply('Link haziruhusiwi kwenye group hili.');
      }

      if (!text.startsWith(PREFIX)) {
        if (text.toLowerCase() === 'ping' && !msg.key.fromMe &&
            !disabledCommands.has('ping')) {
          return reply('Pong');
        }
        return;
      }

      const args = text.slice(PREFIX.length).trim().split(/\s+/);
      const cmd = args.shift().toLowerCase();
      const q = args.join(' ');

      if (disabledCommands.has(cmd)) {
        return reply(`Command .${cmd} imezimwa na owner.`);
      }

      const ctx = msg.message.extendedTextMessage?.contextInfo;
      const mentioned = ctx?.mentionedJid || [];
      const target = mentioned[0] || ctx?.participant;

      let meta = null, isAdmin = false;
      if (isGroup) {
        meta = await sock.groupMetadata(from).catch(() => null);
        if (meta) {
          const admins = meta.participants.filter(p => p.admin).map(p => p.id);
          isAdmin = admins.includes(sender) || isOwner;
        }
      }

      try {
        switch (cmd) {
          case 'menu': case 'help': {
            const on = ALL_COMMANDS.filter(c => !disabledCommands.has(c));
            return reply('*BOT MENU*\n' + on.map(c => '.' + c).join('\n') +
              '\n\n.sticker = reply picha\n.ai <swali>\n.tiktok <link>' +
              `\nAuto view status: ${autoViewStatus ? 'ON' : 'OFF'}` +
              `\nAuto like status: ${autoLikeStatus ? 'ON' : 'OFF'}`);
          }
          case 'ping': {
            const t = Date.now();
            await reply('Pong');
            return reply(`Speed: ${Date.now() - t}ms`);
          }
          case 'runtime': return reply('Bot imewaka kwa: ' + runtime());
          case 'owner': return reply('Owner: wa.me/' + OWNER);
          case 'info': return reply(`Status: ${status}\nRuntime: ${runtime()}\nAuto view: ${autoViewStatus ? 'ON' : 'OFF'}\nAuto like: ${autoLikeStatus ? 'ON' : 'OFF'}`);
          case 'time': return reply(new Date().toLocaleTimeString('sw-TZ', { timeZone: 'Africa/Dar_es_Salaam' }));
          case 'date': return reply(new Date().toLocaleDateString('sw-TZ', { timeZone: 'Africa/Dar_es_Salaam', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }));
          case 'joke': return reply(jokes[Math.floor(Math.random() * jokes.length)]);
          case 'quote': return reply(quotes[Math.floor(Math.random() * quotes.length)]);
          case 'say': return reply(q || 'Andika maneno. Mfano: .say habari');
          case 'autoview':
            if (!isOwner) return reply('Owner tu.');
            if (q === 'on') { autoViewStatus = true; return reply('Auto view status: ON'); }
            if (q === 'off') { autoViewStatus = false; return reply('Auto view status: OFF'); }
            return reply('Tumia .autoview on au .autoview off');
          case 'autolike':
            if (!isOwner) return reply('Owner tu.');
            if (q === 'on') { autoLikeStatus = true; return reply('Auto like status: ON'); }
            if (q === 'off') { autoLikeStatus = false; return reply('Auto like status: OFF'); }
            return reply('Tumia .autolike on au .autolike off');
          case 'sticker': {
            let mediaMsg = null;
            if (msg.message.imageMessage || msg.message.videoMessage) {
              mediaMsg = msg;
            } else if (ctx?.quotedMessage) {
              mediaMsg = {
                key: { remoteJid: from, id: ctx.stanzaId, participant: ctx.participant },
                message: ctx.quotedMessage
              };
            }
            if (!mediaMsg) return reply('Reply picha au video fupi kisha andika .sticker');
            await reply('Natengeneza sticker...');
            const buffer = await downloadMediaMessage(mediaMsg, 'buffer', {});
            const sticker = new Sticker(buffer, {
              pack: 'Bot Yangu',
              author: OWNER,
              type: StickerTypes.FULL,
              quality: 70
            });
            return sock.sendMessage(from, await sticker.toMessage(), { quoted: msg });
          }
          case 'ai': {
            if (!q) return reply('Mfano: .ai Tanzania ina mikoa mingapi?');
            await reply('Nafikiria...');
            const res = await fetch('https://text.pollinations.ai/' +
              encodeURIComponent('Jibu kwa Kiswahili: ' + q));
            const answer = await res.text();
            return reply(answer.slice(0, 4000));
          }
          case 'tiktok': {
            if (!q.includes('tiktok')) return reply('Mfano: .tiktok https://vt.tiktok.com/xxxxx');
            await reply('Napakua video...');
            const res = await fetch('https://www.tikwm.com/api/?url=' + encodeURIComponent(q));
            const data = await res.json();
            if (!data.data?.play) return reply('Imeshindwa kupakua, jaribu link nyingine.');
            return sock.sendMessage(from, {
              video: { url: data.data.play },
              caption: data.data.title || 'TikTok'
            }, { quoted: msg });
          }
          case 'groupinfo':
            if (!isGroup) return reply('Command hii ni ya group tu.');
            return reply(`Jina: ${meta.subject}\nWanachama: ${meta.participants.length}\nMaelezo: ${meta.desc || '-'}`);
          case 'tagall': {
            if (!isGroup || !isAdmin) return reply('Admin wa group tu.');
            const mentions = meta.participants.map(p => p.id);
            const list = mentions.map(j => '@' + j.split('@')[0]).join('\n');
            return sock.sendMessage(from, { text: (q || 'Tag all') + '\n\n' + list, mentions });
          }
          case 'hidetag': {
            if (!isGroup || !isAdmin) return reply('Admin wa group tu.');
            const mentions = meta.participants.map(p => p.id);
            return sock.sendMessage(from, { text: q || 'Habari zenu', mentions });
          }
          case 'kick': case 'promote': case 'demote': {
            if (!isGroup || !isAdmin) return reply('Admin wa group tu.');
            if (!target) return reply(`Mtag mtu. Mfano: .${cmd} @mtu`);
            const action = cmd === 'kick' ? 'remove' : cmd;
            await sock.groupParticipantsUpdate(from, [target], action);
            return reply('Imekamilika.');
          }
          case 'add': {
            if (!isGroup || !isAdmin) return reply('Admin wa group tu.');
            const num = q.replace(/\D/g, '');
            if (!num) return reply('Mfano: .add 2557XXXXXXXX');
            await sock.groupParticipantsUpdate(from, [num + '@s.whatsapp.net'], 'add');
            return reply('Ameongezwa.');
          }
          case 'antilink':
            if (!isGroup || !isAdmin) return reply('Admin wa group tu.');
            if (q === 'on') { antilinkGroups.add(from); return reply('Antilink: ON'); }
            if (q === 'off') { antilinkGroups.delete(from); return reply('Antilink: OFF'); }
            return reply('Tumia .antilink on au .antilink off');
          case 'welcome':
            if (!isGroup || !isAdmin) return reply('Admin wa group tu.');
            if (q === 'on') { welcomeGroups.add(from); return reply('Welcome: ON'); }
            if (q === 'off') { welcomeGroups.delete(from); return reply('Welcome: OFF'); }
            return reply('Tumia .welcome on au .welcome off');
          case 'link': {
            if (!isGroup) return reply('Command hii ni ya group tu.');
            const code = await sock.groupInviteCode(from);
            return reply('https://chat.whatsapp.com/' + code);
          }
          case 'close': case 'open': {
            if (!isGroup || !isAdmin) return reply('Admin wa group tu.');
            await sock.groupSettingUpdate(from, cmd === 'close' ? 'announcement' : 'not_announcement');
            return reply(cmd === 'close' ? 'Group limefungwa.' : 'Group limefunguliwa.');
          }
          case 'broadcast': {
            if (!isOwner) return reply('Owner tu.');
            const groups = await sock.groupFetchAllParticipating();
            for (const id of Object.keys(groups)) {
              await sock.sendMessage(id, { text: q });
            }
            return reply('Broadcast imetumwa kwenye groups zote.');
          }
          case 'restart':
            if (!isOwner) return reply('Owner tu.');
            await reply('Ninawaka upya...');
            return process.exit(0);
          default:
            return reply('Command haijulikani. Andika .menu');
        }
      } catch (e) {
        console.error('Command error:', e);
        return reply('Hitilafu: ' + e.message);
      }
    });
  } catch (e) {
    lastError = e.message;
    console.error('startBot error:', e);
    setTimeout(startBot, 5000);
  }
}

app.get('/', (req, res) => {
  const rows = ALL_COMMANDS.map(c => {
    const off = disabledCommands.has(c);
    return `<div style="display:flex;justify-content:space-between;max-width:320px;margin:6px auto;padding:8px;border:1px solid #ddd;border-radius:8px">
      <span>.${c}</span>
      <form method="POST" action="/toggle" style="margin:0">
        <input type="hidden" name="cmd" value="${c}">
        <button style="padding:6px 14px;border:0;border-radius:6px;color:#fff;background:${off ? '#c0392b' : '#27ae60'}">${off ? 'OFF' : 'ON'}</button>
      </form>
    </div>`;
  }).join('');

  res.send(`
    <html><head><meta name="viewport" content="width=device-width, initial-scale=1"></head>
    <body style="font-family:sans-serif;text-align:center;padding:20px">
      <h2>WhatsApp Bot</h2>
      <p>Status: <b>${status}</b></p>
      <p>Runtime: ${runtime()}</p>
      <p>Auto view status: <b>${autoViewStatus ? 'ON' : 'OFF'}</b></p>
      <p>Auto like status: <b>${autoLikeStatus ? 'ON' : 'OFF'}</b></p>
      <p style="color:red">${lastError}</p>
      ${pairingCode ? `<h1>${pairingCode}</h1>` : ''}
      ${qrImage ? `<img src="${qrImage}" width="280">` : ''}
      <form method="POST" action="/pair">
        <input name="phone" placeholder="2557XXXXXXXX" style="padding:10px;font-size:16px">
        <button style="padding:10px">Pata pairing code</button>
      </form>
      <h3>Commands: bonyeza kuwasha au kuzima</h3>
      ${rows}
      <p><a href="/">Refresh</a></p>
    </body></html>
  `);
});

app.post('/toggle', (req, res) => {
  const cmd = req.body.cmd;
  if (disabledCommands.has(cmd)) disabledCommands.delete(cmd);
  else disabledCommands.add(cmd);
  console.log('Command', cmd, disabledCommands.has(cmd) ? 'OFF' : 'ON');
  res.redirect('/');
});

app.post('/pair', async (req, res) => {
  try {
    const phone = req.body.phone.replace(/\D/g, '');
    pairingCode = await sock.requestPairingCode(phone);
  } catch (e) {
    lastError = e.message;
  }
  res.redirect('/');
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log('Server on', PORT));
startBot();
