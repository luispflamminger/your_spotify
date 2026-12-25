/**
 * The genre vocabulary: one spelling per genre, and how genres belong
 * together. MusicBrainz, Wikidata and Deezer each write genres in their own
 * way ("hip hop", "hip-hop", "Rap/Hip Hop"), and none of them has a complete
 * hierarchy.
 */

export const GENRE_FAMILIES = {
  "hip-hop": "Hip-Hop",
  pop: "Pop",
  rock: "Rock",
  electronic: "Electronic",
  "rnb-soul": "R&B & Soul",
  chill: "Lo-fi & Ambient",
  "jazz-blues": "Jazz & Blues",
  folk: "Folk & Country",
  metal: "Metal & Punk",
  latin: "Latin",
  reggae: "Reggae & Dancehall",
  world: "Around the World",
  classical: "Classical & Scores",
} as const;

export type GenreFamily = keyof typeof GENRE_FAMILIES;

export interface GenreDefinition {
  name: string;
  /** The next wider genre. Undefined for the widest genres of a family. */
  parent?: string;
  family: GenreFamily;
}

// Indentation is the hierarchy: a genre belongs to the line above it that is
// less indented. Other spellings follow after "=".
const TREE = `
#hip-hop
hip hop = rap, hip hop rap, rap hip hop, hip hop music, rap music, hip hop & rap, urban
  east coast hip hop = east coast rap, new york hip hop
    drumless hip hop = drumless
    mafioso rap
  west coast hip hop = west coast rap
    g-funk = g funk
    hyphy
  southern hip hop = southern rap, dirty south, houston rap, texas hip hop
    memphis rap = memphis hip hop
      phonk = rare phonk
    crunk
    bounce
    atlanta hip hop = atlanta rap, atl hip hop
  midwest hip hop = midwest rap, chicago hip hop, chicago rap, detroit hip hop, detroit rap
    chopper
  old school hip hop = old school rap, oldschool hip hop, golden age hip hop, 90s hip hop
  boom bap = boombap, underground boom bap
  alternative hip hop = alternative rap, experimental hip hop, left-field hip hop, indie hip hop
    abstract hip hop
    industrial hip hop
    punk rap
      rage = rage rap, rage beats
    comedy hip hop = comedy rap, humorous rap
  underground hip hop = underground rap
  conscious hip hop = conscious rap, political hip hop
  hardcore hip hop = hardcore rap, horrorcore, battle rap
  gangsta rap = gangster rap, gangsta, gangsta hip hop, street rap, coke rap
  jazz rap = jazz hip hop, jazzy hip hop, nu jazz hip hop
  melodic rap = melodic hip hop, rap sung, sing-rap
  pop rap = pop hip hop, pop-rap, frat rap
  emo rap = emo hip hop, emo trap, sad rap, soundcloud rap
  cloud rap = cloud
    plugg = pluggnb, plug
  trap = trap music, trap rap, trap hip hop, southern trap, atlanta trap
    trap metal = scream rap
  drill = drill music, chicago drill
    uk drill
    new york drill = brooklyn drill, bronx drill, ny drill
    jersey drill = jersey club rap
  uk hip hop = british hip hop, uk rap, british rap
    road rap
    grime = neo-grime
  christian hip hop = christian rap
  deutschrap = german hip hop, german rap, deutscher hip hop, deutscher rap, deutschsprachiger hip hop, hip hop deutsch, german hip-hop music, austrian hip hop, swiss hip hop, austrian rap
    german boom bap = deutscher boom bap, rucksackrap, oldschool deutschrap
    german street rap = strassenrap, straßenrap, german gangsta rap, gangsta-rap deutsch, german gangster rap
    german trap = deutschtrap, deutscher trap, german trap rap
      german drill = deutscher drill
    german cloud rap = deutscher cloud rap
    german pop rap = deutschpop rap
    german alternative rap = german underground rap, hamburger schule rap, german conscious rap, german emo rap
  french hip hop = french rap, rap francais, rap français, hip hop francais, hip hop français, francophone hip hop
  italian hip hop = italian rap, rap italiano, italian trap
  spanish hip hop = spanish rap, rap español
  polish hip hop = polish rap, polski hip hop
  russian hip hop = russian rap
  turkish hip hop = turkish rap, turkce rap, arabesk rap
  dutch hip hop = nederhop, dutch rap
  nordic hip hop = swedish hip hop, danish hip hop, norwegian hip hop, finnish hip hop
  canadian hip hop = canadian rap, toronto hip hop
  australian hip hop = aussie hip hop, australian rap
  african hip hop = hip hop africain, south african hip hop, nigerian hip hop
#chill
lo-fi = lofi, lo fi
  lo-fi hip hop = lofi hip hop, lo-fi beats, lofi beats, study beats, lo-fi study
  chillhop = chill hop
  instrumental hip hop = beats, turntablism, beat music, jazzhop, instrumental hip-hop
downtempo = down tempo, chillout, chill out, chill-out, lounge, chill
  trip hop = trip-hop, triphop
ambient = ambient music, dark ambient, space ambient, drone, ambient pop music
  new age = meditation, healing music, sleep, nature sounds, neoclassical new age
#electronic
electronic = electronic music, electro, electronica, edm, electronic dance music, dance, dance music, club, dj, deejay
  house = house music, chicago house
    deep house
      organic house
    tropical house
    tech house
    progressive house
    french house = french touch, filter house
    lo-fi house = outsider house
    acid house
    electro house = big room, big room house, complextro, dutch house, fidget house, bass house
    future house = slap house
    afro house = amapiano, gqom
    jazz house = nu jazz house
    disco house = nu disco, nu-disco, funky house
    melodic house = melodic techno, melodic house & techno
    eurodance = euro house, italo dance, euro-dance, hands up
  techno = techno music, detroit techno, berlin techno
    minimal techno = minimal, microhouse
    hard techno = industrial techno, schranz, acid techno
    dub techno
  trance = trance music, uplifting trance, vocal trance, tech trance, neo-trance
    progressive trance
    psytrance = psychedelic trance, goa trance, goa
    hard trance = hardstyle, hard dance, jumpstyle, rawstyle
  hardcore techno = gabber, happy hardcore, hard tekk, hardtekk, frenchcore, speedcore, hardcore electronic
  drum and bass = drum & bass, drum n bass, dnb, d&b, drum 'n' bass, neurofunk, jump up
    liquid drum and bass = liquid dnb, liquid funk, liquid drum & bass
    jungle = ragga jungle, atmospheric drum and bass
  uk garage = garage, 2-step, 2 step, speed garage, ukg, uk funky
    future garage
    bassline
  breakbeat = big beat, breaks, nu skool breaks, breakcore, broken beat
  dubstep = brostep, riddim, melodic dubstep, post-dubstep
    chillstep
    wave = hardwave, wave music
  bass music = uk bass, future bass, bass, midtempo bass, glitch hop, jersey club, footwork, juke
    trap edm = festival trap, edm trap, hybrid trap
  drift phonk = brazilian phonk, phonk house, aggressive phonk
  synthwave = retrowave, outrun, darksynth, chillsynth, vaporwave, dreamwave
  chillwave = chill wave
  idm = intelligent dance music, glitch, leftfield, experimental electronic
  indietronica = indie electronic, folktronica, electroclash, dance-punk
#pop
pop = pop music, mainstream pop, contemporary pop, adult contemporary, easy listening
  dance-pop = dance pop, teen pop, europop, euro pop
  electropop = electro pop, electro-pop, hyperpop, bubblegum bass
  synth-pop = synthpop, synth pop, electronic pop, new romantic, sophisti-pop
  indie pop = indie-pop, twee pop, jangle pop, alternative indie pop
    bedroom pop = lo-fi pop, lofi pop, lo-fi indie
    dream pop = ethereal wave
  alternative pop = alt-pop, alt pop, art pop, dark pop, experimental pop
  psychedelic pop = psych pop, hypnagogic pop, baroque pop, chamber pop
  pop rock = pop-rock, soft rock, power pop, piano rock, pop/rock
  singer-songwriter = singer/songwriter, singer-songwriter music, singer songwriter, liedermacher
  k-pop = korean pop, kpop
  j-pop = japanese pop, city pop, jpop, anime
  german pop = deutschpop, deutsch-pop, deutscher pop, german indie pop, austropop, neue deutsche poesie, deutsche musik
    neue neue deutsche welle = nndw, neo ndw
    schlager = german schlager, partyschlager, volkstümliche musik, ballermann, deutscher schlager
  french pop = chanson, chanson francaise, chanson française, variete francaise, variété française, nouvelle chanson
  britpop = brit pop, britpop revival
  christmas = christmas music, holiday
#rock
rock = rock music, rock & roll, rock and roll, rock'n'roll, classic rock, album rock, rock n roll
  alternative rock = alt-rock, alternative, alt rock, modern rock, alternative & indie
    indie rock = indie, indie-rock, indie music
      surf rock = surf, surf pop, surf music
      indie folk rock
      german indie rock = deutschrock, german indie, hamburger schule, german rock, indie deutsch
      midwest emo = emo
    grunge = post-grunge
    post-rock = math rock
    shoegaze = dreamgaze, slowcore, nu gaze
    garage rock = garage rock revival, garage punk, lo-fi rock
    funk rock
    rap rock = rapcore, rap metal, crossover
  psychedelic rock = psychedelic, neo-psychedelia, psych rock, acid rock, space rock, neo-psychedelic, garage psych
  progressive rock = prog rock, art rock, krautrock, jazz rock
  hard rock = glam rock, stoner rock, arena rock
  blues rock = southern rock, boogie rock
  folk rock = country rock, heartland rock, roots rock
  post-punk = post punk, new wave, dark wave, coldwave, gothic rock, post-punk revival, darkwave
    neue deutsche welle = ndw
#rnb-soul
r&b = rnb, r b, rhythm and blues, rhythm & blues, r'n'b, r & b
  contemporary r&b = contemporary rnb, modern r&b, urban contemporary
  alternative r&b = alternative rnb, alt r&b, pbr&b, indie r&b, dark r&b, experimental r&b
  trap soul = trapsoul, trap r&b
  hip hop soul = new jack swing
  german r&b = german rnb, deutscher r&b, german soul
  uk r&b = british r&b, uk soul
soul = soul music, soul & funk, blue-eyed soul, classic soul, southern soul, motown
  neo soul = neo-soul, neosoul
  psychedelic soul
  gospel = christian, contemporary christian, worship
funk = funk music, p-funk, synth-funk, electro-funk, jazz-funk, boogie, g funk soul
  acid jazz
disco = disco music, italo disco, post-disco, italo-disco
#jazz-blues
jazz = jazz music, vocal jazz, contemporary jazz, modern jazz
  smooth jazz = cool jazz
  jazz fusion = fusion, nu jazz, nu-jazz, future jazz, electro swing
  bebop = hard bop, bop, post-bop, modal jazz, free jazz, avant-garde jazz
  swing = big band, traditional pop, swing music, dixieland
  spiritual jazz = soul jazz
blues = blues music, electric blues, delta blues, chicago blues
#folk
folk = folk music, traditional folk, contemporary folk, celtic, irish folk, bluegrass, sea shanty
  indie folk = folk pop, folk-pop, chamber folk, freak folk, psychedelic folk, alternative folk, stomp and holler
  volksmusik = blasmusik, german folk, bavarian folk
country = country music, contemporary country, country pop, outlaw country, nashville sound
  country rap = country trap, hick hop
  americana = alt-country, alternative country, roots, alternative country-rock
#metal
metal = heavy metal, metal music, thrash metal, death metal, black metal, power metal, doom metal, progressive metal
  nu metal = nu-metal, alternative metal, industrial metal, neue deutsche härte
  metalcore = deathcore, post-hardcore, electronicore, melodic metalcore
punk = punk rock, punk music, hardcore punk, skate punk, ska punk, street punk, hardcore
  pop punk = pop-punk, easycore, emo pop, neon pop punk
  german punk = deutschpunk, punk deutsch
#latin
latin = latin music, latin pop, pop latino, tropical, latin rock
  reggaeton = reggaetón, latin urban, urbano latino, neoperreo, perreo
  latin trap = trap latino
  salsa = bachata, merengue, cumbia, mambo
  flamenco = rumba, rumba catalana, nuevo flamenco, flamenco pop
  brazilian = mpb, samba, brazilian funk, funk carioca, baile funk, brazilian music, sertanejo, forro
    bossa nova = bossa, bossa nova jazz
  regional mexican = corrido, corridos tumbados, mariachi, norteño, banda
#reggae
reggae = reggae music, roots reggae, lovers rock, rocksteady, reggae fusion, reggae-pop
  dancehall = ragga, trap dancehall, bashment
  dub = dub music
  ska = ska music, third wave ska, 2 tone
  soca = calypso
#world
world = world music, worldbeat, musique du monde, ethnic
  afrobeats = afrobeat, afropop, afro pop, afro-pop, afroswing, afro trap, highlife, afro fusion, alte, african music, afro
  asian = indian music, bollywood, asian music, mandopop, j-rock, k-indie, bhangra, desi hip hop
  oriental = arabic music, arabic pop, turkish pop, rai, raï, turkish, arabesque, anatolian rock
  balkan = balkan brass, klezmer, turbo-folk, balkan pop, polka
#classical
classical = classical music, klassik, orchestral, orchestra, baroque, romantic classical, opera, choral, romantic period
  modern classical = neoclassical, neo-classical, contemporary classical, minimalism, post-minimalism, solo piano, piano, neoclassicism
soundtrack = film score, film music, film soundtrack, score, films/games, cinematic classical, filme/videospiele, video game music, video games, musical, musical theatre, show tunes, movie soundtrack, tv soundtrack, cinematic
`;

// A few genres have a usual spelling that is not just capital letters.
const LABELS: Record<string, string> = {
  "hip hop": "Hip-Hop",
  "r&b": "R&B",
  "contemporary r&b": "Contemporary R&B",
  "alternative r&b": "Alternative R&B",
  "german r&b": "German R&B",
  "uk r&b": "UK R&B",
  deutschrap: "Deutschrap",
  "german boom bap": "Deutschrap Boom Bap",
  "german street rap": "Straßenrap",
  "german trap": "Deutschtrap",
  "german drill": "German Drill",
  "german cloud rap": "Deutscher Cloud Rap",
  "german pop rap": "Deutschrap Pop",
  "german alternative rap": "Alternativer Deutschrap",
  "german pop": "Deutschpop",
  "german punk": "Deutschpunk",
  "g-funk": "G-Funk",
  "k-pop": "K-Pop",
  "j-pop": "J-Pop",
  idm: "IDM",
};

const UPPER_CASE_WORDS = new Set(["uk", "edm", "idm"]);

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

const definitions = new Map<string, GenreDefinition>();
const nameByKey = new Map<string, string>();

function parseTree() {
  let family: GenreFamily | undefined;
  let branch: string[] = [];
  for (const line of TREE.split("\n")) {
    if (line.startsWith("#")) {
      family = line.slice(1) as GenreFamily;
      branch = [];
      continue;
    }
    if (!line || !family) {
      continue;
    }
    const depth = line.search(/\S/) / 2;
    const [name, aliases = ""] = line.trim().split(" = ") as [string, string?];
    branch = [...branch.slice(0, depth), name];
    definitions.set(name, { name, parent: branch.at(-2), family });
    nameByKey.set(genreKey(name), name);
    for (const alias of aliases.split(", ").filter(Boolean)) {
      // The first mention wins, so that an alias never hides a genre.
      if (!nameByKey.has(genreKey(alias))) {
        nameByKey.set(genreKey(alias), name);
      }
    }
  }
}
parseTree();

// MusicBrainz knows more than 2,000 genres. A rare one that is not in the
// tree counts for the genre that its last words name: "dark cabaret pop" is
// pop. Longer endings come first.
const ENDINGS = [
  "drum and bass",
  "hip hop",
  "deep house",
  "boom bap",
  "house",
  "techno",
  "trance",
  "dubstep",
  "garage",
  "hardcore",
  "drill",
  "trap",
  "phonk",
  "plugg",
  "rap",
  "metal",
  "punk",
  "soul",
  "funk",
  "disco",
  "jazz",
  "blues",
  "folk",
  "country",
  "reggae",
  "r&b",
  "ambient",
  "rock",
  "pop",
];

/** Finds the genre for a tag of any source. Undefined if it is no genre. */
export function normaliseGenre(raw: string): string | undefined {
  const key = genreKey(raw);
  const exact = nameByKey.get(key);
  if (exact) {
    return exact;
  }
  const ending = ENDINGS.find((word) => key.endsWith(` ${word}`));
  return ending && nameByKey.get(ending);
}

export function getGenre(name: string) {
  return definitions.get(name);
}

export function familyOf(genre: string): GenreFamily {
  return definitions.get(genre)?.family ?? "world";
}

/** The wider genres, nearest first: "uk drill" gives "drill", "hip hop". */
export function ancestorsOf(genre: string) {
  const ancestors: string[] = [];
  let parent = definitions.get(genre)?.parent;
  while (parent) {
    ancestors.push(parent);
    parent = definitions.get(parent)?.parent;
  }
  return ancestors;
}

export function genreLabel(genre: string) {
  return (
    LABELS[genre] ??
    genre
      .split(" ")
      .map((word) =>
        UPPER_CASE_WORDS.has(word)
          ? word.toUpperCase()
          : word.replace(/(^|[-&])\p{L}/gu, (start) => start.toUpperCase()),
      )
      .join(" ")
  );
}

export function allGenres() {
  return [...definitions.values()];
}

type Scene = Record<string, string>;

const GERMAN_SCENE: Scene = {
  "hip hop": "deutschrap",
  "alternative hip hop": "german alternative rap",
  "underground hip hop": "german alternative rap",
  "conscious hip hop": "german alternative rap",
  "emo rap": "german alternative rap",
  "boom bap": "german boom bap",
  "old school hip hop": "german boom bap",
  "jazz rap": "german boom bap",
  "gangsta rap": "german street rap",
  "hardcore hip hop": "german street rap",
  trap: "german trap",
  drill: "german drill",
  "cloud rap": "german cloud rap",
  plugg: "german cloud rap",
  "pop rap": "german pop rap",
  "melodic rap": "german pop rap",
  pop: "german pop",
  "indie rock": "german indie rock",
  punk: "german punk",
  "r&b": "german r&b",
  "contemporary r&b": "german r&b",
};

const hipHopScene = (genre: string): Scene => ({ "hip hop": genre });

const SCENES: Record<string, Scene> = {
  DE: GERMAN_SCENE,
  AT: GERMAN_SCENE,
  CH: GERMAN_SCENE,
  GB: {
    "hip hop": "uk hip hop",
    drill: "uk drill",
    "r&b": "uk r&b",
    "contemporary r&b": "uk r&b",
  },
  FR: { ...hipHopScene("french hip hop"), pop: "french pop" },
  IT: hipHopScene("italian hip hop"),
  ES: hipHopScene("spanish hip hop"),
  PL: hipHopScene("polish hip hop"),
  RU: hipHopScene("russian hip hop"),
  TR: hipHopScene("turkish hip hop"),
  NL: hipHopScene("dutch hip hop"),
  SE: hipHopScene("nordic hip hop"),
  DK: hipHopScene("nordic hip hop"),
  NO: hipHopScene("nordic hip hop"),
  FI: hipHopScene("nordic hip hop"),
  AU: hipHopScene("australian hip hop"),
  CA: hipHopScene("canadian hip hop"),
  NG: hipHopScene("african hip hop"),
  ZA: hipHopScene("african hip hop"),
};

/**
 * Gives the genre of a country's scene: "trap" by an artist who sings in
 * German is "german trap". Sources tag most rappers only as "hip hop", but the
 * scene decides whether two songs fit in one playlist.
 */
export function localGenre(genre: string, scene: string | undefined) {
  return (scene && SCENES[scene]?.[genre]) || genre;
}

const globalByLocal = new Map<string, string>();
for (const scene of Object.values(SCENES)) {
  for (const [genre, local] of Object.entries(scene)) {
    // The first entry is the most usual genre of the scene.
    if (!globalByLocal.has(local)) {
      globalByLocal.set(local, genre);
    }
  }
}

/** The opposite of `localGenre`: "german trap" gives "trap". */
export function globalGenre(genre: string) {
  return globalByLocal.get(genre) ?? genre;
}
