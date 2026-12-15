/**
 * Hand-drawn 12×12 pixel-art icons, stored as text grids and rendered to SVG.
 * Grid keys: a = main, b = outline/shadow, c = highlight, d = wood/handle, e = glow.
 * '.' is transparent. One tint generates a full palette, so the same grid can be
 * recoloured per card (e.g. the heart is red for Vitality, green for Regeneration).
 */

const G: Record<string, string[]> = {
  sword: [
    '..........cc', '.........cac', '........cac.', '.......cac..', '......cac...', '.b...cac....',
    '.bb.cac.....', '..bbac......', '...bb.......', '..dbbb......', '.dd..bb.....', 'dd..........',
  ],
  pistols: [
    '............', '............', '.bbbbbbbbbe.', 'baaaaaaaacbe', 'baaaaaaaaab.', 'baabbbbbbb..',
    'baab........', '.bddb.......', '.bddb.......', 'bddb........', 'bddb........', '.bb.........',
  ],
  pole: [
    '..........c.', '.........cac', '........cac.', '.......bab..', '......d.b...', '.....d......',
    '....d.......', '...d........', '..d.........', '.d..........', 'd...........', '............',
  ],
  knives: [
    '............', '.c........c.', '.ac......ca.', '..ac....ca..', '...ac..ca...', '....acca....',
    '.....bb.....', '....dbbd....', '...dd..dd...', '..dd....dd..', '.dd......dd.', '............',
  ],
  bow: [
    '...dd.......', '..d.c.......', '.d..c.......', '.d..c....a..', 'd...c.....a.', 'd...caaaaaaa',
    'd...c.....a.', '.d..c....a..', '.d..c.......', '..d.c.......', '...dd.......', '............',
  ],
  shotgun: [
    '............', '............', '............', 'bbbbbbbbbbbb', 'bcccccccccce', 'baaaaaaaaaae',
    'bbbbbbbbbbbb', 'bddbab......', 'bddbbb......', 'bddb........', '.bb.........', '............',
  ],
  axe: [
    '...bbb......', '..baaab.....', '.bacaaab....', '.bcaaaadd...', '.baaaab.d...', '..baab...d..',
    '...bb.....d.', '...........d', '............', '............', '............', '............',
  ],
  hammer: [
    '............', '.bbbbbbbbb..', '.baccccaab..', '.baaaaaaab..', '.bbbbdbbbb..', '.....d......',
    '.....d......', '.....d......', '.....d......', '.....d......', '....bdb.....', '.....b......',
  ],
  crossbow: [
    '......c.....', 'dd........dd', '.dd......dd.', '..ddd..ddd..', '....ddadd...', '.....bab....',
    '.....bab....', '.....bab....', '.....bab....', '.....bdb....', '.....bdb....', '......b.....',
  ],
  tesla: [
    '..e.....e...', '...e...e....', '....bbbb....', '...bcccab...', '...baaaab...', '....bbbb....',
    '...baaaab...', '....bbbb....', '...baaaab...', '....bbbb....', '..bddddddb..', '..bbbbbbbb..',
  ],
  fireball: [
    '............', '......e.....', '.....eee....', '....eacae...', '...eacccea..', '...eacccee..',
    '..eacccce...', '...eccce....', '....eee.....', '...d........', '..d.........', '.d..........',
  ],
  heart: [
    '............', '..bb....bb..', '.baab..baab.', 'bacaabbaaaab', 'bcaaaaaaaaab', 'baaaaaaaaaab',
    '.baaaaaaaab.', '..baaaaaab..', '...baaaab...', '....baab....', '.....bb.....', '............',
  ],
  shield: [
    '............', '.bbbbbbbbbb.', '.baaaacaaab.', '.baaaacaaab.', '.bcccccccab.', '.baaaacaaab.',
    '.baaaacaaab.', '..baaacaab..', '..baaacaab..', '...baacab...', '....bacb....', '.....bb.....',
  ],
  boot: [
    '............', '..bbbb......', '..baab......', '..baab......', '..bacb......', '..bacbbb....',
    '..baaaaabb..', '..baaaaaaab.', '..baaaaaaaab', '..bcccccccb.', '..bbbbbbbbb.', '............',
  ],
  eye: [
    '............', '............', '....bbbb....', '..bbaaaabb..', '.baaacccaab.', 'baaaccbccaab',
    'baaaccbccaab', '.baaacccaab.', '..bbaaaabb..', '....bbbb....', '............', '............',
  ],
  star: [
    '.....bb.....', '.....ab.....', '....baab....', 'bbbbacaabbbb', '.baaaaaaaab.', '..baaaaaab..',
    '...baaaab...', '..baaaaaab..', '..baab.baab.', '.bab....bab.', '.bb......bb.', '............',
  ],
  flame: [
    '.....b......', '....bab.....', '....baab....', '...baaab.b..', '..baacaabab.', '..baccaaaab.',
    '.baaccccaab.', '.baccccccab.', '.bacccccab..', '..baccccab..', '...bbbbbb...', '............',
  ],
  bolt: [
    '......bbbb..', '.....bacb...', '....bacb....', '...baab.....', '..baaabbbb..', '..baaaaaab..',
    '...bbbbaab..', '.....baab...', '....baab....', '...baab.....', '..bab.......', '..bb........',
  ],
  feather: [
    '..........b.', '........bba.', '.......baab.', '......baacb.', '.....baacb..', '....baacb...',
    '...baacb....', '..baacb.....', '..bacb......', '..bcb.......', '.dd.........', 'd...........',
  ],
  magnet: [
    '............', '.bbb....bbb.', '.bcb....bcb.', '.bab....bab.', '.bab....bab.', '.bab....bab.',
    '.baab..baab.', '..baabbaab..', '...baaaab...', '....bbbb....', '............', '............',
  ],
  drop: [
    '.....bb.....', '....baab....', '....baab....', '...baaaab...', '...baaaab...', '..baacaaab..',
    '..bacaaaab..', '..bacaaaab..', '..baaaaaab..', '...baaaab...', '....bbbb....', '............',
  ],
  bomb: [
    '.........e..', '........e.e.', '.......d....', '......d.....', '...bbbbb....', '..baaaaab...',
    '.baacaaaab..', '.bacaaaaab..', '.baaaaaaab..', '.baaaaaaab..', '..baaaaab...', '...bbbbb....',
  ],
  hourglass: [
    '.bbbbbbbbbb.', '..baaaaaab..', '..baccccab..', '...baccab...', '....bccb....', '.....bb.....',
    '....baab....', '...baacab...', '..bacccccb..', '..bccccccb..', '.bbbbbbbbbb.', '............',
  ],
  arrows: [
    '............', '.a....a....a', '..a...a...a.', '...a..a..a..', '....a.a.a...', '.....aaa....',
    '......a.....', '......a.....', '......a.....', '.....bbb....', '....b.b.b...', '............',
  ],
  arrow: [
    '............', '............', '............', '.........a..', 'b..b......a.', '.bbaaaaaaaaa',
    'b..b......a.', '.........a..', '............', '............', '............', '............',
  ],
  reach: [
    '............', '............', '............', '..a......a..', '.a........a.', 'aaaaaaaaaaaa',
    '.a........a.', '..a......a..', '............', '............', '............', '............',
  ],
  arc: [
    '............', '....aaaa....', '..aa....aa..', '.a........a.', 'a..........a', 'a....bb....a',
    '.....bb.....', '.....bb.....', '............', '............', '............', '............',
  ],
  fist: [
    '............', '...bbbbbb...', '..baabaabb..', '..bcabcabab.', '..baabaabab.', '..baaaaaaab.',
    '.bbaaaaaaab.', '.baaaaaaab..', '..baaaaaab..', '...baaaab...', '...baaaab...', '...bbbbbb...',
  ],
  gem: [
    '............', '...bbbbbb...', '..bccaaaab..', '.bcaaaaaaab.', 'bbbbbbbbbbbb', '.baabaabaab.',
    '..babaabab..', '...babbab...', '....baab....', '.....bb.....', '............', '............',
  ],
  coin: [
    '............', '....bbbb....', '..bbaaaabb..', '.bacccaaaab.', '.bacaabbaab.', 'baaaabaaaaab',
    'baaaabbaaaab', '.baaaaabaab.', '.baabbbaaab.', '..bbaaaabb..', '....bbbb....', '............',
  ],
  diamond: [
    '............', '..bbbbbbbb..', '.bccaaaaaab.', 'bcaaabbaaaab', 'bbbbbbbbbbbb', '.baaaaaaaab.',
    '..baacaaab..', '...baaaab...', '....baab....', '.....bb.....', '............', '............',
  ],
  metal: [
    '............', '............', '............', '...bbbbbb...', '..bccccccb..', '.bcaaaaaaab.',
    'bcaaaaaaaaab', 'baaaaaaaaaab', 'bbbbbbbbbbbb', '............', '............', '............',
  ],
  anvil: [
    '............', '............', 'bbbbbbbbbb..', 'bccccccccbbb', '.baaaaaaaaab', '..bbaaaaabb.',
    '....baaab...', '....baaab...', '...baaaaab..', '..bbbbbbbbb.', '............', '............',
  ],
  skull: [
    '............', '...bbbbbb...', '..baaaaaab..', '.baaaaaaaab.', '.babbaabbab.', '.babbaabbab.',
    '.baaaabaaab.', '..baaaaaab..', '...babbab...', '...baaaab...', '....bbbb....', '............',
  ],
  clock: [
    '....bbbb....', '..bbaaaabb..', '.baaaacaaab.', '.baaaacaaab.', 'baaaaacaaaab', 'baaaaaccccab',
    'baaaaaaaaaab', '.baaaaaaaab.', '.baaaaaaaab.', '..bbaaaabb..', '....bbbb....', '............',
  ],
  portal: [
    '............', '....bbbb....', '..bbaaaabb..', '.baacccaaab.', '.bacbbbcaab.', 'bacb...bcab.',
    'bacb...bcab.', '.bacbbbcab..', '.baacccaab..', '..bbaaabb...', '....bbbb....', '............',
  ],
  plus: [
    '............', '....bbbb....', '...baaaab...', '...bacccb...', '.bbbacccbbb.', '.baaaaaaaab.',
    '.baaaaaaaab.', '.bbbacccbbb.', '...bacccb...', '...baaaab...', '....bbbb....', '............',
  ],
  chest: [
    '............', '.bbbbbbbbbb.', 'baaaaaaaaaab', 'bccccccccccb', 'bbbbbbbbbbbb', 'baaaabbbaaab',
    'baaaabbaacab', 'baaaaaaaaaab', 'baaaaaaaaaab', 'bbbbbbbbbbbb', '............', '............',
  ],
  // ── Gear slots (loot.ts) ──
  helm: [
    '............', '....bbbb....', '..bbaaaabb..', '.baaccaaaab.', '.bacaaaaaab.', '.baaaaaaaab.',
    '.bbbbbbbbbb.', '.babbbbbbab.', '.baaabbaaab.', '.baaabbaaab.', '..bbb..bbb..', '............',
  ],
  armor: [
    '............', '.bbb....bbb.', 'baaabbbbaaab', 'baaaaccaaaab', 'bbaaaccaaabb', '.baaaccaaab.',
    '.baaaccaaab.', '.baaaaaaaab.', '.bbbbbbbbbb.', '.baaaaaaaab.', '..bbbbbbbb..', '............',
  ],
  amulet: [
    '.b........b.', '..b......b..', '...b....b...', '....b..b....', '....bbbb....', '...baaaab...',
    '..baccaaab..', '..bacaaaab..', '..baaaaaab..', '...baaaab...', '....bbbb....', '............',
  ],
  ring: [
    '............', '....bbbb....', '...bccaab...', '....baab....', '...aabbaa...', '..aa....aa..',
    '.aa......aa.', '.a........a.', '.aa......aa.', '..aa....aa..', '...aaaaaa...', '............',
  ],
  // ─── Biomes ───
  mountain: [
    '............', '.....b......', '....bcb.....', '...bccab....', '...baaab.b..', '..baaaaabcb.',
    '..baaaaabaab', '.baaaaaaaaab', '.baaaaaaaaab', 'baaaaaaaaaab', 'bbbbbbbbbbbb', '............',
  ],
  sprout: [
    '............', '.......bbb..', '......bcaab.', '.bbb..baaab.', 'bcaab.baab..', 'baaab..bb...',
    '.baab.a.....', '..bb.a......', '.....a......', '.....a......', '..bbbbbbb...', '.bbbbbbbbb..',
  ],
  bat: [
    '............', '....b..b....', 'b...baab...b', 'ab.bcaacb.ba', 'aabaaaaaabaa', 'aaaaaaaaaaaa',
    'baaaaaaaaaab', '.bab.aa.bab.', '..b..ab..b..', '......b.....', '............', '............',
  ],
  rune: [
    '.....c......', '....cac.....', '...ca.ac....', '..ca.c.ac...', '.ca..c..ac..', 'caaaacaaaac.',
    '.ca..c..ac..', '..ca.c.ac...', '...ca.ac....', '....cac.....', '.....c......', '............',
  ],
  bullet: [
    '............', '.........c..', '........cc..', '.......cab..', '......cab...', '.....cab....',
    '....cab.....', '...cab......', '..aab.......', '..bb........', '............', '............',
  ],
  snowflake: [
    '.....c......', '..c..c..c...', '...c.a.c....', '....aaa.....', '.c..aca..c..', 'ccaaacaaacc.',
    '.c..aca..c..', '....aaa.....', '...c.a.c....', '..c..c..c...', '.....c......', '............',
  ],
  leaf: [
    '..........bb', '........bbab', '......bbaacb', '.....baaacab', '....baaacaab', '...baaacaab.',
    '...baacaab..', '..bacaaab...', '..bcaabb....', '.dcbb.......', 'd...........', '............',
  ],
  tower: [
    '.bbb.bb.bbb.', '.bab.bb.bab.', '.baabaabaab.', '.baaaaaaaab.', '..baaaaaab..', '..baabbaab..',
    '..baabbaab..', '..bacaaaab..', '..baaaaaab..', '..baabbaab..', '..baabbaab..', '.bbbbbbbbbb.',
  ],
  chip: [
    '...e.e.e.e..', '...e.e.e.e..', '..bbbbbbbbb.', 'eebaaaaaaabe', '..bacccccab.', 'eebacaaacabe',
    '..bacaaacab.', 'eebacccccabe', '..baaaaaaab.', '..bbbbbbbbb.', '...e.e.e.e..', '...e.e.e.e..',
  ],
};

export type IconName = keyof typeof G;

function shade(hex: string, f: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = (s: number) => {
    const v = (n >> s) & 255;
    return Math.round(f < 1 ? v * f : v + (255 - v) * (f - 1)).toString(16).padStart(2, '0');
  };
  return `#${ch(16)}${ch(8)}${ch(0)}`;
}

const WEAPON_PALETTES: Partial<Record<IconName, Record<string, string>>> = {
  sword: { a: '#c9d3e6', b: '#d4a24a', c: '#ffffff', d: '#7a4a24' },
  pistols: { a: '#8a92a6', b: '#3a3f4c', c: '#ffd166', d: '#7a4a24', e: '#ffd166' },
  pole: { a: '#c9d3e6', b: '#8d96a8', c: '#ffffff', d: '#b07a3f' },
  knives: { a: '#9fe3f2', b: '#3f4656', c: '#ffffff', d: '#7a4a24' },
  bow: { a: '#9be564', b: '#4a7a2a', c: '#e9e4da', d: '#a8723a' },
  shotgun: { a: '#6a6f7e', b: '#2e313b', c: '#a3a9b8', d: '#8a5a2b', e: '#ff9f43' },
  axe: { a: '#c9d3e6', b: '#5a3030', c: '#ff6b6b', d: '#8a5a2b' },
  hammer: { a: '#9aa3b5', b: '#3a3f4c', c: '#ffe066', d: '#8a5a2b' },
  crossbow: { a: '#c9a46b', b: '#4a3a24', c: '#e9e4da', d: '#a8723a' },
  tesla: { a: '#c08a4a', b: '#3a3f4c', c: '#7fe9ff', d: '#5a5f6e', e: '#7fe9ff' },
  fireball: { a: '#ffd166', b: '#6a2a12', c: '#fff1a8', d: '#8a5a2b', e: '#ff7a2f' },
};

const cache = new Map<string, string>();

/** Returns an inline SVG string. `tint` recolours a/b/c; weapon icons keep their own palette when no tint is given. */
export function icon(name: IconName, tint?: string, size = 48): string {
  const key = `${name}|${tint}|${size}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const base = tint ?? '#a8ecff';
  const pal: Record<string, string> = (!tint && WEAPON_PALETTES[name]) || {
    a: base,
    b: shade(base, 0.38),
    c: shade(base, 1.55),
    d: '#8a5a2b',
    e: base,
  };
  let rects = '';
  G[name].forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const col = pal[row[x]];
      if (col) rects += `<rect x="${x}" y="${y}" width="1" height="1" fill="${col}"/>`;
    }
  });
  const svg = `<svg class="px" width="${size}" height="${size}" viewBox="0 0 12 12" shape-rendering="crispEdges" aria-hidden="true">${rects}</svg>`;
  cache.set(key, svg);
  return svg;
}
