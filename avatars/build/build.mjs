// Makes avatars/library: one 192 px WebP per picture, and index.json with categories and search words.
// Each picture keeps its id for good; the apps remember it to show what someone picked.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { createAvatar } from '@dicebear/core';
import * as lorelei from '@dicebear/lorelei';
import * as notionists from '@dicebear/notionists';
import * as openPeeps from '@dicebear/open-peeps';
import { Resvg } from '@resvg/resvg-js';
import sharp from 'sharp';

const require = createRequire(import.meta.url);
const SIDE = 192;
/** Square objects must fit in the round avatar. */
const OBJECT_SIDE = 132;
const out = new URL('../library/', import.meta.url).pathname;
const fluent = path.join(path.dirname(require.resolve('@lobehub/fluent-emoji-3d/package.json')), 'assets');
const LANGS = { zh: 'zh-hant', ja: 'ja', en: 'en', fr: 'fr' };

const categories = [
  { id: 'snow', zh: '滑雪', ja: 'スキー', en: 'Snow', fr: 'Ski', pick: '⛷️🏂🎿🛷⛸️🏒🥌🏔️⛰️🗻🏕️🚠🚡🚟🚞❄️☃️⛄🌨️🧊🐧🐻‍❄️🦭🥽🧤🧣🧥🧦🥾🎒🧭🗺️⛺🌲🎄♨️☕🫕🔥⛑️🧗‍♀️🧗‍♂️🏆🥇🛖🪵' },
  { id: 'animals', zh: '動物', ja: 'どうぶつ', en: 'Animals', fr: 'Animaux', pick: '🦊🐻🐼🐨🐯🦁🐺🐶🐱🐰🐹🐭🐮🐷🐵🐸🐔🦝🐴🐗🦄🐲🐧🐻‍❄️🦉🦅🦆🦢🦩🦜🦚🐤🐣🐥🐦🦤🪿🕊️🐿️🦔🦫🦦🦥🦘🦡🦨🦇🦌🫎🐕🐩🐈🐈‍⬛🐅🐆🐎🫏🦓🦬🐂🐃🐄🐖🐏🐑🐐🐪🐫🦙🦒🐘🦣🦏🦛🦍🦧🐇🐊🐢🦎🐍🐉🦕🦖🐳🐋🐬🦭🐟🐠🐡🦈🐙🪼🦀🦞🦐🦑🐌🦋🐛🐝🐞🐾🙈🙉🙊' },
  { id: 'people', zh: '人物', ja: '人物', en: 'People', fr: 'Personnages', pick: '' },
  { id: 'characters', zh: '角色', ja: 'キャラ', en: 'Characters', fr: 'Créatures', pick: '🤖👻👽👾🎃🤡👹👺💀🥷🦸‍♀️🦸‍♂️🦹‍♀️🦹‍♂️🧙‍♀️🧙‍♂️🧚‍♀️🧚‍♂️🧛‍♀️🧛‍♂️🧜‍♀️🧜‍♂️🧝‍♀️🧝‍♂️🧞‍♀️🧞‍♂️🧟‍♀️🧟‍♂️🧌🎅🤶👸🤴👩‍🚀👨‍🚀👩‍🍳👨‍🍳👩‍🎤👨‍🎤🕵️‍♀️🕵️‍♂️💂‍♀️💂‍♂️🗿🪆🧸' },
  { id: 'faces', zh: '表情', ja: '表情', en: 'Faces', fr: 'Émotions', pick: '😀😄😁😆😅🤣🙂🙃🫠😉😊😇🥰😍🤩😘🥲😋😛😜🤪🤑🤗🤭🫣🤫🤔🫡🤨😏🙄😴🥵🥶🥴😵‍💫🤯🤠🥳🥸😎🤓🧐😮😳🥺🥹😭😱😤😈😺😸😹😻😼🙀' },
  { id: 'food', zh: '美食', ja: 'たべもの', en: 'Food', fr: 'Cuisine', pick: '🍜🍣🍙🍱🍛🍝🍤🍥🍡🍢🥟🥠🥮🍔🍟🍕🌭🥪🌮🌯🥙🥘🍲🫕🥗🍳🥞🧇🥐🥖🥨🥯🍞🧀🥩🍗🍖🥓🍿🍦🍧🍨🍩🍪🎂🍰🧁🥧🍫🍬🍭🍮🍯🍎🍊🍋🍌🍉🍇🍓🫐🍒🍑🥭🍍🥥🥝🍅🥑🌽🥕🌶️🥦🍄🧋☕🍵🫖🥛🧃🥤🍺🍷🍸🍹🍶🥂' },
  { id: 'nature', zh: '自然', ja: '自然', en: 'Nature', fr: 'Nature', pick: '⭐🌟🌠☀️🌞🌙🌛🌝🌚🪐🌍🌏☄️🌈⛅☁️🌧️⛈️🌪️⚡💧🌊🔥🌋🏝️🏞️🌅🌄🌸🌹🌺🌻🌼🌷🪻🪷💐🌱🪴🌳🌴🌵🌿☘️🍀🍁🍂🍃🐚🪸🪨💎' },
  { id: 'hobbies', zh: '興趣', ja: '趣味', en: 'Hobbies', fr: 'Loisirs', pick: '⚽⚾🏀🏐🏈🏉🎾🎳🏓🏸🥊🥋⛳🎣🤿🏄‍♀️🏄‍♂️🏊‍♀️🏊‍♂️🚴‍♀️🚴‍♂️🧘‍♀️🧘‍♂️🛹🛼🪁🪂🎯🎱🎮🕹️🎲🧩🀄🎨🎭🎬📷🎥🎧🎤🎸🎹🎻🎷🎺🥁🪗🎵📚🔭🧶🎪🎡🎢🎠🎈🎁🎉🪩👑🎩🧢🕶️❤️🧡💛💚💙💜🖤🤍' },
  { id: 'travel', zh: '交通', ja: 'のりもの', en: 'Travel', fr: 'Transports', pick: '🚗🚕🚙🏎️🛻🚌🚐🚑🚒🚓🚚🚜🏍️🛵🚲🛴🛺🚂🚄🚅🚇🚊🚝🚋✈️🛩️🚁🚀🛸🛰️⛵🛶🚤⛴️🚢⚓🛟🧳🗼🗽🏰🏯⛩️🏠🏡' },
];

/** Soft colors that every picture stands out on; the first ones are the default backgrounds. */
const backgrounds = ['#BDE0FE', '#FFD6A5', '#CDEAC0', '#FFC8DD', '#E2CFEA', '#FDF0B5', '#B8EBE3', '#FFB4A2', '#D9E2EC', '#FFFFFF', '#5B8DEF', '#22304A'];

const names = Object.fromEntries(
  Object.entries(LANGS).map(([lang, folder]) => {
    const data = JSON.parse(fs.readFileSync(require.resolve(`emojibase-data/${folder}/data.json`), 'utf8'));
    return [lang, new Map(data.map((e) => [e.hexcode.toLowerCase().replaceAll('-fe0f', ''), e]))];
  }),
);

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
const pictures = new Map();

async function save(id, png) {
  await sharp(png).webp({ quality: 82, alphaQuality: 85, effort: 6 }).toFile(path.join(out, `${id}.webp`));
}

const segments = new Intl.Segmenter('en', { granularity: 'grapheme' });
async function addEmoji(category) {
  for (const { segment } of segments.segment(category.pick)) {
    const code = [...segment].map((c) => c.codePointAt(0).toString(16).padStart(4, '0')).join('-');
    const id = code.replaceAll('-fe0f', '');
    const known = pictures.get(id);
    if (known) {
      if (!known.c.includes(category.id)) known.c.push(category.id);
      continue;
    }
    const file = [code, id, `${id}-fe0f`].map((n) => path.join(fluent, `${n}.webp`)).find((f) => fs.existsSync(f));
    const entry = { zh: names.zh.get(id), ja: names.ja.get(id), en: names.en.get(id), fr: names.fr.get(id) };
    if (!file || !entry.zh || !entry.ja || !entry.en || !entry.fr) throw new Error(`no picture or name for ${segment} ${code}`);
    const art = await sharp(file).resize(OBJECT_SIDE, OBJECT_SIDE, { fit: 'contain', background: '#0000' }).png().toBuffer();
    const edge = (SIDE - OBJECT_SIDE) / 2;
    await save(id, await sharp(art).extend({ top: edge, bottom: edge, left: edge, right: edge, background: '#0000' }).png().toBuffer());
    const words = new Set(Object.values(entry).flatMap((e) => (e.tags ?? []).map((t) => t.toLowerCase())));
    pictures.set(id, { id, c: [category.id], zh: entry.zh.label, ja: entry.ja.label, en: entry.en.label, fr: entry.fr.label, k: [...words].join(' ') });
  }
}

const two = (n) => `variant${String(n).padStart(2, '0')}`;
const at = (list, i) => list[i % list.length];

/** Three hand-drawn styles, 32 of each, all friendly; every one has different hair. */
async function addPeople() {
  const peepHeads = 'short1 long bun hatBeanie medium1 afro short3 bangs hatHip longCurly pomp buns short5 mediumStraight turban bangs2 dreads1 longBangs flatTop hijab grayShort grayBun twists medium3 noHair2 mediumBangs short2 longAfro mohawk2 cornrows shaved2 bantuKnots'.split(' ');
  const peepFaces = ['smile', 'cute', 'smileBig', 'calm', 'cheeky', 'lovingGrin1', 'smileTeethGap', 'eatingHappy', 'lovingGrin2', 'smileLOL'];
  const beards = { 0: 'full', 10: 'moustache3', 18: 'goatee1', 20: 'full2', 24: 'full3', 30: 'chin' };
  const glasses = { 1: 'glasses', 5: 'sunglasses', 8: 'glasses2', 13: 'glasses3', 16: 'sunglasses2', 21: 'glasses4', 26: 'glasses5' };
  const skins = ['ffdbb4', 'edb98a', 'd08b5b', 'ae5d29', '694d3d'];
  const sets = [
    ['peep', openPeeps, (i) => ({
      head: [peepHeads[i]], face: [at(peepFaces, i)], skinColor: [at(skins, i * 2)],
      headContrastColor: [at(['2c1b18', '724133', 'a55728', '4a312c', 'd6b370', 'c93305'], i)],
      clothingColor: [at(['e78276', '8fa7df', '78e185', 'ffcf77', '9ddadb', 'e279c7'], i)],
      facialHair: [beards[i] ?? 'chin'], facialHairProbability: beards[i] ? 100 : 0,
      accessories: [glasses[i] ?? 'glasses'], accessoriesProbability: glasses[i] ? 100 : 0, maskProbability: 0,
    }), (i) => ({ beard: !!beards[i], glasses: !!glasses[i], hat: /^hat/.test(peepHeads[i]) })],
    ['line', lorelei, (i) => ({
      hair: [two(((i * 3) % 48) + 1 + Math.floor(i / 16))], mouth: [`happy${String((i % 18) + 1).padStart(2, '0')}`],
      eyes: [two((i * 5) % 24 + 1)], eyebrows: [at(['variant01', 'variant02', 'variant04', 'variant06', 'variant10'], i)],
      head: [two((i % 4) + 1)], nose: [two((i % 6) + 1)], glasses: [two((i % 5) + 1)], glassesProbability: i % 5 === 3 ? 100 : 0,
      beardProbability: 0, earringsProbability: i % 6 === 1 ? 100 : 0, frecklesProbability: i % 7 === 2 ? 100 : 0, hairAccessoriesProbability: i % 11 === 4 ? 100 : 0,
    }), (i) => ({ glasses: i % 5 === 3 })],
    ['ink', notionists, (i) => ({
      hair: [i === 0 ? 'hat' : two(i * 2 - 1)], lips: [two((i * 7) % 30 + 1)], eyes: [two((i % 5) + 1)], brows: [two((i % 13) + 1)],
      nose: [two((i * 3) % 20 + 1)], body: [two((i * 4) % 25 + 1)], bodyIconProbability: 0, gestureProbability: 0,
      beard: [two((i % 12) + 1)], beardProbability: i % 8 === 6 && i < 20 ? 100 : 0, glasses: [two((i % 11) + 1)], glassesProbability: i % 4 === 1 ? 100 : 0,
    }), (i) => ({ beard: i % 8 === 6 && i < 20, glasses: i % 4 === 1, hat: i === 0 })],
  ];
  const traits = { glasses: '眼鏡 メガネ glasses lunettes', beard: '鬍子 ひげ beard barbe', hat: '帽子 hat bonnet' };
  let number = 0;
  for (let i = 0; i < 32; i += 1) {
    for (const [name, style, options, has] of sets) {
      const svg = createAvatar(style, { seed: `${name}${i}`, size: SIDE, ...options(i) }).toString();
      const id = `${name}-${String(i + 1).padStart(2, '0')}`;
      await save(id, new Resvg(svg).render().asPng());
      number += 1;
      const words = Object.entries(has(i)).filter(([, yes]) => yes).map(([t]) => traits[t]);
      pictures.set(id, { id, c: ['people'], zh: `人物 ${number}`, ja: `人物 ${number}`, en: `Person ${number}`, fr: `Personne ${number}`, k: ['人 顔 臉 portrait face visage', ...words].join(' ') });
    }
  }
}

for (const category of categories) await (category.id === 'people' ? addPeople() : addEmoji(category));

// The order inside a category is the order of its list above, also for pictures that an earlier one already had.
const order = categories.map(({ id, pick }) => {
  const ids = [...pictures.values()].filter((p) => p.c.includes(id)).map((p) => p.id);
  const wanted = [...segments.segment(pick)].map(({ segment }) => [...segment].map((c) => c.codePointAt(0).toString(16).padStart(4, '0')).join('-').replaceAll('-fe0f', ''));
  return wanted.length ? [...new Set(wanted)] : ids;
});
const index = {
  version: 1,
  backgrounds,
  categories: categories.map(({ id, zh, ja, en, fr }, i) => ({ id, zh, ja, en, fr, pictures: order[i] })),
  pictures: [...pictures.values()].map(({ c, ...rest }) => rest),
};
fs.writeFileSync(path.join(out, 'index.json'), `${JSON.stringify(index)}\n`);
fs.copyFileSync(new URL('LICENSES.txt', import.meta.url), path.join(out, 'LICENSES.txt'));
console.log(index.categories.map((c) => `${c.en} ${c.pictures.length}`).join(', '), '· total', index.pictures.length);
