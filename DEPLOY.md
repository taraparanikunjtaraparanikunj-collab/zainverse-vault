# ZAINVERSE site — owner guide

**Live site:** https://zainverse-vault-yhxvdh.freebuff.site
**Owner dashboard:** https://zainverse-vault-yhxvdh.freebuff.site/#admin

YouTube: https://www.youtube.com/@zainverse0
Discord: https://discord.gg/8nf4r9HZM

The site no longer shows an Admin button. The dashboard is only at the link
above. Keep that link private.

---

## 1. First time in the dashboard

1. Open the dashboard link.
2. Type a password you will remember (6 letters or more).
3. Press **SAVE PASSWORD**.

Next time, the same password signs you in.

## 2. Site settings (top of the dashboard)

Change these, then press **SAVE SITE SETTINGS**:

- **Hero line 1, line 2 and the highlight word** — the big title on the home page.
- **Hero text** — the small paragraph under the title.
- **Banner title, banner text, button text, button link** — the big dark banner
  above the footer. Use Enter in the title to make a new line.
- **Banner photo** — upload a picture or paste an image link.
- **Sky** — day, sunset, night or storm. This changes the 3D world.
- **Water** — blue, teal, purple or dark.
- **Show the character in the sky** — on or off.

Saved changes show on the site at once.

## 2b. Effects, pointer and pop-up

In the same panel:

- **Section scroll animations** — the fade up of each block. Turn off to make
  the page calm.
- **Section fade transitions** — the block by block fade as you scroll.
- **Subscribe pop-up for visitors** — the box that asks visitors to subscribe.
- **Low effects mode** — turns off shadows and heavy effects. The site turns it
  on by itself on weak phones and laptops.
- **Mouse pointer** — Minecraft pickaxe, grass block, sword, or your own image.
  Upload a PNG to use your own.
- **Pop-up text** — the line inside the subscribe box.

## 2c. Email updates

1. Make a free account on Resend (resend.com) and copy its API key.
2. In Sites, open your site, then **Secrets**, and add:
   - `RESEND_API_KEY` = your key
   - `MAIL_FROM` = `ZainVerse <hello@yourdomain.com>` (optional, but a verified
     domain sends to everyone)
3. Reload the dashboard. Now **EMAIL UPDATES** shows "Email is ready".
4. Press **SEND TO SUBSCRIBERS** to write to the list.
5. Leave **Email subscribers when I add a product** ticked to send a short mail
   by itself when you publish a new product.

Visitors join from the pop-up, the footer link, or the banner.

## 2d. Festival offers

- Open **FESTIVAL OFFERS** in the dashboard.
- Add a title, percent, start date, end date, a short line and a code.
- The offer shows in the orange bar at the top, and as a pop-up once per visit.
- Turn an offer off with TURN OFF. Delete it with DELETE.

## 2e. Ask AI

Type a plain order, then press RUN:

- `add Diwali offer for 5 days` — makes the offer with the right dates.
- `add Holi offer 30% for 7 days` — with your own discount.
- `stop all offers` — turns every offer off.
- `change banner to New packs every Friday` — changes the banner line.
- `faq: How do I open a pack? | Click the card, tick files, download.`

The helper works from words, not from the internet, so it needs no key.

## 2f. Character skin

In SITE SETTINGS, under **CHARACTER SKIN**, upload a **64x64** or **128x128**
PNG Minecraft skin. The character in the sky changes at once. The head still
follows the mouse. If the file is not square, the dashboard tells you and keeps
the old skin.

## 2g. FAQ and reviews

- **FAQ**: add a question and an answer. Delete old ones.
- **REVIEWS**: visitors write a review on the site. It waits for you. Press
  SHOW to put it on the page, HIDE to take it down, DELETE to remove it.

## 2h. Minecraft help button

The **MC HELP** button at the bottom right opens a small helper. It answers
questions about downloads, shaders, mods, presets, offers and the Discord.
It also works without any key.

## 2i. Speed

The site checks its own speed. On a slow phone or laptop it lowers the picture
quality, turns off shadows and stops the heavy effects. You can also force it
in SITE SETTINGS with **Low effects mode**.

## 2j. The two starter packs

The site came with the two real packs from the old Netlify site:

- **1K SPECIAL PRESET PACK** — exclusive, links to https://srnky.com/1kzainpreset
- **ADOBE STUFF** — links to the Premiere Pro Drive folder

Edit or delete them in the dashboard like any other product. The New Year
offer (25% off, code NEWYEAR) runs to 5 January.

## 3. Products

1. Press **+ NEW** on the left.
2. Fill in name, price, short line, description, tags.
3. Price `0` means free.
4. Tick **Featured exclusive** to put it in the big section after the hero.
5. Press **UPLOAD PHOTO**, or paste an image link.
6. Press **+ ADD FILE** for each file: name plus link.
7. Press **PUBLISH / SAVE**.

People click a card, tick the files they want, or press **DOWNLOAD ALL**.

## 4. What the page has

Hero, featured drop, product grid, channel videos, tools, big banner, footer.

## 5. Files

- `index.html` — the page
- `src/style.css`, `src/app.css` — the look
- `src/main.js`, `src/app.js` — the logic
- `src/scene.js` — the 3D Minecraft world
- `src/textures.js` — block textures
- `worker/index.js` — the server: products, images, settings, sign-in
- `public/thumbs/`, `public/brand/`

The dashboard and the saved settings need the server file (`worker/index.js`).
A plain static host shows only the starter packs and default words.

## 6. Run it on your computer

```
npm install
npm run dev
```

Use the live link for the dashboard.
