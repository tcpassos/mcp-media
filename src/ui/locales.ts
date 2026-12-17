/** Every table in src/locales, put into the page when it is built. */
import { makeText, type Table, type Text } from "../core/i18n.js";

const files = import.meta.glob<Table>("../locales/*.json", { eager: true, import: "default" });

/** The tables by tag (`en`, `pt-BR`...), from their file names. */
export const TABLES: Readonly<Record<string, Table>> = Object.fromEntries(
  Object.entries(files).map(([path, table]) => [path.replace(/^.*\/|\.json$/g, ""), table]),
);

/** The page's texts for a language tag. */
export function textFor(locale: string | undefined): Text {
  return makeText(TABLES, locale);
}
