/**
 * The page's texts in the user's language, with no DOM.
 *
 * Every text is asked for by key (`t("player.play")`). The tables are
 * `src/locales/<tag>.json`: en.json has every key, any other table may leave one out
 * and the English text is shown. See src/locales/README.md.
 */
import type en from "../locales/en.json";

/** A table: flat keys, text values. */
export type Table = Readonly<Record<string, string>>;
type EnKey = keyof typeof en;
/** A plural key, without its `.one`/`.other` ending: `gallery.count`. */
export type PluralKey = EnKey extends infer K ? (K extends `${infer P}.other` ? P : never) : never;
/** A plain key: every key of en.json but the plural forms. */
export type Key = Exclude<EnKey, `${PluralKey}.${string}`>;
export type Vars = Readonly<Record<string, string | number>>;

export interface Text {
  /** The tag of the table the page speaks: `en`, `pt-BR`... */
  readonly tag: string;
  t(key: Key, vars?: Vars): string;
  /** A plural: the form for `n` in the language of the table it comes from; `{n}` is `n`. */
  tn(key: PluralKey, n: number, vars?: Vars): string;
  /** A share (1 is 100 %) as the language writes it, whole. */
  percent(value: number): string;
}

export const FALLBACK = "en";

/** `pt_br` → `pt-BR`; a tag the browser does not know → undefined. */
export function cleanTag(locale: string | undefined): string | undefined {
  const raw = (locale ?? "").trim().replace(/_/g, "-");
  if (!raw) return undefined;
  try {
    return Intl.getCanonicalLocales(raw)[0];
  } catch {
    return undefined;
  }
}

/**
 * The table for a language: the same tag (`pt-BR`), then the same language
 * (`pt` and `pt-PT` find `pt-BR`; the first in order when there are several), then en.
 */
export function pickTag(tags: readonly string[], locale: string | undefined): string {
  const wanted = cleanTag(locale);
  if (!wanted) return FALLBACK;
  const lower = wanted.toLowerCase();
  const exact = tags.find((tag) => tag.toLowerCase() === lower);
  if (exact) return exact;
  const language = lower.split("-")[0];
  const same = [...tags].sort().filter((tag) => tag.toLowerCase().split("-")[0] === language);
  // Of a language's tables, the one in the same script first (zh-TW finds zh-Hant, not zh-Hans).
  const script = scriptOf(wanted);
  return same.find((tag) => script && scriptOf(tag) === script) ?? same[0] ?? FALLBACK;
}

/** The script a tag is written in, as the browser guesses it: `zh-TW` → `Hant`. */
function scriptOf(tag: string): string | undefined {
  try {
    return new Intl.Locale(tag).maximize().script;
  } catch {
    return undefined;
  }
}

function fill(text: string, vars: Vars | undefined, format: (n: number) => string): string {
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (whole, name: string) => {
    const value = vars[name];
    if (value === undefined) return whole;
    return typeof value === "number" ? format(value) : value;
  });
}

function safely<T>(make: (tag: string) => T, tag: string): T {
  try {
    return make(tag);
  } catch {
    return make(FALLBACK);
  }
}

/** The texts of one language, from the tables there are. `en` must be among them. */
export function makeText(tables: Readonly<Record<string, Table>>, locale: string | undefined): Text {
  const english = tables[FALLBACK];
  if (!english) throw new Error("there is no English table");
  const tag = pickTag(Object.keys(tables), locale);
  const own = tables[tag] ?? english;
  const numbers = new Map<string, Intl.NumberFormat>();
  const plurals = new Map<string, Intl.PluralRules>();
  const numberIn = (lang: string) => {
    let format = numbers.get(lang);
    if (!format) numbers.set(lang, (format = safely((l) => new Intl.NumberFormat(l, { maximumFractionDigits: 2, useGrouping: false }), lang)));
    return format;
  };
  const pluralIn = (lang: string) => {
    let rules = plurals.get(lang);
    if (!rules) plurals.set(lang, (rules = safely((l) => new Intl.PluralRules(l), lang)));
    return rules;
  };
  const percent = safely((l) => new Intl.NumberFormat(l, { style: "percent", maximumFractionDigits: 0, useGrouping: false }), tag);

  // A text and the language it is in: the user's table, or English when it lacks the key.
  const find = (key: string): [string, string] | undefined => {
    const mine = own[key];
    if (mine !== undefined) return [mine, tag];
    const theirs = english[key];
    return theirs === undefined ? undefined : [theirs, FALLBACK];
  };

  return {
    tag,
    t(key, vars) {
      const found = find(key);
      if (!found) return key;
      return fill(found[0], vars, (n) => numberIn(found[1]).format(n));
    },
    tn(key, n, vars) {
      // The form is chosen by the rules of the table the text comes from, so a partial
      // table never mixes its plural rules with English forms.
      const pick = (table: Table, lang: string): [string, string] | undefined => {
        const form = pluralIn(lang).select(n);
        const text = table[`${key}.${form}`] ?? table[`${key}.other`];
        return text === undefined ? undefined : [text, lang];
      };
      const found = pick(own, tag) ?? pick(english, FALLBACK);
      if (!found) return key;
      return fill(found[0], { ...vars, n }, (x) => numberIn(found[1]).format(x));
    },
    percent: (value) => percent.format(value),
  };
}
