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
const antilink = new Set(), notes = {}, msgStore = new Map();
const pick = a => a[Math.floor(Math.random() * a.length)];
const rand = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;
const settings = { autoview: true, autolike: true, channellike: true, antidelete: true, welcome: true, goodbye: true, ai: true, sticker: true, group: true };
const auth = (req, res, next) => { if (req.headers['x-password'] !== (process.env.DASHBOARD_PASSWORD || 'ghost123')) return res.status(401).json({ error: 'Password si sahihi' }); next(); };
app.get('/api/status', auth, (req, res) => res.json({ connected, settings, pairingCode, uptimeMinutes: Math.floor((Date.now() - startTime) / 60000) }));
app.get('/api/qr', auth, (req, res) => { if (connected || !currentQR) return res.json({ connected, qr: null }); res.json({ connected: false, qr: 'https://api.qrserver.com/v1/create-qr-code/?size=400x400&data=' + encodeURIComponent(currentQR) }); });
app.post('/api/pairing', auth, async (req, res) => { try { if (!globalSock) return res.status(400).json({ error: 'Bot bado inawaka, subiri' }); if (connected) return res.json({ code: null, error: 'Tayari imeunganika' }); pairingCode = await globalSock.requestPairingCode(process.env.PHONE_NUMBER); res.json({ code: pairingCode }); } catch (e) { res.status(400).json({ error: e.message }); } });
app.post('/api/settings', auth, (req, res) => { const { key, value } = req.body; if (!(key in settings)) return res.status(400).json({ error: 'Setting haipo' }); settings[key] = !!value; res.json({ ok: true, settings }); });
app.get('/', (req, res) => res.send(`<!DOCTYPE html><html lang="sw"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>GHOST-MD Dashboard</title><style>body{font-family:Arial;background:#0b141a;color:#e9edef;margin:0;padding:20px}.card{background:#1f2c34;border-radius:12px;padding:16px;margin:12px 0}button{border:0;border-radius:20px;padding:10px 20px;font-weight:bold;cursor:pointer}.on{background:#25d366;color:#000}.off{background:#f15c6d;color:#fff}.row{display:flex;justify-content:space-between;align-items:center;padding:10px 0;border-bottom:1px solid #2a3942}input{padding:12px;border-radius:8px;border:0;width:70%}#qrimg{background:#fff;padding:10px;border-radius:12px;max-width:320px;width:100%}#code{font-size:32px;letter-spacing:4px;color:#25d366;font-weight:bold}</style></head><body>
<div style="background:linear-gradient(135deg,#4a00e0,#8e2de2);border-radius:16px;padding:28px;text-align:center;margin-bottom:16px"><div style="font-size:64px">👻</div><h1 style="color:#fff;margin:4px">GHOST-MD</h1><p style="color:#e0d4ff;margin:0">Bot yako ya WhatsApp, inaendeshwa na GHOST</p></div>
<div class="card" id="login"><p>Ingiza password yako:</p><input type="password" id="pw" placeholder="Password"> <button class="on" onclick="login()">Ingia</button><p id="err" style="color:#f15c6d"></p></div>
<div id="dash" style="display:none"><div class="card"><b>Hali ya bot:</b> <span id="status">...</span><br><b>Imewaka:</b> <span id="uptime">...</span> dakika</div>
<div class="card" id="connectcard"><h3>Njia ya 1: Scan QR</h3><img id="qrimg" alt="QR inakuja..."><h3>Njia ya 2: Pairing code</h3><button class="on" onclick="pair()">Omba Pairing Code</button><p id="code"></p><p>WhatsApp, Linked devices, Link a device, Link with phone number instead.</p></div>
<div class="card"><h3>Settings</h3><div id="settings"></div></div>
<div class="card"><h3>Amri</h3><p>.menu .vv .tiktok .dl .ai .sticker .tagall na nyinginezo. Andika .menu WhatsApp kuona zote.</p></div></div>
<script>
let pw = localStorage.getItem('pw') || '';
async function api(path, opts) { opts = opts || {}; opts.headers = {'Content-Type':'application/json','x-password':pw}; const r = await fetch(path, opts); const d = await r.json(); if (!r.ok) throw new Error(d.error || 'Imeshindikana'); return d; }
async function login() { pw = document.getElementById('pw').value; try { await load(); localStorage.setItem('pw', pw); } catch(e) { document.getElementById('err').textContent = e.message; } }
async function pair() { document.getElementById('code').textContent = 'Inaomba...'; try { const d = await api('/api/pairing', {method:'POST', body:'{}'}); document.getElementById('code').textContent = d.code || d.error; } catch(e) { document.getElementById('code').textContent = e.message; } }
async function toggle(key, value) { await api('/api/settings', {method:'POST', body: JSON.stringify({key:key, value:value})}); load(); }
async function load() { const d = await api('/api/status'); document.getElementById('login').style.display = 'none'; document.getElementById('dash').style.display = 'block'; document.getElementById('status').textContent = d.connected ? 'IMEUNGANIKA ✅' : 'HAIJAUNGANIKA ❌'; document.getElementById('uptime').textContent = d.uptimeMinutes; document.getElementById('connectcard').style.display = d.connected ? 'none' : 'block'; const q = await api('/api/qr'); if (q.qr) document.getElementById('qrimg').src = q.qr; let html = ''; for (const k in d.settings) { const v = d.settings[k]; html += '<div class="row"><span>' + k + '</span><button class="' + (v?'on':'off') + '" onclick="toggle(\\'' + k + '\\',' + (!v) + ')">' + (v?'ON':'OFF') + '</button></div>'; } document.getElementById('settings').innerHTML = html; }
if (pw) load().catch(function(){}); setInterval(function(){ if (pw) load().catch(function(){}); }, 5000);
</script></body></html>`));
const METHALI = ['Haraka haraka haina baraka','Pole pole ndio mwendo','Penye nia pana njia','Haba na haba hujaza kibaba','Bandu bandu humaliza gogo'];
const VITENDAWILI = ['Nyumba yangu haina mlango? Jibu: Yai','Nina miguu minne lakini sitembi? Jibu: Meza','Kinakimbia bila miguu? Jibu: Maji'];
const TRUTH = ['Siri yako kubwa ni ipi?','Umewahi kumpenda nani kimya kimya?','Unaogopa nini zaidi?'];
const DARE = ['Imba wimbo kwa sauti kubwa','Tuma selfie ya kuchekesha','Cheza kwa dakika moja'];
const SIFA = ['Wewe ni mtu wa thamani sana','Tabasamu lako linaweza kuokoa siku ya mtu','Una akili na moyo mzuri'];
const MAJINA = ['Simba','Chui','Tembo','Nyota','Mwezi','Jua','Bahari','Radi','Taji'];
const STATUS = ['Kimya changu si udhaifu','Mungu mbele, mengine baadaye','Pole pole tutafika'];
const CAPTION = ['Siku nyingine, baraka nyingine','Furaha ni chaguo','Mungu ni mwema kila wakati'];
const BIO = ['Mtu wa Mungu | Mpenda amani','GHOST-MD user','Kuishi ni kupambana'];
const MENU = `*👻 GHOST-MD MENU*
.settings .set autolike off
*MPYA:* .vv (reply view-once) .tiktok link .dl link .song jina
Anti-delete, channel auto-like, status auto-like: ON kwenye .settings
*JUMLA:* .ping .alive .hi .menu .owner .runtime .speed .time .date .day .year .botinfo
*AI/MEDIA:* .ai .imagine .sticker .qr .tts .wallpaper .photo .cat .dog
*BURUDANI:* .joke .quote .fact .advice .methali .kitendawili .truth .dare .sifa .status .caption .bio .jina .dice .coin .random .pick .rate .love .bible
*HESABU:* .calc .add .sub .mul .div .sqrt .square .cube .pow .percent .factorial .prime .even .fib .avg .max .min .round .abs .table
*MANENO:* .upper .lower .reverse .title .count .words .repeat .nospace .vowels .palindrome .acronym .slug .hashtag .mock .leet .binary .base64 .decode64 .password .uuid
*TAARIFA:* .weather .define .translate .currency .country .ip .remind .note .mynote .poll .afk .link
*GROUP:* .tagall .hidetag .antilink on/off .groupinfo .members .admins .grouplink .kick .promote .demote .addmember .setname .setdesc
*ZINGINE:* .me .jid .echo .shout .clap .loveletter`;
process.on('unhandledRejection', err => console.error('Unhandled rejection:', err?.stack || err));
app.listen(process.env.PORT || 3000);
function unwrap(m) { if (!m) return m; if (m.viewOnceMessage) return unwrap(m.viewOnceMessage.message); if (m.viewOnceMessageV2) return unwrap(m.viewOnceMessageV2.message); if (m.viewOnceMessageV2Extension) return unwrap(m.viewOnceMessageV2Extension.message); if (m.ephemeralMessage) return unwrap(m.ephemeralMessage.message); return m; }
async function startBot() {
  const { state, saveCreds } = await useMultiFileAuthState('auth');
  const { version } = await fetchLatestBaileysVersion();
  const sock = makeWASocket({ version, auth: state, logger: pino({ level: 'silent' }), printQRInTerminal: false });
  globalSock = sock;
  sock.ev.on('creds.update', saveCreds);
  sock.ev.on('connection.update', ({ connection, lastDisconnect, qr }) => {
    if (qr) { currentQR = qr; console.log('QR MPYA KWENYE WEBSITE'); }
    if (connection === 'open') { connected = true; currentQR = null; console.log('BOT IMEUNGANIKA'); }
    if (connection === 'close') { connected = false; if (lastDisconnect?.error?.output?.statusCode !== DisconnectReason.loggedOut) setTimeout(startBot, 5000); }
  });
  sock.ev.on('group-participants.update', async ({ id, participants, action }) => {
    if (action === 'add' && settings.welcome) for (const p of participants) await sock.sendMessage(id, { text: `👻 Karibu @${p.split('@')[0]}! Andika .menu`, mentions: [p] });
    if (action === 'remove' && settings.goodbye) for (const p of participants) await sock.sendMessage(id, { text: `Kwaheri @${p.split('@')[0]}`, mentions: [p] });
  });
  sock.ev.on('messages.upsert', async ({ messages }) => {
    for (const m of messages) {
      if (!m.message) continue;
      msgStore.set(m.key.id, m);
      if (msgStore.size > 500) msgStore.delete(msgStore.keys().next().value);
      try {
        if (m.key.remoteJid === 'status@broadcast' && !m.key.fromMe) {
          if (settings.autoview) await sock.readMessages([m.key]);
          if (settings.autolike) await sock.sendMessage('status@broadcast', { react: { text: '❤️', key: m.key } }, { statusJidList: [m.key.participant] });
        }
        if (m.key.remoteJid.endsWith('@newsletter') && settings.channellike && sock.newsletterReactMessage) {
          await sock.newsletterReactMessage(m.key.remoteJid, m.key.server_id || m.key.id, '❤️');
        }
        const proto = m.message.protocolMessage;
        if (proto && proto.type === 0 && settings.antidelete && !m.key.fromMe) {
          const old = msgStore.get(proto.key.id);
          if (old) {
            const inner = unwrap(old.message);
            const who = (old.key.participant || old.key.remoteJid).split('@')[0];
            const txt = inner.conversation || inner.extendedTextMessage?.text || inner.imageMessage?.caption || inner.videoMessage?.caption || '';
            await sock.sendMessage(m.key.remoteJid, { text: `🗑️ *Anti-Delete*\n@${who} amefuta ujumbe:\n${txt}`, mentions: [old.key.participant || old.key.remoteJid] });
            if (inner.imageMessage || inner.videoMessage || inner.audioMessage) {
              const buf = await downloadMediaMessage({ message: inner }, 'buffer', {});
              if (inner.imageMessage) await sock.sendMessage(m.key.remoteJid, { image: buf, caption: '👻 Ujumbe uliofutwa' });
              if (inner.videoMessage) await sock.sendMessage(m.key.remoteJid, { video: buf, caption: '👻 Ujumbe uliofutwa' });
              if (inner.audioMessage) await sock.sendMessage(m.key.remoteJid, { audio: buf, mimetype: 'audio/mpeg' });
            }
          }
        }
      } catch (e) { console.log('Auto:', e.message); }
    }
    const msg = messages[0];
    if (!msg.message) return;
    const from = msg.key.remoteJid;
    if (from === 'status@broadcast' || from.endsWith('@newsletter')) return;
    const isGroup = from.endsWith('@g.us'), isOwner = msg.key.fromMe;
    const sender = msg.key.participant || (isOwner ? sock.user.id : from);
    const inner = unwrap(msg.message);
    const text = (inner.conversation || inner.extendedTextMessage?.text || inner.imageMessage?.caption || inner.videoMessage?.caption || '').trim();
    if (!text.startsWith('.')) {
      if (!isOwner && isGroup && antilink.has(from) && /(https?:\/\/|www\.|chat\.whatsapp\.com)/i.test(text)) { try { await sock.sendMessage(from, { delete: msg.key }); await sock.sendMessage(from, { text: '🚫 Link haziruhusiwi hapa!' }); } catch {} }
      return;
    }
    const parts = text.slice(1).split(' '), cmd = parts[0].toLowerCase(), args = parts.slice(1).join(' ');
    const nums = args.split(/[\s,]+/).map(Number).filter(n => !isNaN(n));
    const reply = (t, extra = {}) => sock.sendMessage(from, { text: String(t), ...extra }, { quoted: msg });
    const mentioned = inner.extendedTextMessage?.contextInfo?.mentionedJid || [];
    const quoted = inner.extendedTextMessage?.contextInfo?.quotedMessage;
    try {
      switch (cmd) {
        case 'settings': return reply('*SETTINGS ZA GHOST-MD*\n\n' + Object.entries(settings).map(([k,v]) => `${k}: ${v ? 'ON ✅' : 'OFF ❌'}`).join('\n') + '\n\nKubadili: .set autolike off');
        case 'set': { if (!isOwner) return reply('Owner tu'); const [key, val] = args.toLowerCase().split(' '); if (!(key in settings) || !['on','off'].includes(val)) return reply('Mfano: .set antidelete off\nMajina: ' + Object.keys(settings).join(', ')); settings[key] = val === 'on'; return reply(`${key} sasa ni ${val.toUpperCase()}`); }
        case 'vv': case 'viewonce': {
          if (!quoted) return reply('Reply ujumbe wa view-once, andika .vv');
          const q = unwrap(quoted);
          if (!q.imageMessage && !q.videoMessage) return reply('Huo si view-once wa picha/video');
          const buf = await downloadMediaMessage({ message: q }, 'buffer', {});
          if (q.imageMessage) return sock.sendMessage(from, { image: buf, caption: '👻 GHOST-MD .vv' }, { quoted: msg });
          return sock.sendMessage(from, { video: buf, caption: '👻 GHOST-MD .vv' }, { quoted: msg });
        }
        case 'tiktok': case 'tt': {
          if (!args) return reply('Mfano: .tiktok https://vm.tiktok.com/...');
          await reply('Inadownload...');
          const { data } = await axios.get('https://www.tikwm.com/api/?url=' + encodeURIComponent(args));
          if (!data.data) return reply('Imeshindikana, angalia link');
          return sock.sendMessage(from, { video: { url: data.data.play }, caption: data.data.title || '👻 TikTok' }, { quoted: msg });
        }
        case 'dl': case 'download': case 'ytmp4': case 'fb': case 'ig': {
          if (!args) return reply('Mfano: .dl link ya YouTube/Facebook/Instagram');
          await reply('Inadownload...');
          const { data } = await axios.post('https://api.cobalt.tools/', { url: args, videoQuality: '720' }, { headers: { Accept: 'application/json', 'Content-Type': 'application/json' } });
          if (!data.url) return reply('Imeshindikana kwa link hiyo, jaribu .tiktok kwa TikTok');
          return sock.sendMessage(from, { video: { url: data.url }, caption: '👻 GHOST-MD Download' }, { quoted: msg });
        }
        case 'song': case 'ytmp3': case 'audio': {
          if (!args) return reply('Mfano: .song jina la wimbo au link');
          await reply('Inatafuta...');
          const { data } = await axios.post('https://api.cobalt.tools/', { url: args, downloadMode: 'audio', audioFormat: 'mp3' }, { headers: { Accept: 'application/json', 'Content-Type': 'application/json' } });
          if (!data.url) return reply('Imeshindikana, tumia link kamili ya YouTube');
          return sock.sendMessage(from, { audio: { url: data.url }, mimetype: 'audio/mpeg' }, { quoted: msg });
        }
        case 'ping': return reply('Pong! 👻 GHOST-MD iko hai');
        case 'alive': return reply('Niko hai na ninafanya kazi 👻');
        case 'hi': case 'hello': return reply('Habari! Andika .menu');
        case 'menu': case 'help': return reply(MENU);
        case 'owner': return reply('Mmiliki: GHOST-MD Owner');
        case 'runtime': return reply('Imewaka kwa dakika ' + Math.floor((Date.now() - startTime) / 60000));
        case 'speed': { const t = Date.now(); await reply('Inapima...'); return reply((Date.now() - t) + 'ms'); }
        case 'time': return reply(new Date().toLocaleTimeString('sw-TZ', { timeZone: 'Africa/Dar_es_Salaam' }));
        case 'date': return reply(new Date().toLocaleDateString('sw-TZ', { timeZone: 'Africa/Dar_es_Salaam' }));
        case 'day': return reply(new Date().toLocaleDateString('sw-TZ', { weekday: 'long', timeZone: 'Africa/Dar_es_Salaam' }));
        case 'year': return reply(new Date().getFullYear());
        case 'botinfo': return reply('👻 GHOST-MD | .vv Anti-Delete Downloaders AI Sticker Antilink Tagall Channel-Like');
        case 'ai': case 'gpt': case 'ask': { if (!settings.ai) return reply('AI imezimwa'); if (!args) return reply('Mfano: .ai Tanzania iko wapi?'); const { data } = await axios.get('https://text.pollinations.ai/' + encodeURIComponent(args + ' (jibu kwa Kiswahili)')); return reply(String(data).slice(0, 3000)); }
        case 'imagine': case 'img': { if (!args) return reply('Mfano: .imagine simba msituni'); return sock.sendMessage(from, { image: { url: 'https://image.pollinations.ai/prompt/' + encodeURIComponent(args) }, caption: args }, { quoted: msg }); }
        case 'sticker': case 's': { if (!settings.sticker) return reply('Sticker imezimwa'); const q = quoted ? unwrap(quoted) : inner; if (!q.imageMessage) return reply('Tuma picha na caption .sticker, au reply picha'); const buf = await downloadMediaMessage({ message: q }, 'buffer', {}); const webp = await sharp(buf).resize(512, 512, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).webp().toBuffer(); return sock.sendMessage(from, { sticker: webp }, { quoted: msg }); }
        case 'qr': { if (!args) return reply('Mfano: .qr Habari'); return sock.sendMessage(from, { image: { url: 'https://api.qrserver.com/v1/create-qr-code/?size=512x512&data=' + encodeURIComponent(args) } }, { quoted: msg }); }
        case 'tts': { if (!args) return reply('Mfano: .tts Habari yako'); return sock.sendMessage(from, { audio: { url: 'https://translate.google.com/translate_tts?ie=UTF-8&tl=sw&client=tw-ob&q=' + encodeURIComponent(args) }, mimetype: 'audio/mpeg', ptt: true }, { quoted: msg }); }
        case 'wallpaper': return sock.sendMessage(from, { image: { url: 'https://picsum.photos/1080/1920' }, caption: 'Wallpaper yako' }, { quoted: msg });
        case 'photo': return sock.sendMessage(from, { image: { url: 'https://picsum.photos/800' }, caption: 'Picha ya bahati' }, { quoted: msg });
        case 'cat': return sock.sendMessage(from, { image: { url: 'https://cataas.com/cat' }, caption: 'Paka' }, { quoted: msg });
        case 'dog': { const { data } = await axios.get('https://dog.ceo/api/breeds/image/random'); return sock.sendMessage(from, { image: { url: data.message }, caption: 'Mbwa' }, { quoted: msg }); }
        case 'joke': { const { data } = await axios.get('https://v2.jokeapi.dev/joke/Any?type=single'); return reply(data.joke); }
        case 'quote': { const { data } = await axios.get('https://api.quotable.io/random'); return reply(`"${data.content}" - ${data.author}`); }
        case 'fact': { const { data } = await axios.get('https://uselessfacts.jsph.pl/api/v2/facts/random'); return reply(data.text); }
        case 'advice': { const { data } = await axios.get('https://api.adviceslip.com/advice'); return reply(data.slip.advice); }
        case 'methali': return reply(pick(METHALI));
        case 'kitendawili': case 'riddle': return reply(pick(VITENDAWILI));
        case 'truth': return reply(pick(TRUTH));
        case 'dare': return reply(pick(DARE));
        case 'sifa': case 'compliment': return reply(pick(SIFA));
        case 'status': return reply(pick(STATUS));
        case 'caption': return reply(pick(CAPTION));
        case 'bio': return reply(pick(BIO));
        case 'jina': case 'name': return reply('Jina lako la utani: ' + pick(MAJINA) + ' ' + pick(MAJINA));
        case 'dice': return reply('🎲 ' + rand(1, 6));
        case 'coin': return reply(Math.random() < 0.5 ? 'Kichwa' : 'Mkia');
        case 'random': return reply(rand(1, nums[0] || 100));
        case 'pick': case 'choose': { const o = args.split(',').map(s => s.trim()).filter(Boolean); return reply(o.length ? 'Nachagua: ' + pick(o) : 'Mfano: .pick chai, kahawa'); }
        case 'rate': return reply((args || 'Wewe') + ': ' + rand(1, 100) + '/100');
        case 'love': case 'ship': return reply('Upendo: ' + rand(1, 100) + '% ❤️');
        case 'bible': { const { data } = await axios.get('https://bible-api.com/?random=verse'); return reply(data.text + '\n' + data.reference); }
        case 'calc': { if (!/^[\d+\-*/(). %]+$/.test(args)) return reply('Mfano: .calc 5*5'); return reply(args + ' = ' + Function('return (' + args + ')')()); }
        case 'add': return reply(nums.reduce((a, b) => a + b, 0));
        case 'sub': return reply(nums.reduce((a, b) => a - b));
        case 'mul': return reply(nums.reduce((a, b) => a * b, 1));
        case 'div': return reply(nums[0] / nums[1]);
        case 'sqrt': return reply(Math.sqrt(nums[0]));
        case 'square': return reply(nums[0] ** 2);
        case 'cube': return reply(nums[0] ** 3);
        case 'pow': return reply(nums[0] ** nums[1]);
        case 'percent': return reply((nums[0] / 100) * nums[1]);
        case 'factorial': { let r = 1; for (let i = 2; i <= nums[0]; i++) r *= i; return reply(r); }
        case 'prime': { const n = nums[0]; let p = n > 1; for (let i = 2; i * i <= n; i++) if (n % i === 0) p = false; return reply(n + (p ? ' ni prime' : ' si prime')); }
        case 'even': return reply(nums[0] % 2 === 0 ? 'Ni shufwa' : 'Ni witiri');
        case 'fib': { let a = 0, b = 1; for (let i = 0; i < nums[0]; i++) { [a, b] = [b, a + b]; } return reply(a); }
        case 'avg': return reply(nums.reduce((a, b) => a + b, 0) / nums.length);
        case 'max': return reply(Math.max(...nums));
        case 'min': return reply(Math.min(...nums));
        case 'round': return reply(Math.round(nums[0]));
        case 'abs': return reply(Math.abs(nums[0]));
        case 'table': return reply(Array.from({ length: 10 }, (_, i) => `${nums[0]} x ${i + 1} = ${nums[0] * (i + 1)}`).join('\n'));
        case 'upper': return reply(args.toUpperCase());
        case 'lower': return reply(args.toLowerCase());
        case 'reverse': return reply(args.split('').reverse().join(''));
        case 'title': return reply(args.replace(/\b\w/g, c => c.toUpperCase()));
        case 'count': return reply('Herufi: ' + args.length);
        case 'words': return reply('Maneno: ' + (args ? args.split(/\s+/).length : 0));
        case 'repeat': { const n = parseInt(parts[1]) || 3; return reply(parts.slice(2).join(' ').repeat(Math.min(n, 20))); }
        case 'nospace': return reply(args.replace(/\s/g, ''));
        case 'vowels': return reply((args.match(/[aeiou]/gi) || []).length + ' irabu');
        case 'palindrome': { const s = args.toLowerCase().replace(/\W/g, ''); return reply(s === s.split('').reverse().join('') ? 'Ndiyo' : 'Hapana'); }
        case 'acronym': return reply(args.split(/\s+/).map(w => w[0]).join('').toUpperCase());
        case 'slug': return reply(args.toLowerCase().replace(/\s+/g, '-'));
        case 'hashtag': return reply('#' + args.replace(/\s/g, ''));
        case 'mock': return reply(args.split('').map((c, i) => i % 2 ? c.toUpperCase() : c.toLowerCase()).join(''));
        case 'leet': return reply(args.replace(/a/gi, '4').replace(/e/gi, '3').replace(/i/gi, '1').replace(/o/gi, '0'));
        case 'binary': return reply(args.split('').map(c => c.charCodeAt(0).toString(2)).join(' '));
        case 'base64': return reply(Buffer.from(args).toString('base64'));
        case 'decode64': return reply(Buffer.from(args, 'base64').toString());
        case 'password': return reply(crypto.randomBytes(8).toString('hex'));
        case 'uuid': return reply(crypto.randomUUID());
        case 'weather': { const { data } = await axios.get('https://wttr.in/' + encodeURIComponent(args || 'Mwanza') + '?format=3'); return reply(data); }
        case 'define': { const { data } = await axios.get('https://api.dictionaryapi.dev/api/v2/entries/en/' + encodeURIComponent(args)); return reply(args + ': ' + data[0].meanings[0].definitions[0].definition); }
        case 'translate': case 'tr': { const { data } = await axios.get('https://api.mymemory.translated.net/get?q=' + encodeURIComponent(args) + '&langpair=en|sw'); return reply(data.responseData.translatedText); }
        case 'currency': { const { data } = await axios.get('https://open.er-api.com/v6/latest/USD'); return reply('1 USD = ' + Math.round(data.rates.TZS) + ' TZS'); }
        case 'country': { const { data } = await axios.get('https://restcountries.com/v3.1/name/' + encodeURIComponent(args || 'Tanzania')); const c = data[0]; return reply(`${c.name.common}\nMji mkuu: ${c.capital}\nWatu: ${c.population.toLocaleString()}\nBara: ${c.region}`); }
        case 'ip': { const { data } = await axios.get('https://api.ipify.org?format=json'); return reply('IP ya server: ' + data.ip); }
        case 'remind': { const mins = parseInt(parts[1]) || 1; const what = parts.slice(2).join(' ') || 'Kikumbusho'; await reply('Nitakukumbusha baada ya dakika ' + mins); setTimeout(() => sock.sendMessage(from, { text: '⏰ ' + what }), Math.min(mins, 60) * 60000); return; }
        case 'note': notes[sender] = args; return reply('Imehifadhiwa');
        case 'mynote': return reply(notes[sender] || 'Huna note');
        case 'poll': return reply('Kura: ' + args + '\nJibu NDIO au HAPANA');
        case 'afk': return reply('Umewekwa AFK: ' + (args || 'Sipo'));
        case 'link': return reply('https://wa.me/' + (process.env.PHONE_NUMBER || ''));
        case 'tagall': case 'hidetag': { if (!settings.group) return reply('Group imezimwa'); if (!isGroup) return reply('Group tu'); const meta = await sock.groupMetadata(from); const mentions = meta.participants.map(p => p.id); const list = cmd === 'tagall' ? '\n' + mentions.map(m => '@' + m.split('@')[0]).join('\n') : ''; return sock.sendMessage(from, { text: (args || 'Attention wote! 👻') + list, mentions }); }
        case 'antilink': { if (!isGroup) return reply('Group tu'); if (args === 'on') { antilink.add(from); return reply('Antilink IMEWASHWA 🚫'); } antilink.delete(from); return reply('Antilink IMEZIMWA'); }
        case 'groupinfo': { const m = await sock.groupMetadata(from); return reply(`Jina: ${m.subject}\nWanachama: ${m.participants.length}\nMaelezo: ${m.desc || '-'}`); }
        case 'members': { const m = await sock.groupMetadata(from); return reply('Wanachama: ' + m.participants.length); }
        case 'admins': { const m = await sock.groupMetadata(from); const a = m.participants.filter(p => p.admin); return reply('Admins:\n' + a.map(p => '@' + p.id.split('@')[0]).join('\n'), { mentions: a.map(p => p.id) }); }
        case 'grouplink': { const code = await sock.groupInviteCode(from); return reply('https://chat.whatsapp.com/' + code); }
        case 'kick': await sock.groupParticipantsUpdate(from, mentioned, 'remove'); return reply('Ametolewa');
        case 'promote': await sock.groupParticipantsUpdate(from, mentioned, 'promote'); return reply('Amekuwa admin');
        case 'demote': await sock.groupParticipantsUpdate(from, mentioned, 'demote'); return reply('Ameondolewa uadmin');
        case 'addmember': { const num = args.replace(/\D/g, '') + '@s.whatsapp.net'; await sock.groupParticipantsUpdate(from, [num], 'add'); return reply('Ameongezwa'); }
        case 'setname': await sock.groupUpdateSubject(from, args); return reply('Jina limebadilishwa');
        case 'setdesc': await sock.groupUpdateDescription(from, args); return reply('Maelezo yamebadilishwa');
        case 'me': return reply('Namba yako: ' + sender.split('@')[0].split(':')[0]);
        case 'jid': return reply(from);
        case 'echo': return reply(args);
        case 'shout': return reply(args.toUpperCase() + '!!!');
        case 'clap': return reply(args.split(' ').join(' 👏 '));
        case 'loveletter': return reply(`Mpendwa ${args || 'wangu'},\nKila siku nakuwaza. Nakupenda sana. ❤️`);
        default: return reply('Amri haipo. Andika .menu');
      }
    } catch (e) { await reply('Imeshindikana: ' + e.message); }
  });
}
startBot();
