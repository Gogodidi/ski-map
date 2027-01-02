import type { SupportedLocale } from '../../locales.ts';

const zh = {
  recorded: '手機記錄',
  filled: '自己補上',
  hint: '沒記錄到的，點地圖上的雪道或纜車補上',
  nothing: '這段期間沒有手機記錄',
  stats: '自己補上 {{runs}} 趟 · {{km}} · 落差 {{drop}} m',
  liftsOnly: '自己補上 {{lifts}} 座纜車',
  added: '已補上 {{name}}',
  removed: '已移除 {{name}}',
  full: '一天最多補 {{n}} 段',
  takeOut: '移除 {{name}}',
  missing: '這次的地圖找不到這一段',
  done: '完成',
};

export type SkiedMessages = typeof zh;

const ja: SkiedMessages = {
  recorded: '電話の記録',
  filled: '手動で追加',
  hint: '記録されなかったコースやリフトを、地図でタップして追加',
  nothing: 'この期間の記録はありません',
  stats: '手動で追加 {{runs}} 本 · {{km}} · 標高差 {{drop}} m',
  liftsOnly: '手動で追加 リフト {{lifts}} 基',
  added: '{{name}} を追加しました',
  removed: '{{name}} を外しました',
  full: '1日に追加できるのは {{n}} 区間までです',
  takeOut: '{{name}} を外す',
  missing: '現在の地図にこの区間がありません',
  done: '完了',
};

const en: SkiedMessages = {
  recorded: 'Recorded',
  filled: 'Added by you',
  hint: 'Tap a run or lift on the map to add what was not recorded',
  nothing: 'Nothing was recorded in this time',
  stats: 'Added by you: {{runs}} runs · {{km}} · {{drop}} m drop',
  liftsOnly: 'Added by you: {{lifts}} lifts',
  added: 'Added {{name}}',
  removed: 'Removed {{name}}',
  full: 'Up to {{n}} a day can be added',
  takeOut: 'Remove {{name}}',
  missing: 'Not on the current map',
  done: 'Done',
};

const fr: SkiedMessages = {
  recorded: 'Enregistré',
  filled: 'Ajouté par vous',
  hint: 'Touchez une piste ou une remontée pour ajouter ce qui manque',
  nothing: 'Rien n’a été enregistré sur cette période',
  stats: 'Ajouté par vous : {{runs}} pistes · {{km}} · {{drop}} m de dénivelé',
  liftsOnly: 'Ajouté par vous : {{lifts}} remontées',
  added: '{{name}} : ajouté',
  removed: '{{name}} : retiré',
  full: '{{n}} ajouts par jour au maximum',
  takeOut: 'Retirer {{name}}',
  missing: 'Absent de la carte actuelle',
  done: 'Terminé',
};

export const skiedMessages = (locale: SupportedLocale): SkiedMessages =>
  locale === 'ja' ? ja : locale === 'en' ? en : locale === 'fr' ? fr : zh;
