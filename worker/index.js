/* ZAINVERSE site worker: static assets + small JSON API + admin session */

const JSON_HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
};

const COOKIE = 'zv_admin';
const SESSION_DAYS = 30;

let schemaReady = false;

async function ensureSchema(env) {
  if (schemaReady) return;
  await env.DB.batch([
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS products (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      tagline TEXT,
      description TEXT,
      price INTEGER NOT NULL DEFAULT 0,
      currency TEXT NOT NULL DEFAULT 'USD',
      exclusive INTEGER NOT NULL DEFAULT 0,
      image TEXT,
      tags TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS files (
      id TEXT PRIMARY KEY,
      product_id TEXT NOT NULL,
      label TEXT NOT NULL,
      url TEXT NOT NULL,
      note TEXT,
      sort INTEGER NOT NULL DEFAULT 0
    )`),
    env.DB.prepare(
      `CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)`
    ),
    env.DB.prepare(
      `CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, expires_at TEXT NOT NULL)`
    ),
    env.DB.prepare(
      `CREATE TABLE IF NOT EXISTS images (id TEXT PRIMARY KEY, data TEXT NOT NULL, created_at TEXT NOT NULL)`
    ),
    env.DB.prepare(
      `CREATE INDEX IF NOT EXISTS files_product ON files(product_id)`
    ),
    env.DB.prepare(
      `CREATE TABLE IF NOT EXISTS subscribers (
        email TEXT PRIMARY KEY,
        source TEXT,
        created_at TEXT NOT NULL
      )`
    ),

    env.DB.prepare(
      `CREATE TABLE IF NOT EXISTS offers (
        id TEXT PRIMARY KEY, emoji TEXT, title TEXT NOT NULL, text TEXT, code TEXT,
        percent INTEGER NOT NULL DEFAULT 0, starts_at TEXT, ends_at TEXT,
        active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL
      )`
    ),
    env.DB.prepare(
      `CREATE TABLE IF NOT EXISTS faq (
        id TEXT PRIMARY KEY, q TEXT NOT NULL, a TEXT NOT NULL, sort INTEGER NOT NULL DEFAULT 0
      )`
    ),
    env.DB.prepare(
      `CREATE TABLE IF NOT EXISTS reviews (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, text TEXT NOT NULL,
        stars INTEGER NOT NULL DEFAULT 5, product TEXT, visible INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      )`
    ),
    env.DB.prepare(
      `CREATE TABLE IF NOT EXISTS mail_log (id TEXT PRIMARY KEY, subject TEXT, sent INTEGER, failed INTEGER, created_at TEXT)`
    ),
  ]);

  const faqCount = await env.DB.prepare('SELECT COUNT(*) AS n FROM faq').first();
  if (!faqCount || !faqCount.n) {
    const seeds = [
      ['How do I download a pack?', 'Open a card in the vault. Tick the files you want, then press DOWNLOAD SELECTED. Or press DOWNLOAD ALL to take the whole pack.'],
      ['Is anything free?', 'Yes. Every card shows its price. A card marked FREE costs nothing and needs no sign-up.'],
      ['How do I hear about new drops?', 'Subscribe to the channel, or put your email in the pop-up. New packs go out by email too.'],
      ['Where can I ask for help?', 'Ask the MC HELP button on this page, or write in the Discord: https://discord.gg/8nf4r9HZM'],
    ];
    let sort = 1;
    for (const [q, a] of seeds) {
      await env.DB.prepare('INSERT INTO faq (id, q, a, sort) VALUES (?, ?, ?, ?)')
        .bind(crypto.randomUUID(), q, a, sort++)
        .run();
    }
  }


  // first run only: real packs from the old site + a New Year offer
  const seedFlag = await env.DB.prepare("SELECT value FROM settings WHERE key = 'seed_packs_v1'").first();
  if (!seedFlag) {
    const now = new Date().toISOString();
    const packs = [
      {
        title: '1K SPECIAL PRESET PACK',
        tagline: 'Exclusive celebration presets for editors',
        description:
          'Exclusive celebration presets curated for editors looking to level up workflow and visual effects. Made for the 1K milestone on the channel.',
        price: 0,
        exclusive: 1,
        image: '/thumbs/xchFvLChZFc.jpg',
        tags: ['1K', 'PRESETS', 'EXCLUSIVE'],
        files: [
          { label: '1K PRESET PACK', url: 'https://srnky.com/1kzainpreset', note: 'Official preset link' },
        ],
      },
      {
        title: 'ADOBE STUFF',
        tagline: 'Essential assets for After Effects and Premiere Pro',
        description:
          'Essential assets and workflows tailored for Adobe After Effects and Premiere Pro. Take the folder and open it in your editor.',
        price: 0,
        exclusive: 0,
        image: '/thumbs/0t9n1KHklEQ.jpg',
        tags: ['AE', 'PR', 'ADOBE'],
        files: [
          {
            label: 'PREMIERE PRO PACK',
            url: 'https://drive.google.com/drive/folders/1hQW_j1q9KRS_XHMsi3ll_9Akj5-GcbKC',
            note: 'Google Drive folder',
          },
        ],
      },
    ];

    for (const pack of packs) {
      const id = crypto.randomUUID();
      await env.DB.prepare(
        `INSERT INTO products (id, title, tagline, description, price, currency, exclusive, image, tags, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'USD', ?, ?, ?, ?, ?)`
      )
        .bind(
          id,
          pack.title,
          pack.tagline,
          pack.description,
          pack.price,
          pack.exclusive,
          pack.image,
          JSON.stringify(pack.tags),
          now,
          now
        )
        .run();
      let sort = 0;
      for (const f of pack.files) {
        await env.DB.prepare(
          'INSERT INTO files (id, product_id, label, url, note, sort) VALUES (?, ?, ?, ?, ?, ?)'
        )
          .bind(crypto.randomUUID(), id, f.label, f.url, f.note, sort++)
          .run();
      }
    }

    const offerId = crypto.randomUUID();
    await env.DB.prepare(
      `INSERT INTO offers (id, emoji, title, text, code, percent, starts_at, ends_at, active, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
    )
      .bind(
        offerId,
        'NEW YEAR',
        'NEW YEAR SALE',
        'New year, new edits. 25% off the whole vault until 5 January.',
        'NEWYEAR',
        25,
        new Date().toISOString().slice(0, 10),
        (new Date().getFullYear() + 1) + '-01-05',
        now
      )
      .run();

    await env.DB.prepare(
      "INSERT INTO settings (key, value) VALUES ('seed_packs_v1', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
    )
      .bind(now)
      .run();
  }

  schemaReady = true;
}

const json = (data, status = 200, extra = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { ...JSON_HEADERS, ...extra },
  });

const bad = (message, status = 400) => json({ error: message }, status);

const escapeHtml = (value) =>
  String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

function cookieGet(request, name) {
  const raw = request.headers.get('cookie') || '';
  for (const part of raw.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return decodeURIComponent(v.join('='));
  }
  return null;
}

function toHex(buf) {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function hashPassword(password, saltHex) {
  const enc = new TextEncoder();
  const salt = Uint8Array.from(saltHex.match(/.{2}/g).map((h) => parseInt(h, 16)));
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, [
    'deriveBits',
  ]);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' },
    key,
    256
  );
  return toHex(bits);
}

async function getSetting(env, key) {
  const row = await env.DB.prepare('SELECT value FROM settings WHERE key = ?').bind(key).first();
  return row ? row.value : null;
}

async function requireAdmin(request, env) {
  await ensureSchema(env);
  const token = cookieGet(request, COOKIE);
  if (!token) return null;
  const row = await env.DB.prepare(
    'SELECT token, expires_at FROM sessions WHERE token = ?'
  )
    .bind(token)
    .first();
  if (!row) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) {
    await env.DB.prepare('DELETE FROM sessions WHERE token = ?').bind(token).run();
    return null;
  }
  return token;
}

function sameOrigin(request) {
  const origin = request.headers.get('origin');
  if (!origin) return true;
  return origin === new URL(request.url).origin;
}

const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;

function cleanFileName(name) {
  const base = String(name || 'file')
    .split(/[\\/]/)
    .pop()
    .replace(/[\u0000-\u001f<>:"|?*]/g, '_')
    .trim();
  return (base || 'file').slice(0, 120);
}

function fileDisposition(name) {
  const ascii = name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`;
}

function shapeProduct(row, files) {
  return {
    id: row.id,
    title: row.title,
    tagline: row.tagline || '',
    description: row.description || '',
    price: row.price || 0,
    currency: row.currency || 'USD',
    exclusive: !!row.exclusive,
    image: row.image || '',
    tags: row.tags ? JSON.parse(row.tags) : [],
    files,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function listProducts(env) {
  await ensureSchema(env);
  const products = await env.DB.prepare(
    'SELECT * FROM products ORDER BY exclusive DESC, created_at DESC'
  ).all();
  const files = await env.DB.prepare('SELECT * FROM files ORDER BY sort ASC').all();
  const byProduct = new Map();
  for (const f of files.results || []) {
    if (!byProduct.has(f.product_id)) byProduct.set(f.product_id, []);
    byProduct.get(f.product_id).push({
      id: f.id,
      label: f.label,
      url: f.url,
      note: f.note || '',
    });
  }
  return (products.results || []).map((p) => shapeProduct(p, byProduct.get(p.id) || []));
}

async function writeFiles(env, productId, files) {
  await env.DB.prepare('DELETE FROM files WHERE product_id = ?').bind(productId).run();
  const clean = (files || []).filter((f) => f && f.label && f.url).slice(0, 60);
  let sort = 0;
  for (const f of clean) {
    await env.DB.prepare(
      'INSERT INTO files (id, product_id, label, url, note, sort) VALUES (?, ?, ?, ?, ?, ?)'
    )
      .bind(crypto.randomUUID(), productId, String(f.label).slice(0, 120), String(f.url).slice(0, 2000), String(f.note || '').slice(0, 240), sort++)
      .run();
  }
}


/* ------------------------------------------------------------------ *
 * Minecraft help agent (offline knowledge base, no key needed)
 * ------------------------------------------------------------------ */
const HELP_TOPICS = [
  {
    keys: ['download', 'file', 'pack', 'vault', 'zip'],
    answer:
      'Open a product card in the vault. Tick the files you want, then press DOWNLOAD SELECTED. Or press DOWNLOAD ALL to take the whole pack.',
  },
  {
    keys: ['free', 'price', 'pay', 'money', 'cost'],
    answer:
      'Every product shows its price on the card. A card marked FREE costs nothing. There is no sign-up and no payment step on this site.',
  },
  {
    keys: ['skin', 'character', 'avatar', '3d'],
    answer:
      'The blocky character in the sky uses the owner skin. The head turns to follow your mouse. The owner can upload a new skin in the dashboard.',
  },
  {
    keys: ['shader', 'shaders', 'iris', 'optifine', 'fps', 'smooth', 'lag'],
    answer:
      'For shaders use Iris with Sodium. Pick the Medium preset on a normal laptop and High only on a strong GPU. Turn down render distance before you turn down shaders.',
  },
  {
    keys: ['subscribe', 'youtube', 'channel', 'video', 'follow'],
    answer:
      'Subscribe to @zainverse0 on YouTube. The green button in the pop-up opens the channel with the subscribe box ready.',
  },
  {
    keys: ['discord', 'community', 'chat'],
    answer: 'Join the Discord: https://discord.gg/8nf4r9HZM',
  },
  {
    keys: ['offer', 'discount', 'sale', 'coupon', 'code', 'diwali', 'holi', 'christmas', 'friday'],
    answer:
      'Festival offers show in the bar at the top of the site. If an offer has a code, copy it and show it to the owner.',
  },
  {
    keys: ['contact', 'message', 'email', 'owner'],
    answer: 'Write in the Discord and the owner will answer: https://discord.gg/8nf4r9HZM',
  },
  {
    keys: ['mod', 'mods', 'forge', 'fabric', 'install'],
    answer:
      'Pick Fabric for light mods and Forge for big modpacks. Put the mod file in the mods folder, then start the game with that profile.',
  },
  {
    keys: ['preset', 'effect', 'premiere', 'edit', 'proj'],
    answer:
      'The AE and PR presets are in the vault. Unzip the pack, then import the .mogrt or .prproj file into your project.',
  },
];

function helpAnswer(question) {
  const q = question.toLowerCase();
  let best = null;
  let bestScore = 0;
  for (const topic of HELP_TOPICS) {
    let score = 0;
    for (const key of topic.keys) if (q.includes(key)) score += key.length > 4 ? 2 : 1;
    if (score > bestScore) {
      bestScore = score;
      best = topic;
    }
  }
  if (!best) {
    return {
      answer:
        'I am the ZainVerse Minecraft helper. Ask me about downloads, free packs, shaders, mods, presets, offers or the Discord. If I do not know, ask in the Discord: https://discord.gg/8nf4r9HZM',
      matched: false,
    };
  }
  return { answer: best.answer, matched: true };
}

/* ------------------------------------------------------------------ *
 * Owner AI helper: turns a short order into real dashboard settings
 * ------------------------------------------------------------------ */
const FESTIVALS = {
  diwali: { emoji: 'DIWALI', title: 'DIWALI SALE', code: 'DIWALI', percent: 30 },
  holi: { emoji: 'HOLI', title: 'HOLI SALE', code: 'HOLI', percent: 25 },
  'new year': { emoji: 'NEW YEAR', title: 'NEW YEAR SALE', code: 'NEWYEAR', percent: 25 },
  christmas: { emoji: 'XMAS', title: 'CHRISTMAS SALE', code: 'XMAS', percent: 25 },
  'black friday': { emoji: 'BLACK FRIDAY', title: 'BLACK FRIDAY', code: 'BLACKFRIDAY', percent: 40 },
  blackfriday: { emoji: 'BLACK FRIDAY', title: 'BLACK FRIDAY', code: 'BLACKFRIDAY', percent: 40 },
  holiday: { emoji: 'HOLIDAY', title: 'HOLIDAY SALE', code: 'HOLIDAY', percent: 20 },
  halloween: { emoji: 'HALLOWEEN', title: 'HALLOWEEN SALE', code: 'SPOOKY', percent: 20 },
  eid: { emoji: 'EID', title: 'EID SALE', code: 'EID', percent: 25 },
};

function isoDay(offsetDays) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

const AI_SKY = {
  day: 'day', sunny: 'day', morning: 'day',
  sunset: 'sunset', evening: 'sunset', orange: 'sunset',
  night: 'night', midnight: 'night', dark: 'night',
  storm: 'storm', rain: 'storm', rainy: 'storm', thunder: 'storm',
};
const AI_WATER = {
  blue: 'blue', teal: 'teal', green: 'teal',
  purple: 'purple', violet: 'purple', dark: 'dark', black: 'dark',
};
const AI_CURSOR = {
  pickaxe: 'pickaxe', sword: 'sword', 'grass block': 'block', block: 'block',
  'minecraft logo': 'logo', 'site logo': 'logo', logo: 'logo',
  normal: 'none', default: 'none', none: 'none', arrow: 'none',
};
const AI_CURSOR_LABEL = {
  pickaxe: 'the Minecraft pickaxe', sword: 'the Minecraft sword', block: 'the grass block',
  logo: 'the site logo', none: 'the normal pointer',
};
const AI_SCROLL = {
  creeper: 'creeper', grass: 'grass', 'grass block': 'grass', diamond: 'diamond',
  tnt: 'tnt', pickaxe: 'pickaxe', sword: 'sword', none: 'none', nothing: 'none', off: 'none',
};

const AI_HELP =
  'I can change the site for you. Type "help" any time. Examples:\n' +
  '• change hero line 1 to MINECRAFT\n' +
  '• change banner text to Grab every pack\n' +
  '• make the sky night / change water to purple\n' +
  '• change pointer to sword / change scrollbar icon to creeper\n' +
  '• hide the offer bar / turn off animations / turn off the popup\n' +
  '• add product VIP PACK price 5 dollars description: My best pack\n' +
  '• change price of 1K SPECIAL PRESET PACK to free / rename product X to Y / delete product X\n' +
  '• add Diwali offer for 5 days / delete offer X / stop all offers\n' +
  '• faq: How do I open a pack? | Click the OPEN PACK button.\n' +
  '• show all reviews / hide reviews / delete review by NAME\n' +
  '• send email to subscribers, subject: New pack, message: Grab it now\n' +
  'Put each order on its own line to do many at once.';

function aiClean(value) {
  let s = String(value == null ? '' : value).trim();
  s = s.replace(/^["'`]+/, '').replace(/["'`]+$/, '').trim();
  return s;
}

function aiOnOff(p) {
  if (/\b(off|disable|hide|stop|remove|turn\s+off|switch\s+off|no)\b/.test(p)) return '0';
  if (/\b(on|enable|show|start|turn\s+on|switch\s+on|yes)\b/.test(p)) return '1';
  return null;
}

async function aiSetSettings(env, pairs) {
  const stmts = [];
  for (const [key, value] of Object.entries(pairs)) {
    stmts.push(
      env.DB.prepare(
        'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
      ).bind(key, String(value).slice(0, 600))
    );
  }
  if (stmts.length) await env.DB.batch(stmts);
}

function aiPrice(text) {
  const t = String(text || '').toLowerCase();
  if (/\bfree\b|no\s+cost|zero/.test(t)) return 0;
  const m = t.match(/(\d+(?:\.\d+)?)/);
  return m ? Math.max(0, Math.round(Number(m[1]))) : null;
}

async function aiFindProduct(env, query) {
  const products = await listProducts(env);
  const q = String(query || '').toLowerCase().replace(/["']/g, '').trim();
  if (!q) return null;
  let best = null;
  let bestScore = 0;
  for (const p of products) {
    const t = p.title.toLowerCase();
    let score = 0;
    if (t === q) score = 100;
    else if (t.includes(q) || q.includes(t)) score = 60 + Math.min(t.length, q.length);
    else {
      const words = q.split(/\s+/).filter((w) => w.length > 1);
      const hit = words.filter((w) => t.includes(w)).length;
      if (hit) score = hit * 10;
    }
    if (score > bestScore) {
      bestScore = score;
      best = p;
    }
  }
  return bestScore >= 10 ? best : null;
}

async function aiNotFound(env, query) {
  const list = await listProducts(env);
  return (
    'I did not find a product called "' +
    aiClean(query) +
    '". Your products: ' +
    (list.map((x) => x.title).join(', ') || 'none') +
    '.'
  );
}

async function aiUpdateProduct(env, product, patch) {
  const next = { ...product, ...patch };
  await env.DB.prepare(
    `UPDATE products SET title = ?, tagline = ?, description = ?, price = ?, currency = ?, exclusive = ?, image = ?, tags = ?, updated_at = ? WHERE id = ?`
  )
    .bind(
      String(next.title || 'Untitled').slice(0, 120),
      String(next.tagline || '').slice(0, 200),
      String(next.description || '').slice(0, 4000),
      Math.max(0, Math.round(Number(next.price) || 0)),
      String(next.currency || 'USD').slice(0, 3),
      next.exclusive ? 1 : 0,
      String(next.image || '').slice(0,500),
      JSON.stringify(Array.isArray(next.tags) ? next.tags.slice(0, 8) : []),
      new Date().toISOString(),
      product.id
    )
    .run();
}

const AI_TEXT_RULES = [
  { label: 'banner title', key: 'bannerTitle', re: /\bbanner\s+(?:title|heading|headline|big\s+text)\s*(?:to|as|is|=|:)\s*(.+)$/i },
  { label: 'banner text', key: 'bannerText', re: /\bbanner\s+(?:text|line|subtitle|sub\s*text|sentence)\s*(?:to|as|is|=|:)\s*(.+)$/i },
  { label: 'banner button text', key: 'bannerCta', re: /(?:\bbanner\s+)?button\s+(?:text|label|cta)\s*(?:to|as|is|=|:)\s*(.+)$/i },
  { label: 'banner button link', key: 'bannerUrl', url: true, re: /\bbanner\s+(?:button\s+)?(?:link|url)\s*(?:to|as|is|=|:)\s*(.+)$/i },
  { label: 'banner photo', key: 'bannerImage', url: true, re: /\bbanner\s+(?:image|photo|picture|pic)\s*(?:to|as|is|=|:)\s*(.+)$/i },
  { label: 'hero line 1', key: 'heroTitle1', re: /\bhero\s+(?:line\s*(?:1|one)|title\s*(?:1|one)|first\s+line|first\s+title)\s*(?:to|as|is|=|:)\s*(.+)$/i },
  { label: 'hero line 1', key: 'heroTitle1', re: /\bfirst\s+hero\s+line\s*(?:to|as|is|=|:)\s*(.+)$/i },
  { label: 'hero line 2', key: 'heroTitle2', re: /\bhero\s+(?:line\s*(?:2|two)|title\s*(?:2|two)|second\s+line|second\s+title)\s*(?:to|as|is|=|:)\s*(.+)$/i },
  { label: 'hero line 2', key: 'heroTitle2', re: /\bsecond\s+hero\s+line\s*(?:to|as|is|=|:)\s*(.+)$/i },
  { label: 'hero highlight word', key: 'heroAccent', re: /\bhero\s+(?:accent|highlight|highlight\s+word|accent\s+word|last\s+line|line\s*(?:3|three)|third\s+line)\s*(?:to|as|is|=|:)\s*(.+)$/i },
  { label: 'hero text', key: 'heroLede', re: /\bhero\s+(?:text|description|paragraph|lede|subtitle|sub\s*text)\s*(?:to|as|is|=|:)\s*(.+)$/i },
  { label: 'pop-up text', key: 'subscribeText', re: /\b(?:pop-?up|subscribe)\s+(?:text|message|line|sentence)\s*(?:to|as|is|=|:)\s*(.+)$/i },
  { label: 'site name', key: 'siteName', re: /\b(?:site|website|brand)\s+name\s*(?:to|as|is|=|:)\s*(.+)$/i },
  { label: 'logo image', key: 'logoUrl', url: true, re: /\b(?:site\s+|header\s+)?logo\s+(?:url|link|image)\s*(?:to|as|is|=|:)\s*(.+)$/i },
  { label: 'favicon image', key: 'faviconUrl', url: true, re: /\bfavicon\s*(?:url|link|image)?\s*(?:to|as|is|=|:)\s*(.+)$/i },
  { label: 'Discord link', key: 'discordUrl', url: true, re: /\bdiscord\s+(?:invite\s+|server\s+)?(?:link|url|invite)?\s*(?:to|as|is|=|:)\s*(https?:\/\/\S+)/i },
  { label: 'site tagline', key: 'brandTagline', re: /\b(?:site|brand|website)\s+(?:tagline|slogan)\s*(?:to|as|is|=|:)\s*(.+)$/i },
];

async function aiBroadcast(env, subject, message, link) {
  if (!env.RESEND_API_KEY) {
    return { error: 'Email is not set up yet. Add a RESEND_API_KEY secret in Sites → Secrets.' };
  }
  const rows = await env.DB.prepare('SELECT email FROM subscribers LIMIT 500').all();
  const list = (rows.results || []).map((r) => r.email);
  if (!list.length) return { error: 'There are no subscribers yet.' };
  const from = env.MAIL_FROM || 'ZainVerse <onboarding@resend.dev>';
  const html = `<div style="font-family:Arial,sans-serif;line-height:1.6">
      <h2 style="margin:0 0 12px">${escapeHtml(subject)}</h2>
      <div style="white-space:pre-wrap">${escapeHtml(message)}</div>
      ${link ? `<p><a href="${escapeHtml(link)}">Open the site</a></p>` : ''}
      <p style="color:#777;font-size:12px">ZainVerse — you get this because you subscribed on the site.</p>
    </div>`;
  let sent = 0;
  let failed = 0;
  for (let i = 0; i < list.length; i += 50) {
    const chunk = list.slice(i, i + 50);
    const res = await fetch('https://api.resend.com/emails/batch', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${env.RESEND_API_KEY}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify(chunk.map((to) => ({ from, to: [to], subject, html }))),
    });
    if (res.ok) sent += chunk.length;
    else failed += chunk.length;
  }
  await env.DB.prepare(
    'INSERT INTO mail_log (id, subject, sent, failed, created_at) VALUES (?, ?, ?, ?, ?)'
  )
    .bind(crypto.randomUUID(), subject, sent, failed, new Date().toISOString())
    .run();
  return { sent, failed, total: list.length };
}

async function aiOne(env, prompt) {
  const p = prompt.toLowerCase().trim();
  if (!p) return { reply: 'Tell me what to do. Type "help" to see examples.', actions: [] };
  if (/^(help|what can you do|commands?|hi|hello|hey)\b/.test(p)) {
    return { reply: AI_HELP, actions: [] };
  }

  /* ---------- products ---------- */

  if (
    (/\b(add|create|new)\b/.test(p) ||
      /\b(?:make|create|add)\b\s+(?:a\s+|an\s+|the\s+|new\s+)?(?:product|pack|item|asset)\b/.test(p)) &&
    /\b(product|pack|item|asset)\b/.test(p) &&
    !/\bexclusive\b|\bfeatured\b/.test(p) &&
    !/\b(price|cost|description|title|name|link|url|tagline)\s+(of|for)\b/.test(p) &&
    !/\b(delete|remove|rename|edit|update)\b/.test(p)
  ) {
    let rest = prompt
      .replace(/^.*?\b(?:add|create|new|make)\b\s*(?:a\s+|an\s+|the\s+)?(?:new\s+)?(?:product|pack|item|asset)s?\b/i, '')
      .trim();
    rest = rest.replace(/^(?:named|called|titled|with\s+name|with\s+title|name|title)\s*[:\-]?\s*/i, '');
    let title = '';
    const quoted = rest.match(/^["']([^"']+)["']/);
    if (quoted) title = quoted[1];
    else {
      title = rest.split(
        /\s+(?:price|cost|for|at|with|description|desc|about|tagline|link|url|tags?|exclusive|image|photo)\b|,/i
      )[0];
    }
    title = aiClean(title).replace(/\.$/, '').trim();
    if (!title) {
      return {
        reply: 'Give the product a name. Example: add product "VIP PACK" price 5 dollars',
        actions: [],
      };
    }
    const priceText = (prompt.match(/\b(?:price|cost|for|at)\s*(?:of\s*)?([^,;]+)/i) || [])[1] || prompt;
    const price = aiPrice(priceText) ?? 0;
    const descMatch = prompt.match(
      /\b(?:description|desc|about)\s*[:\-]?\s*(.+?)(?=\s+(?:price|cost|link|url|tags?|tagline)\b|$)/i
    );
    const tagMatch = prompt.match(
      /\btagline\s*[:\-]?\s*(.+?)(?=\s+(?:price|cost|link|url|tags?|description)\b|$)/i
    );
    const tagsMatch = prompt.match(
      /\btags?\s*[:\-]?\s*(.+?)(?=\s+(?:price|cost|link|url|description|tagline)\b|$)/i
    );
    const linkMatch = prompt.match(/\b(?:link|url|download)\s*[:\-]?\s*(https?:\/\/\S+)/i);
    const exclusive = /\bexclusive\b/i.test(p) && !/not\s+exclusive/.test(p);
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const tags = tagsMatch
      ? tagsMatch[1]
          .split(/[,\s]+/)
          .map((t) => t.replace(/^#/, '').trim().toUpperCase())
          .filter(Boolean)
          .slice(0, 6)
      : [];
    await env.DB.prepare(
      `INSERT INTO products (id, title, tagline, description, price, currency, exclusive, image, tags, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'USD', ?, ?, ?, ?, ?)`
    )
      .bind(
        id,
        title.slice(0, 120),
        tagMatch ? aiClean(tagMatch[1]).slice(0, 200) : '',
        descMatch ? aiClean(descMatch[1]).slice(0, 4000) : '',
        price,
        exclusive ? 1 : 0,
        '',
        JSON.stringify(tags),
        now,
        now
      )
      .run();
    if (linkMatch) {
      await writeFiles(env, id, [
        { label: 'DOWNLOAD', url: aiClean(linkMatch[1]), note: 'Pack file' },
      ]);
    }
    return {
      reply:
        'Done. Product "' +
        title +
        '" is on the site. Price: ' +
        (price ? '$' + price : 'FREE') +
        '.' +
        (linkMatch ? ' Download link added.' : ' Add the photo and pack files in PRODUCTS.'),
      actions: ['products'],
    };
  }

  const delProduct = prompt.match(
    /\b(?:delete|remove|erase)\b\s+(?:the\s+)?(?:product|pack|item|asset)\s*(?:named|called)?\s*(.+)$/i
  );
  if (delProduct) {
    const name = aiClean(delProduct[1]);
    const product = await aiFindProduct(env, name);
    if (!product) return { reply: await aiNotFound(env, name), actions: [] };
    await env.DB.prepare('DELETE FROM files WHERE product_id = ?').bind(product.id).run();
    await env.DB.prepare('DELETE FROM products WHERE id = ?').bind(product.id).run();
    return { reply: 'Done. Product "' + product.title + '" is deleted.', actions: ['products'] };
  }

  const priceOrder =
    prompt.match(/\b(?:price|cost)\b\s*(?:of|for)?\s*(.+?)\s*(?:to|at|as|is|=|:)\s*(.+)$/i) &&
    prompt.match(/\b(?:change|set|update|make|put)\b[^]*?\b(?:price|cost)\b\s*(?:of|for)?\s*(.+?)\s*(?:to|at|as|is|=|:)\s*(.+)$/i);
  if (priceOrder) {
    const product = await aiFindProduct(env, priceOrder[1]);
    if (!product) return { reply: await aiNotFound(env, priceOrder[1]), actions: [] };
    const price = aiPrice(aiClean(priceOrder[2]));
    if (price === null) {
      return {
        reply: 'Tell me the new price in numbers. Example: change price of ' + product.title + ' to 5',
        actions: [],
      };
    }
    await aiUpdateProduct(env, product, { price });
    return {
      reply: 'Done. "' + product.title + '" now costs ' + (price ? '$' + price : 'FREE') + '.',
      actions: ['products'],
    };
  }

  const renameOrder =
    prompt.match(/\b(?:rename|retitle)\b\s+(?:the\s+)?(?:product|pack|item)?\s*(.+?)\s+to\s+(.+)$/i) ||
    prompt.match(
      /\b(?:change|set|update)\b\s+(?:the\s+)?(?:product\s+|pack\s+)?(?:title|name)\s+(?:of|for)\s+(.+?)\s+(?:to|as)\s+(.+)$/i
    );
  if (renameOrder) {
    const product = await aiFindProduct(env, renameOrder[1]);
    if (!product) return { reply: await aiNotFound(env, renameOrder[1]), actions: [] };
    const title = aiClean(renameOrder[2]);
    if (!title) return { reply: 'Give the new name.', actions: [] };
    await aiUpdateProduct(env, product, { title });
    return { reply: 'Done. "' + product.title + '" is renamed to "' + title + '".', actions: ['products'] };
  }

  const descOrder =
    prompt.match(/\b(?:description|desc|about)\s+(?:of|for)\s+(.+?)\s+(?:to|as)\s+(.+)$/i) ||
    prompt.match(/\b(?:change|set|update)\b\s+(.+?)(?:'s)?\s+(?:description|desc)\s+(?:to|as)\s+(.+)$/i);
  if (descOrder) {
    const product = await aiFindProduct(env, descOrder[1]);
    if (!product) return { reply: await aiNotFound(env, descOrder[1]), actions: [] };
    const description = aiClean(descOrder[2]);
    await aiUpdateProduct(env, product, { description });
    return { reply: 'Done. The description of "' + product.title + '" is updated.', actions: ['products'] };
  }

  const tagOrder =
    prompt.match(/\b(?:tagline|short\s+line|short\s+text)\s+(?:of|for)\s+(.+?)\s+(?:to|as)\s+(.+)$/i) ||
    prompt.match(/\b(?:change|set|update)\b\s+(.+?)(?:'s)?\s+(?:tagline|short\s+line)\s+(?:to|as)\s+(.+)$/i);
  if (tagOrder) {
    const product = await aiFindProduct(env, tagOrder[1]);
    if (!product) return { reply: await aiNotFound(env, tagOrder[1]), actions: [] };
    const tagline = aiClean(tagOrder[2]);
    await aiUpdateProduct(env, product, { tagline });
    return { reply: 'Done. The short line of "' + product.title + '" is updated.', actions: ['products'] };
  }

  const exOrder =
    prompt.match(/\b(?:make|mark|set)\b\s+(.+?)\s+(?:as\s+)?(exclusive|featured)\b/i) ||
    prompt.match(/\b(?:remove|turn\s+off)\b\s+exclusive\s+(?:from|on|for)\s+(.+)$/i);
  if (exOrder) {
    const product = await aiFindProduct(env, exOrder[1]);
    if (!product) return { reply: await aiNotFound(env, exOrder[1]), actions: [] };
    const on = !/not\s+exclusive|remove|turn\s+off/i.test(prompt);
    await aiUpdateProduct(env, product, { exclusive: on });
    return {
      reply: 'Done. "' + product.title + '" is ' + (on ? '' : 'not ') + 'exclusive now.',
      actions: ['products'],
    };
  }

  /* ---------- switches ---------- */

  const onoff = aiOnOff(p);
  if (onoff !== null) {
    if (/\boffer\s+bar\b/.test(p)) {
      await aiSetSettings(env, { offerBarOn: onoff });
      return { reply: 'Done. The offer bar is now ' + (onoff === '1' ? 'shown' : 'hidden') + '.', actions: ['settings'] };
    }
    if (/\bpop-?up\b/.test(p) && !/\b(text|message|line|sentence)\b/.test(p)) {
      await aiSetSettings(env, { subscribePopup: onoff });
      return { reply: 'Done. The subscribe pop-up is now ' + (onoff === '1' ? 'on' : 'off') + '.', actions: ['settings'] };
    }
    if (/\blow\s*(?:fx|effects?)\b/.test(p) || /\bperformance\s+mode\b/.test(p)) {
      await aiSetSettings(env, { lowFx: onoff });
      return { reply: 'Done. Low effects mode is now ' + (onoff === '1' ? 'on' : 'off') + '.', actions: ['settings'] };
    }
    if (/\banimations?\b/.test(p)) {
      await aiSetSettings(env, { animSections: onoff, animTransitions: onoff });
      return { reply: 'Done. Animations are now ' + (onoff === '1' ? 'on' : 'off') + '.', actions: ['settings'] };
    }
    if (/\btransitions?\b/.test(p)) {
      await aiSetSettings(env, { animTransitions: onoff });
      return { reply: 'Done. Section fade transitions are now ' + (onoff === '1' ? 'on' : 'off') + '.', actions: ['settings'] };
    }
    if (/\bcharacter\b|\bhero\s+figure\b/.test(p)) {
      await aiSetSettings(env, { characterOn: onoff });
      return { reply: 'Done. The character in the sky is now ' + (onoff === '1' ? 'shown' : 'hidden') + '.', actions: ['settings'] };
    }
    if (/\b(e-?mail|mail)\b/.test(p) && /\bproduct\b/.test(p)) {
      await aiSetSettings(env, { mailOnProduct: onoff });
      return { reply: 'Done. Email on new products is now ' + (onoff === '1' ? 'on' : 'off') + '.', actions: ['settings'] };
    }
  }

  /* ---------- sky, water, pointer, scrollbar ---------- */

  if (/\b(change|set|make|turn|put|switch)\b/.test(p)) {
    const skyM = prompt.match(/\bsky\b[^]*?\b(day|sunny|morning|sunset|evening|orange|night|midnight|dark|storm|rain|rainy|thunder)\b/i);
    if (skyM && AI_SKY[skyM[1].toLowerCase()] && !/\b(hero|banner|text)\b/.test(p)) {
      const v = AI_SKY[skyM[1].toLowerCase()];
      await aiSetSettings(env, { sceneSky: v });
      return { reply: 'Done. The sky is now ' + v.toUpperCase() + '.', actions: ['settings'] };
    }
    const waterM = prompt.match(/\bwater\b[^]*?\b(blue|teal|green|purple|violet|dark|black)\b/i);
    if (waterM && AI_WATER[waterM[1].toLowerCase()]) {
      const v = AI_WATER[waterM[1].toLowerCase()];
      await aiSetSettings(env, { sceneWater: v });
      return { reply: 'Done. The water is now ' + v.toUpperCase() + '.', actions: ['settings'] };
    }
  }

  const cursorUrl = prompt.match(/\b(?:pointer|cursor)\s+(?:image|url|link|picture)\s*(?:to|as|is|=|:)\s*(\S+)$/i);
  if (cursorUrl) {
    const v = aiClean(cursorUrl[1]);
    if (!v || /^(none|remove|clear|default|reset)$/i.test(v)) {
      await aiSetSettings(env, { cursorImage: '' });
      return { reply: 'Done. Your own pointer image is removed.', actions: ['settings'] };
    }
    await aiSetSettings(env, { cursorImage: v });
    return { reply: 'Done. Your own pointer image is set. If it does not show, press refresh.', actions: ['settings'] };
  }
  const cursorM =
    prompt.match(/\b(?:pointer|cursor|mouse)\b[^]*?\b(pickaxe|sword|grass\s*block|block|minecraft\s+logo|site\s+logo|logo|normal|default|none|arrow)\b/i) ||
    prompt.match(/\b(pickaxe|sword|grass\s*block|block|minecraft\s+logo|site\s+logo|logo|normal|default|none|arrow)\b[^]*?\b(?:pointer|cursor|mouse)\b/i);
  if (cursorM) {
    const key = cursorM[1].toLowerCase().replace(/\s+/g, ' ');
    const v = AI_CURSOR[key];
    if (v) {
      await aiSetSettings(env, { cursorStyle: v });
      return { reply: 'Done. The mouse pointer is now ' + (AI_CURSOR_LABEL[v] || v) + '.', actions: ['settings'] };
    }
  }

  if (/\bscroll\s*bar\b|\bscrollbar\b|\bscroll\s+icon\b/.test(p)) {
    const url = prompt.match(/(https?:\/\/\S+)/i);
    if (url && !/\b(remove|clear|reset|delete)\b/.test(p)) {
      await aiSetSettings(env, { scrollEmojiUrl: aiClean(url[1]) });
      return { reply: 'Done. The scrollbar now uses your image.', actions: ['settings'] };
    }
    if (/\b(remove|clear|reset|delete)\b/.test(p) && /\b(own|my|image|url|link|custom|picture)\b/.test(p)) {
      await aiSetSettings(env, { scrollEmojiUrl: '' });
      return { reply: 'Done. Your own scrollbar icon is removed. The chosen icon is back.', actions: ['settings'] };
    }
    const m = prompt.match(/\b(creeper|grass\s*block|grass|diamond|tnt|pickaxe|sword|none|nothing|off)\b/i);
    if (m) {
      const v = AI_SCROLL[m[1].toLowerCase().replace(/\s+/g, ' ')];
      if (v) {
        await aiSetSettings(env, { scrollEmoji: v, scrollEmojiUrl: '' });
        return {
          reply: 'Done. The scrollbar icon is now ' + (v === 'none' ? 'hidden' : v.toUpperCase()) + '.',
          actions: ['settings'],
        };
      }
    }
  }

  /* ---------- text settings ---------- */

  for (const rule of AI_TEXT_RULES) {
    const m = prompt.match(rule.re);
    if (!m) continue;
    const value = aiClean(m[1]);
    if (!value) continue;
    if (rule.url && !/^(https?:\/\/|\/|data:image\/)/i.test(value)) {
      return {
        reply: 'That does not look like a link. Give a link that starts with https:// or press upload in SITE SETTINGS.',
        actions: [],
      };
    }
    await aiSetSettings(env, { [rule.key]: value });
    return {
      reply:
        'Done. The ' +
        rule.label +
        ' is now: ' +
        value.slice(0, 120) +
        (value.length > 120 ? '…' : '') +
        '.',
      actions: ['settings'],
    };
  }

  /* ---------- offers ---------- */

  if (!/\boffer\s+bar\b/.test(p)) {
    const days = Number((p.match(/(\d+)\s*day/) || [])[1] || 7);
    const startWord = p.includes('tomorrow') ? 1 : 0;
    const found = Object.keys(FESTIVALS).find((key) => p.includes(key));

    if (found && /add|create|start|make|offer|sale/.test(p) && !/\b(product|pack|title|banner|hero|text)\b/.test(p)) {
      const f = FESTIVALS[found];
      const percent = Number((p.match(/(\d+)\s*%/) || [])[1] || f.percent);
      const id = crypto.randomUUID();
      await env.DB.prepare(
        `INSERT INTO offers (id, emoji, title, text, code, percent, starts_at, ends_at, active, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
      )
        .bind(
          id,
          f.emoji,
          f.title,
          'Festival offer: ' + percent + '% off the whole vault. Ends ' + isoDay(startWord + days) + '.',
          f.code,
          Math.min(90, percent),
          isoDay(startWord),
          isoDay(startWord + days),
          new Date().toISOString()
        )
        .run();
      return {
        reply:
          'Done. ' +
          f.title +
          ' is live from ' +
          isoDay(startWord) +
          ' to ' +
          isoDay(startWord + days) +
          ' — ' +
          percent +
          '% off, code ' +
          f.code +
          '.',
        actions: ['offers'],
      };
    }

    const delOffer = prompt.match(
      /\b(?:delete|remove)\b\s+(?:the\s+)?(?:offer|sale)\s*(?:named|called)?\s*(.+)$/i
    );
    if (delOffer) {
      const q = aiClean(delOffer[1]).toLowerCase();
      const rows = await env.DB.prepare('SELECT id, title FROM offers').all();
      const row = (rows.results || []).find(
        (o) => o.title.toLowerCase().includes(q) || q.includes(o.title.toLowerCase())
      );
      if (!row) return { reply: 'I did not find an offer called "' + aiClean(delOffer[1]) + '".', actions: [] };
      await env.DB.prepare('DELETE FROM offers WHERE id = ?').bind(row.id).run();
      return { reply: 'Done. Offer "' + row.title + '" is deleted.', actions: ['offers'] };
    }

    const onOffer = prompt.match(
      /\b(?:turn|switch)\s+on\b\s+(?:the\s+)?(?:offer|sale)\s*(?:named|called)?\s*(.+)$/i
    );
    if (onOffer) {
      const q = aiClean(onOffer[1]).toLowerCase();
      const rows = await env.DB.prepare('SELECT id, title FROM offers').all();
      const row = (rows.results || []).find((o) => o.title.toLowerCase().includes(q));
      if (!row) return { reply: 'I did not find an offer called "' + aiClean(onOffer[1]) + '".', actions: [] };
      await env.DB.prepare('UPDATE offers SET active = 1 WHERE id = ?').bind(row.id).run();
      return { reply: 'Done. Offer "' + row.title + '" is on the site.', actions: ['offers'] };
    }

    const offOffer = prompt.match(
      /\b(?:turn|switch)\s+off\b\s+(?:the\s+)?(?:offer|sale)\s*(?:named|called)?\s*(.+)$/i
    );
    if (offOffer) {
      const q = aiClean(offOffer[1]).toLowerCase();
      const rows = await env.DB.prepare('SELECT id, title FROM offers').all();
      const row = (rows.results || []).find((o) => o.title.toLowerCase().includes(q));
      if (!row) return { reply: 'I did not find an offer called "' + aiClean(offOffer[1]) + '".', actions: [] };
      await env.DB.prepare('UPDATE offers SET active = 0 WHERE id = ?').bind(row.id).run();
      return { reply: 'Done. Offer "' + row.title + '" is off now.', actions: ['offers'] };
    }

    if (/stop|end|turn off|disable|hide|close/.test(p) && /offer|sale|discount/.test(p)) {
      await env.DB.prepare('UPDATE offers SET active = 0 WHERE active = 1').run();
      return { reply: 'Done. All offers are off now.', actions: ['offers'] };
    }

    if (/\b(add|create|make|start|new)\b/.test(p) && /offer|sale|discount/.test(p)) {
      const percent = Number((p.match(/(\d+)\s*%/) || [])[1] || 20);
      const codeM = prompt.match(/\bcode\s*[:\-]?\s*([A-Za-z0-9_-]+)/i);
      const code = (codeM ? codeM[1] : 'ZAIN').toUpperCase();
      let title = prompt
        .replace(/^.*?\b(?:add|create|make|start|new)\b\s*(?:an?\s+|the\s+)?/i, '')
        .split(/\s+(?:with|for|code|using|at)\b|,|\d+\s*%/i)[0]
        .replace(/\b(?:offer|sale|discount)\b/gi, '')
        .replace(/\s+/g, ' ')
        .trim();
      title = aiClean(title).toUpperCase().slice(0, 50) || 'SPECIAL OFFER';
      const id = crypto.randomUUID();
      await env.DB.prepare(
        `INSERT INTO offers (id, emoji, title, text, code, percent, starts_at, ends_at, active, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
      )
        .bind(
          id,
          'SALE',
          title,
          title + ' — ' + Math.min(90, percent) + '% off the whole vault. Ends ' + isoDay(startWord + days) + '.',
          code,
          Math.min(90, percent),
          isoDay(startWord),
          isoDay(startWord + days),
          new Date().toISOString()
        )
        .run();
      return {
        reply:
          'Done. Offer "' + title + '" is live for ' + days + ' days — ' +
          Math.min(90, percent) + '% off, code ' + code + '.',
        actions: ['offers'],
      };
    }
  }

  /* ---------- FAQ ---------- */

  if (/\bfaq\b/i.test(p) || /\bquestion\b.*\banswer\b/i.test(p)) {
    if (/\b(delete|remove)\b/.test(p)) {
      const q = aiClean(
        prompt.replace(
          /^.*?\b(?:delete|remove)\b\s*(?:the\s+)?(?:faq|question)\s*(?:about|for|with|containing|named|called)?\s*/i,
          ''
        )
      );
      const rows = await env.DB.prepare('SELECT * FROM faq').all();
      const row = (rows.results || []).find(
        (r) => r.q.toLowerCase().includes(q.toLowerCase()) || q.toLowerCase().includes(r.q.toLowerCase())
      );
      if (!row) return { reply: 'I did not find a FAQ about "' + q + '".', actions: [] };
      await env.DB.prepare('DELETE FROM faq WHERE id = ?').bind(row.id).run();
      return { reply: 'Done. FAQ "' + row.q + '" is removed.', actions: ['faq'] };
    }
    let body = prompt
      .replace(/^\s*(?:add|create|new)\s+(?:a\s+|an\s+)?faq\s*[:\-]?\s*/i, '')
      .replace(/^\s*faq\s*[:\-]?\s*/i, '');
    let q = '';
    let a = '';
    if (body.includes('|')) {
      const parts = body.split('|');
      q = aiClean(parts[0]).replace(/^(?:question|q)\s*[:\-]\s*/i, '');
      a = aiClean(parts.slice(1).join('|')).replace(/^(?:answer|a)\s*[:\-]\s*/i, '');
    } else {
      const m = prompt.match(/\bq(?:uestion)?\s*:\s*(.+?)\s+\ba(?:nswer)?\s*:\s*(.+)$/i);
      if (m) {
        q = aiClean(m[1]);
        a = aiClean(m[2]);
      }
    }
    if (!q || !a) {
      return {
        reply:
          'Give the question and the answer with a bar between them. Example: faq: How do I open a pack? | Click the OPEN PACK button.',
        actions: [],
      };
    }
    const count = await env.DB.prepare('SELECT COUNT(*) AS n FROM faq').first();
    await env.DB.prepare('INSERT INTO faq (id, q, a, sort) VALUES (?, ?, ?, ?)')
      .bind(crypto.randomUUID(), q.slice(0, 200), a.slice(0, 900), (count?.n || 0) + 1)
      .run();
    return { reply: 'Done. FAQ "' + q.slice(0, 80) + '" is on the site.', actions: ['faq'] };
  }

  /* ---------- reviews ---------- */

  if (/\breviews?\b/.test(p)) {
    const delReview = prompt.match(
      /\b(?:delete|remove)\b\s+(?:the\s+)?review\s*(?:by|from|of|named|called|saying|with)?\s*(.+)$/i
    );
    if (delReview) {
      const q = aiClean(delReview[1]).toLowerCase();
      const rows = await env.DB.prepare('SELECT * FROM reviews').all();
      const row = (rows.results || []).find(
        (r) => r.name.toLowerCase().includes(q) || r.text.toLowerCase().includes(q)
      );
      if (!row) return { reply: 'I did not find a review by "' + aiClean(delReview[1]) + '".', actions: [] };
      await env.DB.prepare('DELETE FROM reviews WHERE id = ?').bind(row.id).run();
      return { reply: 'Done. The review by ' + row.name + ' is deleted.', actions: ['reviews'] };
    }
    if (/\b(show|publish|approve|turn\s+on|enable|unhide)\b/.test(p) || /\bmake\b.*\bvisible\b/.test(p)) {
      await env.DB.prepare('UPDATE reviews SET visible = 1').run();
      return { reply: 'Done. All reviews are visible on the site now.', actions: ['reviews'] };
    }
    if (/\b(hide|unpublish|turn\s+off|disable|remove)\b/.test(p)) {
      await env.DB.prepare('UPDATE reviews SET visible = 0').run();
      return { reply: 'Done. All reviews are hidden from the site now.', actions: ['reviews'] };
    }
  }

  /* ---------- email ---------- */

  if (/\b(send|mail|broadcast|e-?mail)\b/.test(p) && /\b(subscribers?|everyone|all\s+people|newsletter|list)\b/.test(p)) {
    const subject = aiClean(
      (prompt.match(/\bsubject\s*[:\-]?\s*(.+?)(?=\s+(?:message|body|text|link|url)\b|$)/i) || [])[1] ||
        'New drop on ZainVerse'
    );
    const message = aiClean(
      (prompt.match(/\b(?:message|body|text)\s*[:\-]?\s*(.+?)(?=\s+(?:subject|link|url)\b|$)/i) || [])[1] || ''
    );
    const link = aiClean((prompt.match(/\b(?:link|url)\s*[:\-]?\s*(https?:\/\/\S+)/i) || [])[1] || '');
    if (!message) {
      return {
        reply:
          'Tell me the email text. Example: send email to subscribers, subject: New pack is live, message: Grab the new pack now.',
        actions: [],
      };
    }
    const r = await aiBroadcast(env, subject, message, link);
    if (r.error) return { reply: r.error, actions: [] };
    return {
      reply: 'Done. Email sent to ' + r.sent + ' of ' + r.total + ' subscribers.',
      actions: ['email'],
    };
  }

  /* ---------- questions about the site ---------- */

  if (/\b(list|show|what|which)\b/.test(p) && /\b(products?|packs?|offers?|faq)\b/.test(p)) {
    if (/\boffers?\b/.test(p)) {
      const rows = await env.DB.prepare('SELECT title, percent, active FROM offers ORDER BY created_at DESC LIMIT 20').all();
      const list = (rows.results || []).map(
        (o) => o.title + ' (' + o.percent + '%, ' + (o.active ? 'live' : 'off') + ')'
      );
      return { reply: 'Offers: ' + (list.join(', ') || 'none') + '.', actions: [] };
    }
    if (/\bfaq\b/.test(p)) {
      const rows = await env.DB.prepare('SELECT q FROM faq ORDER BY sort ASC').all();
      return { reply: 'FAQ: ' + ((rows.results || []).map((r) => r.q).join(' | ') || 'none'), actions: [] };
    }
    const list = await listProducts(env);
    return {
      reply:
        'Products: ' +
        (list.map((x) => x.title + ' (' + (x.price ? '$' + x.price : 'FREE') + ')').join(', ') || 'none') +
        '.',
      actions: [],
    };
  }

  /* ---------- a bare product name after delete/remove ---------- */

  if (/\b(delete|remove)\b/.test(p)) {
    const guess = prompt.replace(/^.*?\b(?:delete|remove)\b\s*(?:the\s+)?/i, '').replace(/\bproduct\b|\bpack\b/gi, '');
    const product = await aiFindProduct(env, guess);
    if (product) {
      await env.DB.prepare('DELETE FROM files WHERE product_id = ?').bind(product.id).run();
      await env.DB.prepare('DELETE FROM products WHERE id = ?').bind(product.id).run();
      return { reply: 'Done. Product "' + product.title + '" is deleted.', actions: ['products'] };
    }
    if (/[a-z0-9]{2,}/i.test(guess)) return { reply: await aiNotFound(env, guess), actions: [] };
  }

  return { reply: 'I did not understand that order. ' + AI_HELP, actions: [] };
}

async function aiCommand(env, prompt) {
  const raw = String(prompt || '').trim();
  if (!raw) return { reply: 'Tell me what to do. Type "help" to see examples.', actions: [] };
  const orders = raw
    .split(
      /\s*;\s*|\n+|\s+and\s+(?=(?:change|set|update|make|add|delete|remove|turn|hide|show|rename|switch|stop|send|faq)\b)/
    )
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 8);
  if (orders.length <= 1) return aiOne(env, orders[0] || raw);
  const replies = [];
  const actions = new Set();
  for (const order of orders) {
    try {
      const r = await aiOne(env, order);
      replies.push('• ' + r.reply);
      for (const a of r.actions || []) actions.add(a);
    } catch (error) {
      replies.push('• Not done: ' + (error && error.message ? error.message : error));
    }
  }
  return { reply: replies.join('\n'), actions: [...actions] };
}

async function handleApi(request, env, url) {
  const path = url.pathname;
  const method = request.method;

  // ---------- public ----------
  if (path === '/api/products' && method === 'GET') {
    const products = await listProducts(env);
    const week = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const fresh = products
      .filter((p) => new Date(p.createdAt).getTime() > week)
      .map((p) => p.id);
    return json({ products, fresh });
  }

  if (path === '/api/offers' && method === 'GET') {
    await ensureSchema(env);
    const rows = await env.DB.prepare(
      'SELECT * FROM offers WHERE active = 1 ORDER BY created_at DESC LIMIT 20'
    ).all();
    const now = Date.now();
    const live = (rows.results || []).filter((o) => {
      const start = o.starts_at ? new Date(o.starts_at).getTime() : 0;
      const end = o.ends_at ? new Date(o.ends_at + 'T23:59:59').getTime() : Infinity;
      return now >= start && now <= end;
    });
    return json({
      offers: live.map((o) => ({
        id: o.id,
        emoji: o.emoji || '',
        title: o.title,
        text: o.text || '',
        code: o.code || '',
        percent: o.percent || 0,
        startsAt: o.starts_at || '',
        endsAt: o.ends_at || '',
      })),
      upcoming: (rows.results || [])
        .filter((o) => o.starts_at && new Date(o.starts_at).getTime() > now)
        .map((o) => ({ id: o.id, title: o.title, startsAt: o.starts_at })),
    });
  }

  if (path === '/api/faq' && method === 'GET') {
    await ensureSchema(env);
    const rows = await env.DB.prepare('SELECT * FROM faq ORDER BY sort ASC, q ASC').all();
    return json({ faq: rows.results || [] });
  }

  if (path === '/api/reviews' && method === 'GET') {
    await ensureSchema(env);
    const rows = await env.DB.prepare(
      'SELECT * FROM reviews WHERE visible = 1 ORDER BY created_at DESC LIMIT 40'
    ).all();
    return json({ reviews: rows.results || [] });
  }

  if (path === '/api/reviews' && method === 'POST') {
    await ensureSchema(env);
    if (!sameOrigin(request)) return bad('bad origin', 403);
    const body = await request.json().catch(() => ({}));
    const name = String(body.name || '').trim().slice(0, 40);
    const text = String(body.text || '').trim().slice(0, 600);
    const stars = Math.min(5, Math.max(1, Number(body.stars) || 5));
    if (!name || text.length < 4) return bad('Add your name and a few words.');
    const recent = await env.DB.prepare(
      'SELECT COUNT(*) AS n FROM reviews WHERE created_at > ?'
    )
      .bind(new Date(Date.now() - 10 * 60 * 1000).toISOString())
      .first();
    if (recent && recent.n > 8) return bad('Too many reviews right now. Try later.', 429);
    await env.DB.prepare(
      'INSERT INTO reviews (id, name, text, stars, product, visible, created_at) VALUES (?, ?, ?, ?, ?, 0, ?)'
    )
      .bind(
        crypto.randomUUID(),
        name,
        text,
        stars,
        String(body.product || '').slice(0, 80),
        new Date().toISOString()
      )
      .run();
    return json({ ok: true });
  }

  if (path === '/api/help' && method === 'POST') {
    if (!sameOrigin(request)) return bad('bad origin', 403);
    const body = await request.json().catch(() => ({}));
    const question = String(body.question || '').slice(0, 400);
    if (!question.trim()) return bad('Ask me something about Minecraft.');
    return json(helpAnswer(question));
  }

  if (path === '/api/subscribe' && method === 'POST') {
    await ensureSchema(env);
    if (!sameOrigin(request)) return bad('bad origin', 403);
    const body = await request.json().catch(() => ({}));
    const email = String(body.email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(email) || email.length > 160) {
      return bad('That email does not look right.');
    }
    await env.DB.prepare(
      'INSERT INTO subscribers (email, source, created_at) VALUES (?, ?, ?) ON CONFLICT(email) DO NOTHING'
    )
      .bind(email, String(body.source || 'site').slice(0, 40), new Date().toISOString())
      .run();
    return json({ ok: true });
  }

  if (path.startsWith('/api/images/') && method === 'GET') {
    await ensureSchema(env);
    const id = path.slice('/api/images/'.length);
    const row = await env.DB.prepare('SELECT data FROM images WHERE id = ?').bind(id).first();
    if (!row) return bad('not found', 404);
    const match = /^data:(image\/[a-z+]+);base64,(.*)$/s.exec(row.data);
    if (!match) return bad('bad image', 500);
    const binary = Uint8Array.from(atob(match[2]), (c) => c.charCodeAt(0));
    return new Response(binary, {
      headers: {
        'content-type': match[1],
        'cache-control': 'public, max-age=31536000, immutable',
      },
    });
  }

  if (path.startsWith('/api/files/') && (method === 'GET' || method === 'HEAD')) {
    if (!env.FILES) return bad('File storage is not ready yet.', 503);
    const key = path.slice('/api/files/'.length);
    if (!/^[a-zA-Z0-9-]+$/.test(key)) return bad('not found', 404);
    const object = await env.FILES.get(key);
    if (!object) return bad('not found', 404);
    const name = (object.customMetadata && object.customMetadata.name) || 'file';
    const type = (object.httpMetadata && object.httpMetadata.contentType) || 'application/octet-stream';
    return new Response(method === 'HEAD' ? null : object.body, {
      headers: {
        'content-type': type,
        'content-length': String(object.size),
        'content-disposition': fileDisposition(name),
        'cache-control': 'public, max-age=31536000, immutable',
        'x-content-type-options': 'nosniff',
      },
    });
  }

  if (path === '/api/settings' && method === 'GET') {
    await ensureSchema(env);
    const rows = await env.DB.prepare('SELECT key, value FROM settings').all();
    const out = {};
    for (const row of rows.results || []) {
      if (row.key === 'password_hash') continue;
      out[row.key] = row.value;
    }
    return json({ settings: out });
  }

  if (path === '/api/admin/status' && method === 'GET') {
    await ensureSchema(env);
    const hasPassword = !!(await getSetting(env, 'password_hash'));
    const session = await requireAdmin(request, env);
    return json({ hasPassword, signedIn: !!session });
  }

  // ---------- first run: set the owner password ----------
  if (path === '/api/admin/setup' && method === 'POST') {
    await ensureSchema(env);
    if (!sameOrigin(request)) return bad('bad origin', 403);
    const existing = await getSetting(env, 'password_hash');
    if (existing) return bad('already set up', 409);
    const body = await request.json().catch(() => ({}));
    const password = String(body.password || '');
    if (password.length < 6) return bad('password too short');
    const salt = toHex(crypto.getRandomValues(new Uint8Array(16)));
    const hash = await hashPassword(password, salt);
    await env.DB.prepare('INSERT INTO settings (key, value) VALUES (?, ?)')
      .bind('password_hash', `${salt}:${hash}`)
      .run();
    return json({ ok: true });
  }

  if (path === '/api/admin/login' && method === 'POST') {
    await ensureSchema(env);
    if (!sameOrigin(request)) return bad('bad origin', 403);
    const stored = await getSetting(env, 'password_hash');
    if (!stored) return bad('set up first', 409);
    const body = await request.json().catch(() => ({}));
    const password = String(body.password || '');
    const [salt, hash] = stored.split(':');
    const attempt = await hashPassword(password, salt);
    if (attempt !== hash) {
      await new Promise((r) => setTimeout(r, 250));
      return bad('wrong password', 401);
    }
    const token = toHex(crypto.getRandomValues(new Uint8Array(32)));
    const expires = new Date(Date.now() + SESSION_DAYS * 864e5).toISOString();
    await env.DB.prepare('INSERT INTO sessions (token, expires_at) VALUES (?, ?)')
      .bind(token, expires)
      .run();
    return json(
      { ok: true },
      200,
      {
        'set-cookie': `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${
          SESSION_DAYS * 86400
        }`,
      }
    );
  }

  if (path === '/api/admin/logout' && method === 'POST') {
    const token = cookieGet(request, COOKIE);
    if (token) {
      await ensureSchema(env);
      await env.DB.prepare('DELETE FROM sessions WHERE token = ?').bind(token).run();
    }
    return json({ ok: true }, 200, {
      'set-cookie': `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`,
    });
  }

  // ---------- admin only ----------
  const token = await requireAdmin(request, env);
  if (path.startsWith('/api/admin/') && !token) return bad('sign in first', 401);

  if (path === '/api/admin/products' && method === 'GET') {
    return json({ products: await listProducts(env) });
  }

  if (path === '/api/admin/products' && method === 'POST') {
    if (!sameOrigin(request)) return bad('bad origin', 403);
    const body = await request.json().catch(() => ({}));
    if (!body.title) return bad('title needed');
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    await env.DB.prepare(
      `INSERT INTO products (id, title, tagline, description, price, currency, exclusive, image, tags, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        id,
        String(body.title).slice(0, 120),
        String(body.tagline || '').slice(0, 200),
        String(body.description || '').slice(0, 4000),
        Math.max(0, Math.round(Number(body.price) || 0)),
        String(body.currency || 'USD').slice(0, 3),
        body.exclusive ? 1 : 0,
        String(body.image || '').slice(0, 500),
        JSON.stringify(Array.isArray(body.tags) ? body.tags.slice(0, 8) : []),
        now,
        now
      )
      .run();
    await writeFiles(env, id, body.files);
    return json({ ok: true, id });
  }

  const productMatch = /^\/api\/admin\/products\/([^/]+)$/.exec(path);
  if (productMatch && method === 'PUT') {
    if (!sameOrigin(request)) return bad('bad origin', 403);
    const id = productMatch[1];
    const body = await request.json().catch(() => ({}));
    const now = new Date().toISOString();
    await env.DB.prepare(
      `UPDATE products SET title = ?, tagline = ?, description = ?, price = ?, currency = ?, exclusive = ?, image = ?, tags = ?, updated_at = ? WHERE id = ?`
    )
      .bind(
        String(body.title || 'Untitled').slice(0, 120),
        String(body.tagline || '').slice(0, 200),
        String(body.description || '').slice(0, 4000),
        Math.max(0, Math.round(Number(body.price) || 0)),
        String(body.currency || 'USD').slice(0, 3),
        body.exclusive ? 1 : 0,
        String(body.image || '').slice(0, 500),
        JSON.stringify(Array.isArray(body.tags) ? body.tags.slice(0, 8) : []),
        now,
        id
      )
      .run();
    await writeFiles(env, id, body.files);
    return json({ ok: true });
  }

  if (productMatch && method === 'DELETE') {
    if (!sameOrigin(request)) return bad('bad origin', 403);
    const id = productMatch[1];
    await env.DB.prepare('DELETE FROM files WHERE product_id = ?').bind(id).run();
    await env.DB.prepare('DELETE FROM products WHERE id = ?').bind(id).run();
    return json({ ok: true });
  }

  if (path === '/api/admin/files' && method === 'POST') {
    if (!sameOrigin(request)) return bad('bad origin', 403);
    if (!env.FILES) return bad('File storage is not ready yet. Try again in a minute.', 503);
    const declared = Number(request.headers.get('content-length') || 0);
    if (declared > MAX_UPLOAD_BYTES) return bad('That file is too big. Max 50 MB.', 413);
    const data = await request.arrayBuffer();
    if (!data || !data.byteLength) return bad('No file data.');
    if (data.byteLength > MAX_UPLOAD_BYTES) return bad('That file is too big. Max 50 MB.', 413);
    const name = cleanFileName(url.searchParams.get('name') || 'file');
    const type = request.headers.get('content-type') || 'application/octet-stream';
    const id = crypto.randomUUID();
    await env.FILES.put(id, data, {
      httpMetadata: { contentType: type },
      customMetadata: { name },
    });
    return json({ ok: true, url: '/api/files/' + id, name, size: data.byteLength });
  }

  if (path === '/api/admin/images' && method === 'POST') {
    if (!sameOrigin(request)) return bad('bad origin', 403);
    const body = await request.json().catch(() => ({}));
    const data = String(body.dataUrl || '');
    if (!/^data:image\/(png|jpeg|jpg|webp|gif);base64,/.test(data)) {
      return bad('image must be png, jpg or webp');
    }
    if (data.length > 1_600_000) return bad('image is too big (max ~1.1 MB)');
    const id = crypto.randomUUID();
    await env.DB.prepare('INSERT INTO images (id, data, created_at) VALUES (?, ?, ?)')
      .bind(id, data, new Date().toISOString())
      .run();
    return json({ url: `/api/images/${id}` });
  }

  if (path === '/api/admin/offers' && method === 'GET') {
    const rows = await env.DB.prepare('SELECT * FROM offers ORDER BY created_at DESC LIMIT 60').all();
    return json({ offers: rows.results || [] });
  }

  if (path === '/api/admin/offers' && method === 'POST') {
    if (!sameOrigin(request)) return bad('bad origin', 403);
    const body = await request.json().catch(() => ({}));
    if (!String(body.title || '').trim()) return bad('Give the offer a title.');
    const id = crypto.randomUUID();
    await env.DB.prepare(
      `INSERT INTO offers (id, emoji, title, text, code, percent, starts_at, ends_at, active, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        id,
        String(body.emoji || '').slice(0, 8),
        String(body.title).slice(0, 80),
        String(body.text || '').slice(0, 300),
        String(body.code || '').slice(0, 40),
        Math.min(90, Math.max(0, Number(body.percent) || 0)),
        String(body.startsAt || ''),
        String(body.endsAt || ''),
        body.active === false || body.active === '0' ? 0 : 1,
        new Date().toISOString()
      )
      .run();
    return json({ ok: true, id });
  }

  if (path.startsWith('/api/admin/offers/') && (method === 'PUT' || method === 'DELETE')) {
    if (!sameOrigin(request)) return bad('bad origin', 403);
    const id = path.slice('/api/admin/offers/'.length);
    if (method === 'DELETE') {
      await env.DB.prepare('DELETE FROM offers WHERE id = ?').bind(id).run();
      return json({ ok: true });
    }
    const body = await request.json().catch(() => ({}));
    await env.DB.prepare(
      `UPDATE offers SET emoji = ?, title = ?, text = ?, code = ?, percent = ?,
       starts_at = ?, ends_at = ?, active = ? WHERE id = ?`
    )
      .bind(
        String(body.emoji || '').slice(0, 8),
        String(body.title || '').slice(0, 80),
        String(body.text || '').slice(0, 300),
        String(body.code || '').slice(0, 40),
        Math.min(90, Math.max(0, Number(body.percent) || 0)),
        String(body.startsAt || ''),
        String(body.endsAt || ''),
        body.active === false || body.active === '0' ? 0 : 1,
        id
      )
      .run();
    return json({ ok: true });
  }

  if (path === '/api/admin/faq' && method === 'GET') {
    const rows = await env.DB.prepare('SELECT * FROM faq ORDER BY sort ASC').all();
    return json({ faq: rows.results || [] });
  }

  if (path === '/api/admin/faq' && method === 'POST') {
    if (!sameOrigin(request)) return bad('bad origin', 403);
    const body = await request.json().catch(() => ({}));
    const q = String(body.q || '').trim();
    const a = String(body.a || '').trim();
    if (!q || !a) return bad('Add a question and an answer.');
    const count = await env.DB.prepare('SELECT COUNT(*) AS n FROM faq').first();
    await env.DB.prepare('INSERT INTO faq (id, q, a, sort) VALUES (?, ?, ?, ?)')
      .bind(crypto.randomUUID(), q.slice(0, 200), a.slice(0, 900), (count?.n || 0) + 1)
      .run();
    return json({ ok: true });
  }

  if (path.startsWith('/api/admin/faq/') && method === 'DELETE') {
    if (!sameOrigin(request)) return bad('bad origin', 403);
    await env.DB.prepare('DELETE FROM faq WHERE id = ?')
      .bind(path.slice('/api/admin/faq/'.length))
      .run();
    return json({ ok: true });
  }

  if (path === '/api/admin/reviews' && method === 'GET') {
    const rows = await env.DB.prepare(
      'SELECT * FROM reviews ORDER BY created_at DESC LIMIT 200'
    ).all();
    return json({ reviews: rows.results || [] });
  }

  if (path.startsWith('/api/admin/reviews/') && (method === 'PUT' || method === 'DELETE')) {
    if (!sameOrigin(request)) return bad('bad origin', 403);
    const id = path.slice('/api/admin/reviews/'.length);
    if (method === 'DELETE') {
      await env.DB.prepare('DELETE FROM reviews WHERE id = ?').bind(id).run();
      return json({ ok: true });
    }
    const body = await request.json().catch(() => ({}));
    await env.DB.prepare('UPDATE reviews SET visible = ? WHERE id = ?')
      .bind(body.visible ? 1 : 0, id)
      .run();
    return json({ ok: true });
  }

  if (path === '/api/admin/skin' && method === 'POST') {
    if (!sameOrigin(request)) return bad('bad origin', 403);
    const body = await request.json().catch(() => ({}));
    const dataUrl = String(body.dataUrl || '');
    if (!/^data:image\/png;base64,/.test(dataUrl)) return bad('Send a PNG skin.');
    const binary = atob(dataUrl.split(',')[1] || '');
    if (binary.length === 0 || binary.length > 400000) return bad('That file is too big.');
    const stamp = Date.now();
    await env.DB.prepare('DELETE FROM images WHERE id = ?').bind('skin').run();
    await env.DB.prepare('INSERT INTO images (id, data, created_at) VALUES (?, ?, ?)')
      .bind('skin', dataUrl, new Date().toISOString())
      .run();
    await env.DB.prepare(
      'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
    )
      .bind('skinUrl', '/api/images/skin?v=' + stamp)
      .run();
    return json({ ok: true, skinUrl: '/api/images/skin?v=' + stamp });
  }

  if (path === '/api/admin/ai' && method === 'POST') {
    if (!sameOrigin(request)) return bad('bad origin', 403);
    const body = await request.json().catch(() => ({}));
    return json(await aiCommand(env, String(body.prompt || '').slice(0, 500)));
  }

  if (path === '/api/admin/subscribers' && method === 'GET') {
    const rows = await env.DB.prepare(
      'SELECT email, created_at FROM subscribers ORDER BY created_at DESC LIMIT 500'
    ).all();
    const count = await env.DB.prepare('SELECT COUNT(*) AS n FROM subscribers').first();
    return json({
      count: (count && count.n) || 0,
      subscribers: rows.results || [],
      mailReady: !!env.RESEND_API_KEY,
      from: env.MAIL_FROM || '',
    });
  }

  if (path === '/api/admin/broadcast' && method === 'POST') {
    if (!sameOrigin(request)) return bad('bad origin', 403);
    const body = await request.json().catch(() => ({}));
    const subject = String(body.subject || 'New drop on ZainVerse').slice(0, 120);
    const message = String(body.message || '').slice(0, 4000);
    const link = String(body.link || '').slice(0, 500);
    if (!env.RESEND_API_KEY) {
      return bad('Email is not set up yet. Add a RESEND_API_KEY secret in Sites → Secrets.', 409);
    }
    const rows = await env.DB.prepare('SELECT email FROM subscribers LIMIT 500').all();
    const list = (rows.results || []).map((r) => r.email);
    const from = env.MAIL_FROM || 'ZainVerse <onboarding@resend.dev>';
    const html = `<div style="font-family:Arial,sans-serif;line-height:1.6">
        <h2 style="margin:0 0 12px">${escapeHtml(subject)}</h2>
        <div style="white-space:pre-wrap">${escapeHtml(message)}</div>
        ${link ? `<p><a href="${escapeHtml(link)}">Open the site</a></p>` : ''}
        <p style="color:#777;font-size:12px">ZainVerse — you get this because you subscribed on the site.</p>
      </div>`;

    let sent = 0;
    let failed = 0;
    for (let i = 0; i < list.length; i += 50) {
      const chunk = list.slice(i, i + 50);
      const res = await fetch('https://api.resend.com/emails/batch', {
        method: 'POST',
        headers: {
          authorization: `Bearer ${env.RESEND_API_KEY}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify(
          chunk.map((to) => ({ from, to: [to], subject, html }))
        ),
      });
      if (res.ok) sent += chunk.length;
      else failed += chunk.length;
    }

    await env.DB.prepare(
      'INSERT INTO mail_log (id, subject, sent, failed, created_at) VALUES (?, ?, ?, ?, ?)'
    )
      .bind(crypto.randomUUID(), subject, sent, failed, new Date().toISOString())
      .run();
    return json({ ok: true, sent, failed, total: list.length });
  }

  if (path === '/api/admin/settings' && method === 'PUT') {
    if (!sameOrigin(request)) return bad('bad origin', 403);
    const body = await request.json().catch(() => ({}));
    const allowed = [
      'heroTitle1', 'heroTitle2', 'heroAccent', 'heroLede',
      'bannerTitle', 'bannerText', 'bannerCta', 'bannerUrl', 'bannerImage',
      'siteName', 'logoUrl', 'faviconUrl',
      'sceneSky', 'sceneWater', 'characterOn', 'brandTagline',
      'animSections', 'animTransitions', 'cursorStyle', 'cursorImage',
      'scrollEmoji', 'scrollEmojiUrl',
      'subscribePopup', 'subscribeText', 'offerBarOn', 'lowFx', 'mailOnProduct', 'skinUrl', 'discordUrl', 'reviewTitle',
    ];
    let saved = 0;
    const stmts = [];
    for (const key of allowed) {
      if (!(key in body)) continue;
      const value = String(body[key]).slice(0, 600);
      stmts.push(
        env.DB.prepare(
          'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
        ).bind(key, value)
      );
      saved++;
    }
    if (stmts.length) await env.DB.batch(stmts);
    return json({ ok: true, saved });
  }

  if (path === '/api/admin/password' && method === 'POST') {
    if (!sameOrigin(request)) return bad('bad origin', 403);
    const body = await request.json().catch(() => ({}));
    const password = String(body.password || '');
    if (password.length < 6) return bad('password too short');
    const salt = toHex(crypto.getRandomValues(new Uint8Array(16)));
    const hash = await hashPassword(password, salt);
    await env.DB.prepare(
      "INSERT INTO settings (key, value) VALUES ('password_hash', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
    )
      .bind(`${salt}:${hash}`)
      .run();
    return json({ ok: true });
  }

  return bad('unknown route', 404);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      try {
        await ensureSchema(env);
        return await handleApi(request, env, url);
      } catch (error) {
        return json({ error: String(error && error.message ? error.message : error) }, 500);
      }
    }
    const response = await env.ASSETS.fetch(request);
    const headers = new Headers(response.headers);
    headers.set('x-content-type-options', 'nosniff');
    headers.set('referrer-policy', 'strict-origin-when-cross-origin');
    headers.set('x-frame-options', 'SAMEORIGIN');
    headers.set('permissions-policy', 'geolocation=(), microphone=(), camera=()');
    return new Response(response.body, { status: response.status, headers });
  },
};
