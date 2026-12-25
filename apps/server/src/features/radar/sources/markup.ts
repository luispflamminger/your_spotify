import { z } from "zod";

import { SourceFormatError } from "./types";

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

/** Turns "Rock &#038; Roll" into "Rock & Roll". */
export const decodeEntities = (text: string) =>
  text.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (whole, dec, hex, name) => {
    if (name) {
      return NAMED_ENTITIES[name.toLowerCase()] ?? whole;
    }
    const code = dec ? Number(dec) : parseInt(hex, 16);
    return code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });

/** The content of the first element with this name in a piece of XML. */
export function getElement(xml: string, name: string) {
  const content = xml.match(
    new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`),
  )?.[1];
  const data = content?.match(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/)?.[1];
  return data ?? (content === undefined ? undefined : decodeEntities(content));
}

export const getElements = (xml: string, name: string) =>
  [...xml.matchAll(new RegExp(`<${name}[\\s>][\\s\\S]*?</${name}>`, "g"))].map(
    ([element]) => element,
  );

/** All schema.org objects of a type on an HTML page, at any depth. */
export function getJsonLd(html: string, type: string) {
  const found: unknown[] = [];
  const visit = (value: unknown) => {
    if (Array.isArray(value)) {
      value.forEach(visit);
    } else if (value && typeof value === "object") {
      if ([(value as { "@type"?: unknown })["@type"]].flat().includes(type)) {
        found.push(value);
      } else {
        Object.values(value).forEach(visit);
      }
    }
  };
  const scripts = html.matchAll(
    /<script[^>]*type=["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi,
  );
  for (const [, json] of scripts) {
    try {
      visit(JSON.parse(json!));
    } catch {
      // One broken block must not hide the others.
    }
  }
  return found;
}

/** With more broken entries than this, the format has changed. */
const MAX_INVALID_SHARE = 0.2;

/** Checks each entry alone, so that a single odd one does no harm. */
export function parseEntries<S extends z.ZodType>(
  entries: unknown[],
  schema: S,
): z.infer<S>[] {
  const results = entries.map((entry) => schema.safeParse(entry));
  const valid = results.flatMap((result) =>
    result.success ? [result.data] : [],
  );
  if (entries.length - valid.length > entries.length * MAX_INVALID_SHARE) {
    const error = results.find((result) => !result.success)?.error;
    throw new SourceFormatError(
      `${entries.length - valid.length} of ${entries.length} entries have an unknown format: ${error?.issues[0]?.path.join(".")} ${error?.issues[0]?.message}`,
    );
  }
  return valid;
}
