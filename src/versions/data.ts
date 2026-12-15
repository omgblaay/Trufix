/**
 * Design history of the game (times are local, UTC+1), reconstructed from the Claude Code session logs of
 * 2026-12-09 – 2026-12-15. v0.1–v0.6 predate the first commit; v0.9 is commits 29df4f7–1d8ae8d (10 Dec);
 * v1.0 is the work of 11 Dec (committed with the morning of 12 Dec as 1fbe5d6); v1.1 is 1fbe5d6–69df6a7 (12 Dec);
 * v1.2 is 0f22211–141c7c6 (15 Dec). Every state below cites the log time or file it comes from;
 * prompts are the designer's own words from those sessions.
 */

export type VersionId = 'v01' | 'v02' | 'v03' | 'v04' | 'v05' | 'v06' | 'v07' | 'v08' | 'v09' | 'v10' | 'v11' | 'v12';

export interface Version {
  id: VersionId;
  label: string;
  name: string;
  /** Day of December 2026 the sessions ran on. */
  day: number;
  /** Wall-clock span of the sessions that make up this version. */
  time: string;
  /** Git commits behind the version, if any. */
  commits?: string[];
  summary: string;
  /** Designer prompts that drove the version (verbatim, trimmed). */
  prompts: string[];
}

export const VERSIONS: Version[] = [
  {
    id: 'v01', day: 9, label: 'v0.1', name: 'Prototyp', time: '12:55–13:05',
    summary: 'Pierwszy grywalny szkielet: pikselowana arena 3D. Pudełkowy bohater i 6 broni. 5 typów wrogów. Karty ulepszeń przy level-upie i talenty meta między runami.',
    prompts: [],
  },
  {
    id: 'v02', day: 9, label: 'v0.2', name: 'Czytelność i horda', time: '13:29–14:15',
    summary: 'HUD z czarnych gradientów i świecących linii. Paski HP nad głowami. Ikony zamiast tekstu. Nowy font i ekran startowy. Dużo więcej wrogów.',
    prompts: ['display hp above enemies and player', 'less text - more images', 'there should be WAY WAY more enemies', 'maybe 300/stage but limit them to be spawned at once'],
  },
  {
    id: 'v03', day: 9, label: 'v0.3', name: 'Arsenał i bohater', time: '14:16–14:56',
    summary: '15 broni i auto-bronie. Nowy bohater ze średniowiecznie-nowoczesną koroną. „Juice” trafień. Mapa 72×72 bez krawędzi, ze wspinaczką po ścianach. Poziomy po 15 minut. Elity, klejnoty i skrzynie.',
    prompts: ['add total of 15 weapons to the game', 'make the player more animated, so that it leans when attacks', 'add its a crown which is medieval with parts that are modern', 'any height walls can be climbed', 'add zombie walking alike animations to mobs'],
  },
  {
    id: 'v04', day: 9, label: 'v0.4', name: 'Ruch i ciężar', time: '15:00–16:00',
    summary: 'Pierwszy prawdziwy sprint z pozami kluczowymi. Nogi idą w stronę ruchu, a tors w stronę ataku. Miecz ciągnięty jak u ciężkiego wojownika. Minimapa i totemy. Wrogowie-„creepery”. Front flip zamiast skoku.',
    prompts: ['legs move the same direction the players attack in', 'legs should be longer', 'the hand that drags the sword should be really more straight', 'disable jump - make the player jump of higher edges with a front flip'],
  },
  {
    id: 'v05', day: 9, label: 'v0.5', name: 'Polish i czary', time: '16:01–16:55',
    summary: 'Własne czary dla każdej broni. Nowe zamachy dla każdej broni białej. Oteksturowane modele broni. Połączone kończyny bohatera. Ataki obszarowe bossów. Większy HUD i animacje level-upu.',
    prompts: ['Prepare original spell for each', 'rework swinging animations for each white weapon', 'rework all weapons models, make them more textured', 'make the player model with connected elements', 'make the running animation slower, so it feels more heavy'],
  },
  {
    id: 'v06', day: 9, label: 'v0.6', name: 'Redukcja i detal', time: '21:18–22:05',
    summary: 'Arsenał przycięty z 15 do 11 broni, bez laserów. 3 aktywne i 3 pasywne czary na broń. Bardziej szczegółowe modele broni. Naturalniejsze animacje. Wyższe poziomy mapy.',
    prompts: ['I feel like there are too many weapons... definitely get rid of laser weapons', 'Make the weapons models more detailed', 'Make the player animations more natural'],
  },
  {
    id: 'v07', day: 10, label: 'v0.7', name: 'Balans i czytelność', time: '08:10–09:38',
    summary: 'Pierwsza runda balansu (gracz za silny już na 2. etapie), wzrost statystyk przy level-upie i bazowy lifesteal 0,3%. Portal zamiast teleportu po bossie. Wyszarzone skrzynie, gdy brak klejnotów. Klejnoty i XP lecą do licznika. Podziałka na pasku HP. Przebudowane karty z rzadkością i „10 → 15”. Linia celowania z celownikiem. Czytelniejsze piętra mapy. Powstaje też ta strona.',
    prompts: ['we need to wrok on a balance… at already 2nd stage every mob is easy to defeat including bosses', 'after killing stage boss… we need to open a portal (show it first closed/disabled)', 'when picking up diamonds add a animation where they move from player model to the hud position', 'the map vary way too much in levels… its hard to tell (feel) where exactly the player model is', 'rework the cards view - make the cards bigger', 'add a slight dashed line or aiming, the dashes should be a gradient', 'player should also have a very slight lifesteal as base stat - maybe 0,3%'],
  },
  {
    id: 'v08', day: 10, label: 'v0.8', name: 'Przedmioty i plecak', time: '11:32–14:16',
    summary: 'System przedmiotów w stylu Diablo zamiast 2. i 3. broni: łup z wrogów, rzadkości, losowe afiksy, moce legendarne. Plecak i ekwipunek przed wejściem do gry (jak w Minecraft Dungeons) z modelem bohatera. Rozbieranie przedmiotów na metal i diamenty, monety w runie. Każda broń ma ≥3 animacje ataku i krótszy zasięg. Wrogowie i czary bossów biją dużo mocniej, lifesteal mocno osłabiony. Logo w foncie BBH Sans Bartle.',
    prompts: ['we need to build items that drop, different levels, spells that they have, stats, items system like in Diablo', 'there should be a backpack for picked items - imagine it as it is in Minecraft Dungeons', 'ITS SOOOO EASY to get new items, too easy to high drop rate', 'each weapon should have at lest 3 attack animations, also the attack range should be shorter', 'in backpack - give 2 options - to discard item OR to disenchant them', 'still enemies are too easy, 3-5 my hits and the lifesteal heals me fully'],
  },
  {
    id: 'v09', day: 10, label: 'v0.9', name: 'Poziomy i trudności', time: '14:21–17:08', commits: ['29df4f7', '6d9b2fb', '1d8ae8d'],
    summary: 'Run = jeden poziom z 5 etapów. 20 poziomów, każdy z 5 trudnościami odblokowywanymi po kolei; Easy otwiera następny poziom. Każda para poziomów ma własny tłum wrogów, tempo i 6-częściowy set przedmiotów z mocą legendarną. Tiery broni (1–10) za tokeny z pierwszych przejść. Menu podzielone na sekcje (graj, plecak, talenty), lista poziomów po lewej, trudność w modalu, menu pauzy. Pierwsze commity w repo.',
    prompts: ['1 run = 5 stages… levels should be aroun 20 different. each should have 5 difficulties to pick from', 'the start menu should be divided into sections as well - talents, backpack etc', 'make the levels a vertical list on left - details on right - difficulty should be a button that opes a modal', 'the lines on hp bar should be just half height (touching top) for 10hps'],
  },
  {
    id: 'v10', day: 11, label: 'v1.0', name: 'Biomy i oprawa', time: '18:56–21:31',
    summary: '8 biomów (Quarry, Meadow, Frost, Volcanic, Elven Wilds, Old City, Neon Sprawl, Abyss) z teksturami, rekwizytami, ikonami i mieszankami dwóch biomów na jednym poziomie. Każdy biom dodaje jedną regułę każdemu zwykłemu wrogowi i ubiera go inaczej; plamy lawy, lodu, pyłku i szczeliny otchłani. Rezonans setów w ich biomach. Momentum i kapliczki (po Megabonku), wrogowie wspinają się po ścianach, bossowie nieprzesuwalni podczas rzucania. Pad i dotyk w poziomie, ekrany VICTORY / DEFEAT, nowy styl menu (złote przyciski, Unbounded).',
    prompts: ['make colors and textures (like for example green and grass, or lava and fire, or ice or medival city, or elves land, or cuperpunk city) assigned each level + icon of their biome', 'add controller and mobile horizontal support', 'bosses when charging spell should not be able to be moved… they should get tilted a little', 'mobs should be able to climb walls, but slower than player', 'add animated Victory and Loss (red for loss with bloddy font) screen text', 'Take the best ideas from most popular rogue likes and completely mix them. What makes megabonk such a success?', 'We need to fix the scaling on mobile'],
  },
  {
    id: 'v11', day: 12, label: 'v1.1', name: 'Trufix', time: '12:00–14:40', commits: ['1fbe5d6', 'dae0f5f', 'fa9d320', '5230804', 'cfd35ea', '4195cfe', '8309173', '69df6a7'],
    summary: 'Gra dostaje nazwę Trufix (wszędzie, także na ekranie startowym). Mapy spłaszczone: mniej zmian poziomu, bez ciasnych tuneli, wyższe fragmenty mają min. 2 pola. Bardziej szczegółowe modele wrogów. HUD: waluty w jednym miejscu (z ikoną skrzyni ✓/✗ i metalem), podzielona lista statystyk, tooltipy po najechaniu na elementy HUD, toasty po zebraniu przedmiotu, leczeniu i level-upie. Ekran ładowania do czasu fontów i pierwszej klatki, shadery nie kompilują się od nowa między etapami, naprawiony bieg z mieczem (tors obracał się o 360°), płynniejszy flip, osłabieni bossowie.',
    prompts: ['maps are too uneven, there are too many levels change, tight tunnels etc, dont allow it', 'modele enemy powinny byc bardziej dopracowane i szczegolowe', 'when in game you hover over any parts (chest, any hud elements like diamonds etc) show a tooltip', 'place all the currencies in one place', 'name it trufix', 'running with sword animation is broken, it move the upper body a lot, it rotates', 'bosses are too op now xd', 'add a loading screen that shows if the game is loading (game files)'],
  },
  {
    id: 'v12', day: 15, label: 'v1.2', name: 'Talenty i menu', time: '09:38–12:55 (obecna)', commits: ['0f22211', '1039770', '3b7da43', '141c7c6'],
    summary: 'Talenty meta zastąpione trzema drzewkami broni (Blade / Hunt / Arcana) z bronią startową każde, presetami i sokołem-zwiadowcą w Hunt; 4 bronie odblokowuje drzewko, 4 wyzwania konta. Zmaksowana karta daje aurę (m.in. Aegis: 3 tarcze, Rune Well: XP z daleka), a każda wzięta karta obniża szansę na kolejną o 15%. Większy hitbox broni dystansowych, kontur modeli bohatera i wrogów. Nowy, gładszy model bohatera z większą koroną. Menu na cały ekran: logo → lista przycisków → konto; w Graj bohater z konturem, drzewko i broń, trudność jako suwak, portrety wrogów z kartami % tłumu, linia bossów z kropkami etapów. Karty przedmiotów z podglądem statystyk, ikoną stylu (melee / dystans) i ostrzeżeniem o niedopasowanej broni. Repeater wolniejszy, ale z mocniejszymi bełtami (19 dmg co 0,55 s zamiast 13 co 0,32 s), bo z talentami Hunt był za silny; Bolt Storm ×0,7, żeby nie urósł razem z bazą.',
    prompts: ['currently no upgrades happen when leveling up, each statistic should have nore level to progress but smaller upgrades', 'ranged weapons should have slightly bigger hitbox', 'add models outlines (players and enemies)', 'make a weapon talents tree  melee, ranged, spelss (or something similar) pick 3 base weapons', 'weapons should be unlocked via talent trees, or challenges', 'rebuild menu, make it use whole screen, menu options should be a list of buttons, more visible', 'dufficulty of level should be a slider with stops not a go to modal', 'change the % line for foes into the cards % with based on their crowd %', 'add a warining if you have more melee build and non melee weapon picked', 'repeater is tooo op (or maybe ist due to talents) it should hit harder but not that often at the beginning'],
  },
];

export const ORDER: VersionId[] = VERSIONS.map((v) => v.id);
export const vIndex = (id: VersionId) => ORDER.indexOf(id);

export interface AspectState {
  since: VersionId;
  title: string;
  points: string[];
  /** Why it changed: the problem the designer named. */
  why?: string;
  /** Where in the logs this comes from. */
  source: string;
}

export interface Aspect {
  id: string;
  name: string;
  /** States, oldest first. */
  states: AspectState[];
}

export const ASPECTS: Aspect[] = [
  {
    id: 'model', name: 'Model postaci',
    states: [
      { since: 'v01', title: 'Pudełkowy ludzik', source: 'player.ts, 12:58',
        points: ['6 prostopadłościanów: 2 nogi, tułów, głowa, włosy, oczy', 'Brak rąk — broń wisi na pivocie przed tułowiem', 'Niebieski tułów 0x3d7bd9, render w 1/3 rozdzielczości (PIXEL_SCALE 3)'] },
      { since: 'v03', title: 'Rig z kapsuł + korona', source: 'hero.ts, 14:35–14:52',
        why: '„make the player something like this… a crown which is medieval with parts that are modern”',
        points: ['Kapsuły i kule: biodro → kolano → kostka, ręce na 2-kościowym IK', 'Korona: złote szpice, rubiny, sześciokątny „ekran” zamiast klejnotu, antena z migającą diodą', 'Nogi krótkie: udo 0.17, goleń 0.20, biodra na 0.42'] },
      { since: 'v04', title: 'Dłuższe nogi, niezależne biodra', source: 'hero.ts, 15:06–15:12',
        why: '„legs are too short… its proportions are not that good looking”',
        points: ['Udo 0.22, goleń 0.23, biodra na 0.50; mniejsza głowa', 'Miednica i nogi w osobnej grupie hips — obracają się pod torsem (legYaw)', 'Dodane „jarzmo” barków'] },
      { since: 'v05', title: 'Połączone, zwężane kończyny', source: 'hero.ts, 16:28 + 22:02',
        why: '„make the player model with connected elements… the legs are too short currently”',
        points: ['Kończyny zwężane od stawu do stawu (biodro 0.074 → kostka 0.04), szyja, wydłużone stopy', 'Udo i goleń po 0.33, biodra na 0.70 — noga 0.66 vs 0.37 w v0.3 (~1.8×)', 'Klatka piersiowa „do przodu” (chest) dla postawy silnego wojownika'] },
      { since: 'v12', title: 'Gładki model i większa korona', source: 'heroBody.ts / heroCrown.ts / outline.ts, commit 1039770 (15 gru 10:11–11:40)',
        why: '„rework player model, it looks like it has tits now… with smooth model”',
        points: ['Ciało przeniesione do heroBody.ts: gładkie stawy, klatka szersza niż dół tułowia, smuklejsza góra, mniej żółci', 'Korona jako osobny, większy model (heroCrown.ts)', 'Kontur jednego piksela gry wokół bohatera i wrogów (stencil), schowany pod paskami HP'] },
    ],
  },
  {
    id: 'move', name: 'Ruch i animacja',
    states: [
      { since: 'v01', title: 'Dwie linijki sinusa', source: 'player.ts updateVisual(), 12:58',
        points: ['Nogi wychylają się ±0.35 rad wokół własnego środka, 12 rad/s', 'Tors, głowa i ręce nieruchome', 'Brak kolan, kołysania i podskoku'] },
      { since: 'v03', title: 'Kolana i „giętkie klocki”', source: 'player.ts, 14:40–14:52',
        why: '„player character is missing knees animations” · „move more like minecraft characters”',
        points: ['Kolano zgina się, gdy stopa idzie do przodu (0.8 rad)', 'Przechył ciała nad nogą podporową, kiwanie głową na każdym kroku', 'Ręce kołyszą się przeciwnie do nóg, podskok |cos| × 0.05'] },
      { since: 'v04', title: 'Sprint z póz kluczowych', source: 'gait.ts, 15:16',
        why: '„legs move the same direction the players attack in” · „make them move as if it was running”',
        points: ['9 póz kluczowych na cykl (Catmull-Rom) zamiast sinusa: wybicie, pięta pod pośladek, wysokie kolano', 'Biodra jadą na nodze podporowej + lot między krokami', 'Nogi w kierunku ruchu, tors obraca się w kierunek ataku', 'Wciąż szeroki rozstaw stóp — poprawione po promptcie z 15:18'] },
      { since: 'v05', title: 'Ciężki, zakotwiczony bieg', source: 'gait.ts, 16:28–16:43 + 22:02',
        why: '„make the running animation slower, so it feels more heavy but not slower moving player”',
        points: ['Kadencja 14 → 10.5: dłuższe kroki, ta sama prędkość', 'Stopa na ziemi przesuwa się dokładnie z prędkością gruntu (koniec „ślizgania”)', 'Kadencja i długość kroku skalują się z prędkością (√ stosunku)', 'Rotacja barków przeciw biodrom, ręce sprintera pod kątem ~90°'] },
      { since: 'v08', title: 'Poprawki torsu', source: 'player.ts, 10 gru 14:09',
        why: '„when holding sword sometimes the upperbody rotates by itself with no attack”',
        points: ['Tors nie obraca się już sam z siebie przy trzymaniu miecza bez ataku', 'Chód bez zmian: kadencja 10.5, stopa zakotwiczona w gruncie'] },
      { since: 'v10', title: 'Momentum i flip', source: 'momentum.ts, 11 gru 21:13',
        why: '„What makes megabonk such a success?… implement best ideas to our game”',
        points: ['Ciągły ruch buduje momentum 0→1 w 3 s: do +30% prędkości i +20% obrażeń (+10% przy pełnym)', 'Dash +0.2, lądowanie po front flipie +0.3; stanie drenuje 0.9/s, trafienie zostawia połowę', 'Ruch staje się umiejętnością, a nie tylko ucieczką od tłumu'] },
    ],
  },
  {
    id: 'weapons', name: 'Bronie (arsenał)',
    states: [
      { since: 'v01', title: '6 broni, 1 na run', source: 'config.ts, 12:56',
        points: ['Twin Pistols, Greatsword, War Pole, Twin Knives, Longbow, Laser Gun', 'Wybór jednej broni na starcie, rozwój tylko przez karty statystyk'] },
      { since: 'v03', title: '15 broni + 2 auto-bronie', source: 'config.ts, 14:16–14:24',
        why: '„add total of 15 weapons… player can pick another 2 weapons that fire automatically”',
        points: ['+ Scattergun, Whirl Axe, Thunder Maul, Rapier, Repeater, Shuriken, Rocket Launcher, Tesla Coil, Railgun', 'Auto-bronie odblokowane na poziomach 5 i 10, strzelają w najbliższego wroga (60% obrażeń)', 'Poziomy broni 1–5', 'Osłabione na starcie: „make the weapons not this over powered at start”'] },
      { since: 'v05', title: 'Czary per broń', source: 'spells.ts, 16:11 · 16:38',
        why: '„each weapon can be leveled up max X times, it can have spells picked”',
        points: ['Poziomy broni 1–6', 'Najpierw aktywny czar, potem pasywny (maks. dwa)', 'Auto-bronie krążą wokół gracza zamiast być niewidoczne'] },
      { since: 'v06', title: '11 broni, 3+3 czary', source: 'config.ts + docs/SPELLS.md, 21:18–21:39',
        why: '„I feel like there are too many weapons… get rid of laser weapons”',
        points: ['Usunięte: Laser Gun, Railgun, Rocket Launcher, Rapier, Shuriken', 'Dodane: Ember Staff (fireball)', 'Lv 3 → wybór 1 z 3 aktywnych, Lv 6 → 1 z 3 pasywnych; wybór na cały run', 'Bez statystyk w menu startowym, większe ikony'] },
      { since: 'v08', title: 'Broń jako przedmiot', source: 'loot.ts, 10 gru 11:48–14:05',
        why: '„items system like in Diablo (then we remove the option to pick 2nd and 3rd weapon)”',
        points: ['Koniec auto-broni: druga i trzecia broń zastąpione 6 slotami ekwipunku', 'Broń to przedmiot z rzadkością i mocą broni; start z „Basic …”', 'Każda broń ma ≥3 animacje ataku, zasięg skrócony'] },
      { since: 'v09', title: 'Tiery broni 1–10', source: 'loot.ts, commit 29df4f7',
        points: ['Broń nie dostaje afiksów — rośnie tierami w kuźni za tokeny z pierwszych przejść', 'Moc broni ×1 na tierze 1 do ×2.35 na tierze 10', 'Broń nigdy nie jest częścią setu'] },
    ],
  },
  {
    id: 'attacks', name: 'Ataki i efekty',
    states: [
      { since: 'v01', title: 'Obrót pivota', source: 'player.ts, 12:58',
        points: ['Broń biała: pivot obraca się o ±0.8 rad, naprzemiennie lewo/prawo', 'Broń palna: odrzut 0.12 do tyłu', 'Pociski jako proste kształty'] },
      { since: 'v03', title: 'Juice trafień', source: 'game.ts / fx.ts, 14:28–14:47',
        why: '„add flash on hit… particles and pushback on hit, shake+freeze on hit”',
        points: ['Błysk, cząsteczki, odrzut, potrząsanie kamerą i hit-stop przy trafieniu', 'Bohater pochyla się w zamach, przy broni palnej odrzut tułowia', 'Pociski wolniejsze, ze świecącym śladem; „żołnierski” chwyt broni palnej'] },
      { since: 'v04', title: 'Ciężki miecz', source: 'player.ts, 15:22–16:14',
        why: '„tryndamere drags his sword behind him” · „it hits the floor back at the end of the swing”',
        points: ['Miecz w jednej ręce, ciągnięty za sobą, wyprostowane ramię', 'Zamach całym ramieniem, ostrze uderza w ziemię na końcu', 'Przytrzymanie ataku: miecz zostaje w pozycji końcowej zamiast wracać', 'Pistolety wysunięte do przodu na prostych rękach'] },
      { since: 'v05', title: 'Zamachy per broń + czary', source: 'swings.ts, 16:13–16:37',
        why: '„rework swinging animations for each white weapon (except sword)”',
        points: ['Każda broń biała ma własną krzywą zamachu (swings.ts)', 'Rapier w stylu szermierza (Fiora)', 'Fala uderzeniowa i telegrafy jako gradienty z cząsteczkami, łańcuch błyskawic z wieloma ramionami', 'Cooldown ataku specjalnego obok paska HP'] },
      { since: 'v07', title: 'Celowanie', source: 'aimLine.ts, 10 gru 09:33–09:37',
        why: '„add a slight dashed line or aiming, the dashes should be a gradient”',
        points: ['Przerywana linia celowania, im bliżej celownika tym słabiej widoczna', 'Celownik: rozdzielony pierścień, 40 px; kursor systemowy ukryty'] },
      { since: 'v08', title: '≥3 zamachy na broń', source: 'swings.ts, 10 gru 13:56',
        why: '„each weapon should have at lest 3 attack animations, also the attack range should be shorter”',
        points: ['Kombinacje min. 3 różnych animacji dla każdej broni', 'Krótszy zasięg ataku', 'Czary bossów i elit dużo mocniejsze'] },
      { since: 'v10', title: 'Boss nie ustępuje', source: 'enemies.ts, 11 gru 19:07–19:12',
        why: '„bosses when charging spell should not be able to be moved… they should get tilted a little”',
        points: ['Bossowie, elity i mini-bossowie nie dają się odepchnąć podczas rzucania czaru', 'Zamiast odrzutu: krótki przechył w stronę uderzenia', 'Moce setów: ogłuszenie, zamrożenie, podpalenie, znaki krytyczne, szczeliny otchłani'] },
    ],
  },
  {
    id: 'map', name: 'Mapa',
    states: [
      { since: 'v01', title: 'Otoczona arena 44×44', source: 'world.ts, 12:57',
        points: ['Kamienna arena na siatce, ściany na krawędziach', '3 piętra (0–2), wysokość piętra 0.6, ściana 2.0; wchodzi się o 1 piętro, spada dowolnie', '4 palety: Grey Quarry, Frost Vault, Ember Depths, Moss Halls', '5 etapów na mapę'] },
      { since: 'v03', title: 'Latająca wyspa 72×72', source: 'world.ts, 14:41–14:46',
        why: '„there are no edge walls of the map — its just floating, prevent player from falling off”',
        points: ['Mapa ~2.7× większa powierzchniowo, bez ścian brzegowych', 'Każdą ścianę da się wspiąć i z niej zeskoczyć', 'Wyższe ściany bardziej płaskie, duże płaskie obszary'] },
      { since: 'v05', title: 'Obiekty na mapie', source: 'totems.ts / climbHint.ts, 15:39–16:34',
        points: ['Totemy leczenia do zebrania, skrzynie z elit', 'Migająca strzałka „można się wspiąć” przy ścianach', 'Minimapa pokazuje wrogów, także za ścianami'] },
      { since: 'v06', title: 'Wyższe poziomy', source: 'config.ts, 21:25',
        points: ['Wysokość piętra 0.6 → 0.85, ściana 2.0 → 2.6 — pod dłuższe nogi bohatera', 'Skrzynie co 25 s (maks. 4 naraz)'] },
      { since: 'v07', title: 'Czytelne piętra', source: 'world.ts, 10 gru 08:45',
        why: '„the map vary way too much in levels… its hard to tell (feel) where exactly the player model is”',
        points: ['Mniej skoków wysokości, większe płaskie obszary', 'Cień/znacznik pod graczem pokazuje, na którym piętrze stoi', 'Portal na kolejny etap: najpierw zamknięty, otwiera się po bossie i reszcie wrogów'] },
      { since: 'v10', title: '8 biomów i mieszanki', source: 'biomes.ts / world.ts, 11 gru 18:56–19:45',
        why: '„make colors and textures… assigned each level + icon of their biome next to it. maybe also MIXs”',
        points: ['Quarry, Meadow, Frost, Volcanic, Elven Wilds, Old City, Neon Sprawl, Abyss', 'Tekstura 16×16 rysowana proceduralnie + warstwa świecenia (pęknięcia lawy, neony, runy)', 'Rekwizyty bez kolizji rozsiane po wyspie, ikona biomu przy poziomie', 'Mieszanka: każda komórka należy do jednego z dwóch biomów — prawdziwe łaty, nie błotnisty blend', 'Plamy zagrożeń: lawa, lód, chmury pyłku, szczeliny otchłani'] },
      { since: 'v11', title: 'Równiejszy teren', source: 'world.ts, 12 gru 12:04–12:55',
        why: '„maps are too uneven, there are too many levels change, tight tunnels etc, dont allow it”',
        points: ['Mniej zmian wysokości, bez ciasnych tuneli', 'Każdy wyższy fragment ma co najmniej 2 pola — bez cienkich ścianek'] },
    ],
  },
  {
    id: 'enemies', name: 'Przeciwnicy',
    states: [
      { since: 'v01', title: '3 zwykłych + 2 bossów', source: 'config.ts, 12:56',
        points: ['Grunt (32 HP), Spitter (strzela), Bloater (wybucha, 28 dmg)', 'Bossowie: Stone Warden (420 HP), The Colossus (1600 HP)'] },
      { since: 'v02', title: 'Horda', source: 'game.ts, 13:54–14:03',
        why: '„stages should take longer… wayyyy more mobs (maybe 300/stage) but limit them to be spawned at once”',
        points: ['~5× większe grupy, mnożnik XP to wyrównuje', '~300 wrogów na etap z limitem jednocześnie żywych'] },
      { since: 'v04', title: 'Wrogowie z charakterem', source: 'enemies.ts, 14:37–15:51',
        why: '„the exploding enemies should not explode instantly… start glowing (like creeper)”',
        points: ['Elity (9× HP) z klejnotami i skrzyniami, chód jak zombie', 'Bloater zatrzymuje się i świeci przed wybuchem', 'Zasięg ataku jako kula — sięgają gracza na ścianie', 'Wolniejsze pociski, mniej strzelców, siła rośnie w trakcie runu'] },
      { since: 'v05', title: 'Szarże i AOE', source: 'enemies.ts, 16:26',
        why: '„elites, mini bosses and boss should have charge and AOE attacks”',
        points: ['Elity, mini-bossowie i bossowie szarżują i robią ataki obszarowe z telegrafem', 'Obecnie elity częściej (co 28 s) i mocniejsze (16× HP)'] },
      { since: 'v08', title: 'Wrogowie z zębami', source: 'config.ts, 10 gru 14:00–14:16',
        why: '„currently i can stand for 20 second without moving and the enemies deal so small damage to me”',
        points: ['Obrażenia: Grunt 10 → 15, Spitter 6 → 11, Bloater 28 → 36', 'Czary bossów i elit znacznie mocniejsze', 'Elity zawsze dają 6 monet i diament'] },
      { since: 'v09', title: 'Tłum per para poziomów', source: 'levels.ts, commit 6d9b2fb',
        points: ['10 mieszanek: „Mostly grunts”, „Spitters on every ledge”, „Swarms of bloaters”, „Everything at once”…', 'Elity i bossowie przypisani do etapu; trudność dodaje głębokość (+4 na stopień)'] },
      { since: 'v10', title: 'Jedna reguła na biom', source: 'biomeMechanics.ts / enemyLooks.ts, 11 gru 19:09–19:45',
        why: '„mobs should be able to climb walls, but slower than player”',
        points: ['Role te same wszędzie, biom dodaje regułę: np. Frost — tarcza lodu −55% z przodu, Volcanic — płonące ślady, City — beczka prochu odpala inne', 'Ubiór per biom: odcień + kilka części na rig, sylwetki ról nienaruszone', 'Wrogowie wspinają się po ścianach, wolniej niż gracz', 'Każda kapliczka naładowana w runie: wrogowie +6% HP i obrażeń'] },
      { since: 'v11', title: 'Detal i słabsi bossowie', source: 'enemies.ts, 12 gru 12:00–13:41',
        why: '„modele enemy powinny byc bardziej dopracowane i szczegolowe” / „bosses are too op now xd”',
        points: ['Bardziej szczegółowe modele wrogów', 'Bossowie po poprawkach biją słabiej'] },
    ],
  },
  {
    id: 'mechanics', name: 'Mechaniki',
    states: [
      { since: 'v01', title: 'Pętla runu', source: 'game.ts / cards.ts / meta.ts, 12:56–13:02',
        points: ['WASD + mysz, dash (Spacja/Shift), karty ulepszeń przy level-upie (24 karty)', 'Talenty meta między runami: Vitality, Might, Swiftness, Resilience, Scholar, Fortune'] },
      { since: 'v03', title: '15-minutowe poziomy i ekonomia', source: 'config.ts, 14:32–14:45',
        why: '„whole level - including bosses should take around 15 minutes”',
        points: ['Fale po 130 s, elity w trakcie fal', 'Klejnoty z wrogów otwierają skrzynie', 'Wspinaczka po ścianach + skok od ściany', 'Statystyki mają poziomy'] },
      { since: 'v04', title: 'Narzędzia i mobilność', source: 'gm.ts / radar.ts / totems.ts, 15:36–15:59',
        points: ['J: zamrożenie gry, K: menu Game Master (tylko dev)', 'Minimapa, totemy leczenia, większy zasięg zbierania XP', 'Skok wyłączony — front flip przy zeskoku z wysokiej krawędzi; Spacja = dash'] },
      { since: 'v05', title: 'Czary i strona showcase', source: 'spells.ts / showcase.ts, 16:01–16:38',
        points: ['Czary broni na prawym przycisku myszy, auto-bronie rzucają same', 'Osobna strona showcase do testowania efektów i broni'] },
      { since: 'v07', title: 'Balans, faza 1', source: 'game.ts / cards.ts, 10 gru 08:23–09:29',
        why: '„its easy to get almost everything maxed out with auras etc end at already 2nd stage”',
        points: ['Level-up podnosi lekko statystyki bazowe (atak, HP, regeneracja, pancerz)', 'Bazowy lifesteal 0,3%, płaski', 'Każde ulepszenie ma liczbę poziomów zależną od rzadkości; karta pokazuje „obecnie → następny”', 'Portal po bossie, skrzynie bez klejnotów wyszarzone i nieruchome'] },
      { since: 'v08', title: 'Łup i waluty', source: 'loot.ts / stash.ts, 10 gru 11:48–14:08',
        why: '„swap diamonts to open chests for Coints and Diamond as a global currency”',
        points: ['Rzadkości: common, magic, rare, legendary; legendarne mają moc (Emberheart, Frostbite, Volatile…)', 'Zwykły wróg: 1% legendary, 8% rare; elita 7% / 35%; boss 25% legendary', 'Monety (na run) otwierają skrzynie, diamenty (globalne) do ulepszeń', 'Plecak: wyrzuć albo rozbierz na metal i diamenty'] },
      { since: 'v09', title: '20 poziomów × 5 trudności', source: 'levels.ts / sets.ts, commity 29df4f7–1d8ae8d',
        why: '„1 run = 5 stages… each should have 5 difficulties to pick from, first the easy needs to be passed”',
        points: ['Easy, Normal, Hard, Brutal, Nightmare — po kolei; Easy otwiera następny poziom', 'Normal na poziomie 1 gra się jak Easy na poziomie 5', '10 setów po 6 części (para poziomów: hełm/pierś/rękawice, potem buty/amulet/pierścień); bonusy 2/4/6, moc legendarna na 6'] },
      { since: 'v10', title: 'Pomysły z roguelike’ów', source: 'momentum.ts / shrines.ts / setEffects.ts, 11 gru 21:13–21:25',
        why: '„Take the best ideas from most popular rogue likes and completely mix them”',
        points: ['Momentum (Megabonk): ruch = szybkość i obrażenia', 'Kapliczki ładowania: 4 s w kręgu → darmowa karta, ale każdy wróg +6% HP/dmg (jak Shrine of the Mountain z Risk of Rain)', 'Rezonans: 2+ części setu w jego biomie → +10% obrażeń i efekt 4-części już od 2'] },
      { since: 'v12', title: 'Drzewka broni, aury, odblokowania', source: 'talents.ts / challenges.ts / auras.ts / falcon.ts, commity 0f22211 + 1039770 (15 gru 09:38–11:12)',
        why: '„make a weapon talents tree  melee, ranged, spelss… pick 3 base weapons”',
        points: ['Talenty meta → 3 drzewka: Blade (miecz), Hunt (łuk), Arcana (Ember Staff); węzły ogólne i tylko dla broni z rodziny', 'Punkty z poziomów konta, każdy preset ma pełną pulę; w Hunt sokół, który leci po kule XP', '4 bronie odblokowuje węzeł drzewka, 4 wyzwania konta (np. 400 zabójstw bronią białą)', 'Zmaksowana karta daje aurę (Aegis: 3 tarcze po 1 trafieniu, Rune Well: XP z 2.5× dalej i +20%); każda wzięta karta ×0.85 szansy', 'Bronie dystansowe mają większy hitbox'] },
    ],
  },
  {
    id: 'ui', name: 'UI / HUD',
    states: [
      { since: 'v01', title: 'Pikselowy HUD', source: 'style.css, 13:02',
        points: ['Render w 1/3 rozdzielczości, panele w kolorze 0x15141a', 'Opisowe karty z tekstem'] },
      { since: 'v02', title: 'Czarne gradienty i świecące linie', source: 'style.css / hpbar.ts, 13:36–14:15',
        why: '„hud and menus should be just black gradients - maybe lines with some glow effect”',
        points: ['Paski HP nad graczem i wrogami (gracz: zielony → złagodzony), ikony statystyk', 'Nowy font (Rajdhani / Inter), ekran startowy mieszczący się na 14″', 'Mniej pikselizacji (PIXEL_SCALE 3 → 2)'] },
      { since: 'v04', title: 'Informacja w świecie gry', source: 'hpbar.ts / radar.ts, 14:56–15:39',
        points: ['HP z liczbą i % tylko nad graczem, wrogowie z liczbą HP na pasku', 'Dynamiczna minimapa z sylwetkami wrogów za ścianami'] },
      { since: 'v05', title: 'Animowany HUD', source: 'ui.ts / style.css, 16:29–16:34',
        points: ['Większy HUD, animacja level-upu: gradient, potem karty wjeżdżają od dołu', 'Radar jako zaokrąglony kwadrat (mniej militarny)', 'Liczby obrażeń: duże, drgające, migające, potem znikają'] },
      { since: 'v07', title: 'Karty i licznik w ruchu', source: 'ui.ts / style.css, 10 gru 08:33–09:35',
        why: '„rework the cards view - make the cards bigger… add bigger title for the pick section”',
        points: ['Większe karty, tło w kolorze rzadkości, tytuł „Level up” / „Chest”, większe kropki poziomów, zawsze widoczny reroll', 'Klejnoty i kule XP rosną, zatrzymują się, potem płyną z easingiem do licznika w prawym górnym rogu', 'Mniejsze kule XP z mocniejszą poświatą'] },
      { since: 'v09', title: 'Menu w sekcjach', source: 'ui.ts, 10 gru 14:43–16:58',
        why: '„make the levels a vertical list on left - details on right - difficulty should be a button that opes a modal”',
        points: ['Zakładki: Graj, Plecak (pogrupowany po typie, z ikonami), Talenty', 'Lista poziomów po lewej, szczegóły po prawej, trudność w modalu', 'Menu pauzy, większe karty przedmiotów, logo BBH Sans Bartle'] },
      { since: 'v10', title: 'Złoto, połysk i mobile', source: 'style.css / endTitle.ts / touch.ts, 11 gru 19:06–21:04',
        why: '„Take the blue from the buttons and hud in general. Make them also have the shine effect from victory/loss screens”',
        points: ['VICTORY (złoto) / DEFEAT (krwawy Nosifer): litery spadają po kolei, przez słowo przechodzi anime-błysk, po 1 s panel ze statystykami', 'Przyciski menu: żółte złoto po przekątnej, białe litery z czarnym konturem, font Unbounded', 'Dotyk: pływający lewy drążek, prawy drążek = kierunek ataku; obsługa pada; tylko poziomo', 'Skalowanie mobile: kamera, efekt zbierania, znaczniki przy krawędzi ekranu'] },
      { since: 'v11', title: 'HUD pod jedną ręką', source: 'ui.ts / hoverTip.ts / main.ts, commity fa9d320 + 4195cfe (12 gru 12:59–13:33)',
        why: '„when in game you hover over any parts… show a tooltip with name and for diamonds etc short explanation”',
        points: ['Waluty w jednym miejscu, przy monetach skrzynia z ✓/✗, dodany metal', 'Lista statystyk podzielona na grupy, toasty po przedmiocie, leczeniu i level-upie', 'Tooltipy po najechaniu na elementy HUD', 'Ekran ładowania do czasu fontów i pierwszej klatki, nazwa Trufix'] },
      { since: 'v12', title: 'Menu na cały ekran', source: 'ui.ts / foePortraits.ts / style.css, commity 3b7da43 + 141c7c6 (15 gru 11:03–12:55)',
        why: '„rebuild menu, make it use whole screen, menu options should be a list of buttons, more visible”',
        points: ['Logo → lista przycisków → konto; większe marginesy i tekst', 'Graj: bohater z konturem, nazwa i kierunek drzewka, wybrana broń; trudność jako suwak zamiast modala', 'Portrety wrogów z dużym % tłumu na kartach, bossowie niżej: kropki etapów i pigułki z nazwą (boss ciemnoczerwony, mini-boss pomarańczowy)', 'Karty przedmiotów: podgląd statystyk, ikona stylu (melee / dystans), ostrzeżenie o niedopasowanej broni'] },
    ],
  },
  {
    id: 'items', name: 'Przedmioty i sety',
    states: [
      { since: 'v08', title: 'Łup w stylu Diablo', source: 'loot.ts / stash.ts, 10 gru 11:48–14:08',
        why: '„ITS SOOOO EASY to get new items, too easy to high drop rate. also they should have icons to them and rarity written”',
        points: ['7 slotów: broń, hełm, pierś, rękawice, buty, amulet, pierścień', 'Poziom przedmiotu = głębokość + 1, afiksy skalują się z nim; nazwy bazowe rosną co 8 poziomów', 'Legendarne dostają moc (dawne karty przedmiotów: Ember, Storm Coil, Phoenix…)', 'Ikony i nazwa rzadkości na karcie; obniżone szanse na drop', 'Plecak i ekwipunek przed runem, z modelem bohatera i wyborem broni'] },
      { since: 'v09', title: '10 setów × 6 części', source: 'sets.ts, commity 29df4f7 + 1d8ae8d',
        points: ['Quarryman’s Iron, Frostbound Watch, Cinder Rite, Mossguard, Hollow Hunt, Warlord’s Plate, Stormweaver, Ravenshot, Bloodsworn, Abyssal Crown', 'Afinity: melee / ranged / nova / any — stałe statystyki, wartości losowane wg poziomu', '2 części: +12% obrażeń stylu · 4: krytyki/szybkość · 6: +20% i moc legendarna'] },
      { since: 'v10', title: 'Sety należą do biomów', source: 'setEffects.ts, 11 gru 19:14–20:10',
        points: ['Efekt 4-części per set: np. Frostbound — trzecie schłodzenie w 2 s zamraża, Bloodsworn — poniżej 40% HP podwójny lifesteal', 'Rezonans w biomie setu: +10% obrażeń i efekt 4-części od 2 części', 'Ikona biomu przy secie; na mieszanym poziomie rezonans włącza się przy przejściu między regionami'] },
    ],
  },
  {
    id: 'controls', name: 'Sterowanie i platformy',
    states: [
      { since: 'v01', title: 'Klawiatura i mysz', source: 'input.ts, 12:56',
        points: ['WASD + celowanie myszą, dash Spacja/Shift', 'Tylko desktop'] },
      { since: 'v04', title: 'Skróty deweloperskie', source: 'gm.ts, 15:36',
        points: ['J: zamrożenie gry, K: menu Game Master', 'Spacja wraca do dasha, skok zastąpiony flipem'] },
      { since: 'v10', title: 'Pad i dotyk', source: 'touch.ts / input.ts, 11 gru 19:06–20:35',
        why: '„add controller and mobile horizontal support (no attack button 2nd analog then giving direction is a attack)”',
        points: ['Pad: lewa gałka ruch, prawa = kierunek i atak jednocześnie', 'Dotyk: drążek pojawia się tam, gdzie wyląduje kciuk', 'Wymuszona orientacja pozioma (ekran „obróć telefon”)', 'Wersja na Cloudflare Tunnel do testów na telefonie'] },
    ],
  },
];

/** The newest state of an aspect at version v (or undefined if it didn't exist yet). */
export function stateAt(a: Aspect, v: VersionId): AspectState | undefined {
  let s: AspectState | undefined;
  for (const st of a.states) if (vIndex(st.since) <= vIndex(v)) s = st;
  return s;
}

/** 3D views: which frozen module stands for which era. */
export const HERO_ERAS: { key: string; since: VersionId; title: string; stats: string }[] = [
  { key: 'v01', since: 'v01', title: 'v0.1 · pudełka', stats: 'noga 0.32 · sinus ±0.35 · 12 rad/s' },
  { key: 'v03', since: 'v03', title: 'v0.3 · rig z kapsuł', stats: 'udo 0.17 · goleń 0.20 · biodra 0.42' },
  { key: 'v04', since: 'v04', title: 'v0.4 · sprint z póz', stats: 'udo 0.22 · goleń 0.23 · biodra 0.50' },
  { key: 'current', since: 'v05', title: 'v0.5+ · obecny', stats: 'udo 0.33 · goleń 0.33 · biodra 0.70' },
];

export const WEAPON_ERAS: { key: 'box6' | 'box15' | 'tex' | 'current'; since: VersionId; title: string; ids: string[] }[] = [
  { key: 'box6', since: 'v01', title: 'v0.1 · pudełka', ids: ['pistols', 'sword', 'pole', 'knives', 'bow', 'laser'] },
  { key: 'box15', since: 'v03', title: 'v0.3 · 15 broni', ids: ['pistols', 'sword', 'pole', 'knives', 'bow', 'laser', 'shotgun', 'axe', 'hammer', 'rapier', 'crossbow', 'shuriken', 'rocket', 'tesla', 'railgun'] },
  { key: 'tex', since: 'v05', title: 'v0.5 · tekstury', ids: ['pistols', 'sword', 'pole', 'knives', 'bow', 'laser', 'shotgun', 'axe', 'hammer', 'rapier', 'crossbow', 'shuriken', 'rocket', 'tesla', 'railgun'] },
  { key: 'current', since: 'v06', title: 'v0.6 · detal', ids: ['pistols', 'sword', 'pole', 'knives', 'bow', 'shotgun', 'axe', 'hammer', 'crossbow', 'tesla', 'fireball'] },
];

export const WEAPON_INFO: Record<string, { name: string; color: number }> = {
  pistols: { name: 'Twin Pistols', color: 0xffd166 }, sword: { name: 'Greatsword', color: 0xdfe7ff },
  pole: { name: 'War Pole', color: 0xd9a35f }, knives: { name: 'Twin Knives', color: 0xb0f0ff },
  bow: { name: 'Longbow', color: 0x9be564 }, laser: { name: 'Laser Gun', color: 0xff4fd8 },
  shotgun: { name: 'Scattergun', color: 0xff9f43 }, axe: { name: 'Whirl Axe', color: 0xff6b6b },
  hammer: { name: 'Thunder Maul', color: 0xffe066 }, rapier: { name: 'Rapier', color: 0xe9e4da },
  crossbow: { name: 'Repeater', color: 0xc9a46b }, shuriken: { name: 'Shuriken', color: 0xb0b8c8 },
  rocket: { name: 'Rocket Launcher', color: 0xff5a3c }, tesla: { name: 'Tesla Coil', color: 0x7fe9ff },
  railgun: { name: 'Railgun', color: 0x5cff8a }, fireball: { name: 'Ember Staff', color: 0xff7a2f },
};

export const MAP_ERAS: { key: 'v01' | 'v04' | 'current'; since: VersionId; title: string; stats: string }[] = [
  { key: 'v01', since: 'v01', title: 'v0.1 · arena', stats: '44×44 · ściany brzegowe · piętro 0.6' },
  { key: 'v04', since: 'v03', title: 'v0.3 · latająca wyspa', stats: '72×72 · bez krawędzi · wspinaczka' },
  { key: 'current', since: 'v06', title: 'v0.6+ · obecna', stats: '72×72 · piętro 0.85 · ściana 2.6 · biomy od v1.0' },
];

// ─── Enemies ───────────────────────────────────────────────────
export const ENEMY_KINDS = ['grunt', 'spitter', 'bloater', 'warden', 'colossus'] as const;
export type EnemyKindId = (typeof ENEMY_KINDS)[number];

/** Base stats per era (config.ts ENEMIES). Elites multiply hp/dmg. */
export const ENEMY_STATS: { since: VersionId; label: string; rows: Record<EnemyKindId, { name: string; hp: number; dmg: number; speed: number; color: number }>; elite?: string }[] = [
  {
    since: 'v01', label: 'v0.1',
    rows: {
      grunt: { name: 'Grunt', hp: 32, dmg: 10, speed: 3.1, color: 0xa0522d },
      spitter: { name: 'Spitter', hp: 22, dmg: 8, speed: 2.6, color: 0x6abe30 },
      bloater: { name: 'Bloater', hp: 16, dmg: 28, speed: 4.4, color: 0xff8c1a },
      warden: { name: 'Stone Warden', hp: 420, dmg: 20, speed: 2.6, color: 0x8e44ad },
      colossus: { name: 'The Colossus', hp: 1600, dmg: 26, speed: 2.2, color: 0x3a3742 },
    },
  },
  {
    since: 'v06', label: 'v0.6', elite: 'Elita: 16× HP, 1.85× dmg, 1.45× rozmiar, złota korona',
    rows: {
      grunt: { name: 'Grunt', hp: 32, dmg: 10, speed: 3.1, color: 0xa0522d },
      spitter: { name: 'Spitter', hp: 22, dmg: 6, speed: 2.6, color: 0x6abe30 },
      bloater: { name: 'Bloater', hp: 16, dmg: 28, speed: 4.4, color: 0xff8c1a },
      warden: { name: 'Stone Warden', hp: 950, dmg: 28, speed: 2.8, color: 0x8e44ad },
      colossus: { name: 'The Colossus', hp: 2800, dmg: 38, speed: 2.4, color: 0x3a3742 },
    },
  },
  {
    since: 'v08', label: 'v0.8+', elite: 'Elita: 16× HP, 1.85× dmg, 1.45× rozmiar, złota korona, zawsze 6 monet + diament. Od v0.9 bazę mnoży głębokość poziomu, od v1.0 kapliczki (+6% za każdą)',
    rows: {
      grunt: { name: 'Grunt', hp: 32, dmg: 15, speed: 3.1, color: 0xa0522d },
      spitter: { name: 'Spitter', hp: 22, dmg: 11, speed: 2.6, color: 0x6abe30 },
      bloater: { name: 'Bloater', hp: 16, dmg: 36, speed: 4.4, color: 0xff8c1a },
      warden: { name: 'Stone Warden', hp: 950, dmg: 28, speed: 2.8, color: 0x8e44ad },
      colossus: { name: 'The Colossus', hp: 2800, dmg: 38, speed: 2.4, color: 0x3a3742 },
    },
  },
];

export const ENEMY_ERAS: { key: 'v01' | 'current'; since: VersionId; title: string; stats: string }[] = [
  { key: 'v01', since: 'v01', title: 'v0.1 · sztywne klocki', stats: 'cały model podskakuje, nic się nie zgina' },
  { key: 'current', since: 'v03', title: 'v0.3+ · giętkie klocki', stats: 'stawy, chód zombie/golema, przechył, kiwanie' },
];

// ─── Colours ───────────────────────────────────────────────────
export interface Swatch { name: string; hex: string; note?: string }

export const UI_TOKENS: { since: VersionId; title: string; font: string; swatches: Swatch[] }[] = [
  {
    since: 'v01', title: 'v0.1 · ciepły szary + monospace', font: 'ui-monospace (SF Mono / Menlo)',
    swatches: [
      { name: '--ink', hex: '#e9e4da' }, { name: '--dim', hex: '#8d877d' }, { name: '--panel', hex: '#15141a' },
      { name: '--edge', hex: '#2e2c36' }, { name: '--gold', hex: '#ffd23f' }, { name: '--weapon', hex: '#ff9f43' },
      { name: '--character', hex: '#4cd17a' }, { name: '--item', hex: '#7aa2ff' },
    ],
  },
  {
    since: 'v02', title: 'v0.2+ · czarny kamień i świecące szwy', font: 'Rajdhani (nagłówki) + Inter, logo Russo One',
    swatches: [
      { name: '--void', hex: '#000000' }, { name: '--seam', hex: '#a8ecff', note: 'świecące linie' }, { name: '--ember', hex: '#ff5a4a' },
      { name: '--gold', hex: '#ffcf5a' }, { name: '--violet', hex: '#c56bff' }, { name: '--ink', hex: '#e6ecef' }, { name: '--dim', hex: '#6f7680' },
    ],
  },
  {
    since: 'v10', title: 'v1.0 · złoto zamiast błękitu w menu', font: 'Unbounded (tytuły i przyciski), BBH Sans Bartle (logo, HUD), Nosifer (DEFEAT)',
    swatches: [
      { name: '--seam', hex: '#ffcf5a', note: 'menu: złoty szew' }, { name: '--gold-hi', hex: '#fff6d0' }, { name: '--gold-lo', hex: '#a8661a' },
      { name: 'defeat c1', hex: '#ff6a55' }, { name: 'defeat c2', hex: '#d4120a' }, { name: 'defeat c3', hex: '#4a0000' },
      { name: 'HUD seam', hex: '#a8ecff', note: 'w grze bez zmian' }, { name: 'momentum', hex: '#7fe9ff' }, { name: 'kapliczka', hex: '#c792ff' },
    ],
  },
];

/** HP bar colours: the clearest colour iteration in the logs. [top, bottom] for gradients. `ticks` = the tick-line rule. */
export const HP_BARS: { since: VersionId; title: string; player: string[]; enemy: string[]; ticks?: string; why?: string; source: string }[] = [
  { since: 'v01', title: 'Pasek w HUD (DOM)', player: ['#ff5d5d', '#c82a3a'], enemy: [], source: 'style.css, 13:02',
    why: 'HP gracza tylko w rogu ekranu, wrogowie bez pasków' },
  { since: 'v02', title: 'Paski nad głowami', player: ['#5cff8a'], enemy: ['#ff4d4d'], source: 'hpbar.ts, 13:37–13:48',
    why: '„display hp above enemies and player” · „players hp - green, enemy - red”' },
  { since: 'v04', title: 'Stonowane gradienty + elity', player: ['#a6f07a', '#2f8f2a'], enemy: ['#b85a14', '#8f1a1a'], source: 'hpbar.ts / enemies.ts, 15:03–15:41',
    why: '„green for player is not good UX (is too bright)” → najpierw płaska #3f9f5c, w tej samej sesji gradient. Elity: złoto-pomarańczowy pasek z czaszką' },
  { since: 'v07', title: 'Podziałka 10 / 100', player: ['#a6f07a', '#2f8f2a'], enemy: ['#b85a14', '#8f1a1a'], source: 'hpbar.ts, 10 gru 08:11–08:38',
    ticks: 'poniżej 150 HP linie co 10, powyżej tylko co 100', why: '„brakuje pkt hp na barze enemy” · „the lines for 10 and 100 hp on hp bar should be either”' },
  { since: 'v09', title: 'Krótkie linie co 10', player: ['#a6f07a', '#2f8f2a'], enemy: ['#b85a14', '#8f1a1a'], source: 'hpbar.ts, commit 1d8ae8d (10 gru 16:50)',
    ticks: 'linie co 10 HP w połowie wysokości (od góry), powyżej 1000 HP linie co 1000', why: '„the lines on hp bar should be just half height (touching top) for 10hps”' },
  { since: 'v10', title: 'Skala wg pikseli', player: ['#a6f07a', '#2f8f2a'], enemy: ['#b85a14', '#8f1a1a'], source: 'hpTicks.ts, 11 gru 19:11–19:36',
    ticks: 'para potęg 10 (10/100, 100/1000…) wybierana tak, by krótkie linie dzieliło ≥ 8 px na HUD (≥ 3 px nad głowami); dotyczy też gracza', why: '„there are always longer lines for 100 or 1000 but when 100 then we display those shorter ones for 10”' },
];

export const MAP_PALETTES: { name: string; floor: string; top: string; wall: string; bg: string; accent: string }[] = [
  { name: 'Grey Quarry', floor: '#6e6c70', top: '#a9a7ab', wall: '#403d45', bg: '#0e0d12', accent: '#6fe3ff' },
  { name: 'Frost Vault', floor: '#5f6f80', top: '#a3b8cd', wall: '#2f3a48', bg: '#0a0f16', accent: '#aef6ff' },
  { name: 'Ember Depths', floor: '#6e5650', top: '#ab887a', wall: '#3d2a27', bg: '#140a08', accent: '#ff7a2f' },
  { name: 'Moss Halls', floor: '#5c6a55', top: '#97a988', wall: '#2f3a2b', bg: '#0a110a', accent: '#b6ff5c' },
];

/** v1.0 biomes (biomes.ts): a palette, a 16×16 procedural texture, an optional glow layer, props and an icon. */
export const BIOME_PALETTES: { name: string; icon: string; tint: string; floor: string; top: string; wall: string; bg: string; accent: string }[] = [
  { name: 'Quarry', icon: 'mountain', tint: '#b9b6bd', floor: '#6e6c70', top: '#a9a7ab', wall: '#403d45', bg: '#0e0d12', accent: '#6fe3ff' },
  { name: 'Meadow', icon: 'sprout', tint: '#8fd65a', floor: '#4f7a3a', top: '#9cc46a', wall: '#5a4532', bg: '#0b140c', accent: '#ffe066' },
  { name: 'Frost', icon: 'snowflake', tint: '#bfeaff', floor: '#8fa6bd', top: '#e3eef8', wall: '#3c5066', bg: '#0a111a', accent: '#aef6ff' },
  { name: 'Volcanic', icon: 'flame', tint: '#ff7a2f', floor: '#4a3530', top: '#7a5544', wall: '#241717', bg: '#170806', accent: '#ff6a1f' },
  { name: 'Elven Wilds', icon: 'leaf', tint: '#7affd2', floor: '#3f6a5c', top: '#8fc2a6', wall: '#2a3d3a', bg: '#071210', accent: '#8affd8' },
  { name: 'Old City', icon: 'tower', tint: '#e0b77a', floor: '#7a7066', top: '#b8ab98', wall: '#4a3e36', bg: '#100d0b', accent: '#ffb84a' },
  { name: 'Neon Sprawl', icon: 'chip', tint: '#ff4df2', floor: '#3a4150', top: '#66728e', wall: '#161a22', bg: '#05060c', accent: '#ff3df2' },
  { name: 'Abyss', icon: 'eye', tint: '#b878ff', floor: '#3a3045', top: '#66547e', wall: '#140f1a', bg: '#040208', accent: '#b15cff' },
];

// ─── Mechanics: numbers per era ────────────────────────────────
export const MECHANICS_TABLE: { label: string; values: Partial<Record<VersionId, string>> }[] = [
  { label: 'Struktura runu', values: { v01: '5 etapów/mapa, krótkie fale', v02: '~300 wrogów/etap, limit naraz', v03: '~15 min/mapa, fale po 130 s', v07: 'portal po bossie i reszcie wrogów', v09: 'run = 1 poziom × 5 etapów, 20 poziomów' } },
  { label: 'Trudność', values: { v01: 'rośnie z etapem', v04: 'siła wrogów rośnie w trakcie runu', v09: 'Easy → Nightmare, po kolei; +4 głębokości na stopień', v10: '+6% HP/dmg wrogów za każdą kapliczkę' } },
  { label: 'Rozmiar mapy', values: { v01: '44×44, ściany brzegowe', v03: '72×72, latająca wyspa', v07: 'mniejsze różnice pięter' } },
  { label: 'Wygląd mapy', values: { v01: '4 palety (Quarry, Frost, Ember, Moss)', v10: '8 biomów + mieszanki, tekstury, rekwizyty, zagrożenia' } },
  { label: 'Wysokość piętra / ściany', values: { v01: '0.6 / 2.0', v06: '0.85 / 2.6' } },
  { label: 'Pionowy ruch', values: { v01: 'wejście o 1 piętro, spadek dowolny', v03: 'wspinaczka po każdej ścianie + skok od ściany', v04: 'brak skoku, front flip z wysokiej krawędzi, płynne wejście we wspinaczkę', v05: 'wspinaczka w stylu Assassin’s Creed, strzałka „wspinaj się”', v10: 'wrogowie też się wspinają (wolniej)' } },
  { label: 'Dash', values: { v01: 'Spacja / Shift', v03: 'Shift (Spacja = skok)', v04: 'znowu Spacja', v10: '+0.2 momentum' } },
  { label: 'Momentum', values: { v10: '0→1 w 3 s ruchu: +30% prędkości, +20% dmg' } },
  { label: 'Poziomy postaci', values: { v01: 'karty statystyk przy level-upie', v03: 'auto-bronie na lv 5 i 10', v05: 'animacja level-upu, karty od dołu', v07: 'level-up lekko podnosi statystyki bazowe', v08: 'auto-bronie usunięte', v12: 'więcej poziomów kart, mniejsze skoki; każda wzięta karta ×0.85 szansy' } },
  { label: 'Poziomy broni', values: { v03: '1–5', v05: '1–6 + czary', v06: 'lv 3: 1 z 3 aktywnych, lv 6: 1 z 3 pasywnych' } },
  { label: 'Balans broni', values: { v07: 'pierwsza runda balansu', v08: 'krótszy zasięg broni', v12: 'Repeater: 13 dmg / 0,32 s → 19 dmg / 0,55 s (−15% DPS), Bolt Storm ×0,7' } },
  { label: 'Ekonomia', values: { v01: 'XP + konto XP na talenty', v03: 'klejnoty (9% szans), elity → skrzynie', v04: 'większy zasięg XP, totemy leczenia', v06: 'skrzynie co 25 s, maks. 4', v07: 'skrzynia bez klejnotów wyszarzona', v08: 'monety (run) + diamenty (globalne), rozbieranie', v09: 'tokeny z pierwszych przejść → tiery broni', v11: 'waluty w jednym miejscu + metal', v12: 'punkty talentów z poziomów konta, presety drzewek' } },
  { label: 'Przedmioty', values: { v08: '7 slotów, 4 rzadkości, afiksy, moce legendarne', v09: '10 setów × 6 części, bonusy 2/4/6', v10: 'efekty 4-części + rezonans w biomie' } },
  { label: 'Lifesteal', values: { v07: 'bazowy 0,3%, płaski', v08: 'leczenie maks. 4% max HP/s, dzielone przez skalę głębokości' } },
  { label: 'Aury', values: { v12: '5 aur za zmaksowane karty (m.in. Aegis, Rune Well)' } },
  { label: 'Odblokowanie broni', values: { v12: '3 startowe; 4 z drzewek, 4 z wyzwań konta' } },
  { label: 'Kapliczki', values: { v10: '4 s w kręgu 2.2 m → darmowa karta, 1 na etap od 20 s' } },
  { label: 'Platformy', values: { v01: 'desktop: klawiatura + mysz', v10: '+ pad, + dotyk w poziomie' } },
  { label: 'Elity', values: { v03: 'co 45 s, 9× HP', v06: 'co 28 s, 16× HP' } },
  { label: 'Narzędzia dev', values: { v04: 'J zamrożenie, K Game Master', v05: 'strona showcase', v07: 'strona historii wersji', v10: 'strony /hpticks i /endtitles', v11: 'ekran ładowania' } },
];

// ─── Featured screenshots (public/history/shots, local time) ───
export interface Featured { file: string; since: VersionId; caption: string }
export const FEATURED: Record<'enemies' | 'hud' | 'colors' | 'mechanics', Featured[]> = {
  enemies: [
    { file: '09_130337_50a9bb81.jpg', since: 'v01', caption: 'v0.1 · pikselowe Grunty i Spitter, liczby obrażeń' },
    { file: '09_135549_18b07587.jpg', since: 'v02', caption: 'v0.2 · horda z czerwonymi paskami HP' },
    { file: '09_143628_b43c09a7.jpg', since: 'v03', caption: 'v0.3 · Colossus z bliska, render bez pikselizacji' },
    { file: '09_163122_e29f1791.jpg', since: 'v05', caption: 'v0.5 · elita z telegrafem szarży i AOE' },
  ],
  hud: [
    { file: '09_130311_50a9bb81.jpg', since: 'v01', caption: 'v0.1 · pikselowy HUD, czerwony pasek HP w rogu' },
    { file: '09_135158_50a9bb81.jpg', since: 'v02', caption: 'v0.2 · karty level-upu z ikonami zamiast tekstu' },
    { file: '09_154255_acadcbcf.jpg', since: 'v04', caption: 'v0.4 · okrągła minimapa, panel statystyk, baner etapu' },
    { file: '10_081154_60a2eb78.jpg', since: 'v06', caption: 'v0.6 · radar jako zaokrąglony kwadrat, duży pasek HP' },
  ],
  colors: [
    { file: '09_130311_50a9bb81.jpg', since: 'v01', caption: 'v0.1 · czerwony pasek HP gracza w HUD' },
    { file: '09_143712_b43c09a7.jpg', since: 'v02', caption: 'v0.2–0.3 · neonowa zieleń #5cff8a nad graczem' },
    { file: '09_150248_bca0cff2.jpg', since: 'v04', caption: 'v0.4 · stonowany gradient po uwadze o UX' },
    { file: '10_081217_60a2eb78.jpg', since: 'v06', caption: 'v0.6 · gradienty: gracz zielony, wrogowie rdzawi' },
  ],
  mechanics: [
    { file: '09_143704_325ddbd2.jpg', since: 'v03', caption: 'v0.3 · klejnoty, skrzynia elity, aura nietoperzy' },
    { file: '09_144601_1aa09103.jpg', since: 'v03', caption: 'v0.3 · wspinaczka na wysokie ściany latającej wyspy' },
    { file: '09_155320_886773aa.jpg', since: 'v04', caption: 'v0.4 · menu Game Master (K) do testów' },
    { file: '09_154246_acadcbcf.jpg', since: 'v04', caption: 'v0.4 · ekran „You fell” po śmierci' },
  ],
};
