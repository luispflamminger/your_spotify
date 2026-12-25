/**
 * All genres as text. A line that starts with "#" is a family. Indentation
 * is the hierarchy: a genre belongs to the line above it that is less
 * indented. Other spellings, and rare styles that do not need an own entry,
 * follow after "=".
 *
 * Stored playlists use the names, so do not rename or remove a genre. Every
 * genre name of MusicBrainz must lead to an entry; a test checks this.
 */
export const GENRE_TREE = `
#hip-hop
hip hop = rap, hip hop rap, rap hip hop, hiphop, hip hop & rap, urban, rapping, rapper, rap musicians, hip hop culture, mc, beatboxing, battle record, chap hop, folkhop, nerdcore
  east coast hip hop = east coast rap, new york hip hop
    drumless hip hop = drumless
    mafioso rap
  west coast hip hop = west coast rap, chicano rap
    g-funk = g funk
    hyphy = mobb music, jerk, ratchet, ratchet music
  southern hip hop = southern rap, dirty south, houston rap, texas hip hop, chopped and screwed, houston sound, snap, snap music
    memphis rap = memphis hip hop
      phonk = rare phonk
    crunk = crunkcore, crunk rock
    bounce = new orleans bounce, bounce beat, sissy bounce, twerk
    atlanta hip hop = atlanta rap, atl hip hop
  midwest hip hop = midwest rap, chicago hip hop, chicago rap, detroit hip hop, detroit rap
    chopper
  old school hip hop = old school rap, oldschool hip hop, golden age hip hop, 90s hip hop
  boom bap = boombap, underground boom bap
  alternative hip hop = alternative rap, experimental hip hop, left-field hip hop, indie hip hop
    abstract hip hop = illbient
    industrial hip hop = trapfunk, slimepunk
    punk rap
      rage = rage rap, rage beats, hexd, sigilkore, tread, siren jam
    comedy hip hop = comedy rap, humorous rap
  underground hip hop = underground rap
  conscious hip hop = conscious rap, political hip hop
  hardcore hip hop = hardcore rap, horrorcore, battle rap, britcore
  gangsta rap = gangster rap, gangsta, gangsta hip hop, street rap, coke rap
  jazz rap = jazz hip hop, jazzy hip hop, nu jazz hip hop
  melodic rap = melodic hip hop, rap sung, sing-rap
  pop rap = pop hip hop, pop-rap, frat rap
  emo rap = emo hip hop, emo trap, sad rap, soundcloud rap
  cloud rap = cloud
    plugg = pluggnb, plug
  trap = trap music, trap rap, trap hip hop, southern trap, atlanta trap, xtra raw
    trap metal = scream rap
  drill = drill music, chicago drill
    uk drill
    new york drill = brooklyn drill, bronx drill, ny drill
    jersey drill = jersey club rap
  uk hip hop = british hip hop, uk rap, british rap, irish hip hop, ufie music
    road rap
    grime = neo-grime
  christian hip hop = christian rap, gospel rap
  deutschrap = german hip hop, german rap, deutscher hip hop, deutscher rap, deutschsprachiger hip hop, hip hop deutsch, german hip-hop music, austrian hip hop, swiss hip hop, austrian rap
    german boom bap = deutscher boom bap, rucksackrap, oldschool deutschrap
    german street rap = strassenrap, straßenrap, german gangsta rap, gangsta-rap deutsch, german gangster rap
    german trap = deutschtrap, deutscher trap, german trap rap
      german drill = deutscher drill
    german cloud rap = deutscher cloud rap
    german pop rap = deutschpop rap
    german alternative rap = german underground rap, hamburger schule rap, german conscious rap, german emo rap
  french hip hop = french rap, rap francais, rap français, hip hop francais, hip hop français, francophone hip hop, rap quebecois, belgian hip hop
  italian hip hop = italian rap, rap italiano
  spanish hip hop = spanish rap, rap español
  latin hip hop = latin rap, mexican hip hop, mexican rap, chilean hip hop, argentine hip hop, colombian hip hop, cuban hip hop, puerto rican hip hop, rap latino, rap mexicano
  brazilian hip hop = brazilian rap, rap brasileiro, rap nacional, hip hop brasileiro
  portuguese hip hop = hip hop tuga, portuguese rap
  polish hip hop = polish rap, polski hip hop
  russian hip hop = russian rap, ukrainian hip hop
  czech hip hop = czech rap, slovak hip hop
  balkan hip hop = romanian hip hop, serbian hip hop, bulgarian hip hop, croatian hip hop, albanian hip hop, hungarian hip hop
  greek hip hop = greek rap
  turkish hip hop = turkish rap, turkce rap, arabesk rap
  arabic hip hop = arabic rap, egyptian hip hop, moroccan hip hop, algerian hip hop, tunisian hip hop, trap shaabi, rap marocain
  israeli hip hop = hebrew rap
  dutch hip hop = nederhop, dutch rap
  nordic hip hop = swedish hip hop, danish hip hop, norwegian hip hop, finnish hip hop, icelandic hip hop, swedish rap, suomirap
  canadian hip hop = canadian rap, toronto hip hop
  australian hip hop = aussie hip hop, australian rap, new zealand hip hop
  african hip hop = hip hop africain, south african hip hop, nigerian hip hop, ghanaian hip hop, kenyan hip hop, senegalese hip hop, hiplife, hipco, genge, gengetone, kapuka, bongo flava, motswako
  korean hip hop = k-hip-hop, k-rap, korean rap, khh
  japanese hip hop = j-rap, japanese rap, j-hip-hop
  chinese hip hop = chinese rap, mandarin hip hop, taiwanese hip hop, cantonese hip hop, hanmai
  indian hip hop = desi hip hop, hindi hip hop, gully rap, punjabi hip hop, tamil hip hop, pakistani hip hop
  southeast asian hip hop = pinoy hip hop, filipino hip hop, indonesian hip hop, thai hip hop, vietnamese hip hop, malaysian hip hop
#chill
lo-fi = lofi, lo fi, lowercase
  lo-fi hip hop = lofi hip hop, lo-fi beats, lofi beats, study beats, lo-fi study
  chillhop = chill hop
  instrumental hip hop = beats, turntablism, beat music, jazzhop, instrumental hip-hop
downtempo = down tempo, chillout, chill out, chill-out, lounge, chill, balearic beat, psybient, psychill, fourth world, slowed & reverb
  trip hop = trip-hop, triphop
ambient = ambient music, dark ambient, space ambient, drone, ambient pop music, ambient dub, ambient americana, isolationism, black ambient, dungeon synth, winter synth, comfy synth, dungeon chip, dungeon sound, dreampunk, weightless, kankyō ongaku, berlin school, progressive electronic, microsound, ambient noise wall
  new age = meditation, healing music, sleep, nature sounds, neoclassical new age, celtic new age, andean new age, native american new age, guided meditation, mantra, binaural beats, singing bowls, yoga, spa, relaxation, relaxing
  field recording = rain sounds, birdsong, whale song, animal sounds, white noise, black noise, broadband noise, colour noise, asmr, sound effects
instrumental = instrumental music, production music, library music, acoustic instrumental
#electronic
electronic = electronic music, electro, electronica, edm, electronic dance music, dance, dance music, club, dj, deejay, dance and electronica, rave, rave music, livetronica, fm synthesis, moogsploitation, sampledelia, epic collage, dariacore, mashcore, algorave, demostyle, wong shadow, techno bass
  house = house music, chicago house, uk jackin, hardbag, tribal house, tribal guarachero, bubbling
    deep house = deep tech, romanian popcorn
      organic house
    tropical house
    tech house
    progressive house
    french house = french touch, filter house, french electro
    lo-fi house = outsider house, barber beats
    acid house = new rave, neo rave
    electro house = big room, big room house, complextro, dutch house, fidget house, bass house, melbourne bounce, future bounce, future rave, jungle terror, donk, bounce, vinahouse
    future house = slap house, brazilian bass
    afro house = amapiano, gqom, afropiano, afro tech, bacardi, 3-step
    jazz house = nu jazz house
    disco house = nu disco, nu-disco, funky house, merenhouse
    melodic house = melodic techno, melodic house & techno
    eurodance = euro house, italo dance, euro-dance, hands up, bubblegum dance, eurobeat, hi-nrg, j-euro, wa euro, trance 2.0, lento violento, ori deck
  techno = techno music, detroit techno, berlin techno, birmingham sound, technoid, bleep techno
    minimal techno = minimal, microhouse, rominimal
    hard techno = industrial techno, schranz, acid techno, hypertechno, hardgroove
    dub techno
  trance = trance music, uplifting trance, vocal trance, tech trance, neo-trance, dream trance, acid trance
    progressive trance
    psytrance = psychedelic trance, goa trance, goa, full-on, night full-on, hi-tech full-on, dark psytrance, forest psytrance, progressive psytrance, suomisaundi, nitzhonot, zenonesque, psycore, hi-tech, psystyle
    hard trance = hardstyle, hard dance, jumpstyle, rawstyle, euphoric hardstyle, early hardstyle, dubstyle, nustyle, rawphoric, hard nrg, makina, tecktonik
  hardcore techno = gabber, happy hardcore, hard tekk, hardtekk, frenchcore, speedcore, hardcore electronic, dutch trancecore, free tekno, raggatek, frenchtek, modern hardtek, terrorcore, splittercore, extratone, flashcore, crossbreed, digital hardcore, lolicore, j-core, artcore, hard beat, hard renaissance, future core, nu style gabber, mákina, powerstomp, doomcore, nightcore, hardbass, pumpcore
  drum and bass = drum & bass, drum n bass, dnb, d&b, drum 'n' bass, neurofunk, jump up, techstep, darkstep, hardstep, jazzstep, drumfunk, halftime, trancestep, drumstep, autonomic, sambass, microfunk, skullstep
    liquid drum and bass = liquid dnb, liquid funk, liquid drum & bass
    jungle = ragga jungle, atmospheric drum and bass, footwork jungle, darkcore, darkcore edm, hardcore breaks
  uk garage = garage, 2-step, 2 step, speed garage, ukg, uk funky, breakstep, purple sound
    future garage
    bassline
  breakbeat = big beat, breaks, nu skool breaks, breakcore, broken beat, acid breaks, progressive breaks, west coast breaks, florida breaks, funky breaks, psybreaks, baltimore club, philly club, acidcore, raggacore
  dubstep = brostep, riddim, melodic dubstep, post-dubstep, deathstep, tearout, tearout brostep, liquid riddim, future riddim, briddim, dubwise
    chillstep
    wave = hardwave, wave music
  bass music = uk bass, future bass, bass, midtempo bass, glitch hop, jersey club, footwork, juke, moombahton, moombahcore, kawaii future bass, melodic bass, colour bass, wonky, neurohop, glitch hop edm, miami bass, ghettotech, deconstructed club, hard drum, shangaan electro, singeli, electro hop, aquacrunk, skweee, lowend, jersey sound, flex dance music, tecnobrega, krushclub, techno kayō, yu-mex, breakbeat kota, tbm
    trap edm = festival trap, edm trap, hybrid trap, edm trap music
  drift phonk = brazilian phonk, phonk house, aggressive phonk
  synthwave = retrowave, outrun, darksynth, chillsynth, vaporwave, dreamwave, sovietwave, horror synth, mallsoft, future funk, eccojams, vapornoise, vaportrap, hardvapour, slushwave, broken transmission, utopian virtual, spacesynth, seapunk, spamwave, keller synth
  chillwave = chill wave, hauntology
  chiptune = 8-bit, bitpop, nintendocore, bit music, bytebeat, chip music, amigacore, tontipop, skizzo
  ebm = electronic body music, new beat, electro-industrial, aggrotech, dark electro, futurepop, industrial, industrial music, power noise, post-industrial, cyberpunk, witch house, martial industrial, neue deutsche todeskunst
  idm = intelligent dance music, glitch, leftfield, experimental electronic, drill and bass, alternative electronic, folktronica, celtic electronica
  indietronica = indie electronic, electroclash, dance-punk, alternative dance, indie dance, grebo, dance-punk revival, electropunk, synth punk
experimental = experimental music, avant-garde, noise, harsh noise, power electronics, sound collage, sound art, plunderphonics, tape music, onkyo, eai, free improvisation, death industrial, harsh noise wall, cut-up noise, gorenoise, plunderphonic, ytpmv, black midi, conducted improvisation, graphical sound, data sonification, psichedelia occulta italiana, reductionism, futurism, process music, steampunk, psychploitation, free car music, frapcore, loud kei
#pop
pop = pop music, mainstream pop, contemporary pop, popular music, pop and chart, pop & chart, girl group, boy band, eurovision, vocal pop, beach music, zolo, revue
  adult contemporary = easy listening, adult contemporary music, middle of the road, exotica, cocktail nation, adult standards, soft pop, parlour music, break-in
    ballad = ballads, pop ballad, rockaballad
    oldies = brill building, tin pan alley, bubblegum music, sunshine pop, close harmony, novelty, schmaltz, 60s pop, yé-yé, pop yeh-yeh, music hall, vaudeville
  dance-pop = dance pop, teen pop, europop, euro pop, freestyle, latin freestyle, freestyle music
  electropop = electro pop, electro-pop
    hyperpop = bubblegum bass, digicore, glitchcore, hyper pop
  synth-pop = synthpop, synth pop, electronic pop, new romantic, sophisti-pop, minimal synth, minimal wave
  indie pop = indie-pop, twee pop, jangle pop, alternative indie pop, c86, cuddlecore, neo-acoustic, sadcore
    bedroom pop = lo-fi pop, lofi pop, lo-fi indie
    dream pop = ethereal wave
  alternative pop = alt-pop, alt pop, art pop, dark pop, experimental pop, dark cabaret, post-pop
  psychedelic pop = psych pop, hypnagogic pop, baroque pop, chamber pop, toypop, orchestral pop
  pop rock = pop-rock, soft rock, power pop, piano rock, pop/rock, aor, adult alternative, yacht rock, pop and rock, rock and pop
  singer-songwriter = singer/songwriter, singer-songwriter music, singer songwriter, contemporary singer/songwriter, alternative singer/songwriter, acoustic, acoustic music, acoustic pop, songwriter
    liedermacher = german singer-songwriter, kleinkunst, kabarett, austrian singer-songwriter
  contemporary christian = christian, ccm, christian music, contemporary christian music, christian pop, religious music, jesus music
    worship = praise & worship, praise and worship, contemporary worship, louvor, christian worship
    christian rock = christian alternative rock, christian indie, christian metal, christian punk
  k-pop = korean pop, kpop, k-pop boy group, k-pop girl group, korean idol pop
    k-ballad = korean ballad, k-drama, korean ost
    trot = semi-trot, korean trot
  j-pop = japanese pop, jpop, picopop, akishibu-kei, shibuya-kei, denpa, idol kayō, j-pop girl group, japanese singer-songwriter, vocaloid, utaite, oshare kei
    city pop = japanese city pop
    anime = anison, anime song, anime score, j-pop anime, moe song
    enka = kayōkyoku, mood kayō, ryūkōka, japanese traditional pop, kayokyoku, rōkyoku
  c-pop = chinese pop, taiwanese pop, zhongguo feng, gufeng, shidaiqu, singaporean pop
    mandopop = mandarin pop, mandopop music, xinyao
    cantopop = cantonese pop, hong kong pop
  southeast asian pop = opm, original pilipino music, p-pop, filipino pop, pinoy pop, manila sound, indonesian pop, indo pop, pop kreatif, pop minang, thai pop, t-pop, vietnamese pop, v-pop, malaysian pop, vietnamese bolero, nhạc vàng
  german pop = deutschpop, deutsch-pop, deutscher pop, german indie pop, austropop, neue deutsche poesie, deutsche musik, austrian pop, swiss pop
    neue neue deutsche welle = nndw, neo ndw
    schlager = german schlager, partyschlager, volkstümliche musik, ballermann, deutscher schlager, schlager music
  french pop = chanson, chanson francaise, chanson française, variete francaise, variété française, nouvelle chanson, french indie pop, chanson québécoise, chanson réaliste, chanson à texte, french variety, cabaret, belgian pop
  italian pop = italopop, canzone d'autore, cantautorato, canzone napoletana, canzone neomelodica, italian singer-songwriter, musica italiana, cantautore
  spanish pop = pop español, copla, canción melódica, spanish indie pop, nova cançó, cuplé, spanish singer-songwriter, mad
  dutch pop = nederpop, levenslied, nederbeat, palingsound, dutch singer-songwriter
  nordic pop = swedish pop, danish pop, norwegian pop, finnish pop, dansband, dansktop, icelandic pop, iskelmä, swedish singer-songwriter, visa, trallpop
  polish pop = polish singer-songwriter, disco polo, piosenka aktorska
  russian pop = estrada, russian chanson, ukrainian pop, soviet pop, soviet music, russian singer-songwriter, avtorskaya pesnya, bard music
  czech pop = slovak pop, trampská hudba, hungarian pop
  israeli pop = hebrew pop, muzika mizrahit, israeli music, muzikat dika'on
  britpop = brit pop, britpop revival, post-britpop
  christmas = christmas music, holiday, christmas song, villancico, christmas carol
#rock
rock = rock music, rock groups, rock and indie, album rock, jam band, rock opera, rock musical, pub rock, minneapolis sound, swamp rock
  rock and roll = rock & roll, rock'n'roll, rock n roll, instrumental rock, wizard rock
    rockabilly = neo-rockabilly, psychobilly, western bop
    doo-wop = doo wop
    beat = merseybeat, freakbeat, mod, mod revival, british invasion, beat bolha, eleki, group sounds, jovem guarda
  classic rock = hot rod music, heritage rock, 70s rock
  alternative rock = alt-rock, alternative, alt rock, modern rock, alternative & indie, alternative music, alternative rock music, big music, post-alternative
    indie rock = indie, indie-rock, indie music, independent music, madchester, paisley underground, dunedin sound, shitgaze, slacker rock, donosti sound, indie surf
      surf rock = surf, surf pop, surf music, vocal surf, rautalanka
      indie folk rock
      german indie rock = german indie, hamburger schule, indie deutsch
      midwest emo
    grunge = post-grunge
    post-rock = math rock
    shoegaze = dreamgaze, slowcore, nu gaze
    garage rock = garage rock revival, garage punk, lo-fi rock
    funk rock
    rap rock = rapcore, rap metal, crossover, funk metal
  psychedelic rock = psychedelic, neo-psychedelia, psych rock, acid rock, space rock, neo-psychedelic, garage psych, psychedelia, psychedelic music, heavy psych, space rock revival, zamrock, raga rock, indorock, sitarsploitation, xian psych
  progressive rock = prog rock, art rock, krautrock, jazz rock, progressive, crossover prog, symphonic prog, avant-prog, canterbury scene, zeuhl, brutal prog, proto-prog, neo-prog, rock in opposition
  hard rock = glam rock, stoner rock, arena rock, glam, heavy rock
  blues rock = southern rock, boogie rock
  folk rock = country rock, heartland rock, roots rock, celtic rock, folk-rock, medieval rock
  post-punk = post punk, new wave, dark wave, coldwave, gothic rock, post-punk revival, darkwave, no wave, gothic, goth, deathrock, neoclassical dark wave, dance-rock
    neue deutsche welle = ndw
  german rock = deutschrock, austrian rock, swiss rock, ostrock, dialektrock, deutsche rockmusik
  french rock = rock français, french indie rock
  italian rock = rock italiano, italian indie rock
  spanish rock = rock español, rock andaluz, rock urbano, rock urbano español, basque rock, spanish indie rock
  latin rock = rock en español, latin alternative, rock nacional, argentine rock, mexican rock, rock urbano mexicano, chicano rock, latin indie, rock mexicano, colombian rock, chilean rock, rock andino, cumbia rock
  brazilian rock = rock nacional brasileiro, rock rural, udigrudi, brazilian indie rock
  nordic rock = swedish rock, danish rock, norwegian rock, finnish rock, suomirock, icelandic rock, swedish indie rock
  dutch rock = nederrock, dutch indie rock
  polish rock = polish indie rock
  russian rock = ukrainian rock, soviet rock, russian indie rock
  balkan rock = yugoslav rock, serbian rock, croatian rock, bulgarian rock, romanian rock, czech rock, slovak rock, hungarian rock, greek rock
  turkish rock = anatolian rock, turkish indie rock, turkish psychedelia
  israeli rock = hebrew rock
  j-rock = japanese rock, jrock, japanese indie rock, yakousei
    visual kei = osare kei, nagoya kei, soft visual
  k-rock = korean rock, k-indie, korean indie rock, korean indie
  chinese rock = mandarin rock, taiwanese rock, chinese indie rock, taiwanese indie
  southeast asian rock = indonesian rock, pinoy rock, filipino rock, thai rock, malaysian rock, rock kapak, rock jiwang, vietnamese rock, phleng phuea chiwit
  african rock = south african rock
#rnb-soul
r&b = rnb, r b, rhythm and blues, rhythm & blues, r'n'b, r & b, rhythm and blues music, hip hop rnb and dance hall
  contemporary r&b = contemporary rnb, modern r&b, urban contemporary
  alternative r&b = alternative rnb, alt r&b, pbr&b, indie r&b, dark r&b, experimental r&b
  trap soul = trapsoul, trap r&b
  hip hop soul = new jack swing
  german r&b = german rnb, deutscher r&b, german soul, austrian r&b, swiss r&b
  uk r&b = british r&b, uk soul, british soul
  french r&b = french soul
  k-r&b = korean r&b, k-soul
  j-r&b = japanese r&b, japanese soul
soul = soul music, soul & funk, blue-eyed soul, classic soul, southern soul, motown, northern soul, chicago soul, philly soul, deep soul, brown-eyed soul
  quiet storm
  neo soul = neo-soul, neosoul
  psychedelic soul
gospel = gospel music, traditional black gospel, spirituals, jubilee, gospel hymn, sacred steel, ring shout, praise break, african gospel, black gospel
  contemporary gospel = urban contemporary gospel, gospel r&b, modern gospel
  southern gospel = country gospel, bluegrass gospel, christian country, gospel quartet
funk = funk music, p-funk, synth-funk, electro-funk, jazz-funk, boogie, g funk soul, go-go, funktronica, deep funk, porn groove
  acid jazz
disco = disco music, italo disco, post-disco, italo-disco, euro disco, euro-disco
#jazz-blues
jazz = jazz music, contemporary jazz, modern jazz, jazz trio, jazz piano, jazz saxophone, jazz guitar, jazz trumpet, european jazz, nordic jazz, third stream, ecm style jazz, jazz poetry, dark jazz, chamber jazz, straight-ahead jazz, mainstream jazz
  vocal jazz = jazz vocals, vocalese, scat, torch song, jazz vocal
    traditional pop = standards, great american songbook, crooner, swing revival
  smooth jazz = jazz pop, pop jazz
  cool jazz = west coast jazz
  jazz fusion = fusion, nu jazz, nu-jazz, future jazz, digital fusion, m-base
    electro swing
  bebop = hard bop, bop, post-bop, neo-bop, progressive jazz
    modal jazz
  free jazz = avant-garde jazz, modern creative, experimental big band, yass
  swing = big band, swing music, big band music, jump blues, foxtrot, boogie
    gypsy jazz = jazz manouche, manouche
  dixieland = traditional jazz, new orleans jazz, trad jazz, hot jazz, ragtime, stride, novelty piano, classic ragtime, ragtime song, cakewalk, early jazz
  spiritual jazz = soul jazz
  latin jazz = afro-cuban jazz, cubop, brazilian jazz, samba jazz, samba-jazz, jazz guachaca, kréyol djaz
  japanese jazz = j-jazz
  african jazz = ethio-jazz, ethio jazz, south african jazz, marabi, jazz mugham
blues = blues music, contemporary blues, blues guitar, modern blues
  chicago blues = electric blues, british blues
  delta blues = country blues, acoustic blues, piedmont blues, texas blues, classic blues
  soul blues
  boogie-woogie
#folk
folk = folk music, contemporary folk, sea shanty, european folk, folk pop music, anti-folk, protest song, neofolk, troubadour song, dark folk, filk, barbershop, yodeling, skiffle, american primitive guitar, industrial folk song, work song, drinking song, bardcore
  traditional folk = traditional, traditional folk music, trad, american folk, american folk music, folk revival, scottish country dance music, waulking song, military cadence, schottische, mazurka, hornpipe, white voice, west coast swing, whistling, change ringing, chicago bop
  indie folk = folk pop, folk-pop, chamber folk, freak folk, psychedelic folk, alternative folk, stomp and holler, progressive folk, rustic stomp
  celtic = irish folk, celtic music, irish traditional, scottish folk, british folk, celtic chant, sean-nós, pìobaireachd, puirt à beul, bagad, breton folk, celtic folk, english folk, welsh folk, kan ha diskan, cape breton fiddling, pipe band music, country and irish, gaelic psalm singing, scrumpy and western, concertina band, nóta, shanty, james bay fiddling, métis fiddling
  volksmusik = blasmusik, german folk, bavarian folk, austrian folk, alpine folk, alpenrock, gstanzl, ländlermusik, guggenmusik, fahrtenlied, swiss folk
  nordic folk = swedish folk, norwegian folk, finnish folk, danish folk, viking folk, icelandic folk, joik, hambo, humppa, runo song, nordic folk music, seto leelo, hopepunk
  french folk = musette, bal musette, occitan folk, polifonia occitana, paghjella, bérite club
  italian folk = għana, tarantella, pizzica, liscio, tammurriata, trallalero, stornello, canto degli alpini, cantu a tenore, cantu a chiterra, lauda
  slavic folk = russian folk, ukrainian folk, polish folk, czech folk, russian romance, dechovka, oberek, krakowiak, kujawiak, izvorna bosanska muzika, sutartinės, lithuanian folk, latvian folk, baltic folk
  polka = western-style polka, eastern-style polka, cleveland-style polka, chicago polka, waltz, slow waltz
country = country music, contemporary country, modern country, new country, hot country, country and western, country yodeling, country boogie, canadian country, australian country, cowboy poetry
  classic country = traditional country, neotraditional country, 90s country, countrypolitan, honky tonk, honky-tonk, nashville sound, urban cowboy
    bakersfield sound
    western swing = western, cowboy western, cowboy music
  outlaw country = progressive country, texas country, red dirt, ameripolitan
  country pop = country-pop, bro-country, bro country, pop country
  country rap = country trap, hick hop
  americana = alt-country, alternative country, roots, alternative country-rock, roots music, american roots, new mexico music, indie country, cowpunk, gothic country
  bluegrass = progressive bluegrass, traditional bluegrass, newgrass, jamgrass, bluegrass music
    old-time = old time, appalachian folk, appalachian music, jug band, fife and drum, sacred harp, minstrelsy, coon song
  cajun = zydeco, swamp pop, louisiana blues, nouveau zydeco, creole
#metal
metal = heavy metal, metal music, heavy metal music, speed metal, glam metal, nwobhm, hair metal, black 'n' roll, death 'n' roll, stenchcore, latin metal, viking rock, kawaii metal
  thrash metal = thrash, crossover thrash, thrashcore
  death metal = melodic death metal, brutal death metal, technical death metal, deathgrind, slam death metal, slam
    grindcore = goregrind, pornogrind, mincecore, noisegrind, cybergrind
  black metal = atmospheric black metal, blackgaze, depressive black metal, post-black metal, blackened crust, war metal
  power metal = symphonic metal, neoclassical metal
  doom metal = stoner metal, sludge metal, gothic metal, funeral doom metal, drone metal, doomgaze, sludge
  progressive metal = djent, post-metal, avant-garde metal, thall, math metal
  folk metal = viking metal, pagan metal, pagan black metal, celtic metal, medieval metal
  nu metal = nu-metal, alternative metal, industrial metal, groove metal
  neue deutsche härte
  metalcore = deathcore, post-hardcore, electronicore, melodic metalcore, progressive metalcore, mathcore, swancore, downtempo deathcore, trancecore
punk = punk rock, punk music, punk poetry, riot grrrl, queercore, oi, anarcho-punk, uk82, horror punk, pigfuck, art punk, folk punk, celtic punk, gypsy punk, burning spirits, japanese punk
  hardcore punk = hardcore, street punk, powerviolence, noisecore, crust punk, d-beat, neocrust, beatdown hardcore, melodic hardcore, emoviolence
  skate punk = ska punk, melodic punk, skacore, crack rock steady
  pop punk = pop-punk, easycore, emo pop, neon pop punk
  emo = screamo, emocore, pop screamo, sasscore, emo music
  german punk = deutschpunk, punk deutsch, deutscher krach, austrian punk
#latin
latin = latin music, tropical, music of latin america, latino, spanish-language, latin dance
  latin pop = pop latino, latin ballad, mexican pop, colombian pop, argentine pop, balada romántica, balada, puerto rican pop, chilean pop, latin arena pop, pop en español, tropipop, latin singer-songwriter, música cebolla
  reggaeton = reggaetón, latin urban, urbano latino, neoperreo, perreo, urbano, urbano music, dembow, cubatón, reparto, reggae panameño, cumbiatón, rkt, mambo urbano, bachatón, turreo, electro latino, romantic flow, guaracha edm
  latin trap = trap latino, argentine trap
  salsa = mambo, salsa dura, salsa romántica, salsa choke, timba, son cubano, son montuno, boogaloo, pachanga, guaracha, chachachá, cha cha cha, danzón, rumba cubana, guaguancó, charanga, guajira, descarga, songo, changüí, conga, cuban music, mozambique, guaracha santiagueña, son calentano, nueva trova, bomba, plena, latin big band, cuban rumba, rhumba, son nica, mambo chileno, changa tuki, doble paso, habanera, chakacha
    bolero = bolero son, filin, bolero español
  bachata = bachata music
  merengue = merengue típico, tecnomerengue, méringue
  cumbia = vallenato, champeta, porro, tropical cumbia, nueva cumbia chilena, chanchona, merequetengue
  tango = nuevo tango, electrotango, milonga, argentine tango, tango nuevo, finnish tango
  flamenco = rumba, rumba catalana, nuevo flamenco, flamenco pop, rumba flamenca, tecnorumba, bulería, tiento, sevillanas, saeta, fandango, pasodoble, spanish folk, jota, seguidilla, muiñeira, trikitixa, euskal kantagintza berria, sardana, chotis madrileño, música festera, puxa, tonada asturiana, isa, tajaraste, avanzada
  brazilian = brazilian music, música brasileira, brazilian pop, brasileiro, axé, brega, pagodão, piseiro, tecnofunk, carimbó, música gaúcha, brazilian indie pop, aboio, bandinha, brega calypso, cachaca, canto brasileiro, cururu, fandango caiçara, jácara, jongo, pagode baiano, rasqueado cuiabano, toada de boi, valsa brasileira, vanera, tropicanibalismo, cantoria
    mpb = música popular brasileira, tropicália, tropicalia, nova mpb, brazilian singer-songwriter, bossa pop
    bossa nova = bossa, bossa nova jazz
    samba = pagode, partido alto, batucada, choro, samba music, seresta, modinha, maxixe, lundu, marchinha, sambalanço, pagode romântico
    brazilian funk = funk carioca, baile funk, funk brasileiro, funk mandelão, funk ostentação, funk consciente, funk de bh, funk melody, funk proibidão, funk automotivo, funknejo, eletrofunk, trap funk, beat bruxaria, beat fino, rasteirinha, tamborzão, batidão romântico, ritmada
    sertanejo = sertanejo universitário, sertanejo raiz, agronejo, arrocha, moda de viola, brazilian country, arrochadeira
    forró = forro, baião, xote, xaxado, frevo, maracatu, embolada, mangue beat, coco, afoxê, ciranda, repente, frevo de bloco, frevo de rua, frevo elétrico, frevo-canção
  regional mexican = mariachi, norteño, banda, ranchera, música mexicana, mexican music, sierreño, grupera, grupero, duranguense, regional mexicano, norteño banda, banda sinaloense, technobanda, son jarocho, huapango, son huasteco, tierra caliente, pirekua, son istmeño, chilena, nortec, quebradita, canto cardenche, trova yucateca
    corridos tumbados = corrido, corrido tumbado, narcocorrido, corridos, movimiento alterado, corridos bélicos
    tejano = tex-mex, conjunto, tejano music
  andean = huayno, andean music, chicha, peruvian music, saya, sikuri, marinera, música criolla, pasillo, bolivian folk, caporal, morenada, tecnocumbia, quechua, harawi, huaylarsh, huayno con arpa, chimayche, copla cajamarquina, festejo, landó, marinera norteña, muliza, pandilla, sanjuanito, saya afroboliviana, taquirari, tondero, yaraví, bomba del chota
  nueva canción = latin folk, argentine folk, chacarera, zamba, cueca, trova, chamamé, candombe, murga, cuarteto, nueva canción chilena, neofolklore, joropo, música llanera, gaita zuliana, bambuco, currulao, tonada, payada, latin american folk, guarania, polka paraguaya, folklore argentino, baguala, calipso venezolano, candombe beat, canto a lo poeta, carnavalito, carranga, chamamé tropical, chamarrita rioplatense, chuscada, contra, cueca brava, malagueña venezolana, milonga ciudadana, murga uruguaya, música típica chilena, nueva canción española, nuevo cancionero, onda nueva, polca criolla, son de pascua, tonada potosina, tamborera, tamborito, zamacueca, zinli, tumba francesa, punto, palo de mayo, merecumbé, bullerengue, pala, pilón
#reggae
reggae = reggae music, reggae fusion, reggae-pop, jawaiian, seggae, dub poetry, reggae rock, german reggae, french reggae
  roots reggae = roots rock reggae, conscious reggae, african reggae
  lovers rock
  dancehall = ragga, trap dancehall, bashment, dennery segment, shatta, dancehall music
  dub = dub music, novo dub, steppers
  ska = ska music, third wave ska, 2 tone, jamaican ska, rocksteady, mento, early reggae
  soca = calypso, chutney soca, steel band, bouyon, power soca, groovy soca, ragga soca, rapso, junkanoo, spouge, steelpan, bashment soca, benna, parang, chutney, zess, tassa, baithak gana
  zouk = kizomba, kompa, compas, cabo love, antillean, cabo zouk, zouk love, biguine, tarraxinha, semba, gwo ka, caribbean, caribbean music, cadence lypso, cadence rampa, haitian music, rara, rasin, twoubadou, tumbélé, afro-zouk, kaseko, punta, aleke, bélé, fungi, goombay, haitian vodou drumming, kaneka, ripsaw, santé engagé, tumba, minatory, ritmo kombina, paramaribop, séga, séga tambour, traditional séga, maloya, maloya électronique, maloya élektrik, moutya, lambada, gommance
#world
world = world music, worldbeat, musique du monde, ethnic, world fusion, ethnic fusion, didgeridoo, throat singing, central asian throat singing, inuit, polynesian, hawaiian, slack-key guitar, native american, indigenous, pow wow, hapa haole, tribal, american gamelan, himene tarava, ʻōteʻa, kantan chamorrita, fakaseasea, sigidrigi, unakesa, waila, wangga, uaajeerneq, tivaner inngernerlu, vaigat, vude, xuc, mataali
  african = beni, african music, afro, african folk, kora, griot, traditional african, west african, east african, african pop, zimbabwean, kenyan pop, tradi-moderne congolais, tradi-moderne ivoirien, central african, malagasy folk, acholitronix, agbadza, agbekor, assiko, balani show, banga, bend-skin, dhaanto, djanba, duma, famo, gumbe, kadodi, kadongo kamu, kalindula, kidandali, kilapanga, mangambeu, marrabenta, mbolé, mgodro, mugithi, ngoma, njuup, omutibo, tassu, tchinkoumé, timbila, unyago, manyao, kete, saramaccan, ambasse bey, kalon'ny fahiny, salegy, tsapiky, néo-trad, afrikaans, liberian
    afrobeats = afropop, afro pop, afro-pop, afroswing, afro trap, afro fusion, alte, nigerian pop, ghanaian pop, azonto, afro r&b, afro-fusion, alté, ghanaian music, nigerian music, street pop, cruise, south african pop
    afrobeat = highlife, palm-wine, jùjú, fuji, burger-highlife, afro-funk, apala, ogene music, sakara
    soukous = congolese rumba, african rumba, ndombolo, kwassa kwassa, coupé-décalé, makossa, bikutsi, zouglou, zoblazo, ziglibithy, mbalax, african dance, muziki wa dansi, benga, kuduro, batida, tradi-moderne, tshala
    kwaito = mbaqanga, township jive, township bubblegum, kwela, maskanda, isicathamiya, mbube, south african music, chimurenga, sungura, jit, xitsonga
    desert blues = tuareg, tishoumaren, malian blues, wassoulou, takamba, gnawa, alloukou, ahwash, izlan, aita
    ethiopian = tizita, ethiopian pop, ethiopian music, amharic, guayla, qaraami, samri, zema, tigrinya
    cape verdean = morna, coladeira, funaná, funana, batuque
  indian = indian music, desi, indian folk, south asian, asian music, hindustani, punjabi folk, baul gaan, baila, dohori, garba, lavani, adhunik geet, biraha, bhavageethe, boduberu, burrakatha, dhol tasha, jhumar, jibonmukhi gaan, kalattut, mappila, nagara naam, natya sangeet, nepali lok geet, powada, urumi melam, yakshagana, dhol
    bollywood = filmi, hindi film music, hindi pop, indian film music, bollywood music, hindi, playback singer, modern bollywood, hindi songs, item number
    indian pop = i-pop, indi-pop, hindi indie, indian indie, indian singer-songwriter, indie hindi, urdu pop, pakistani pop, sufi rock, pakistani rock, indian rock, coke studio
    bhangra = punjabi, punjabi pop, desi pop
    south indian = tamil pop, tamil, telugu, kollywood, tollywood, mollywood, malayalam, kannada, tamil film music, gaana, telugu film music
    indian classical = konnakol, carnatic, carnatic classical, hindustani classical, raga, raag, sitar, dhrupad, khyal, thumri, tarana, tappa, odissi classical, tabla
    devotional = bhajan, kirtan, sufi, qawwali, ghazal, pop ghazal, mantras, indian devotional, stotra, shabad kirtan, abhang, vedic chant, sufiana kalam, kafi, sikh, ginan
  asian = traditional asian, chinese folk, japanese folk, korean folk, chinese traditional, japanese traditional, korean traditional, min'yō, gugak, pansori, sanjo, fusion gugak, shima-uta, luk thung, mor lam, luk krung, southeast asian folk, thai folk, dangdut, koplo, keroncong, campursari, kundiman, budots, central asian, mongolian folk, shashmaqam, taiko, shamisen, koto, erhu, guzheng, vietnamese folk, tibetan, aak, balinese gamelan, balitaw, bantengan, baisha xiyue, batidao, beompae, boedra, bogino duu, burmese mono, burmese stereo, changjak gugak, chaozhou xianshi, chèo, chöd, cilokaq, danmono, dikir barat, dondang sayang, dongjing, dongzu dage, filipino rondalla, fon leb, gagok, gambang kromong, gondang, guangdong yinyue, haozi, harana, hát tuồng, heikyoku, hyangak, jaipongan, javanese gamelan, jeongak, jiangnan sizhu, jiuta, jōruri, jungle dutch, kacapi suling, kagura, kai, kantruem, kecak, ketuk tilu, khrueang sai, klasik, kliningan, kouta, kuda lumping, kulintang, kumi-daiko, kumiuta, langgam jawa, mahori, malay gamelan, meiji shinkyoku, mor lam sing, muak, nagauta, ngâm thơ, nhạc đỏ, nhạc tiền chiến, noiadance, nyū myūjikku, ondō, pinpeat, pungmul, quan họ, quyi, red song, rigsar, rom kbach, saluang klasik, shan'ge, shanto, shinkyoku, shōmyō, sinawi, sizhu music, sōkyoku, chinese literati music, dangak, funkot, kakawin, taoist ritual music, talempong, talempong goyang, tân cổ giao duyên, tanjidor, tarawangsa, tembang cianjuran, tsugaru-jamisen, upopo, urtiin duu, waka, xẩm, yanyue, yayue, yukar, zohioliin duu, sarala gee, min'yo, uyghur muqam
  arabic = arabic music, middle eastern, arab, oriental music, north african, persian folk, armenian folk, kurdish folk, uzun hava, maghreb, liwa, fijiri, sawt, song of sana’a, bedoui wahrani, taarab, kidumbak, mchiriku, amazigh, berber
    arabic pop = khaleeji, egyptian pop, lebanese pop, arab pop, al jeel, mūsīqā lubnāniyya, oriental pop, moroccan pop, levantine pop
    arabic classical = tarab, tarab music, arabic classical music, belly dance, raqs baladi, andalusian classical, iraqi maqam, malouf, malhun, muwashshah, oud, egyptian classical, qanun
    shaabi = mahraganat, mahraganat music, dabke, chaabi, algerian chaabi, moroccan chaabi, egyptian shaabi, sa'idi
    raï = rai, pop raï, staïfi
    nasheed = islamic, qasidah modern, maddahi, islamic religious music, islamic modal music, quran, menzuma, adhan, zikiri, orkes gambus
  oriental = near eastern, caucasian, armenian pop, rabiz, meyxana, mugham, central asian pop, kazakh pop, uzbek pop, q-pop, falak, iavnana, batonebi songs, shoor, oriental ballad, symphonic mugham
    turkish pop = türkçe pop, turkce pop, turkish singer-songwriter, turkish alternative, turkish indie
    turkish = turkish music, arabesque, arabesk, turkish folk, türk halk müziği, turkish classical, fantezi, özgün müzik, halay, ottoman classical, bozlak, zeybek, turkish sanat, türk sanat müziği, turku, türkü, kanto
    persian = persian pop, iranian pop, persian classical, persian traditional, dastgah, bandari, afghan pop
  greek = greek pop, laiko, laïko, rebetiko, greek folk, modern laiko, entekhno, éntekhno, skiladiko, neo kyma, greek music, dimotiko, rizitika
  balkan = balkan brass, turbo-folk, turbofolk, balkan pop, balkan folk, gypsy, romani, manele, chalga, pop-folk, sevdalinka, croatian pop, serbian pop, bulgarian pop, romanian pop, albanian pop, bulgarian folk, romanian folk, doina, klapa, čalgija, csárdás, hungarian folk, tallava, verbunkos, narodnozabavna glasba, macedonian folk, ex-yu, slovenian pop, bocet, colindă, mulatós, pásztordal
  jewish = klezmer, yiddish, jewish music, israeli folk, chazzanut, nigun, piyyut, muzika yehudit mekorit, sephardic, hasidic, ladino, ashkenazi cantorial music, zemirot, baqashot, maftirim
  fado = fado de coimbra, portuguese music, portuguese pop, música portuguesa, pimba, portuguese folk, cante alentejano, música de intervenção, portuguese rock, guitarrada, chamarrita açoriana, desgarrada
#classical
classical = classical music, klassik, western classical, orchestral, orchestra, romantic classical, miscellaneous (classical), classical performance, symphony orchestra, string orchestra, chamber orchestra, regalia
  medieval = early music, medieval music, ars nova, ars antiqua, gregorian chant, plainchant, minnesang, medieval lyric poetry, ars subtilior, byzantine chant, chant
  renaissance = renaissance music, madrigal, lute song, renaissance polyphony, consort music, contenance angloise, frottola
  baroque = baroque music, baroque suite, concerto grosso, fugue, harpsichord, german baroque, italian baroque, late baroque, basso continuo, sinfonia, canzona, ricercar
  classical period = classical era, viennese classical, first viennese school, galant
  romantic period = romantic era, romanticism, late romantic era, late romantic, romantic music, german romanticism, early romantic era, neoromanticism, post-romantic
  impressionism = impressionist, 20th century classical, early modern classical, expressionism, english pastoral school, french classical, early 20th century classical
  avant-garde classical = serialism, integral serialism, musique concrète, electroacoustic, acousmatic, stochastic music, spectralism, sonorism, new complexity, indeterminacy, second viennese school, microtonal classical, atonal, musique concrète instrumentale, text-sound composition, american modern classical, twelve-tone
  modern classical = neoclassical, neo-classical, contemporary classical, contemporary classical music, post-minimalism, neoclassicism, post-classical, neo classical, 21st century classical, postmodern classical, instrumental classical, holy minimalism, totalism, nordic contemporary
    minimalism = minimal music, minimalist
    solo piano = piano, neoclassical piano, modern piano, contemporary piano, piano music
  opera = operetta, bel canto, verismo, aria, soprano, tenor, opera singer, singspiel, zarzuela, classical vocal, mezzo-soprano, baritone, comédie-ballet, monodrama, light opera, zeitoper, tragédie en musique, género chico, género grande, tonadilla, romantische oper, zarzuela barroca
  choral = choir, choral music, a cappella, sacred music, church music, mass, requiem, oratorio, cantata, motet, hymns, hymn, boys choir, choral symphony, passion setting, liturgical music, sacred, russian orthodox liturgical music, british choir, concert spiritual, spiritual art song, carol, kontakion, sticheron, troparion
  symphony = symphonic, symphonic poem, tone poem, overture, sinfonia concertante, orchestral suite, orchestral song
    concerto = concerto for orchestra, violin concerto, piano concerto, violinist, classical violin
  chamber music = string quartet, piano trio, chamber, sonata, woodwind quintet, chamber ensemble, divertissement, serenade, quartet
  art song = lied, lieder, mélodie, kunstlied, song cycle
  classical piano = nocturne, étude, etude, prelude, impromptu, character piece, bagatelle, classical pianist, polonaise, fantasia, capriccio, toccata, theme and variations
  classical guitar = spanish guitar, spanish classical, flamenco guitar
  ballet = ballet music, ballet de cour, opera-ballet, contemporary dance
  classical crossover = operatic pop, crossover classical, pop classical, popera
  brass band = marching band, march, military music, concert band, british brass band, circus march, drum and bugle corps, drumline, wind band, funeral march, dobrado, pep band
  asian classical = chinese classical, korean classical, japanese classical, gagaku, gamelan, kabuki, noh, chinese opera, peking opera, beijing opera, kunqu, guoyue, guqin, thai classical, vietnamese classical, burmese classical, southeast asian classical, piphat, cải lương, ca trù, nanguan, honkyoku
soundtrack = film score, film music, film soundtrack, score, films/games, cinematic classical, filme/videospiele, movie soundtrack, tv soundtrack, cinematic, soundtracks, film composer, soundtrack composer, original score, film, television music, tv music, theme music, trailer music, epic music, incidental music, orchestral soundtrack, stage & screen, easy listening soundtracks and musicals
  video game music = video games, vgm, video game, game soundtrack, video game soundtrack, japanese vgm, game music
  musical = musical theatre, show tunes, broadway, west end, musicals, musical comedy, stage musical, off-broadway, hollywood musical, industrial musical, musical theater
#spoken
children's music = children, kids, kids music, childrens music, childrens, kindermusik, children's song, kinderlieder, nursery rhymes, nursery rhyme, lullaby, lullabies, musique pour enfants, comptines, música infantil, musica infantil, barnmusik, preschool, toddler, kindie rock, rabbit song, doskpop
spoken word = spoken, speech, poetry, slam poetry, beat poetry, sound poetry, non-music, lecture, interview, sermon, educational, recitation
  audiobook = audio drama, radio drama, hörspiel, hoerspiel, fairy tale, audiobooks, literature, storytelling, audio documentary, hörbuch
  podcast = podcasts, talk, radio, radio show, talk radio
  comedy = könsrock, standup comedy, stand-up comedy, stand-up, sketch comedy, humour, humor, parody, comedy rock, satire, comedy music, observational comedy, black comedy, prank calls, musical parody
`;

// A few genres have a usual spelling that is not just capital letters.
export const GENRE_LABELS: Record<string, string> = {
  "hip hop": "Hip-Hop",
  "r&b": "R&B",
  "contemporary r&b": "Contemporary R&B",
  "alternative r&b": "Alternative R&B",
  "german r&b": "German R&B",
  "uk r&b": "UK R&B",
  "french r&b": "French R&B",
  "k-r&b": "K-R&B",
  "j-r&b": "J-R&B",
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
};
