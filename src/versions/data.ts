/**
 * Design history of the game (times are local, UTC+1), reconstructed from the Claude Code session logs of 2026-12-09
 * (the repo has no commits). Every state below cites the log time it comes from; prompts are
 * the designer's own words from those sessions.
 */

export type VersionId = 'v01' | 'v02' | 'v03' | 'v04' | 'v05' | 'v06';

export interface Version {
  id: VersionId;
  label: string;
  name: string;
  /** Wall-clock span of the sessions that make up this version (2026-12-09). */
  time: string;
  summary: string;
  /** Designer prompts that drove the version (verbatim, trimmed). */
  prompts: string[];
}

export const VERSIONS: Version[] = [
  {
    id: 'v01', label: 'v0.1', name: 'Prototyp', time: '12:55–13:05',
    summary: 'Pierwszy grywalny szkielet: pikselowana arena 3D, pudełkowy bohater, 6 broni, 5 typów wrogów, karty ulepszeń i talenty meta.',
    prompts: [],
  },
  {
    id: 'v02', label: 'v0.2', name: 'Czytelność i horda', time: '13:29–14:15',
    summary: 'HUD z czarnych gradientów i świecących linii, paski HP nad głowami, ikony zamiast tekstu, nowy font i ekran startowy. Dużo więcej wrogów.',
    prompts: ['display hp above enemies and player', 'less text - more images', 'there should be WAY WAY more enemies', 'maybe 300/stage but limit them to be spawned at once'],
  },
  {
    id: 'v03', label: 'v0.3', name: 'Arsenał i bohater', time: '14:16–14:56',
    summary: '15 broni i auto-bronie, nowy bohater ze średniowiecznie-nowoczesną koroną, „juice” trafień, mapa 72×72 bez krawędzi ze wspinaczką, 15-minutowe poziomy, elity, klejnoty i skrzynie.',
    prompts: ['add total of 15 weapons to the game', 'make the player more animated, so that it leans when attacks', 'add its a crown which is medieval with parts that are modern', 'any height walls can be climbed', 'add zombie walking alike animations to mobs'],
  },
  {
    id: 'v04', label: 'v0.4', name: 'Ruch i ciężar', time: '15:00–16:00',
    summary: 'Pierwszy prawdziwy sprint z pozami kluczowymi, nogi idą w stronę ruchu a tors w stronę ataku, miecz ciągnięty jak u ciężkiego wojownika, minimapa, totemy, wrogowie-„creepery”, front flip zamiast skoku.',
    prompts: ['legs move the same direction the players attack in', 'legs should be longer', 'the hand that drags the sword should be really more straight', 'disable jump - make the player jump of higher edges with a front flip'],
  },
  {
    id: 'v05', label: 'v0.5', name: 'Polish i czary', time: '16:01–16:55',
    summary: 'Czary per broń, nowe zamachy dla każdej broni białej, oteksturowane modele broni, połączone kończyny bohatera, ataki obszarowe bossów, większy HUD i animacje level-upu.',
    prompts: ['Prepare original spell for each', 'rework swinging animations for each white weapon', 'rework all weapons models, make them more textured', 'make the player model with connected elements', 'make the running animation slower, so it feels more heavy'],
  },
  {
    id: 'v06', label: 'v0.6', name: 'Redukcja i detal', time: '21:18–22:05 (obecna)',
    summary: 'Arsenał przycięty z 15 do 11 broni (bez laserów), 3 aktywne + 3 pasywne czary na broń, bardziej szczegółowe modele broni, naturalniejsze animacje, wyższe poziomy mapy.',
    prompts: ['I feel like there are too many weapons... definitely get rid of laser weapons', 'Make the weapons models more detailed', 'Make the player animations more natural'],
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
  /** At most 4 states, oldest first. */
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
  { key: 'current', since: 'v05', title: 'v0.5–0.6 · obecny', stats: 'udo 0.33 · goleń 0.33 · biodra 0.70' },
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
  { key: 'current', since: 'v06', title: 'v0.6 · obecna', stats: '72×72 · piętro 0.85 · ściana 2.6' },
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
    since: 'v06', label: 'obecnie', elite: 'Elita: 16× HP, 1.85× dmg, 1.45× rozmiar, złota korona',
    rows: {
      grunt: { name: 'Grunt', hp: 32, dmg: 10, speed: 3.1, color: 0xa0522d },
      spitter: { name: 'Spitter', hp: 22, dmg: 6, speed: 2.6, color: 0x6abe30 },
      bloater: { name: 'Bloater', hp: 16, dmg: 28, speed: 4.4, color: 0xff8c1a },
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
];

/** HP bar colours: the clearest colour iteration in the logs. [top, bottom] for gradients. */
export const HP_BARS: { since: VersionId; title: string; player: string[]; enemy: string[]; why?: string; source: string }[] = [
  { since: 'v01', title: 'Pasek w HUD (DOM)', player: ['#ff5d5d', '#c82a3a'], enemy: [], source: 'style.css, 13:02',
    why: 'HP gracza tylko w rogu ekranu, wrogowie bez pasków' },
  { since: 'v02', title: 'Paski nad głowami', player: ['#5cff8a'], enemy: ['#ff4d4d'], source: 'hpbar.ts, 13:37–13:48',
    why: '„display hp above enemies and player” · „players hp - green, enemy - red”' },
  { since: 'v04', title: 'Stonowane gradienty + elity', player: ['#a6f07a', '#2f8f2a'], enemy: ['#b85a14', '#8f1a1a'], source: 'hpbar.ts / enemies.ts, 15:03–15:41',
    why: '„green for player is not good UX (is too bright)” → najpierw płaska #3f9f5c, w tej samej sesji gradient. Elity: złoto-pomarańczowy pasek z czaszką' },
];

export const MAP_PALETTES: { name: string; floor: string; top: string; wall: string; bg: string; accent: string }[] = [
  { name: 'Grey Quarry', floor: '#6e6c70', top: '#a9a7ab', wall: '#403d45', bg: '#0e0d12', accent: '#6fe3ff' },
  { name: 'Frost Vault', floor: '#5f6f80', top: '#a3b8cd', wall: '#2f3a48', bg: '#0a0f16', accent: '#aef6ff' },
  { name: 'Ember Depths', floor: '#6e5650', top: '#ab887a', wall: '#3d2a27', bg: '#140a08', accent: '#ff7a2f' },
  { name: 'Moss Halls', floor: '#5c6a55', top: '#97a988', wall: '#2f3a2b', bg: '#0a110a', accent: '#b6ff5c' },
];

// ─── Mechanics: numbers per era ────────────────────────────────
export const MECHANICS_TABLE: { label: string; values: Partial<Record<VersionId, string>> }[] = [
  { label: 'Struktura runu', values: { v01: '5 etapów/mapa, krótkie fale', v02: '~300 wrogów/etap, limit naraz', v03: '~15 min/mapa, fale po 130 s' } },
  { label: 'Rozmiar mapy', values: { v01: '44×44, ściany brzegowe', v03: '72×72, latająca wyspa' } },
  { label: 'Wysokość piętra / ściany', values: { v01: '0.6 / 2.0', v06: '0.85 / 2.6' } },
  { label: 'Pionowy ruch', values: { v01: 'wejście o 1 piętro, spadek dowolny', v03: 'wspinaczka po każdej ścianie + skok od ściany', v04: 'brak skoku, front flip z wysokiej krawędzi, płynne wejście we wspinaczkę', v05: 'wspinaczka w stylu Assassin’s Creed, strzałka „wspinaj się”' } },
  { label: 'Dash', values: { v01: 'Spacja / Shift', v03: 'Shift (Spacja = skok)', v04: 'znowu Spacja' } },
  { label: 'Poziomy postaci', values: { v01: 'karty statystyk przy level-upie', v03: 'auto-bronie na lv 5 i 10', v05: 'animacja level-upu, karty od dołu' } },
  { label: 'Poziomy broni', values: { v03: '1–5', v05: '1–6 + czary', v06: 'lv 3: 1 z 3 aktywnych, lv 6: 1 z 3 pasywnych' } },
  { label: 'Ekonomia', values: { v01: 'XP + konto XP na talenty', v03: 'klejnoty (9% szans), elity → skrzynie', v04: 'większy zasięg XP, totemy leczenia', v06: 'skrzynie co 25 s, maks. 4' } },
  { label: 'Elity', values: { v03: 'co 45 s, 9× HP', v06: 'co 28 s, 16× HP' } },
  { label: 'Narzędzia dev', values: { v04: 'J zamrożenie, K Game Master', v05: 'strona showcase' } },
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
    { file: '10_081154_60a2eb78.jpg', since: 'v06', caption: 'obecnie · radar jako zaokrąglony kwadrat, duży pasek HP' },
  ],
  colors: [
    { file: '09_130311_50a9bb81.jpg', since: 'v01', caption: 'v0.1 · czerwony pasek HP gracza w HUD' },
    { file: '09_143712_b43c09a7.jpg', since: 'v02', caption: 'v0.2–0.3 · neonowa zieleń #5cff8a nad graczem' },
    { file: '09_150248_bca0cff2.jpg', since: 'v04', caption: 'v0.4 · stonowany gradient po uwadze o UX' },
    { file: '10_081217_60a2eb78.jpg', since: 'v06', caption: 'obecnie · gradienty: gracz zielony, wrogowie rdzawi' },
  ],
  mechanics: [
    { file: '09_143704_325ddbd2.jpg', since: 'v03', caption: 'v0.3 · klejnoty, skrzynia elity, aura nietoperzy' },
    { file: '09_144601_1aa09103.jpg', since: 'v03', caption: 'v0.3 · wspinaczka na wysokie ściany latającej wyspy' },
    { file: '09_155320_886773aa.jpg', since: 'v04', caption: 'v0.4 · menu Game Master (K) do testów' },
    { file: '09_154246_acadcbcf.jpg', since: 'v04', caption: 'v0.4 · ekran „You fell” po śmierci' },
  ],
};
