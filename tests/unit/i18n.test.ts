import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { cleanTag, makeText, pickTag } from "../../src/core/i18n.js";
import { TABLES, textFor } from "../../src/ui/locales.js";

const ROOT = new URL("../../", import.meta.url).pathname;
const en = TABLES["en"]!;
const FORMS = new Set(["zero", "one", "two", "few", "many", "other"]);
const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
/** A plural key's base (`gallery.count`), or undefined for a plain key. */
const pluralBase = (key: string) => {
  const base = key.replace(/\.(zero|one|two|few|many|other)$/, "");
  return base !== key && `${base}.other` in en ? base : undefined;
};

describe("the tables", () => {
  it("has English and Portuguese", () => {
    expect(Object.keys(TABLES).sort()).toEqual(["en", "pt-BR"]);
  });

  for (const [tag, table] of Object.entries(TABLES)) {
    describe(tag, () => {
      it("is flat text with named keys", () => {
        for (const [key, value] of Object.entries(table)) {
          expect(key).toMatch(/^(common|page|player|compare|gallery|details)\.[a-z0-9_]+(\.[a-z]+)?$/);
          expect(typeof value).toBe("string");
          expect(value.trim()).not.toBe("");
        }
      });

      it("has no key English does not have, but extra plural forms", () => {
        for (const key of Object.keys(table)) {
          const base = pluralBase(key);
          if (base) expect(FORMS.has(key.slice(base.length + 1))).toBe(true);
          else expect(en).toHaveProperty([key]);
        }
      });

      it("keeps the placeholders of English", () => {
        for (const [key, value] of Object.entries(table)) {
          const base = pluralBase(key);
          // A plural form may leave {n} out ("one picture").
          const english = placeholders(en[key] ?? en[`${base}.other`]!).filter((p) => !base || p !== "n");
          expect(placeholders(value).filter((p) => !base || p !== "n"), `${tag} ${key}`).toEqual(english);
        }
      });

      it("has no markup and no middle dot", () => {
        for (const [key, value] of Object.entries(table)) expect(value, `${tag} ${key}`).not.toMatch(/[<>·]/);
      });
    });
  }

  it("leaves nothing out in Portuguese", () => {
    expect(Object.keys(en).filter((key) => !(key in TABLES["pt-BR"]!))).toEqual([]);
  });
});

describe("the source", () => {
  const files = (dir: string): string[] =>
    readdirSync(dir).flatMap((name) => {
      const path = join(dir, name);
      return statSync(path).isDirectory() ? files(path) : [path];
    });

  it("shows no middle dot anywhere on the page", () => {
    for (const path of [...files(join(ROOT, "src")).filter((p) => !p.endsWith(".md")), join(ROOT, "index.html")]) {
      expect(readFileSync(path, "utf8"), path).not.toContain("·");
    }
  });

  const code = () => files(join(ROOT, "src")).filter((p) => p.endsWith(".ts")).map((p) => [p, readFileSync(p, "utf8")] as const);

  it("puts only icons into innerHTML, never text", () => {
    for (const [path, source] of code()) {
      for (const line of source.split("\n").filter((l) => l.includes("innerHTML ="))) {
        const value = line.slice(line.indexOf("innerHTML =") + 11);
        // What is assigned: icon(...) calls, empty strings, and the conditions that choose them.
        expect(value.replace(/icon\([^)]*\)|""|\?|:|[\w.!]+\s*(===|<|>)\s*[\w."]+|[\w.]+\.includes\("[^"]*"\)|[\w."\[\]]+(?=\s*\?)|;|\s/g, ""), `${path}: ${line}`).toBe("");
      }
    }
  });

  it("uses every key of the English table", () => {
    const all = code().map(([, source]) => source).join("\n");
    const unused = Object.keys(en)
      .map((key) => key.replace(/\.(zero|one|two|few|many|other)$/, ""))
      .filter((key) => !all.includes(`"${key}"`));
    expect(unused).toEqual([]);
  });
});

describe("picking a table", () => {
  const tags = ["en", "pt-BR", "pt-PT"];

  it("takes the same tag, then the same language, then English", () => {
    expect(pickTag(tags, "pt-BR")).toBe("pt-BR");
    expect(pickTag(tags, "PT-pt")).toBe("pt-PT");
    expect(pickTag(tags, "pt")).toBe("pt-BR");
    expect(pickTag(["en", "pt-BR"], "pt-PT")).toBe("pt-BR");
    expect(pickTag(tags, "pt_BR")).toBe("pt-BR");
    expect(pickTag(tags, "de-DE")).toBe("en");
    expect(pickTag(tags, undefined)).toBe("en");
    expect(pickTag(tags, "")).toBe("en");
    expect(pickTag(tags, "not a tag!")).toBe("en");
  });

  it("takes the table of the same script among a language's tables", () => {
    expect(pickTag(["en", "zh-Hans", "zh-Hant"], "zh-TW")).toBe("zh-Hant");
    expect(pickTag(["en", "zh-Hans", "zh-Hant"], "zh-CN")).toBe("zh-Hans");
    expect(pickTag(["en", "zh-Hans", "zh-Hant"], "zh")).toBe("zh-Hans");
  });

  it("cleans a tag the host writes oddly", () => {
    expect(cleanTag("pt_br")).toBe("pt-BR");
    expect(cleanTag(" en-us ")).toBe("en-US");
    expect(cleanTag("@@")).toBeUndefined();
  });
});

describe("the texts", () => {
  it("speaks the user's language", () => {
    const pt = textFor("pt-BR");
    expect(pt.tag).toBe("pt-BR");
    expect(pt.t("player.play")).toBe("Tocar");
    expect(textFor("de").t("player.play")).toBe("Play");
    expect(textFor(undefined).t("player.play")).toBe("Play");
  });

  it("writes numbers the way the language does", () => {
    expect(textFor("pt-BR").t("player.speed_value", { speed: 0.25 })).toBe("0,25×");
    expect(textFor("en").t("player.speed_value", { speed: 0.25 })).toBe("0.25×");
    expect(textFor("en").t("player.frame_position", { n: 1, total: 1620 })).toBe("frame 1/1620");
    expect(textFor("pt-BR").t("player.frame_position", { n: 12, total: 162 })).toBe("quadro 12/162");
    expect(textFor("en").percent(1)).toBe("100%");
    expect(textFor("pt-BR").percent(2.5)).toMatch(/^250\s?%$/);
  });

  it("picks the plural form", () => {
    expect(textFor("en").tn("gallery.count", 1)).toBe("1 picture");
    expect(textFor("en").tn("gallery.count", 5)).toBe("5 pictures");
    expect(textFor("pt-BR").tn("gallery.count", 1)).toBe("1 imagem");
    expect(textFor("pt-BR").tn("gallery.count", 5)).toBe("5 imagens");
  });

  it("shows English for a key a table leaves out, with English plural rules", () => {
    const tables = { en, fr: { "player.play": "Lire" } };
    const fr = makeText(tables, "fr-FR");
    expect(fr.tag).toBe("fr");
    expect(fr.t("player.play")).toBe("Lire");
    expect(fr.t("player.pause")).toBe("Pause");
    // French puts 0 in "one"; the English text must still say "0 pictures".
    expect(fr.tn("gallery.count", 0)).toBe("0 pictures");
  });

  it("uses the table's own other form before English", () => {
    const fr = makeText({ en, fr: { "gallery.count.other": "{n} images" } }, "fr");
    expect(fr.tn("gallery.count", 1)).toBe("1 images");
  });

  it("leaves an unknown placeholder as it is", () => {
    expect(textFor("en").t("compare.divider", { a: "A" })).toBe("Divider: A, {b}");
  });
});
