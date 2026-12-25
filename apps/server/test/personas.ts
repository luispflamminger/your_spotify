/**
 * Invented listening histories of people who use music in very different
 * ways. The tests compute every statistic for each of them, and the browser
 * test opens the pages with some of them.
 *
 * The same persona and the same time always give the same history. No history
 * of a real person is in here; some names of artists are real.
 *
 * This file must not import other files, so that Node can run it without a
 * build.
 */

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

interface Artist {
  id: string;
  name: string;
  images: object[];
}

interface Album {
  id: string;
  name: string;
  artists: string[];
  images: object[];
  release_date?: string;
  release_date_precision?: string;
}

interface Track {
  id: string;
  name: string;
  album: string;
  artists: string[];
  duration_ms: number;
}

interface Play {
  id: string;
  albumId: string;
  primaryArtistId: string;
  artistIds: string[];
  durationMs: number;
  played_at: Date;
  msPlayed?: number;
  country?: string;
  platform?: string;
  shuffle?: boolean;
  reasonStart?: string;
}

interface Skip {
  id: string;
  primaryArtistId: string;
  played_at: Date;
  msPlayed: number;
  reasonEnd: string;
}

export interface Persona {
  name: string;
  timezone: string;
  /** Language of the browser. */
  locale: string;
  artists: Artist[];
  albums: Album[];
  tracks: Track[];
  genres: [artistId: string, genre: string][];
  /** Oldest first. */
  plays: Play[];
  skips: Skip[];
}

type Random = () => number;

function createRandom(name: string): Random {
  let state = [...name].reduce(
    (hash, letter) => (hash * 31 + letter.codePointAt(0)!) | 0,
    7,
  );
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
  };
}

/** Local days since 1970 and minutes of the day, as real times. */
function createClock(timezone: string) {
  const format = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    hourCycle: "h23",
    dateStyle: "short",
    timeStyle: "medium",
  });
  const offsets = new Map<number, number>();
  const offsetAt = (time: number) => {
    // The clocks change at a full hour.
    const hour = Math.floor(time / (60 * MINUTE)) * 60 * MINUTE;
    const known = offsets.get(hour);
    if (known !== undefined) {
      return known;
    }
    const offset = Date.parse(`${format.format(hour)} UTC`) - hour;
    offsets.set(hour, offset);
    return offset;
  };
  return {
    toTime: (day: number, minute: number) => {
      const local = day * DAY + minute * MINUTE;
      return local - offsetAt(local - offsetAt(local));
    },
    dayOf: (time: number) => Math.floor((time + offsetAt(time)) / DAY),
  };
}

const COLOURS = ["c8553d", "588b8b", "f28f3b", "2d3047", "93b7be", "7a4b94"];

const pictureOf = (index: number) => [
  {
    url: `data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='300' height='300'><rect width='300' height='300' fill='%23${COLOURS[index % COLOURS.length]}'/></svg>`,
    width: 300,
    height: 300,
  },
];

interface CatalogOptions {
  names: string[];
  genres?: string[];
  /** Titles of the songs. By default, "Song 1.2" and so on. */
  titles?: string[];
  albums?: number;
  songs?: number;
  /** Length of the songs in minutes. */
  length?: [shortest: number, longest: number];
  /** Release years. Without them, the albums have no date. */
  released?: [first: number, last: number];
  albumName?: (artist: string, index: number) => string;
  performers?: string[];
}

class Builder {
  readonly random: Random;

  readonly artists: Artist[] = [];

  readonly albums: Album[] = [];

  readonly tracks: Track[] = [];

  readonly genres: Persona["genres"] = [];

  readonly plays: Play[] = [];

  readonly skips: Skip[] = [];

  readonly today: number;

  readonly name: string;

  readonly timezone: string;

  readonly locale: string;

  private readonly now: number;

  private readonly clock: ReturnType<typeof createClock>;

  constructor(name: string, timezone: string, locale: string, now: number) {
    this.name = name;
    this.timezone = timezone;
    this.locale = locale;
    this.now = now;
    this.random = createRandom(name);
    this.clock = createClock(timezone);
    this.today = this.clock.dayOf(now);
  }

  between(low: number, high: number) {
    return low + this.random() * (high - low);
  }

  pick<T>(items: T[]) {
    return items[Math.floor(this.random() * items.length)]!;
  }

  /** The first items come much more often, as in every real history. */
  favourite<T>(items: T[], power = 2.2) {
    return items[Math.floor(this.random() ** power * items.length)]!;
  }

  private artist(name: string, genres: string[] = []) {
    const id = `${this.name}-artist-${this.artists.length}`;
    this.artists.push({
      id,
      name,
      // Some artists have no picture.
      images:
        this.artists.length % 5 === 4 ? [] : pictureOf(this.artists.length),
    });
    this.genres.push(...genres.map((genre): [string, string] => [id, genre]));
    return id;
  }

  /** Invents the music of some artists. Returns one list of songs for each. */
  catalog({
    names,
    genres,
    titles,
    albums = 2,
    songs = 9,
    length = [2.5, 4.5],
    released,
    albumName = (artist, index) => `${artist}, Volume ${index + 1}`,
    performers = [],
  }: CatalogOptions): Track[][] {
    const others = performers.map((name) => this.artist(name, genres));
    return names.map((name) => {
      const artist = this.artist(name, genres);
      return Array.from({ length: albums }, (_, index) => {
        const album: Album = {
          id: `${this.name}-album-${this.albums.length}`,
          name: albumName(name, index),
          artists: [artist],
          images: pictureOf(this.albums.length + 2),
        };
        if (released) {
          const year = Math.round(this.between(...released));
          // Old albums have only a year.
          const exact = year >= 1990;
          album.release_date = exact ? `${year}-04-12` : String(year);
          album.release_date_precision = exact ? "day" : "year";
        }
        this.albums.push(album);
        return Array.from({ length: songs }, (__, song): Track => {
          const track = {
            id: `${this.name}-track-${this.tracks.length}`,
            name: titles
              ? titles[(index * songs + song) % titles.length]!
              : `Song ${index + 1}.${song + 1}`,
            album: album.id,
            artists: others.length > 0 ? [artist, this.pick(others)] : [artist],
            duration_ms: Math.round(this.between(...length) * MINUTE),
          };
          this.tracks.push(track);
          return track;
        });
      }).flat();
    });
  }

  /**
   * Plays songs one after the other, from a minute of a local day on, until
   * the time is over. Nothing is played in the future.
   *
   * @param options.imported the play has the details of an imported history
   * @param options.skipRate share of the songs that are skipped
   */
  listen(
    day: number,
    minute: number,
    length: number,
    next: (index: number) => Track | undefined,
    {
      imported,
      skipRate = 0,
      country,
      platform = "ios",
      shuffle = false,
    }: {
      imported?: boolean;
      skipRate?: number;
      country?: string;
      platform?: string;
      shuffle?: boolean;
    } = {},
  ) {
    let time = this.clock.toTime(day, minute);
    const end = time + length * MINUTE;
    for (let index = 0; time < end; index += 1) {
      const track = next(index);
      if (!track) {
        return;
      }
      const play = { id: track.id, primaryArtistId: track.artists[0]! };
      if (imported && this.random() < skipRate) {
        time += 9000;
        if (time <= this.now) {
          this.skips.push({
            ...play,
            played_at: new Date(time),
            msPlayed: 9000,
            reasonEnd: "fwdbtn",
          });
        }
        continue;
      }
      time += track.duration_ms;
      if (time > this.now) {
        return;
      }
      this.plays.push({
        ...play,
        albumId: track.album,
        artistIds: track.artists,
        durationMs: track.duration_ms,
        played_at: new Date(time),
        ...(imported
          ? {
              msPlayed: track.duration_ms,
              country,
              platform,
              shuffle,
              reasonStart: index === 0 ? "clickrow" : "trackdone",
            }
          : {}),
      });
    }
  }

  /** Calls `create` for each day of a range that ends today. */
  eachDay(days: number, create: (day: number, index: number) => void) {
    for (let index = 0; index < days; index += 1) {
      create(this.today - days + 1 + index, index);
    }
  }

  build(): Persona {
    const { name, timezone, locale, artists, albums, tracks, genres } = this;
    const byTime = (a: { played_at: Date }, b: { played_at: Date }) =>
      a.played_at.getTime() - b.played_at.getTime();
    return {
      name,
      timezone,
      locale,
      artists,
      albums,
      tracks,
      genres,
      plays: this.plays.sort(byTime),
      skips: this.skips.sort(byTime),
    };
  }
}

/** 0 is Monday. */
const weekdayOf = (day: number) => (day + 3) % 7;

const numbered = (count: number, name: (number: number) => string) =>
  Array.from({ length: count }, (_, index) => name(index + 1));

const POP_NAMES = [
  "Paper Lanterns",
  "Ana Example",
  "Low Tide",
  "The Slow Elevators",
  "Marble Arcade",
  "Night Bus Home",
  "Velvet Static",
  "Juno Park",
  "Copper Kites",
  "Small Hours",
  "Tin Harbour",
  "Oslo Weekend",
];

const PERSONAS = {
  /** Signed up three days ago and has no import: 40 plays. */
  newcomer: ["America/New_York", "en-US"],
  /** The first and only play was some minutes ago. */
  "first-play": ["Europe/Berlin", "de-DE"],
  /** The whole history is from today. */
  today: ["Europe/Madrid", "es-ES"],
  /** Some songs on some days, for three years. */
  light: ["Europe/London", "en-GB"],
  /** One artist and one album nearly all the time. */
  superfan: ["America/Toronto", "en-CA"],
  /** Long movements, on Sundays; one work in many recordings. */
  classical: ["Europe/Vienna", "de-AT"],
  /** Korean and Japanese names, and songs in a loop. */
  kpop: ["Asia/Seoul", "ko-KR"],
  /** Only on the way to work and back. The clocks change twice a year. */
  country: ["America/Chicago", "en-US"],
  /** The day begins at 20:00 and ends at 11:00. */
  nightshift: ["Australia/Sydney", "en-AU"],
  /** Sleep and lo-fi music, 14 hours a day. */
  background: ["America/Los_Angeles", "en-US"],
  /** The same children's songs, again and again. */
  parent: ["Europe/Stockholm", "sv-SE"],
  /** 300 new artists in a month, and nothing twice. */
  explorer: ["Europe/Paris", "fr-FR"],
  /** Four years without music in the middle. */
  gap: ["America/Sao_Paulo", "pt-BR"],
  /** Another country each month. */
  traveller: ["Asia/Kolkata", "en-IN"],
  /** Arabic and Hebrew names, and very long titles. */
  rtl: ["Africa/Cairo", "ar-EG"],
  /** Podcasts without a date and a genre, some without an album. */
  podcasts: ["Asia/Tokyo", "ja-JP"],
} as const;

export type PersonaName = keyof typeof PERSONAS;

export const PERSONA_NAMES = Object.keys(PERSONAS) as PersonaName[];

const HISTORIES: Record<PersonaName, (b: Builder) => void> = {
  newcomer(b) {
    const songs = b
      .catalog({ names: POP_NAMES, released: [1998, 2025] })
      .flat();
    let left = 40;
    b.eachDay(3, (day, index) => {
      const count = index < 2 ? 14 : left;
      left -= count;
      b.listen(day, 7 * 60 + 20, 300, (played) =>
        played < count ? b.favourite(songs) : undefined,
      );
    });
  },

  "first-play"(b) {
    const [[song]] = b.catalog({ names: ["Ana Example"], songs: 1 }) as [
      [Track],
    ];
    b.listen(b.today, 0, 1, () => song);
  },

  today(b) {
    const songs = b
      .catalog({ names: POP_NAMES.slice(0, 5), released: [2010, 2024] })
      .flat();
    b.listen(b.today, 0, 90, () => b.favourite(songs));
  },

  light(b) {
    const songs = b
      .catalog({
        names: POP_NAMES,
        genres: ["pop"],
        songs: 6,
        released: [1985, 2024],
      })
      .flat();
    b.eachDay(3 * 365, (day) => {
      if (b.random() < 0.11) {
        b.listen(day, b.between(17, 21) * 60, 8, () => b.favourite(songs), {});
      }
    });
  },

  superfan(b) {
    const [idol = [], ...others] = b.catalog({
      names: ["Taylor Example", ...POP_NAMES.slice(0, 4)],
      genres: ["pop"],
      albums: 4,
      songs: 13,
      released: [2008, 2024],
    });
    const album = idol.slice(0, 13);
    b.eachDay(400, (day) => {
      b.listen(
        day,
        b.between(15, 18) * 60,
        b.between(20, 70),
        (index) => {
          const chance = b.random();
          return chance < 0.85
            ? album[index % album.length]
            : b.pick(chance < 0.94 ? idol : others.flat());
        },
        { imported: true, country: "CA", skipRate: 0.02 },
      );
    });
  },

  classical(b) {
    const works = [
      "Symphony No. 5 in C Minor, Op. 67: I. Allegro con brio",
      "Symphony No. 5 in C Minor, Op. 67: II. Andante con moto",
      "Piano Sonata No. 14 in C-Sharp Minor, Op. 27 No. 2 “Quasi una fantasia”: I. Adagio sostenuto",
      "String Quartet No. 13 in B-Flat Major, Op. 130: V. Cavatina. Adagio molto espressivo",
      "Mass in B Minor, BWV 232: Kyrie eleison",
      "Goldberg Variations, BWV 988: Aria",
    ];
    const composers = b.catalog({
      names: [
        "Ludwig van Beethoven",
        "Johann Sebastian Bach",
        "Franz Schubert",
        "Clara Schumann",
        "Gustav Mahler",
        "Antonín Dvořák",
        "Lili Boulanger",
      ],
      performers: [
        "An Invented Philharmonic Orchestra",
        "Example String Quartet",
        "Maria Muster",
      ],
      genres: ["classical"],
      titles: works,
      albums: 5,
      songs: 6,
      length: [6, 24],
      released: [1957, 2019],
      albumName: (artist, index) =>
        `${artist}: The Complete Symphonies and Concertos (Recording ${index + 1})`,
    });
    b.eachDay(3 * 365, (day) => {
      const isSunday = weekdayOf(day) === 6;
      if (isSunday ? b.random() < 0.9 : b.random() < 0.08) {
        const movements = b.favourite(composers);
        const first = Math.floor(b.random() * 5) * 6;
        b.listen(
          day,
          (isSunday ? 10 : 20) * 60,
          isSunday ? 150 : 45,
          (index) => movements[(first + index) % movements.length],
          { imported: true, country: "AT", platform: "speaker" },
        );
      }
    });
  },

  kpop(b) {
    const artists = b.catalog({
      names: [
        "방탄소년단",
        "아이유",
        "뉴진스",
        "宇多田ヒカル",
        "米津玄師",
        "세븐틴",
        "ずっと真夜中でいいのに。",
        "에스파",
        "ヨルシカ",
      ],
      genres: ["k-pop"],
      titles: [
        "봄날",
        "밤편지",
        "桜流し",
        "아주 긴 제목을 가진 노래는 작은 화면에서도 읽을 수 있어야 합니다",
        "夜に駆ける準備はできているのに朝が来てしまった",
        "하입보이 (Invented Ver.)",
        "좋은 날",
      ],
      songs: 7,
      released: [2014, 2025],
    });
    let loop = artists[0]![0]!;
    b.eachDay(420, (day, index) => {
      if (index % 9 === 0) {
        loop = b.favourite(artists.flat(), 1.6);
      }
      const options = { imported: index < 380, country: "KR" };
      const next = () =>
        b.random() < 0.4 ? loop : b.favourite(artists.flat(), 1.6);
      b.listen(day, 7 * 60 + 40, 35, next, options);
      b.listen(day, 21 * 60 + 30, b.between(20, 110), next, options);
    });
  },

  country(b) {
    const songs = b
      .catalog({
        names: [
          "Dusty Example",
          "The Gravel Road Band",
          "Loretta Placeholder",
          "Hank Sample Jr.",
          "Whiskey & Pines",
          "Mae Tennessee",
          "The Back Forty",
          "Colt Rivers",
        ],
        genres: ["country"],
        released: [1968, 2024],
      })
      .flat();
    b.eachDay(2 * 365, (day) => {
      if (weekdayOf(day) < 5 && b.random() < 0.95) {
        const options = {
          imported: true,
          country: "US",
          platform: "car",
          shuffle: true,
          skipRate: 0.12,
        };
        const next = () => b.favourite(songs);
        b.listen(day, 7 * 60 + b.between(5, 12), 32, next, options);
        b.listen(day, 17 * 60 + b.between(10, 25), 34, next, options);
      }
    });
  },

  nightshift(b) {
    const songs = b
      .catalog({
        names: POP_NAMES,
        genres: ["techno", "house"],
        released: [2001, 2024],
      })
      .flat();
    b.eachDay(420, (day) => {
      const next = () => b.favourite(songs, 1.7);
      // Up at 20:00, then work until 7:00 and some more music at home.
      b.listen(day, 20 * 60 + b.between(5, 50), 50, next);
      if (weekdayOf(day) < 5) {
        b.listen(day, 24 * 60 + b.between(0, 240), 80, next);
        b.listen(day, 32 * 60 + b.between(0, 100), 60, next);
      }
    });
  },

  background(b) {
    const songs = b
      .catalog({
        names: ["Rain Sounds Example", "Lo-Fi Placeholder", "Deep Sleep Test"],
        genres: ["ambient", "lo-fi"],
        albums: 5,
        songs: 30,
        length: [2.5, 6],
        released: [2018, 2024],
      })
      .flat();
    b.eachDay(110, (day) => {
      let position = Math.floor(b.random() * songs.length);
      b.listen(
        day,
        20 * 60,
        14 * 60 - 1,
        () => {
          position += 1;
          return songs[position % songs.length];
        },
        {
          imported: true,
          country: "US",
          platform: "speaker",
          skipRate: 0.0005,
        },
      );
    });
  },

  parent(b) {
    const songs = b
      .catalog({
        names: [
          "The Example Singalong Club",
          "Barnvisor",
          "Capybara & Friends",
        ],
        titles: numbered(20, (number) => `Baby Animal Song ${number}`),
        albums: 1,
        songs: 8,
        length: [1.2, 2.4],
        released: [2015, 2023],
      })
      .flat();
    b.eachDay(500, (day) => {
      let song = b.favourite(songs, 3);
      const next = () => {
        // "Again!"
        song = b.random() < 0.55 ? song : b.favourite(songs, 3);
        return song;
      };
      b.listen(day, 7 * 60 + b.between(0, 40), 12, next);
      b.listen(day, 17 * 60 + b.between(0, 60), 18, next);
    });
  },

  explorer(b) {
    const songs = b
      .catalog({
        names: numbered(4200, (number) => `Unknown Artist ${number}`),
        albums: 1,
        songs: 1,
        released: [1960, 2025],
      })
      .flat();
    let position = 0;
    b.eachDay(365, (day) => {
      b.listen(
        day,
        b.between(9, 20) * 60,
        35,
        () => {
          position += 1;
          return songs[position - 1];
        },
        { imported: true, country: "FR", platform: "web" },
      );
    });
  },

  gap(b) {
    const [before = [], after = []] = [0, 1].map((half) =>
      b
        .catalog({
          names: POP_NAMES.slice(half * 5, half * 5 + 7),
          genres: [half === 0 ? "rock" : "samba"],
          released: half === 0 ? [1990, 2016] : [2000, 2025],
        })
        .flat(),
    );
    const days = 8 * 365;
    b.eachDay(days, (day, index) => {
      const isBefore = index < 2 * 365;
      if ((isBefore || index >= days - 2 * 365) && b.random() < 0.5) {
        const next = () =>
          b.favourite(isBefore || b.random() < 0.1 ? before : after);
        b.listen(day, b.between(10, 22) * 60, 25, next);
      }
    });
  },

  traveller(b) {
    const countries = [
      ...["IN", "TH", "VN", "JP", "KR", "AU", "NZ", "SG", "PT", "MX", "PE"],
      ...["CL", "AR", "MA", "KE", "ZA", "GE", "TR", "GR", "NP", "LK", "ID"],
    ];
    const songs = b
      .catalog({
        names: POP_NAMES,
        genres: ["folk", "world"],
        released: [1975, 2024],
      })
      .flat();
    b.eachDay(countries.length * 30, (day, index) => {
      const country = countries[Math.floor(index / 30)]!;
      const options = { imported: true, country, skipRate: 0.05 };
      const next = () => b.favourite(songs, 1.5);
      b.listen(day, b.between(8, 22) * 60, 40, next, options);
    });
  },

  rtl(b) {
    const songs = b
      .catalog({
        names: [
          "فيروز",
          "أم كلثوم",
          "עידן רייכל",
          "فرقة موسيقية ذات اسم طويل جدا لا يتسع على شاشة الهاتف",
          "כוורת",
          "Amr Example عمرو",
        ],
        titles: [
          "نسم علينا الهوى",
          "أنت عمري",
          "ממעמקים",
          "This Is an Invented Song With a Title So Long That Nobody Ever Reads It Until the End, Not Even the People Who Wrote It (Remastered Anniversary Edition)",
          "Donaudampfschifffahrtsgesellschaftskapitänskajütenschlüssel",
          "أغنية (2024) 12",
          "יו יה",
        ],
        genres: ["world", "pop"],
        songs: 7,
        length: [3, 9],
        released: [1960, 2022],
      })
      .flat();
    b.eachDay(240, (day, index) => {
      b.listen(day, b.between(19, 23) * 60, 45, () => b.favourite(songs, 1.6), {
        imported: index < 200,
        country: "EG",
        skipRate: 0.03,
      });
    });
  },

  podcasts(b) {
    const shows = b.catalog({
      names: ["An Invented Talk Show", "Placeholder Radio", "架空のラジオ"],
      titles: numbered(80, (number) => `#${number} A Long Conversation`),
      albums: 1,
      songs: 70,
      length: [28, 95],
    });
    // Neither the show nor the album is known.
    b.albums.pop();
    let episode = 0;
    b.eachDay(300, (day) => {
      if (b.random() < 0.55) {
        episode += 1;
        const show = b.favourite(shows);
        b.listen(day, 8 * 60, 1, () => show[episode % show.length]);
      }
    });
  },
};

/** @param now the end of the history */
export function createPersona(name: PersonaName, now: number): Persona {
  const [timezone, locale] = PERSONAS[name];
  const builder = new Builder(name, timezone, locale, now);
  HISTORIES[name](builder);
  return builder.build();
}

interface Database {
  collection: (name: string) => {
    insertMany: (documents: any[]) => Promise<unknown>;
  };
}

/** Stores the music and the plays of a persona for the user `owner`. */
export async function storePersona(
  db: Database,
  persona: Persona,
  owner: unknown,
) {
  const { artists, albums, tracks, plays, skips, genres } = persona;
  const checked = {
    tags: {},
    misses: 0,
    checkedAt: new Date(0),
    nextCheckAt: new Date(0),
  };
  const namesById = new Map(artists.map(({ id, name }) => [id, name]));
  const byArtist = new Map<string, string[]>();
  for (const [artist, genre] of genres) {
    byArtist.set(artist, [...(byArtist.get(artist) ?? []), genre]);
  }
  const documents = {
    artists,
    albums,
    tracks,
    infos: plays.map((play) => ({ ...play, owner })),
    skips: skips.map((skip) => ({ ...skip, owner })),
    artistgenres: [...byArtist].map(([artistId, names]) => ({
      ...checked,
      artistId,
      name: namesById.get(artistId),
      genres: names.map((genre) => ({
        genre,
        weight: 1 / names.length,
        source: "musicbrainz",
        confidence: 1,
      })),
    })),
  };
  await Promise.all(
    Object.entries(documents).map(
      ([collection, list]) =>
        list.length > 0 && db.collection(collection).insertMany(list),
    ),
  );
}
