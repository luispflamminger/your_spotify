/**
 * Music scenes. A country has names for its music ("french", "belgian"), and
 * countries that share a language or a style share a region.
 */

// Region: country = the names for its music, the closest first. A name with
// "*" belongs to the whole region and does not tell the country.
const REGIONS = `
english: US = american, AU = australian, NZ = new zealand|australian, CA = canadian, GB = british|uk|scottish|welsh, IE = irish
german: DE = german|deutsch|deutsche|deutscher|deutschsprachiger, AT = austrian|german, CH = swiss|german, LI = german
french: FR = french|francais, BE = belgian|french, LU = french, MC = french
italian: IT = italian|italiano, SM = italian
dutch: NL = dutch, SR = dutch
latin: ES = spanish|espanol, MX = mexican|*latin, AR = argentine|argentinian|*latin, CO = colombian|*latin, CL = chilean|*latin, PE = peruvian|*latin, VE = venezuelan|*latin, CU = cuban|*latin, PR = puerto rican|*latin, DO = dominican|*latin, EC = ecuadorian|*latin, BO = bolivian|*latin, UY = uruguayan|*latin, PY = paraguayan|*latin, GT = guatemalan|*latin, HN = honduran|*latin, SV = salvadoran|*latin, NI = nicaraguan|*latin, CR = costa rican|*latin, PA = panamanian|*latin
portuguese: BR = brazilian|brasileiro|brasileira, PT = portuguese
nordic: SE = swedish|*nordic, DK = danish|*nordic, NO = norwegian|*nordic, FI = finnish|*nordic, IS = icelandic|*nordic, FO = *nordic
polish: PL = polish|polski
czech: CZ = czech, SK = slovak|czech
russian: RU = russian, UA = ukrainian|russian, BY = belarusian|russian
balkan: RS = serbian|*balkan, HR = croatian|*balkan, BA = bosnian|*balkan, SI = slovenian|*balkan, ME = montenegrin|*balkan, MK = macedonian|*balkan, XK = kosovan|albanian|*balkan, AL = albanian|*balkan, BG = bulgarian|*balkan, RO = romanian|*balkan, MD = moldovan|romanian|*balkan, HU = hungarian|*balkan
greek: GR = greek, CY = cypriot|greek
turkish: TR = turkish|turkce
arabic: EG = egyptian|*arabic, LB = lebanese|*arabic, SY = syrian|*arabic, JO = jordanian|*arabic, PS = palestinian|*arabic, IQ = iraqi|*arabic, SA = saudi|*arabic, AE = emirati|*arabic, KW = kuwaiti|*arabic, QA = *arabic, BH = *arabic, OM = *arabic, YE = yemeni|*arabic, MA = moroccan|*arabic, DZ = algerian|*arabic, TN = tunisian|*arabic, LY = *arabic, SD = sudanese|*arabic
persian: IR = iranian|persian, AF = afghan|persian, TJ = tajik|persian
caucasian: AM = armenian, GE = georgian, AZ = azerbaijani
israeli: IL = israeli|hebrew
korean: KR = korean, KP = korean
japanese: JP = japanese
chinese: CN = chinese, TW = taiwanese|chinese, HK = hong kong|cantonese|chinese, MO = cantonese|chinese, SG = singaporean|chinese
indian: IN = indian, PK = pakistani|indian, BD = bangladeshi|indian, NP = nepali|indian, LK = sri lankan|indian
southeast asian: PH = filipino|pinoy|*southeast asian, ID = indonesian|*southeast asian, TH = thai|*southeast asian, VN = vietnamese|*southeast asian, MY = malaysian|*southeast asian, KH = cambodian|*southeast asian, LA = laotian|*southeast asian, MM = burmese|*southeast asian
african: NG = nigerian|*african, GH = ghanaian|*african, ZA = south african|*african, KE = kenyan|*african, TZ = tanzanian|*african, UG = ugandan|*african, RW = rwandan|*african, SN = senegalese|*african, CI = ivorian|*african, CM = cameroonian|*african, CD = congolese|*african, CG = congolese|*african, AO = angolan|*african, MZ = mozambican|*african, ML = malian|*african, ZW = zimbabwean|*african, ZM = zambian|*african, ET = ethiopian|*african, ER = eritrean|*african, SO = somali|*african, CV = cape verdean|*african, BJ = beninese|*african, BF = burkinabe|*african, GN = guinean|*african, GA = gabonese|*african, MG = malagasy|*african, NA = namibian|*african, BW = botswanan|*african, MW = malawian|*african
caribbean: JM = jamaican, TT = trinidadian|*caribbean, BB = barbadian|*caribbean, HT = haitian|*caribbean, BS = bahamian|*caribbean, GP = *caribbean, MQ = *caribbean
`;

export interface Scene {
  /** Groups countries whose music belongs together, for example "nordic". */
  region: string;
  /** Lower case, the closest first. */
  names: string[];
}

/** Makes spellings equal: "Hip-Hop", "hip hop" and "Hip–hop" are the same. */
export function genreKey(raw: string) {
  return raw
    .toLowerCase()
    .replace(/ß/g, "ss")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\p{L}\p{N}&]+/gu, " ")
    .trim();
}

const scenes = new Map<string, Scene>();
const regionByName = new Map<string, string>();
const countryByName = new Map<string, string>();
for (const line of REGIONS.trim().split("\n")) {
  const [region, countries] = line.split(": ") as [string, string];
  for (const entry of countries.split(", ")) {
    const [code, list] = entry.split(" = ") as [string, string];
    const names = list.split("|").map((name) => name.replace("*", ""));
    scenes.set(code, { region, names });
    for (const name of names) {
      if (!regionByName.has(name)) {
        regionByName.set(name, region);
      }
      if (!list.includes(`*${name}`) && !countryByName.has(name)) {
        countryByName.set(name, code);
      }
    }
  }
}

// Tags also use the names of countries.
const englishNames = new Intl.DisplayNames(["en"], { type: "region" });
for (const code of scenes.keys()) {
  countryByName.set(genreKey(englishNames.of(code)!), code);
}
for (const [name, code] of [
  ["usa", "US"],
  ["england", "GB"],
  ["scotland", "GB"],
  ["wales", "GB"],
  ["deutschland", "DE"],
] as const) {
  countryByName.set(name, code);
}

// Databases still give some countries that no longer exist.
const SUCCESSORS: Record<string, string> = {
  DD: "DE",
  SU: "RU",
  YU: "RS",
  CS: "CZ",
};

/** The country today, or undefined for codes like "XW" (worldwide). */
export function toCountry(code: string | undefined | null) {
  const country = code ? (SUCCESSORS[code] ?? code) : undefined;
  return country && /^(?!X[WEG])[A-Z]{2}$/.test(country) ? country : undefined;
}

export const getScene = (country: string | undefined) =>
  country ? scenes.get(country) : undefined;

/** The country that a tag such as "korean" or "South Korea" means. */
export const countryOfTag = (tag: string) => countryByName.get(genreKey(tag));

/** Splits "south african pop" into the name of the scene and "pop". */
export function splitSceneName(key: string) {
  const words = key.split(" ");
  for (const size of [1, 2]) {
    const scene = words.slice(0, size).join(" ");
    const region = regionByName.get(scene);
    if (region && words.length > size) {
      return { scene, region, rest: words.slice(size).join(" ") };
    }
  }
  return undefined;
}
