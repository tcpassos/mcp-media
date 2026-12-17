# Page languages

Every text the page shows comes from the tables in this folder, one per language,
named by its BCP 47 tag (`en.json`, `pt-BR.json`). The page picks the table from the
language the chat program sends (`locale` in the MCP Apps host context), or the
browser's: the same tag first (`pt-BR`), then the same language (`pt` and `pt-PT` find
`pt-BR`; with several tables of one language, the one in the same script, such as
`zh-Hant` for `zh-TW`, else the first in alphabetical order), then
`en`. English is the default and the only complete table by rule.

## Adding a language

1. Copy `en.json` to `<tag>.json`, such as `es.json`, `fr.json` or `pt-PT.json`.
2. Translate the values. Leave the keys as they are.
3. Run `npm test`, then `npm run build`. The tables go into the page when it is built,
   so there is no code to change, but the page has to be built again (and released,
   for the Python package and for any server that pins a version) to have the language.

`npm run playground` offers every table in its language menu, to try it by hand.

## Rules for a table

- A key you leave out shows the English text, so a table can be partial while you work.
  The tests list what is missing for `pt-BR` only.
- Keep each `{placeholder}` exactly as in English (`{n}`, `{total}`, `{label}`...).
  You may move it inside the sentence.
- Numbers in placeholders (the speed, frame numbers) are written by the page for the
  language, with `Intl.NumberFormat`: `0,25` in Portuguese, `0.25` in English.
- Plurals: keys ending in `.one`/`.other` are chosen with `Intl.PluralRules` for the
  number `{n}`, by the rules of the language of the table. Add the forms your language
  uses (`.zero`, `.two`, `.few`, `.many`); a form you leave out falls back to `.other`.
  A form may leave `{n}` out ("one picture").
- No markup: the page puts every text in as text, and the tests refuse `<` and `>`.
- No `·` separator and no decorative emoji.
- Languages written right to left are not supported yet: the layout is left to right.

## Adding a text to the page

Add the key to `en.json` (and to `pt-BR.json`), then call `t("player.my_key", { name })`
in the page, or `tn("gallery.my_key", n)` for a plural. Keys are flat, in English, and
start with where the text is shown: `common.` (on more than one view), `page.`,
`player.`, `compare.` or `gallery.`. TypeScript refuses a key that `en.json` does not have.
