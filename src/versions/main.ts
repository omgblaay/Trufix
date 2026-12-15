import '@fontsource/inter/400.css';
import '@fontsource/rajdhani/600.css';
import '@fontsource/rajdhani/700.css';
import '@fontsource/bbh-sans-bartle/400.css';
import './versions.css';
import * as THREE from 'three';
import {
  VERSIONS, ASPECTS, HERO_ERAS, WEAPON_ERAS, WEAPON_INFO, MAP_ERAS, ENEMY_ERAS, ENEMY_KINDS, ENEMY_STATS, UI_TOKENS, HP_BARS,
  MAP_PALETTES, BIOME_PALETTES, MECHANICS_TABLE, FEATURED, ORDER, stateAt, vIndex, type VersionId, type Featured,
} from './data';
import { enemyV01, enemyCurrent, type EnemyView } from './enemies3d';
import SHOTS from './shots.json';
import { HERO_BUILDERS, type HeroView } from './rigs';
import { buildBoxWeapon } from './legacy/box_v01';
import { buildWeaponModel as buildTexWeapon } from './legacy/weaponModels_v05';
import { buildWeaponModel } from '../weaponModels';
import { World as WorldV01 } from './legacy/world_v01';
import { World as WorldV04 } from './legacy/world_v04';
import { World } from '../world';
import { PALETTES, type WeaponId } from '../config';

/**
 * Version history page (/versions.html): pick a version, see what every aspect of the game
 * looked like then, and compare the frozen hero, weapon and map modules of each era in 3D.
 */

const app = document.getElementById('app')!;
const canvas = document.getElementById('views') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.setScissorTest(true);

const state = {
  v: (new URLSearchParams(location.search).get('v') as VersionId) || ORDER[ORDER.length - 1],
  moving: true,
  speed: 1,
  cam: 'three' as 'side' | 'three' | 'front',
  weapon: 'sword',
  enemy: 'grunt',
  elite: false,
  /** Gallery: show every version's shots, or only the selected one's. */
  galleryAll: false,
  /** TL;DR: one compact card per update instead of the full per-version breakdown. */
  tldr: new URLSearchParams(location.search).has('tldr'),
};
if (vIndex(state.v) < 0) state.v = ORDER[ORDER.length - 1];

// ─── Viewports ───────────────────────────────────────────────
interface View {
  el: HTMLElement;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  tick(dt: number, t: number): void;
}
const views: View[] = [];

function baseScene(): THREE.Scene {
  const s = new THREE.Scene();
  s.add(new THREE.HemisphereLight(0xcfe8ff, 0x202028, 1.6));
  const sun = new THREE.DirectionalLight(0xfff1d6, 2.2);
  sun.position.set(3, 6, 4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.radius = 4;
  const c = sun.shadow.camera;
  c.left = c.bottom = -3; c.right = c.top = 3;
  s.add(sun);
  return s;
}

/** Ground grid that scrolls under the hero, so a run in place reads as a run. */
function runway(): THREE.Group {
  const g = new THREE.Group();
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), new THREE.MeshLambertMaterial({ color: 0x15171c }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  g.add(floor);
  const grid = new THREE.GridHelper(8, 16, 0x3a6170, 0x22303a);
  grid.position.y = 0.002;
  grid.name = 'grid';
  g.add(grid);
  return g;
}

const CAMS = {
  side: new THREE.Vector3(3.1, 1.1, 0),
  three: new THREE.Vector3(2.2, 1.45, 2.2),
  front: new THREE.Vector3(0, 1.1, 3.1),
};

function heroView(el: HTMLElement, make: () => HeroView): View {
  const scene = baseScene();
  const floor = runway();
  scene.add(floor);
  const hero = make();
  scene.add(hero.root);
  const camera = new THREE.PerspectiveCamera(32, 1, 0.05, 50);
  const grid = floor.getObjectByName('grid')!;
  return {
    el, scene, camera,
    tick(dt, t) {
      hero.update(dt, t, state.moving, state.speed);
      // Hero faces +z; the ground slides back under it at the base run speed (5.4 u/s).
      if (state.moving) grid.position.z = (grid.position.z - dt * 5.4 * state.speed) % 0.5;
      camera.position.copy(CAMS[state.cam]);
      camera.lookAt(0, 0.72, 0);
    },
  };
}

function weaponView(el: HTMLElement, era: (typeof WEAPON_ERAS)[number]): View {
  const scene = baseScene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 50);
  const turn = new THREE.Group();
  scene.add(turn);
  let built = '';
  let radius = 1;
  const rebuild = () => {
    built = state.weapon;
    turn.clear();
    if (!era.ids.includes(state.weapon)) return;
    const pivot = new THREE.Group();
    const color = WEAPON_INFO[state.weapon].color;
    if (era.key === 'box6' || era.key === 'box15') buildBoxWeapon(state.weapon, color, pivot);
    else if (era.key === 'tex') buildTexWeapon(state.weapon, color, pivot, { x: 0.19, cant: 1.25 });
    else buildWeaponModel(state.weapon as WeaponId, color, pivot, { x: 0.19, cant: 1.25 });
    // Weapons are authored relative to the hand pivot; centre each one on the turntable.
    const box = new THREE.Box3().setFromObject(pivot);
    const c = box.getCenter(new THREE.Vector3());
    pivot.position.sub(c);
    radius = Math.max(0.35, box.getSize(new THREE.Vector3()).length() * 0.5);
    turn.add(pivot);
  };
  return {
    el, scene, camera,
    tick(dt) {
      if (built !== state.weapon) rebuild();
      turn.rotation.y += dt * 0.6;
      camera.position.set(0, radius * 0.9, radius * 3.1);
      camera.lookAt(0, 0, 0);
    },
  };
}

function enemyView(el: HTMLElement, key: (typeof ENEMY_ERAS)[number]['key']): View {
  const scene = baseScene();
  const floor = runway();
  scene.add(floor);
  const grid = floor.getObjectByName('grid')!;
  const camera = new THREE.PerspectiveCamera(32, 1, 0.05, 80);
  let built = '', view: EnemyView | null = null;
  const rebuild = () => {
    built = `${state.enemy}|${state.elite}`;
    if (view) scene.remove(view.root);
    // Elites only exist from v0.3 on; the v0.1 view always shows the plain enemy.
    view = key === 'v01' ? enemyV01(state.enemy) : enemyCurrent(state.enemy, state.elite);
    scene.add(view.root);
    // Frame by the widest dimension: the Colossus is wider (fists) than it is tall.
    const size = new THREE.Box3().setFromObject(view.root).getSize(new THREE.Vector3());
    span = Math.max(size.x, size.y, view.height);
  };
  let span = 1;
  return {
    el, scene, camera,
    tick(dt) {
      if (built !== `${state.enemy}|${state.elite}`) rebuild();
      view!.update(dt, state.moving);
      if (state.moving) grid.position.z = (grid.position.z - dt * 3 * state.speed) % 0.5;
      const h = view!.height, d = 1.2 + span * 1.9;
      const dir = CAMS[state.cam].clone().normalize();
      camera.position.copy(dir.multiplyScalar(d)).add(new THREE.Vector3(0, h * 0.35, 0));
      camera.lookAt(0, h * 0.5, 0);
    },
  };
}

function mapView(el: HTMLElement, key: (typeof MAP_ERAS)[number]['key']): View {
  const scene = new THREE.Scene();
  const pal = PALETTES[0];
  scene.add(new THREE.HemisphereLight(0xcfe8ff, 0x202028, 1.3));
  const sun = new THREE.DirectionalLight(pal.light, 2);
  sun.position.set(30, 60, 20);
  scene.add(sun);
  const seed = 1337;
  const world = key === 'v01' ? new WorldV01(44, seed, pal) : key === 'v04' ? new WorldV04(72, seed, pal) : new World(72, seed, pal);
  scene.add(world.group);
  const n = world.n;
  const camera = new THREE.PerspectiveCamera(35, 1, 0.5, 600);
  let a = 0.6;
  return {
    el, scene, camera,
    tick(dt) {
      a += dt * 0.08;
      // Same camera distance per unit of map, so the 44 vs 72 size difference stays visible.
      const r = 72 * 1.55;
      camera.position.set(n / 2 + Math.cos(a) * r, 72 * 1.4, n / 2 + Math.sin(a) * r);
      camera.lookAt(n / 2, 0, n / 2);
    },
  };
}

// ─── Page ────────────────────────────────────────────────────
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const ver = (id: VersionId) => VERSIONS.find((v) => v.id === id)!;
const era = (since: VersionId, eras: { since: VersionId }[]) => {
  // The era in force at state.v: the last one that started at or before it.
  const cur = eras.filter((e) => vIndex(e.since) <= vIndex(state.v)).pop();
  return vIndex(since) > vIndex(state.v) ? 'future' : cur && cur.since === since ? 'active' : 'past';
};

function shell(): void {
  app.innerHTML = `
    <header class="top">
      <div>
        <h1>Historia wersji</h1>
        <p class="sub">Trufix · proces projektowy odtworzony z logów sesji i commitów (${VERSIONS[0].day}–${VERSIONS[VERSIONS.length - 1].day} grudnia 2026) · ${VERSIONS.length} wersji</p>
      </div>
      <div class="pick">
      <button id="tldr-btn" class="tldr-btn" aria-pressed="false" title="Skrót: tylko co zmieniło się w każdej aktualizacji">TL;DR</button>
      <label class="pick">
        <span>Wersja</span>
        <select id="ver">${VERSIONS.map((v) => `<option value="${v.id}">${v.label} · ${v.name}</option>`).join('')}</select>
      </label>
      </div>
    </header>
    <nav class="timeline" id="timeline" style="--n:${VERSIONS.length}">${VERSIONS.map((v) => `<button data-v="${v.id}"><b>${v.label}</b><span>${v.name}</span><em>${v.day} gru · ${v.time}</em></button>`).join('')}</nav>
    <section id="tldr" class="tldr"></section>
    <section id="overview"></section>
    <nav class="jump">${[['aspects', 'Aspekty'], ['s-hero', 'Bohater'], ['s-weapons', 'Bronie'], ['s-map', 'Mapa'], ['s-enemies', 'Przeciwnicy'], ['s-colors', 'Kolory'], ['s-hud', 'HUD'], ['s-mech', 'Mechaniki'], ['s-gallery', 'Galeria']].map(([id, n]) => `<a href="#${id}">${n}</a>`).join('')}</nav>
    <section><h2>Co było w tej wersji</h2><p class="hint">Podświetlony etap obowiązywał w wybranej wersji. Aspekty, których jeszcze nie było, są wyszarzone.</p><div class="aspects" id="aspects"></div></section>
    <section id="s-hero">
      <h2>Model i ruch bohatera</h2>
      <p class="hint">Zamrożone moduły z każdej epoki (hero.ts / gait.ts), animowane tak, jak liczył je ówczesny player.ts. Bez broni.</p>
      <div class="controls">
        <button data-act="move" class="on">Bieg</button><button data-act="idle">Stanie</button>
        <span class="sep"></span>
        <button data-cam="side">Bok</button><button data-cam="three" class="on">3/4</button><button data-cam="front">Przód</button>
        <span class="sep"></span>
        <label>Prędkość <input type="range" id="speed" min="0.4" max="1.6" step="0.1" value="1"><output id="speed-out">1.0×</output></label>
      </div>
      <div class="views four" id="heroes">${HERO_ERAS.map((e) => `<figure data-since="${e.since}"><div class="view" data-hero="${e.key}"></div><figcaption><b>${e.title}</b><span>${e.stats}</span><i class="tag"></i></figcaption></figure>`).join('')}</div>
    </section>
    <section id="s-weapons">
      <h2>Modele broni</h2>
      <div class="controls" id="wpick"></div>
      <div class="views four" id="weapons">${WEAPON_ERAS.map((e) => `<figure data-since="${e.since}"><div class="view" data-weapon="${e.key}"><p class="none">Tej broni nie było w tej epoce</p></div><figcaption><b>${e.title}</b><span>${e.ids.length} broni</span><i class="tag"></i></figcaption></figure>`).join('')}</div>
    </section>
    <section id="s-map">
      <h2>Mapa</h2>
      <p class="hint">Ten sam seed (1337) przepuszczony przez generator world.ts z każdej epoki. Kamera w tej samej skali — widać różnicę 44 vs 72.</p>
      <div class="views three" id="maps">${MAP_ERAS.map((e) => `<figure data-since="${e.since}"><div class="view tall" data-map="${e.key}"></div><figcaption><b>${e.title}</b><span>${e.stats}</span><i class="tag"></i></figcaption></figure>`).join('')}</div>
    </section>
    <section id="s-enemies">
      <h2>Przeciwnicy</h2>
      <p class="hint">Lewo: kopia buildMesh() z v0.1. Prawo: prawdziwa klasa Enemy z gry i jej animate(). Bieg/stanie, kamera i prędkość jak u bohatera.</p>
      <div class="controls" id="epick"></div>
      <div class="split">
        <div class="views two" id="enemies">${ENEMY_ERAS.map((e) => `<figure data-since="${e.since}"><div class="view" data-enemy="${e.key}"></div><figcaption><b>${e.title}</b><span>${e.stats}</span><i class="tag"></i></figcaption></figure>`).join('')}</div>
        <div id="estats"></div>
      </div>
      <div class="shots" data-featured="enemies"></div>
    </section>
    <section id="s-colors">
      <h2>Kolory</h2>
      <p class="hint">Tokeny UI ze style.css, kolory pasków HP i palety map. Podświetlone: obowiązujące w wybranej wersji.</p>
      <div id="colors"></div>
      <div class="shots" data-featured="colors"></div>
    </section>
    <section id="s-hud">
      <h2>HUD i menu</h2>
      <p class="hint">Prawdziwe zrzuty z sesji, po jednym na epokę. Kliknij, żeby powiększyć.</p>
      <div class="shots big" data-featured="hud"></div>
    </section>
    <section id="s-mech">
      <h2>Mechaniki: poziomy, wspinaczka, ekonomia</h2>
      <p class="hint">Kolumna = wersja. Puste pole = bez zmian względem poprzedniej (wartość przeniesiona wyszarzona).</p>
      <div class="table-wrap"><table id="mech"></table></div>
      <div class="shots" data-featured="mechanics"></div>
    </section>
    <section id="s-gallery">
      <h2>Galeria zrzutów</h2>
      <div class="controls"><button data-gal="ver" class="on">Tylko wybrana wersja</button><button data-gal="all">Wszystkie</button><span class="count" id="gcount"></span></div>
      <div class="gallery" id="gallery"></div>
    </section>
    <dialog id="lightbox"><img alt=""><p></p></dialog>
    <footer>Źródło: transkrypty sesji Claude Code, kopie zapasowe plików (~/.claude/file-history) i commity 29df4f7–1d8ae8d. v0.1–v0.8 powstały przed pierwszym commitem, więc ich kod pośredni to rekonstrukcja; v1.0 trafiła do repo razem z porankiem 12 grudnia (1fbe5d6). Każdy etap podaje godzinę logu albo commit.</footer>
  `;

  for (const el of app.querySelectorAll<HTMLElement>('[data-hero]')) views.push(heroView(el, HERO_BUILDERS[el.dataset.hero!]));
  for (const el of app.querySelectorAll<HTMLElement>('[data-weapon]')) views.push(weaponView(el, WEAPON_ERAS.find((e) => e.key === el.dataset.weapon)!));
  for (const el of app.querySelectorAll<HTMLElement>('[data-enemy]')) views.push(enemyView(el, el.dataset.enemy as (typeof ENEMY_ERAS)[number]['key']));
  for (const el of app.querySelectorAll<HTMLElement>('[data-map]')) views.push(mapView(el, el.dataset.map as (typeof MAP_ERAS)[number]['key']));

  const sel = document.getElementById('ver') as HTMLSelectElement;
  sel.addEventListener('change', () => setVersion(sel.value as VersionId));
  document.getElementById('timeline')!.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-v]');
    if (b) setVersion(b.dataset.v as VersionId);
  });
  app.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!b) return;
    if (b.classList.contains('more')) {
      setTldr(false);
      setVersion(b.dataset.v as VersionId);
      scrollTo({ top: 0 });
    } else if (b.dataset.act) {
      state.moving = b.dataset.act === 'move';
      for (const x of app.querySelectorAll('[data-act]')) x.classList.toggle('on', x === b);
    } else if (b.dataset.cam) {
      state.cam = b.dataset.cam as typeof state.cam;
      for (const x of app.querySelectorAll('[data-cam]')) x.classList.toggle('on', x === b);
    } else if (b.dataset.w) {
      state.weapon = b.dataset.w;
      renderWeaponPicker();
    } else if (b.dataset.e) {
      state.enemy = b.dataset.e;
      renderEnemyPicker();
    } else if (b.dataset.elite !== undefined) {
      state.elite = !state.elite;
      renderEnemyPicker();
    } else if (b.dataset.gal) {
      state.galleryAll = b.dataset.gal === 'all';
      for (const x of app.querySelectorAll('[data-gal]')) x.classList.toggle('on', x === b);
      renderGallery();
    }
  });
  // Lightbox for every screenshot thumbnail.
  const box = document.getElementById('lightbox') as HTMLDialogElement;
  app.addEventListener('click', (e) => {
    const img = (e.target as HTMLElement).closest<HTMLElement>('[data-shot]');
    if (img) {
      box.querySelector('img')!.src = `/history/shots/${img.dataset.shot}`;
      box.querySelector('p')!.textContent = img.dataset.cap ?? '';
      box.showModal();
    } else if (e.target === box || (e.target as HTMLElement).closest('#lightbox')) box.close();
  });
  const speed = document.getElementById('speed') as HTMLInputElement;
  speed.addEventListener('input', () => {
    state.speed = Number(speed.value);
    document.getElementById('speed-out')!.textContent = `${state.speed.toFixed(1)}×`;
  });
  document.getElementById('tldr-btn')!.addEventListener('click', () => setTldr(!state.tldr));
  setVersion(state.v);
  setTldr(state.tldr);
}

/**
 * The one picture a TL;DR card shows for an update, or null for none. Featured shots come
 * with a hand-written caption, so they win over raw session screenshots.
 */
function coverShot(v: VersionId): { file: string; caption: string } | null {
  const featured = Object.values(FEATURED).flat().find((f) => f.since === v);
  if (featured) return { file: featured.file, caption: featured.caption };
  const shots = (SHOTS as { f: string; t: string; d: string; v: VersionId }[]).filter((s) => s.v === v);
  // TODO(human): pick the raw session shot that best stands for this update (now: simply the last one).
  const last = shots[shots.length - 1];
  return last ? { file: last.f, caption: `${ver(v).label} · ${Number(last.d)} gru ${last.t}` } : null;
}

/**
 * Splits a version summary into list points: one per sentence, without the closing full stop.
 * Abbreviations that end in a dot (m.in., np., min., maks.) don't end a sentence.
 */
function bullets(summary: string): string[] {
  return summary.split(/(?<=\.)(?<!\b(?:m\.in|np|min|maks|ok|tj)\.)\s+(?=[\p{Lu}\d„])/u).map((p) => p.replace(/\.$/, '').trim()).filter(Boolean);
}

/** TL;DR feed: newest update first, the summary as list points, and at most one small picture. */
function renderTldr(): void {
  document.getElementById('tldr')!.innerHTML = [...VERSIONS].reverse().map((V) => {
    const shot = coverShot(V.id);
    return `
      <article>
        ${shot ? `<figure data-shot="${shot.file}" data-cap="${esc(shot.caption)}"><img src="/history/shots/${shot.file}" loading="lazy" alt=""></figure>` : ''}
        <div>
          <header><b>${V.label}</b><h3>${V.name}</h3><em>${V.day} gru</em><button class="more" data-v="${V.id}">Pełny opis →</button></header>
          <ul>${bullets(V.summary).map((p) => `<li>${esc(p)}</li>`).join('')}</ul>
        </div>
      </article>`;
  }).join('');
}

function setTldr(on: boolean): void {
  state.tldr = on;
  app.classList.toggle('is-tldr', on);
  canvas.style.display = on ? 'none' : '';
  const b = document.getElementById('tldr-btn')!;
  b.classList.toggle('on', on);
  b.setAttribute('aria-pressed', String(on));
  history.replaceState(null, '', `?v=${state.v}${on ? '&tldr' : ''}`);
  if (on) renderTldr();
}

function renderWeaponPicker(): void {
  const all = WEAPON_ERAS[1].ids.concat('fireball');
  const at = WEAPON_ERAS.filter((e) => vIndex(e.since) <= vIndex(state.v)).pop()!;
  document.getElementById('wpick')!.innerHTML = all
    .map((id) => {
      const w = WEAPON_INFO[id];
      const gone = !at.ids.includes(id);
      return `<button data-w="${id}" class="${id === state.weapon ? 'on' : ''} ${gone ? 'gone' : ''}" style="--c:#${w.color.toString(16).padStart(6, '0')}" title="${gone ? `Nie istnieje w ${ver(state.v).label}` : ''}"><i></i>${w.name}</button>`;
    })
    .join('');
  for (const f of app.querySelectorAll<HTMLElement>('#weapons figure')) {
    const e = WEAPON_ERAS.find((x) => x.since === f.dataset.since)!;
    f.classList.toggle('missing', !e.ids.includes(state.weapon));
  }
}

function renderEnemyPicker(): void {
  document.getElementById('epick')!.innerHTML =
    ENEMY_KINDS.map((k) => {
      const r = ENEMY_STATS[ENEMY_STATS.length - 1].rows[k];
      return `<button data-e="${k}" class="${k === state.enemy ? 'on' : ''}" style="--c:#${r.color.toString(16).padStart(6, '0')}"><i></i>${r.name}</button>`;
    }).join('') +
    `<span class="sep"></span><button data-elite class="${state.elite ? 'on' : ''}" title="Elity istnieją od v0.3">Elita (prawy widok)</button>`;
  const k = state.enemy as (typeof ENEMY_KINDS)[number];
  const at = ENEMY_STATS.filter((s) => vIndex(s.since) <= vIndex(state.v)).pop()!;
  document.getElementById('estats')!.innerHTML = `
    <table class="stats"><thead><tr><th></th>${ENEMY_STATS.map((s) => `<th class="${s === at ? 'on' : ''}">${s.label}</th>`).join('')}</tr></thead>
    <tbody>${(['hp', 'dmg', 'speed'] as const).map((f) => `<tr><td>${{ hp: 'HP', dmg: 'Obrażenia', speed: 'Prędkość' }[f]}</td>${ENEMY_STATS.map((s) => {
      const i = ENEMY_STATS.indexOf(s), val = s.rows[k][f], prev = i > 0 ? ENEMY_STATS[i - 1].rows[k][f] : val;
      return `<td class="${s === at ? 'on' : ''}">${val}${val !== prev ? `<em>${val > prev ? '▲' : '▼'}</em>` : ''}</td>`;
    }).join('')}</tr>`).join('')}</tbody></table>
    <p class="hint">${at.elite ?? 'Elit jeszcze nie ma (od v0.3).'}. Strzałki porównują z poprzednią kolumną. W v0.6 urośli bossowie (Warden 420 → 950 HP), w v0.8 obrażenia zwykłych wrogów (Grunt 10 → 15) — wcześniej gracz mógł stać 20 s w tłumie. Od v0.9 wszystko mnoży głębokość poziomu i trudność.</p>`;
}

/** A row of featured shots whose era state (past/active/future) follows the selected version. */
function renderFeatured(): void {
  for (const box of app.querySelectorAll<HTMLElement>('[data-featured]')) {
    const list = FEATURED[box.dataset.featured as keyof typeof FEATURED];
    const cur = list.filter((f) => vIndex(f.since) <= vIndex(state.v)).pop();
    box.innerHTML = list.map((f: Featured) => {
      const cls = f === cur ? 'active' : vIndex(f.since) > vIndex(state.v) ? 'future' : 'past';
      return `<figure class="${cls}" data-shot="${f.file}" data-cap="${f.caption}"><img src="/history/shots/${f.file}" loading="lazy" alt=""><figcaption>${f.caption}</figcaption></figure>`;
    }).join('');
  }
}

function renderColors(): void {
  const iv = vIndex(state.v);
  const curTok = UI_TOKENS.filter((t) => vIndex(t.since) <= iv).pop();
  const curBar = HP_BARS.filter((t) => vIndex(t.since) <= iv).pop();
  const strip = (p: { bg: string; wall: string; floor: string; top: string; accent: string }) =>
    (['bg', 'wall', 'floor', 'top', 'accent'] as const).map((k) => `<i style="background:${p[k]}" title="${k} ${p[k]}"></i>`).join('');
  const fill = (c: string[]) => (c.length === 2 ? `linear-gradient(${c[0]}, ${c[1]})` : c[0] ?? 'transparent');
  const sw = (s: { name: string; hex: string; note?: string }) => `<li><i style="background:${s.hex}"></i><b>${s.name}</b><code>${s.hex}</code>${s.note ? `<span>${s.note}</span>` : ''}</li>`;
  document.getElementById('colors')!.innerHTML = `
    <h3 class="sub3">Tokeny UI</h3>
    <div class="tokens">${UI_TOKENS.map((t) => `<div class="tok ${t === curTok ? 'active' : vIndex(t.since) > iv ? 'future' : 'past'}"><h4>${t.title}</h4><p class="hint">Font: ${t.font}</p><ul class="sw">${t.swatches.map(sw).join('')}</ul></div>`).join('')}</div>
    <h3 class="sub3">Paski HP</h3>
    <div class="bars">${HP_BARS.map((b) => `<div class="bar ${b === curBar ? 'active' : vIndex(b.since) > iv ? 'future' : 'past'}">
      <b>${VERSIONS[vIndex(b.since)].label} · ${b.title}</b>
      <div class="hp"><span>Gracz</span><i style="background:${fill(b.player)}"></i><code>${b.player.join(' → ')}</code></div>
      <div class="hp"><span>Wróg</span>${b.enemy.length ? `<i style="background:${fill(b.enemy)}"></i><code>${b.enemy.join(' → ')}</code>` : '<em>brak paska</em>'}</div>
      ${b.ticks ? `<p class="ticks">Podziałka: ${b.ticks}</p>` : ''}
      ${b.why ? `<p class="why">${b.why}</p>` : ''}<p class="src">${b.source}</p></div>`).join('')}</div>
    <h3 class="sub3">Palety map v0.1–v0.9 <span class="hint">— 4 palety, losowane per etap</span></h3>
    <div class="pals ${iv >= vIndex('v10') ? 'past' : 'active'}">${MAP_PALETTES.map((p) => `<div class="pal"><div class="strip">${strip(p)}</div><b>${p.name}</b></div>`).join('')}</div>
    <h3 class="sub3">Biomy v1.0 <span class="hint">— 8 biomów, poziom ma jeden albo mieszankę dwóch; ikona przy nazwie poziomu</span></h3>
    <div class="pals ${iv >= vIndex('v10') ? 'active' : 'future'}">${BIOME_PALETTES.map((p) => `<div class="pal"><div class="strip">${strip(p)}</div><b><i class="dot" style="background:${p.tint}"></i>${p.name}</b><span class="hint">ikona: ${p.icon}</span></div>`).join('')}</div>
    <h3 class="sub3">Kolory wrogów <span class="hint">— bazowe bez zmian od v0.1; od v1.0 każdy biom przyciemnia/ubiera je po swojemu (enemyLooks.ts)</span></h3>
    <ul class="sw inline">${ENEMY_KINDS.map((k) => { const r = ENEMY_STATS[0].rows[k]; return sw({ name: r.name, hex: `#${r.color.toString(16).padStart(6, '0')}` }); }).join('')}</ul>`;
}

function renderMechanics(): void {
  const iv = vIndex(state.v);
  const head = `<thead><tr><th></th>${VERSIONS.map((v, i) => `<th class="${i === iv ? 'on' : i > iv ? 'future' : ''}">${v.label}</th>`).join('')}</tr></thead>`;
  const body = MECHANICS_TABLE.map((row) => {
    let carry = '—';
    const cells = ORDER.map((id, i) => {
      const own = row.values[id];
      if (own) carry = own;
      const cls = [i === iv ? 'on' : '', i > iv ? 'future' : '', own ? 'set' : 'carry'].join(' ');
      return `<td class="${cls}">${own ?? (carry === '—' ? '—' : carry)}</td>`;
    }).join('');
    return `<tr><th>${row.label}</th>${cells}</tr>`;
  }).join('');
  document.getElementById('mech')!.innerHTML = head + `<tbody>${body}</tbody>`;
}

function renderGallery(): void {
  const list = (SHOTS as { f: string; t: string; d: string; v: VersionId }[]).filter((s) => state.galleryAll || s.v === state.v);
  document.getElementById('gcount')!.textContent = `${list.length} zrzutów`;
  document.getElementById('gallery')!.innerHTML = list.map((s) => {
    const cap = `${VERSIONS[vIndex(s.v)].label} · ${Number(s.d)} gru ${s.t}`;
    return `<figure data-shot="${s.f}" data-cap="${cap}"><img src="/history/shots/${s.f}" loading="lazy" alt=""><figcaption>${cap}</figcaption></figure>`;
  }).join('') || '<p class="hint">Brak zrzutów z tej wersji.</p>';
}

function setVersion(v: VersionId): void {
  state.v = v;
  history.replaceState(null, '', `?v=${v}${state.tldr ? '&tldr' : ''}`);
  (document.getElementById('ver') as HTMLSelectElement).value = v;
  for (const b of app.querySelectorAll<HTMLElement>('#timeline [data-v]')) {
    const i = vIndex(b.dataset.v as VersionId);
    b.classList.toggle('on', i === vIndex(v));
    b.classList.toggle('past', i < vIndex(v));
  }

  const V = ver(v);
  const changed = ASPECTS.filter((a) => a.states.some((s) => s.since === v));
  document.getElementById('overview')!.innerHTML = `
    <div class="hero-card">
      <div class="lead"><b>${V.label}</b><h2>${V.name}</h2><em>${V.day} grudnia · ${V.time}${V.commits ? ` · commity ${V.commits.join(', ')}` : vIndex(v) < vIndex('v09') ? ' · przed pierwszym commitem' : ' · niezacommitowane'}</em></div>
      <p>${V.summary}</p>
      ${changed.length ? `<div class="chips">${changed.map((a) => `<a href="#a-${a.id}">${a.name}</a>`).join('')}</div>` : ''}
      ${V.prompts.length ? `<ul class="prompts">${V.prompts.map((p) => `<li>„${esc(p)}”</li>`).join('')}</ul>` : '<p class="hint">Wersja startowa — powstała z jednego briefu, bez iteracji.</p>'}
    </div>`;

  document.getElementById('aspects')!.innerHTML = ASPECTS.map((a) => {
    const cur = stateAt(a, v);
    if (!cur) {
      const first = a.states[0];
      return `
      <article id="a-${a.id}" class="absent">
        <header><h3>${a.name}</h3><i class="badge dim">pojawi się w ${ver(first.since).label}</i></header>
        <p class="hint">Tego aspektu jeszcze nie było w ${V.label}.</p>
        <ol class="steps">${a.states.map((s) => `<li class="future"><b>${ver(s.since).label}</b>${s.title}</li>`).join('')}</ol>
      </article>`;
    }
    const isNew = cur.since === v;
    const steps = a.states
      .map((s) => {
        const cls = s === cur ? 'on' : vIndex(s.since) > vIndex(v) ? 'future' : 'past';
        return `<li class="${cls}"><b>${ver(s.since).label}</b>${s.title}</li>`;
      })
      .join('');
    return `
      <article id="a-${a.id}" class="${isNew ? 'new' : ''}">
        <header><h3>${a.name}</h3>${isNew ? '<i class="badge">zmiana w tej wersji</i>' : `<i class="badge dim">bez zmian od ${ver(cur.since).label}</i>`}</header>
        <h4>${cur.title}</h4>
        <ul class="points">${cur.points.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>
        ${cur.why ? `<p class="why">Powód: ${esc(cur.why)}</p>` : ''}
        <ol class="steps">${steps}</ol>
        <p class="src">${esc(cur.source)}</p>
      </article>`;
  }).join('');

  for (const f of app.querySelectorAll<HTMLElement>('#heroes figure, #weapons figure, #maps figure, #enemies figure')) {
    const group = f.closest('#heroes') ? HERO_ERAS : f.closest('#weapons') ? WEAPON_ERAS : f.closest('#enemies') ? ENEMY_ERAS : MAP_ERAS;
    const s = era(f.dataset.since as VersionId, group);
    f.classList.remove('active', 'past', 'future');
    f.classList.add(s);
    f.querySelector('.tag')!.textContent = s === 'active' ? `w ${V.label}` : s === 'future' ? 'później' : 'wcześniej';
  }
  renderWeaponPicker();
  renderEnemyPicker();
  renderFeatured();
  renderColors();
  renderMechanics();
  renderGallery();
}

// ─── Render loop: one renderer, a scissor rect per visible viewport ──
const clock = new THREE.Clock();
let time = 0;
function frame(): void {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, clock.getDelta());
  time += dt;
  const w = innerWidth, h = innerHeight;
  if (canvas.width !== Math.floor(w * renderer.getPixelRatio()) || canvas.height !== Math.floor(h * renderer.getPixelRatio())) renderer.setSize(w, h, false);
  renderer.setScissor(0, 0, w, h);
  renderer.clear();
  if (state.tldr) return;
  for (const v of views) {
    const r = v.el.getBoundingClientRect();
    if (r.bottom < 0 || r.top > h || r.right < 0 || r.left > w) continue;
    if (v.el.closest('.missing')) continue;
    v.tick(dt, time);
    v.camera.aspect = r.width / r.height;
    v.camera.updateProjectionMatrix();
    const y = h - r.bottom;
    renderer.setViewport(r.left, y, r.width, r.height);
    renderer.setScissor(r.left, y, r.width, r.height);
    renderer.render(v.scene, v.camera);
  }
}

shell();
frame();
