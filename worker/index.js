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

async function aiCommand(env, prompt) {
  const p = prompt.toLowerCase().trim();
  if (!p) return { reply: 'Tell me what to do. Example: "add Diwali offer for 5 days".' };

  const found = Object.keys(FESTIVALS).find((key) => p.includes(key));
  const days = Number((p.match(/(\d+)\s*day/) || [])[1] || 7);
  const startWord = p.includes('tomorrow') ? 1 : 0;

  if (found && /add|create|start|make|offer|sale/.test(p)) {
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
        'Done. ' + f.title + ' is live from ' + isoDay(startWord) + ' to ' +
        isoDay(startWord + days) + ' — ' + percent + '% off, code ' + f.code + '.',
      actions: ['offers'],
    };
  }

  if (/stop|end|turn off|remove/.test(p) && /offer|sale/.test(p)) {
    await env.DB.prepare('UPDATE offers SET active = 0 WHERE active = 1').run();
    return { reply: 'All offers are off now.', actions: ['offers'] };
  }

  if (/banner/.test(p)) {
    const text = prompt.replace(/^.*?banner(\s*(to|text|say))?\s*/i, '').trim();
    if (text) {
      await env.DB.prepare(
        'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
      )
        .bind('bannerText', text.slice(0, 300))
        .run();
      return { reply: 'Banner text set to: ' + text.slice(0, 120), actions: ['settings'] };
    }
  }

  if (/faq/.test(p)) {
    const parts = prompt.split('|');
    const cleanQ = (parts[0] || '').replace(/^.*?faq:?\s*/i, '').trim();
    const answer = (parts[1] || '').trim();
    if (cleanQ && answer) {
      const count = await env.DB.prepare('SELECT COUNT(*) AS n FROM faq').first();
      await env.DB.prepare('INSERT INTO faq (id, q, a, sort) VALUES (?, ?, ?, ?)')
        .bind(crypto.randomUUID(), cleanQ.slice(0, 200), answer.slice(0, 900), (count?.n || 0) + 1)
        .run();
      return { reply: 'FAQ added.', actions: ['faq'] };
    }
    return { reply: 'Use: faq: Question | Answer' };
  }

  if (/offer|sale|discount/.test(p)) {
    const title = prompt.replace(/^.*?(add|create|make|start)\s*/i, '').trim() || 'SPECIAL OFFER';
    const id = crypto.randomUUID();
    await env.DB.prepare(
      `INSERT INTO offers (id, emoji, title, text, code, percent, starts_at, ends_at, active, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
    )
      .bind(
        id,
        'SALE',
        title.slice(0, 60).toUpperCase(),
        title + ' — live now.',
        'ZAIN',
        20,
        isoDay(0),
        isoDay(days),
        new Date().toISOString()
      )
      .run();
    return { reply: 'Offer "' + title + '" added for ' + days + ' days.', actions: ['offers'] };
  }

  return {
    reply:
      'I can: add a festival offer (say "add Diwali offer for 5 days"), stop all offers, change the banner text, add an FAQ ("faq: Question | Answer"), or make a plain offer.',
  };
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
