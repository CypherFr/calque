// Les modèles, dans un carré de 100×100. Chaque élément est un trait à faire sans lever le doigt, dans l'ordre.
// Un modèle : identifiant, nom, traits, couleur de chaque trait, puis zones à colorier [chemin, couleur] du fond vers l'avant.
// L'ordre et la forme des traits sont liés aux dessins enregistrés : ne pas les changer.
(function (root) {
  const o = (x, y, r, s = r) => `M${x} ${y - s}A${r} ${s} 0 1 0 ${x} ${y + s}A${r} ${s} 0 1 0 ${x} ${y - s}`;
  const map = (d, f) => d.replace(/(-?[\d.]+) (-?[\d.]+)/g, (_, x, y) => f(+x, +y).map(v => +v.toFixed(2)).join(' '));
  const flip = d => map(d, (x, y) => [100 - x, y]);              // reflet gauche-droite (chemins en M, L, C, Z)
  const both = d => [d, flip(d)];
  const turn = (d, a, cx, cy) => map(d, (x, y) => [cx + x * Math.cos(a) - y * Math.sin(a), cy + x * Math.sin(a) + y * Math.cos(a)]);
  const around = (n, f) => Array.from({ length: n }, (_, i) => f(i / n * 2 * Math.PI, i));

  // Zones : rev retourne un trait (M, L, C), fuse met des traits bout à bout en un seul contour fermé.
  const rev = d => {
    const out = []; let end;
    for (const [, c, a] of d.matchAll(/([MLC])([^MLCZ]*)/g)) {
      const q = a.match(/-?[\d.]+ -?[\d.]+/g), n = c === 'C' ? 3 : 1;
      for (let i = 0; i < q.length; i += n) {
        if (end) out.unshift((n === 3 ? `C${q[i + 1]} ${q[i]} ` : 'L') + end);
        end = q[i + n - 1];
      }
    }
    return 'M' + end + out.join('');
  };
  const fuse = (...l) => l.map((d, i) => i ? d.replace('M', 'L') : d).join('') + 'Z';
  const x = (n, c) => Array(n).fill(c);                          // la même couleur pour n traits

  // Les couleurs de la palette (couleurs.js)
  const noir = '#1e1e24', marron = '#7d4a2b', beige = '#f0b58a', rouge = '#e2302b', orange = '#ff861c', jaune = '#ffc914',
    vertClair = '#7fc442', vert = '#1c8a4c', turquoise = '#16b1c0', bleu = '#1d43d8', violet = '#7a3dc2', rose = '#ff6cad',
    blanc = '#ffffff', grisClair = '#cdd2da', gris = '#747b8a', ciel = '#a3dcf8', nuit = '#16225e', bordeaux = '#8e1538',
    peau = '#ffdcc2', chocolat = '#4a2b1b', ocre = '#c47a08', sapin = '#0d5238', rosePale = '#ffc2da', lilas = '#c6acf0';

  const list = [
    ['coeur', 'Cœur', [
      'M50 27C47 18 40 13 31 13 20 13 10 21 10 34 10 50 22 64 50 84',
      'M50 27C53 18 60 13 69 13 80 13 90 21 90 34 90 50 78 64 50 84'],
      x(2, bordeaux),
      s => [[s[0] + s[1], rouge]]],
    ['lune', 'Lune', [
      'M60 10C34 6 12 26 12 50 12 74 32 92 54 90 70 89 82 80 88 66', 'M88 66C64 74 42 58 44 38 45 26 51 16 60 10',
      'M23 50C25 54 30 54 32 50', 'M30 66C34 69 38 69 41 66'],
      [ocre, ocre, marron, marron],
      s => [[fuse(s[0], s[1]), jaune]]],
    ['etoile', 'Étoile', around(5, a => turn('M-10.6 -14.6L0 -44 10.6 -14.6', a, 50, 53)),
      x(5, orange),
      s => [[fuse(...s), jaune]]],
    ['maison', 'Maison', [
      'M10 50L50 14 90 50', 'M20 42L20 88 80 88 80 42', 'M42 88L42 64 58 64 58 88', o(54, 77, 1.3),
      'M27 54L37 54 37 65 27 65Z', 'M63 54L73 54 73 65 63 65Z', 'M66 28L66 14 76 14 76 37'],
      [bordeaux, marron, chocolat, chocolat, bleu, bleu, bordeaux],
      s => [
      [s[6] + 'Z', orange], ['M20 42L20 88 80 88 80 42Z', peau], ['M10 50L50 14 90 50 80 42 20 42Z', rouge],
      [s[2] + 'Z', marron], [s[3], jaune], [s[4], ciel], [s[5], ciel]]],
    ['poisson', 'Poisson', [
      'M10 50C24 26 56 24 74 47', 'M10 50C24 76 56 78 74 53', 'M74 47C80 42 86 34 93 31 88 44 88 56 93 69 86 66 80 58 74 53',
      o(27, 45, 2.8), 'M37 34C43 44 43 56 37 66', 'M42 31.5C48 17 60 17 67 23 64 28 63 33 64 38',
      'M50 51C56 45 63 46 66 51 62 57 55 57 50 51', 'M13 54C16 57 20 57 23 55'],
      [bordeaux, bordeaux, bordeaux, noir, bordeaux, bordeaux, bordeaux, bordeaux],
      s => [[s[5] + 'Z', jaune], [s[2] + 'Z', jaune], [fuse(s[0], rev(s[1])), orange], [s[3], noir], [s[6], jaune]]],
    ['champignon', 'Champignon', [
      'M12 52C12 26 30 12 50 12 70 12 88 26 88 52', 'M12 52C24 61 76 61 88 52', 'M38 58C40 68 38 78 34 88',
      'M62 58C60 68 62 78 66 88', 'M34 88C44 94 56 94 66 88', o(32, 35, 6, 5), o(55, 26, 5), o(70, 41, 5.5, 4.5)],
      [bordeaux, bordeaux, marron, marron, marron, ...x(3, bordeaux)],
      s => [[fuse(s[2], s[4], rev(s[3])), peau], [fuse(s[0], rev(s[1])), rouge], ...s.slice(5).map(d => [d, peau])]],
    ['glace', 'Glace', [
      'M24 48C20 28 34 14 50 14 66 14 80 28 76 48',
      'M24 48C28 56 34 56 37 49 41 57 47 57 50 49 53 57 59 57 63 49 66 56 72 56 76 48',
      'M29 54L50 95 71 54', 'M37 55L60 75', 'M63 55L40 75', o(50, 8.5, 5.5)],
      [bordeaux, bordeaux, marron, marron, marron, bordeaux],
      s => [['M26.4 49L50 95 73.6 49Z', beige], [fuse(s[0], rev(s[1])), rose], [s[5], rouge]]],
    ['fleur', 'Fleur', [
      o(50, 35, 8), ...around(6, a => turn('M-4 -7.6C-14 -18 -11 -30 0 -30 11 -30 14 -18 4 -7.6', a, 50, 35)),
      'M50 66C52 76 49 87 50 98', 'M50.5 86C40 88 31 82 27 72 38 71 47 76 50.5 86', 'M50 91C60 92 69 86 72 77 62 77 53 81 50 91'],
      [ocre, ...x(6, violet), vert, vert, vert],
      s => [...s.slice(1, 7).map(d => [d + 'Z', rose]), [s[0], jaune], [s[8], vertClair], [s[9], vertClair]]],
    ['voilier', 'Voilier', [
      'M12 68L88 68 76 85 24 85Z', 'M50 68L50 6', 'M54 14C74 28 82 46 84 62L54 62Z', 'M46 22C34 34 26 48 22 62L46 62Z',
      'M50 6L62 9.5 50 13', 'M8 94C15 89 22 89 29 94 36 99 43 99 50 94 57 89 64 89 71 94 78 99 85 99 92 94'],
      [chocolat, chocolat, bordeaux, ocre, nuit, bleu],
      s => [[s[5] + 'L92 100 8 100Z', turquoise], [s[0], marron], [s[2], rouge], [s[3], jaune], [s[4] + 'Z', bleu]]],
    ['soleil', 'Soleil', [
      o(50, 50, 21), ...around(8, (a, i) => turn(i % 2 ? 'M0 -28L0 -38' : 'M0 -28L0 -45', a, 50, 50)),
      o(43, 47, 1.8), o(57, 47, 1.8), 'M41 55C45 62 55 62 59 55'],
      [...x(9, orange), marron, marron, marron],
      s => [[s[0], jaune], [s[9], marron], [s[10], marron]]],
    ['baleine', 'Baleine', [
      'M8 56C8 38 26 29 44 31 60 33 66 48 77 47', 'M77 47C82 43 80 34 71 29 79 25 86 28 88 34 90 27 95 23 100 25 99 36 93 44 88 49',
      'M88 49C86 70 68 82 44 82 22 82 8 72 8 56', 'M9 61C22 71 38 70 49 60', o(29, 50, 2.2),
      'M46 70C43 78 47 87 56 89 59 82 58 75 54 70', 'M37 25C37 16 32 10 24 13', 'M37 25C37 15 43 9 51 13'],
      [nuit, nuit, nuit, nuit, nuit, nuit, bleu, bleu],
      s => [[fuse(s[0], s[1], s[2]), turquoise], [s[4], nuit], [s[5] + 'Z', ciel]]],
    ['lapin', 'Lapin', [
      'M39 42C26 22 25 4 34 4 43 4 47 22 46 39', 'M54 39C53 22 57 4 66 4 75 4 74 22 61 42', 'M46 39C49 38.4 51 38.4 54 39',
      'M39 42C19 48 18 84 50 85 82 84 81 48 61 42', ...both('M38 33C33 23 32 12 35 11 39 11 41 24 41 33'),
      o(38, 59, 2.8), o(62, 59, 2.8), 'M46 66C48 64 52 64 54 66 53 69 51 70 50 70 49 70 47 69 46 66Z',
      ...both('M50 70C49 77 43 77 40 73')],
      [gris, gris, gris, gris, rose, rose, noir, noir, bordeaux, chocolat, chocolat],
      s => [
      [s[0] + 'Z', grisClair], [s[1] + 'Z', grisClair], [fuse(s[3], rev(s[2])), grisClair], [s[4] + 'Z', rosePale], [s[5] + 'Z', rosePale],
      [s[6], noir], [s[7], noir], [s[8], rose]]],
    ['voiture', 'Voiture', [
      'M22 45L34 27 63 27 77 45', 'M77 45C88 46 93 50 93 57L93 67 84 67', 'M22 45C12 46 7 49 7 56L7 67 16 67', 'M38 67L62 67',
      o(27, 68, 11), o(73, 68, 11), o(27, 68, 4), o(73, 68, 4), 'M31 45L38.5 33 48 33 48 45Z', 'M53 33L60 33 68 45 53 45Z', 'M54 53L60 53'],
      [bordeaux, bordeaux, bordeaux, bordeaux, ...x(4, noir), nuit, nuit, bordeaux],
      s => [
      [fuse(rev(s[2]), s[0], s[1]), rouge], [s[4], gris], [s[5], gris], [s[6], grisClair], [s[7], grisClair], [s[8], ciel], [s[9], ciel]]],
    ['fusee', 'Fusée', [
      'M50 5C34 20 30 44 34 72', 'M50 5C66 20 70 44 66 72', 'M34 72L66 72', 'M39 20C46 24 54 24 61 20', o(50, 41, 8.5), o(50, 41, 5),
      ...both('M32 52C22 58 17 70 19 83L34 72'), 'M40 72C36 86 46 88 50 98 54 88 64 86 60 72'],
      [nuit, nuit, nuit, bordeaux, nuit, nuit, bordeaux, bordeaux, rouge],
      s => [
      [s[8] + 'Z', jaune], [s[6], rouge], [s[7], rouge], [fuse(rev(s[0]), s[1]), grisClair], [fuse('M39 20C41.8 14.4 45.4 9.3 50 5C54.6 9.3 58.2 14.4 61 20', rev(s[3])), rouge],
      [s[4], gris], [s[5], ciel]]],
    ['papillon', 'Papillon', [
      o(50, 52, 3.5, 20), ...both('M47 42C38 18 14 9 9 22 5 36 22 54 46.5 52'), ...both('M46.5 54C28 54 15 66 20 79 26 90 44 80 47 62'),
      ...both('M48.5 32C47 24 42 18 35 17'), ...both('M25 24C19 24 17 33 23 37 30 40 35 34 32 28 31 25 28 24 25 24Z'),
      ...both('M31 65C26 66 25 73 30 75 35 76 38 70 35 66 34 65 32 65 31 65Z')],
      [chocolat, ...x(4, violet), chocolat, chocolat, ...x(4, violet)],
      s => [
      [s[1] + 'Z', rose], [s[2] + 'Z', rose], [s[3] + 'Z', lilas], [s[4] + 'Z', lilas], [s[7], jaune], [s[8], jaune],
      [s[9], ciel], [s[10], ciel], [s[0], marron]]],
    ['arbre', 'Arbre', [
      'M42 94C45 84 45 74 43 63', 'M58 94C55 84 55 74 57 63', 'M43 63C30 72 13 62 18 48 5 40 13 21 29 24',
      'M29 24C32 6 62 3 70 20', 'M70 20C87 18 95 38 82 48 88 62 70 72 57 63', 'M43 63C47 67 53 67 57 63',
      o(33, 42, 4), o(54, 27, 4), o(66, 48, 4), 'M22 94L78 94'],
      [chocolat, chocolat, ...x(4, vert), ...x(3, bordeaux), vert],
      s => [
      ['M22 94L78 94 78 99 22 99Z', vertClair], [fuse(s[0], s[5], rev(s[1])), marron], [fuse(s[2], s[3], s[4], rev(s[5])), vertClair],
      ...s.slice(6, 9).map(d => [d, rouge])]],
    ['chat', 'Chat', [
      'M23 42L21 11 40 24', 'M40 24C46 22 54 22 60 24', 'M60 24L79 11 77 42', 'M23 42C15 60 28 82 50 82 72 82 85 60 77 42',
      o(37, 49, 4, 6), o(63, 49, 4, 6), 'M46 60L54 60 50 65Z', ...both('M50 65C50 72 42 73 39 68'),
      ...both('M29 62L8 57'), ...both('M29 67L9 71')],
      [...x(4, marron), noir, noir, bordeaux, ...x(6, chocolat)],
      s => [[fuse(s[0], s[1], s[2], rev(s[3])), orange], [s[4], vertClair], [s[5], vertClair], [s[6], rose]]],
    ['chien', 'Chien', [
      'M30 28C37 17 63 17 70 28', ...both('M30 28C16 22 7 40 13 58 17 67 26 63 28 52'), 'M28 52C26 73 36 86 50 86 64 86 74 73 72 52',
      o(40, 45, 3), o(60, 45, 3), 'M42 58C44 54 56 54 58 58 57 64 52 66 50 66 48 66 43 64 42 58Z',
      ...both('M50 66C50 74 41 76 37 70'), 'M45 74C44 84 56 84 55 74', ...both('M36 37C38 35 41 35 43 37')],
      [...x(4, chocolat), noir, noir, noir, chocolat, chocolat, bordeaux, chocolat, chocolat],
      s => [
      [s[1] + 'Z', marron], [s[2] + 'Z', marron], [fuse(s[0], rev(s[3])), beige], [s[4], noir], [s[5], noir], [s[6], noir], [s[9] + 'C52 73 50 70 50 66 50 70 48 73 45 74Z', rose]]],
    ['tortue', 'Tortue', [
      'M14 64C14 40 30 26 46 26 62 26 76 40 76 64', 'M14 64L76 64', 'M74 52C78 39 96 40 96 53 96 64 86 66 76 64', o(87, 51, 2),
      'M90 59C92 60 94 59 95 57', 'M22 64L22 76 34 76 34 64', 'M56 64L56 76 68 76 68 64', 'M14 62C9 62 6 66 3 70 9 71 12 69 15 64',
      'M36 64L28 52 36 39 54 39 62 52 54 64', 'M36 39L31 31', 'M54 39L60 31', 'M28 52L16 52', 'M62 52L74 52'],
      [chocolat, chocolat, vert, noir, sapin, vert, vert, vert, ...x(5, chocolat)],
      s => [
      [s[7] + 'Z', vertClair], [s[5] + 'Z', vertClair], [s[6] + 'Z', vertClair], [s[2] + 'Z', vertClair], [s[0] + 'Z', ocre], [s[8] + 'Z', jaune],
      [s[3], noir]]],
    ['visage', 'Visage', [
      'M29 40C28 66 38 82 50 82 62 82 72 66 71 40', ...both('M29 47C22 44 22 58 30 60'),
      'M27 47C12 18 34 4 54 7 76 8 86 26 73 47', 'M29 40C40 38 52 30 56 21 58 31 64 37 71 40',
      ...both('M34 46C37 43 42 43 45 45'), ...both('M34 53C37 49 43 49 46 53 43 56 37 56 34 53Z'), o(40.3, 52.4, 2), o(59.7, 52.4, 2),
      'M50 53C49 58 46 61 47 63 48 65 52 65 53 63', 'M41 70C45 68 48 68 50 69 52 68 55 68 59 70', 'M41 70C46 77 54 77 59 70',
      ...both('M42 80C42 90 34 92 26 97')],
      [marron, marron, marron, chocolat, chocolat, chocolat, chocolat, ...x(4, chocolat), marron, bordeaux, bordeaux, marron, marron],
      s => [
      [fuse(rev(s[14]), s[15]), beige], [s[3] + 'Z', marron], [s[1] + 'Z', beige], [s[2] + 'Z', beige], [fuse(s[0], rev(s[4])), beige],
      [s[7], blanc], [s[8], blanc], [s[9], chocolat], [s[10], chocolat], [fuse(s[12], rev(s[13])), rouge]]],
  ];
  const models = list.map(([id, name, strokes, ink, zones]) => ({ id, name, strokes, ink, zones: zones(strokes) }));
  if (typeof module !== 'undefined') module.exports = { models }; else root.MODELS = models;
})(this);
