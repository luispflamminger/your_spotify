import { OpenDataClient } from "./openDataClient";

const client = new OpenDataClient("https://query.wikidata.org", {
  intervalMs: 1500,
  maxAttempts: 4,
});

export interface WikidataArtist {
  wikidataId: string;
  spotifyIds: string[];
  deezerIds: string[];
  mbids: string[];
  genres: string[];
  /** ISO 3166-1 alpha-2 codes of citizenship or origin. */
  countries: string[];
  /** ISO 639-1 codes. */
  languages: string[];
}

const PROPERTIES = {
  spotifyId: "P1902",
  deezerId: "P2722",
  mbid: "P434",
} as const;

export type WikidataKey = keyof typeof PROPERTIES;

interface SparqlResult {
  results: { bindings: Record<string, { value: string }>[] };
}

const list = (name: string) =>
  `(GROUP_CONCAT(DISTINCT ?${name}; separator="|") AS ?${name}s)`;

/** Finds the artists that have one of the IDs in an external database. */
export async function getWikidataArtists(key: WikidataKey, ids: string[]) {
  // The IDs go into the query text, so let nothing else than an ID through.
  const values = ids
    .filter((id) => /^[\w-]+$/.test(id))
    .map((id) => `"${id}"`)
    .join(" ");
  if (!values) {
    return [];
  }
  const query = `
SELECT ?item ${["spotify", "deezer", "mbid", "genre", "country", "language"].map(list).join(" ")}
WHERE {
  VALUES ?id { ${values} }
  ?item wdt:${PROPERTIES[key]} ?id.
  OPTIONAL { ?item wdt:P1902 ?spotify }
  OPTIONAL { ?item wdt:P2722 ?deezer }
  OPTIONAL { ?item wdt:P434 ?mbid }
  OPTIONAL {
    ?item wdt:P136/rdfs:label ?genre.
    FILTER(LANG(?genre) = "en")
  }
  OPTIONAL { ?item (wdt:P27|wdt:P495)/wdt:P297 ?country }
  OPTIONAL { ?item (wdt:P1412|wdt:P407)/wdt:P218 ?language }
}
GROUP BY ?item`;
  const result = await client.get<SparqlResult>("/sparql", {
    params: { query, format: "json" },
  });
  return (result?.results.bindings ?? []).map((row): WikidataArtist => {
    const values_ = (name: string) =>
      (row[name]?.value ?? "").split("|").filter(Boolean);
    return {
      wikidataId: row.item!.value.split("/").at(-1)!,
      spotifyIds: values_("spotifys"),
      deezerIds: values_("deezers"),
      mbids: values_("mbids"),
      genres: values_("genres"),
      countries: values_("countrys"),
      languages: values_("languages"),
    };
  });
}
