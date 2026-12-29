
const express = require('express');
const pino = require('pino');
const axios = require('axios');
const sharp = require('sharp');
const crypto = require('crypto');
const { default: makeWASocket, useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion, downloadMediaMessage } = require('@whiskeysockets/baileys');

const app = express();
app.use(express.json());
const startTime = Date.now();
let connected = false, currentQR = null, pairingCode = null, globalSock = null;
const antilink = new Set();
const notes = {};
const pick = a => a[Math.floor(Math.random() * a.length)];
const rand = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;
const settings = { autoview: true, autolike: true, channellike: true, welcome: true, goodbye: true, ai: true, sticker: true, group: true };

const auth = (req, res, next) => {
  if (req.headers['x-password'] !== (process.env.DASHBOARD_PASSWORD || 'ghost123'))
    return res.status(401).json({ error: 'Password si sahihi' });
  next();
};
app.get('/api/status', auth, (req, res) => res.json({ connected, settings, pairingCode, uptimeMinutes: Math.floor((Date.now() - startTime) / 60000) }));
app.get('/api/qr', auth, (req, res) => {
  if (connected || !currentQR) return res.json({ connected, qr: null });
  res.json({ connected: false, qr: 'https://api.qrserver.com/v1/create-qr-code/?size=400x400&data=' + encodeURIComponent(currentQR) });
});
app.post('/api/pairing', auth, async (req, res) => {
  try {
    if (!globalSock) return res.status(400).json({ error: 'Bot bado inawaka, subiri' });
    if (connected) return res.json({ code: null, error: 'Tayari imeunganika' });
    pairingCode = await globalSock.requestPairingCode(process.env.PHONE_NUMBER);
    res.json({ code: pairingCode });
  } catch (e) { res.status(400).json({ error: e.message }); }
});
app.post('/api/settings', auth, (req, res) => {
  const { key, value } = req.body;
  if (!(key in settings)) return res.status(400).json({ error: 'Setting haipo' });
  settings[key] = !!value;
  res.json({ ok: true, settings });
});

app.get('/', (req, res) => res.send(`<!DOCTYPE html>
<html lang="sw"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>GHOST-MD Dashboard</title>
<style>
body{font-family:Arial;background:#0b141a;color:#e9edef;margin:0;padding:20px}
.card{background:#1f2c34;border-radius:12px;padding:16px;margin:12px 0}
button{border:0;border-radius:20px;padding:10px 20px;font-weight:bold;cursor:pointer}
.on{background:#25d366;color:#000}.off{background:#f15c6d;color:#fff}
.row{display:flex;justify-content:space-between;align-items:center;padding:10px 0;border-bottom:1px solid #2a3942}
input{padding:12px;border-radius:8px;border:0;width:70%}
#qrimg{background:#fff;padding:10px;border-radius:12px;max-width:320px;width:100%}
#code{font-size:32px;letter-spacing:4px;color:#25d366;font-weight:bold}
.banner{background:linear-gradient(135deg,#4a00e0,#8e2de2);border-radius:16px;padding:28px;text-align:center;margin-bottom:16px}
.banner .ghost{font-size:64px}
.banner h1{color:#fff;margin:4px}
.banner p{color:#e0d4ff;margin:0}
</style></head><body>
<div class="banner"><div class="ghost">👻</div><h1>GHOST-MD</h1><p>Bot yako ya WhatsApp, inaendeshwa na GHOST</p></div>
<div class="card" id="login"><p>Ingiza password yako:</p>
<input type="password" id="pw" placeholder="Password">
<button class="on" onclick="login()">Ingia</button>
<p id="err" style="color:#f15c6d"></p></div>
<div id="dash" style="display:none">
<div class="card"><b>Hali ya bot:</b> <span id="status">...</span><br><b>Imewaka:</b> <span id="uptime">...</span> dakika</div>
<div class="card" id="connectcard">
<h3>Njia ya 1: Scan QR (computer)</h3>
<p>WhatsApp &gt; Linked devices &gt; Link a device, scan hii:</p>
<img id="qrimg" alt="QR inakuja...">
<h3>Njia ya 2: Pairing code (simu moja)</h3>
<button class="on" onclick="pair()">Omba Pairing Code</button>
<p id="code"></p>
<p>WhatsApp &gt; Linked devices &gt; Link a device &gt; Link with phone number instead, ingiza code haraka.</p>
</div>
<div class="card"><h3>Settings</h3><div id="settings"></div></div>
<div class="card"><h3>Amri</h3><p>Andika .menu WhatsApp kuona amri zote kwa alfabeti.</p></div>
</div>
<script>
let pw = localStorage.getItem('pw') || '';
async function api(path, opts) {
  opts = opts || {};
  opts.headers = {'Content-Type':'application/json','x-password':pw};
  const r = await fetch(path, opts);
  const d = await r.json();
  if (!r.ok) throw new Error(d.error || 'Imeshindikana');
  return d;
}
async function login() {
  pw = document.getElementById('pw').value;
  try { await load(); localStorage.setItem('pw', pw); }
  catch(e) { document.getElementById('err').textContent = e.message; }
}
async function pair() {
  document.getElementById('code').textContent = 'Inaomba...';
  try {
    const d = await api('/api/pairing', {method:'POST', body:'{}'});
    document.getElementById('code').textContent = d.code || d.error;
  } catch(e) { document.getElementById('code').textContent = e.message; }
}
async function toggle(key, value) {
  await api('/api/settings', {method:'POST', body: JSON.stringify({key:key, value:value})});
  load();
}
async function load() {
  const d = await api('/api/status');
  document.getElementById('login').style.display = 'none';
  document.getElementById('dash').style.display = 'block';
  document.getElementById('status').textContent = d.connected ? 'IMEUNGANIKA ✅' : 'HAIJAUNGANIKA ❌';
  document.getElementById('uptime').textContent = d.uptimeMinutes;
  document.getElementById('connectcard').style.display = d.connected ? 'none' : 'block';
  const q = await api('/api/qr');
  if (q.qr) document.getElementById('qrimg').src = q.qr;
  let html = '';
  for (const k in d.settings) {
    const v = d.settings[k];
    html += '<div class="row"><span>' + k + '</span>' +
      '<button class="' + (v?'on':'off') + '" onclick="toggle(\\'' + k + '\\',' + (!v) + ')">' + (v?'ON':'OFF') + '</button></div>';
  }
  document.getElementById('settings').innerHTML = html;
}
if (pw) load().catch(function(){});
setInterval(function(){ if (pw) load().catch(function(){}); }, 5000);
</script></body></html>`));

const METHALI = ['Haraka haraka haina baraka','Pole pole ndio mwendo','Penye nia pana njia','Haba na haba hujaza kibaba','Bandu bandu humaliza gogo'];
const VITENDAWILI = ['Nyumba yangu haina mlango? Jibu: Yai','Nina miguu minne lakini sitembi? Jibu: Meza','Kinakimbia bila miguu? Jibu: Maji'];
const SIFA = ['Wewe ni mtu wa thamani sana','Tabasamu lako linaweza kuokoa siku ya mtu','Una akili na moyo mzuri'];
const CAPTION = ['Siku nyingine, baraka nyingine','Furaha ni chaguo','Mungu ni mwema kila wakati'];

const MENU = `👻 *GHOST-MD MENU*
.abs .add .addmember .admins .advice .afk .ai .alive .antilink .avg
.base64 .bible .binary .bio .botinfo
.calc .caption .cat .clap .coin .count .country .cube .currency
.date .day .decode64 .define .demote .dice .div .dog
.echo .even .fact .factorial .fib .groupinfo .grouplink
.hashtag .hidetag .hi
.imagine .ip .jid .jina .joke .kick .kitendawili
.leet .link .love .loveletter .lower .max .me .members .menu .methali .min .mock .mul .mynote
.nospace .note .owner .palindrome .password .percent .photo .pick .ping .poll .pow .prime .promote
.qr .quote .random .rate .remind .repeat .reverse .round .runtime
.set .setdesc .setname .settings .shout .sifa .slug .sqrt .square .status .sticker .sub
.table .tagall .time .tiktok .title .translate .truth .dare .tts
.upper .uuid .vowels .wallpaper .weather .words .year`;

process.on('unhandledRejection', err => console.error('Unhandled rejection:', err && err.stack || err));
app.listen(process.env.PORT || 3000);

async function startBot() {
  const { state, saveCreds } = await useMultiFileAuthState('auth');
  const { version } = await fetchLatestBaileysVersion();
  const sock = makeWASocket({ version, auth: state, logger: pino({ level: 'silent' }), printQRInTerminal: false });
  globalSock = sock;
  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('messages.upsert', async ({ messages }) => {
    for (const m of messages) {
      if (m.key.remoteJid && m.key.remoteJid.endsWith('@newsletter') && settings.channellike) {
        try { await sock.newsletterReactMessage(m.key.remoteJid, m.key.server_id || m.key.id, '❤️'); } catch (e) {}
        continue;
      }
      if (m.key.remoteJid !== 'status@broadcast' || m.key.fromMe) continue;
      for (let jaribio = 1; jaribio <= 3; jaribio++) {
        try {
          if (settings.autoview) await sock.readMessages([m.key]);
          if (settings.autolike) await sock.sendMessage('status@broadcast',
            { react: { text: '❤️', key: m.key } },
            { statusJidList: [m.key.participant] });
          break;
        } catch (e) {
          console.log('Status jaribio', jaribio, e.message);
          await new Promise(r => setTimeout(r, 5000));
        }
      }
    }
  });

  sock.ev.on('connection.update', ({ connection, lastDisconnect, qr }) => {
    if (qr) { currentQR = qr; console.log('QR MPYA KWENYE WEBSITE'); }
    if (connection === 'open') { connected = true; currentQR = null; console.log('BOT IMEUNGANIKA NA WHATSAPP'); }
    if (connection === 'close') {
      connected = false;
      const code = lastDisconnect && lastDisconnect.error && lastDisconnect.error.output && lastDisconnect.error.output.statusCode;
      if (code !== DisconnectReason.loggedOut) setTimeout(startBot, 5000);
    }
  });

  sock.ev.on('group-participants.update', async ({ id, participants, action }) => {
    if (action === 'add' && settings.welcome)
      for (const p of participants) await sock.sendMessage(id, { text: 'Karibu @' + p.split('@')[0] + '! Andika .menu', mentions: [p] });
    if (action === 'remove' && settings.goodbye)
      for (const p of participants) await sock.sendMessage(id, { text: 'Kwaheri @' + p.split('@')[0], mentions: [p] });
  });

  sock.ev.on('messages.upsert', async ({ messages }) => {
    const msg = messages[0];
    if (!msg.message) return;
    const from = msg.key.remoteJid;
    if (from === 'status@broadcast' || from.endsWith('@newsletter')) return;
    const isGroup = from.endsWith('@g.us');
    const isOwner = msg.key.fromMe;
    const sender = msg.key.participant || (isOwner ? sock.user.id : from);
    const text = (msg.message.conversation || (msg.message.extendedTextMessage && msg.message.extendedTextMessage.text) || (msg.message.imageMessage && msg.message.imageMessage.caption) || '').trim();

    if (!text.startsWith('.')) {
      if (!isOwner && isGroup && antilink.has(from) && /(https?:\/\/|www\.|chat\.whatsapp\.com)/i.test(text)) {
        try { await sock.sendMessage(from, { delete: msg.key }); } catch (e) {}
      }
      return;
    }

    const parts = text.slice(1).split(' ');
    const cmd = parts[0].toLowerCase();
    const args = parts.slice(1).join(' ');
    const nums = args.split(/[\s,]+/).map(Number).filter(n => !isNaN(n));
    const reply = (t, extra) => sock.sendMessage(from, Object.assign({ text: String(t) }, extra || {}), { quoted: msg });
    const mentioned = (msg.message.extendedTextMessage && msg.message.extendedTextMessage.contextInfo && msg.message.extendedTextMessage.contextInfo.mentionedJid) || [];

    try {
      switch (cmd) {
        case 'abs': return reply(Math.abs(nums[0]));
        case 'add': return reply(nums.reduce((a, b) => a + b, 0));
        case 'addmember': {
          const num = args.replace(/\D/g, '') + '@s.whatsapp.net';
          await sock.groupParticipantsUpdate(from, [num], 'add');
          return reply('Ameongezwa');
        }
        case 'admins': {
          const m = await sock.groupMetadata(from);
          const admins = m.participants.filter(p => p.admin);
          return reply('Admins:\n' + admins.map(p => '@' + p.id.split('@')[0]).join('\n'), { mentions: admins.map(p => p.id) });
        }
        case 'advice': {
          const { data } = await axios.get('https://api.adviceslip.com/advice');
          return reply(data.slip.advice);
        }
        case 'afk': return reply('Umewekwa AFK: ' + (args || 'Sipo'));
        case 'ai': case 'gpt': case 'ask': {
          if (!settings.ai) return reply('AI imezimwa na owner');
          if (!args) return reply('Mfano: .ai Tanzania iko wapi?');
          const { data } = await axios.get('https://text.pollinations.ai/' + encodeURIComponent(args + ' (jibu kwa Kiswahili)'));
          return reply(String(data).slice(0, 3000));
        }
        case 'alive': return reply('Niko hai na ninafanya kazi 👻');
        case 'antilink': {
          if (!isGroup) return reply('Group tu');
          if (args === 'on') { antilink.add(from); return reply('Antilink IMEWASHWA'); }
          antilink.delete(from); return reply('Antilink IMEZIMWA');
        }
        case 'avg': return reply(nums.reduce((a, b) => a + b, 0) / nums.length);
        case 'base64': return reply(Buffer.from(args).toString('base64'));
        case 'bible': {
          const { data } = await axios.get('https://bible-api.com/?random=verse');
          return reply(data.text + '\n' + data.reference);
        }
        case 'binary': return reply(args.split('').map(c => c.charCodeAt(0).toString(2)).join(' '));
        case 'bio': return reply(pick(['Mtu wa Mungu | Mpenda amani','Natafuta mafanikio, si kelele','GHOST-MD user']));
        case 'botinfo': return reply('👻 GHOST-MD | Dashboard + QR + Pairing + Autolike ON');
        case 'calc': {
          if (!/^[\d+\-*/(). %]+$/.test(args)) return reply('Mfano: .calc 5*5');
          return reply(args + ' = ' + Function('return (' + args + ')')());
        }
        case 'caption': return reply(pick(CAPTION));
        case 'cat': return sock.sendMessage(from, { image: { url: 'https://cataas.com/cat' }, caption: 'Paka' }, { quoted: msg });
        case 'clap': return reply(args.split(' ').join(' 👏 '));
        case 'coin': return reply(Math.random() < 0.5 ? 'Kichwa' : 'Mkia');
        case 'count': return reply('Herufi: ' + args.length);
        case 'country': {
          const { data } = await axios.get('https://restcountries.com/v3.1/name/' + encodeURIComponent(args || 'Tanzania'));
          const c = data[0];
          return reply(c.name.common + '\nMji mkuu: ' + c.capital + '\nWatu: ' + c.population.toLocaleString() + '\nBara: ' + c.region);
        }
        case 'cube': return reply(nums[0] ** 3);
        case 'currency': {
          const { data } = await axios.get('https://open.er-api.com/v6/latest/USD');
          return reply('1 USD = ' + Math.round(data.rates.TZS) + ' TZS');
        }
        case 'dare': return reply(pick(['Imba wimbo kwa sauti kubwa','Tuma selfie ya kuchekesha','Cheza kwa dakika moja']));
        case 'date': return reply(new Date().toLocaleDateString('sw-TZ', { timeZone: 'Africa/Dar_es_Salaam' }));
        case 'day': return reply(new Date().toLocaleDateString('sw-TZ', { weekday: 'long', timeZone: 'Africa/Dar_es_Salaam' }));
        case 'decode64': return reply(Buffer.from(args, 'base64').toString());
        case 'define': {
          const { data } = await axios.get('https://api.dictionaryapi.dev/api/v2/entries/en/' + encodeURIComponent(args));
          return reply(args + ': ' + data[0].meanings[0].definitions[0].definition);
        }
        case 'demote': await sock.groupParticipantsUpdate(from, mentioned, 'demote'); return reply('Ameondolewa uadmin');
        case 'dice': return reply('🎲 ' + rand(1, 6));
        case 'div': return reply(nums[0] / nums[1]);
        case 'dog': {
          const { data } = await axios.get('https://dog.ceo/api/breeds/image/random');
          return sock.sendMessage(from, { image: { url: data.message }, caption: 'Mbwa' }, { quoted: msg });
        }
        case 'echo': return reply(args);
        case 'even': return reply(nums[0] % 2 === 0 ? 'Ni shufwa (even)' : 'Ni witiri (odd)');
        case 'fact': {
          const { data } = await axios.get('https://uselessfacts.jsph.pl/api/v2/facts/random');
          return reply(data.text);
        }
        case 'factorial': { let r = 1; for (let i = 2; i <= nums[0]; i++) r *= i; return reply(r); }
        case 'fib': { let a = 0, b = 1; for (let i = 0; i < nums[0]; i++) { const t = a + b; a = b; b = t; } return reply(a); }
        case 'groupinfo': {
          const m = await sock.groupMetadata(from);
          return reply('Jina: ' + m.subject + '\nWanachama: ' + m.participants.length + '\nMaelezo: ' + (m.desc || '-'));
        }
        case 'grouplink': {
          const code = await sock.groupInviteCode(from);
          return reply('https://chat.whatsapp.com/' + code);
        }
        case 'hashtag': return reply('#' + args.replace(/\s/g, ''));
        case 'hidetag': case 'tagall': {
          if (!settings.group) return reply('Amri za group zimezimwa');
          if (!isGroup) return reply('Group tu');
          const meta = await sock.groupMetadata(from);
          const mentions = meta.participants.map(p => p.id);
          const list = cmd === 'tagall' ? '\n' + mentions.map(m => '@' + m.split('@')[0]).join('\n') : '';
          return sock.sendMessage(from, { text: (args || 'Attention wote!') + list, mentions });
        }
        case 'hi': case 'hello': return reply('Habari! Andika .menu');
        case 'imagine': case 'img': {
          if (!args) return reply('Mfano: .imagine simba msituni');
          return sock.sendMessage(from, { image: { url: 'https://image.pollinations.ai/prompt/' + encodeURIComponent(args) }, caption: args }, { quoted: msg });
        }
        case 'ip': {
          const { data } = await axios.get('https://api.ipify.org?format=json');
          return reply('IP ya server: ' + data.ip);
        }
        case 'jid': return reply(from);
        case 'jina': return reply('Jina lako la utani: ' + pick(['Simba','Chui','Nyota','Radi','Taji']));
        case 'joke': {
          const { data } = await axios.get('https://v2.jokeapi.dev/joke/Any?type=single');
          return reply(data.joke);
        }
        case 'kick': await sock.groupParticipantsUpdate(from, mentioned, 'remove'); return reply('Ametolewa');
        case 'kitendawili': return reply(pick(VITENDAWILI));
        case 'leet': return reply(args.replace(/a/gi, '4').replace(/e/gi, '3').replace(/i/gi, '1').replace(/o/gi, '0'));
        case 'link': return reply('https://wa.me/' + (process.env.PHONE_NUMBER || ''));
        case 'love': return reply('Upendo: ' + rand(1, 100) + '% ❤️');
        case 'loveletter': return reply('Mpendwa ' + (args || 'wangu') + ',\nKila siku nakuwaza. Nakupenda sana. ❤️');
        case 'lower': return reply(args.toLowerCase());
        case 'max': return reply(Math.max(...nums));
        case 'me': return reply('Namba yako: ' + sender.split('@')[0].split(':')[0]);
        case 'members': {
          const m = await sock.groupMetadata(from);
          return reply('Wanachama: ' + m.participants.length);
        }
case 'menu': case 'help': return sock.sendMessage(from, { image: { url: 'https://raw.githubusercontent.com/feroozjoseph002-pixel/GHOST-MD/main/e4024f2c-a7b4-471f-be84-da712fdb736f.jpg' }, caption: MENU }, { quoted: msg });        case 'methali': return reply(pick(METHALI));
        case 'min': return reply(Math.min(...nums));
        case 'mock': return reply(args.split('').map((c, i) => i % 2 ? c.toUpperCase() : c.toLowerCase()).join(''));
        case 'mul': return reply(nums.reduce((a, b) => a * b, 1));
        case 'mynote': return reply(notes[sender] || 'Huna note, tumia .note ujumbe');
        case 'nospace': return reply(args.replace(/\s/g, ''));
        case 'note': notes[sender] = args; return reply('Imehifadhiwa');
        case 'owner': return reply('Mmiliki: GHOST-MD Owner');
        case 'palindrome': {
          const s = args.toLowerCase().replace(/\W/g, '');
          return reply(s === s.split('').reverse().join('') ? 'Ndiyo, palindrome' : 'Hapana');
        }
        case 'password': return reply(crypto.randomBytes(8).toString('hex'));
        case 'percent': return reply((nums[0] / 100) * nums[1]);
        case 'photo': return sock.sendMessage(from, { image: { url: 'https://picsum.photos/800' }, caption: 'Picha ya bahati' }, { quoted: msg });
        case 'pick': {
          const o = args.split(',').map(s => s.trim()).filter(Boolean);
          return reply(o.length ? 'Nachagua: ' + pick(o) : 'Mfano: .pick chai, kahawa, soda');
        }
        case 'ping': return reply('Pong! 👻 GHOST-MD iko hai');
        case 'poll': return reply('Kura: ' + args + '\nJibu NDIO au HAPANA');
        case 'pow': return reply(nums[0] ** nums[1]);
        case 'prime': {
          const n = nums[0]; let p = n > 1;
          for (let i = 2; i * i <= n; i++) if (n % i === 0) p = false;
          return reply(n + (p ? ' ni prime' : ' si prime'));
        }
        case 'promote': await sock.groupParticipantsUpdate(from, mentioned, 'promote'); return reply('Amekuwa admin');
        case 'qr': {
          if (!args) return reply('Mfano: .qr Habari');
          return sock.sendMessage(from, { image: { url: 'https://api.qrserver.com/v1/create-qr-code/?size=512x512&data=' + encodeURIComponent(args) } }, { quoted: msg });
        }
        case 'quote': {
          const { data } = await axios.get('https://api.quotable.io/random');
          return reply('"' + data.content + '" - ' + data.author);
        }
        case 'random': return reply(rand(1, nums[0] || 100));
        case 'rate': return reply((args || 'Wewe') + ': ' + rand(1, 100) + '/100');
        case 'remind': {
          const mins = parseInt(parts[1]) || 1;
          const what = parts.slice(2).join(' ') || 'Kikumbusho';
          await reply('Nitakukumbusha baada ya dakika ' + mins);
          setTimeout(() => sock.sendMessage(from, { text: '⏰ ' + what }), Math.min(mins, 60) * 60000);
          return;
        }
        case 'repeat': return reply(parts.slice(2).join(' ').repeat(Math.min(parseInt(parts[1]) || 3, 20)));
        case 'reverse': return reply(args.split('').reverse().join(''));
        case 'round': return reply(Math.round(nums[0]));
        case 'runtime': return reply('Imewaka kwa dakika ' + Math.floor((Date.now() - startTime) / 60000));
        case 'set': {
          if (!isOwner) return reply('Owner tu anaweza kubadili settings');
          const [key, val] = args.toLowerCase().split(' ');
          if (!(key in settings) || !['on', 'off'].includes(val)) return reply('Mfano: .set autolike off\nMajina: ' + Object.keys(settings).join(', '));
          settings[key] = val === 'on';
          return reply(key + ' sasa ni ' + val.toUpperCase());
        }
        case 'setdesc': await sock.groupUpdateDescription(from, args); return reply('Maelezo yamebadilishwa');
        case 'setname': await sock.groupUpdateSubject(from, args); return reply('Jina limebadilishwa');
        case 'settings': return reply('*SETTINGS ZA GHOST-MD*\n\n' + Object.entries(settings).map(([k, v]) => k + ': ' + (v ? 'ON ✅' : 'OFF ❌')).join('\n') + '\n\nKubadili: .set autolike off');
        case 'shout': return reply(args.toUpperCase() + '!!!');
        case 'sifa': return reply(pick(SIFA));
        case 'slug': return reply(args.toLowerCase().replace(/\s+/g, '-'));
        case 'sqrt': return reply(Math.sqrt(nums[0]));
        case 'square': return reply(nums[0] ** 2);
        case 'status': return reply(pick(['Kimya changu si udhaifu','Mungu mbele, mengine baadaye','Pole pole tutafika']));
        case 'sticker': case 's': {
          if (!settings.sticker) return reply('Sticker imezimwa na owner');
          const q = msg.message.extendedTextMessage && msg.message.extendedTextMessage.contextInfo && msg.message.extendedTextMessage.contextInfo.quotedMessage;
          const target = q ? { message: q } : msg;
          if (!target.message.imageMessage) return reply('Tuma picha na caption .sticker, au reply picha kwa .sticker');
          const buf = await downloadMediaMessage(target, 'buffer', {});
          const webp = await sharp(buf).resize(512, 512, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).webp().toBuffer();
          return sock.sendMessage(from, { sticker: webp }, { quoted: msg });
        }
        case 'sub': return reply(nums.reduce((a, b) => a - b));
        case 'table': return reply(Array.from({ length: 10 }, (_, i) => nums[0] + ' x ' + (i + 1) + ' = ' + nums[0] * (i + 1)).join('\n'));
        case 'time': return reply(new Date().toLocaleTimeString('sw-TZ', { timeZone: 'Africa/Dar_es_Salaam' }));
        case 'tiktok': case 'tt': {
          if (!args) return reply('Mfano: .tiktok https://vt.tiktok.com/xxxx');
          await reply('Inapakua video, subiri...');
          const { data } = await axios.get('https://www.tikwm.com/api/?url=' + encodeURIComponent(args));
          if (!data.data || !data.data.play) return reply('Imeshindikana, hakikisha link ni sahihi');
          return sock.sendMessage(from, { video: { url: data.data.play }, caption: data.data.title || 'TikTok' }, { quoted: msg });
        }
        case 'title': return reply(args.replace(/\b\w/g, c => c.toUpperCase()));
        case 'translate': case 'tr': {
          const { data } = await axios.get('https://api.mymemory.translated.net/get?q=' + encodeURIComponent(args) + '&langpair=en|sw');
          return reply(data.responseData.translatedText);
        }
        case 'truth': return reply(pick(['Siri yako kubwa ni ipi?','Unaogopa nini zaidi?','Kosa lako kubwa maishani?']));
        case 'tts': {
          if (!args) return reply('Mfano: .tts Habari yako');
          return sock.sendMessage(from, { audio: { url: 'https://translate.google.com/translate_tts?ie=UTF-8&tl=sw&client=tw-ob&q=' + encodeURIComponent(args) }, mimetype: 'audio/mpeg', ptt: true }, { quoted: msg });
        }
        case 'upper': return reply(args.toUpperCase());
        case 'uuid': return reply(crypto.randomUUID());
        case 'vowels': return reply((args.match(/[aeiou]/gi) || []).length + ' irabu');
        case 'wallpaper': return sock.sendMessage(from, { image: { url: 'https://picsum.photos/1080/1920' }, caption: 'Wallpaper yako' }, { quoted: msg });
        case 'weather': {
          const { data } = await axios.get('https://wttr.in/' + encodeURIComponent(args || 'Mwanza') + '?format=3');
          return reply(data);
        }
        case 'words': return reply('Maneno: ' + (args ? args.split(/\s+/).length : 0));
        case 'year': return reply(new Date().getFullYear());
        default: return reply('Amri haipo. Andika .menu');
      }
    } catch (e) {
      await reply('Imeshindikana: ' + e.message);
    }
  });
}
startBot();
