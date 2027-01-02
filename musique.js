// La musique : une boîte à musique lente et douce, composée au fur et à mesure, sans aucun fichier. Elle est dans le ton des bruitages (sol pentatonique).
//   const musique = Musique.create({ actif, volume });     elle commence au premier toucher, et se tait en arrière-plan
//   musique.actif = false ; musique.volume = .5            tout de suite, en fondu
//   Musique.mesure(n)                                      les notes de la n-ième mesure : [{ t, d, f, force, sorte }], t et d en temps
// Aucune méthode ne lève d'erreur : sans Web Audio, le jeu se joue sans musique.
(function (root) {
  const TEMPO = 66, TEMPS = 60 / TEMPO, PAR = 4;      // battements par minute ; secondes par temps ; temps par mesure
  const NOTES = [293.66, 329.63, 392, 440, 493.88, 587.33, 659.26, 783.99, 880, 987.77];      // ré mi sol la si, sur deux octaves
  // Les accords, du grave à l'aigu, et les notes de la gamme qui s'y posent le mieux.
  const ACCORDS = [
    { nappe: [98, 196, 293.66, 493.88], bonnes: [0, 2, 4, 5, 7, 9] }, { nappe: [82.41, 196, 246.94, 329.63], bonnes: [1, 2, 4, 6, 7, 9] },
    { nappe: [130.81, 196, 329.63, 392], bonnes: [1, 2, 3, 6, 7, 8] }, { nappe: [146.83, 220, 293.66, 440], bonnes: [0, 3, 5, 8] }
  ];
  const SUITE = [0, 1, 2, 3, 0, 1, 2, 0];
  // Des rythmes de mélodie, en temps ; on souffle dans le dernier.
  const RYTHMES = [[0, 1, 1.5, 2, 3], [0, 1.5, 2, 3], [.5, 1, 2, 2.5, 3], [0, 2, 3], [0, 2]];
  // Toujours le même hasard pour la même graine : une phrase peut revenir.
  const hasard = g => () => { g = g + 0x6d2b79f5 | 0; let t = Math.imul(g ^ g >>> 15, 1 | g); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

  function mesure(n) {
    const out = [], partie = Math.floor(n / 8), i = n % 8, { nappe, bonnes } = ACCORDS[SUITE[i]];
    nappe.forEach((f, k) => out.push({ t: 0, d: PAR + .6, f, force: k ? .5 : .8, sorte: 'nappe' }));
    if (partie % 4 === 3 && i < 4) return out;                                   // de temps en temps, la mélodie se repose
    const phrase = [0, 1, 0, 2][i >> 1], r = hasard(97 * (partie - partie % 2) + 13 * phrase + (i & 1)), rythme = i === 7 ? RYTHMES[4] : RYTHMES[Math.floor(r() * 4)]; let rang = bonnes[Math.floor(r() * bonnes.length)];
    rythme.forEach((t, k) => {
      // On marche par petits pas, et l'on se pose sur une note de l'accord aux temps forts.
      if (k) rang = Math.max(0, Math.min(NOTES.length - 1, rang + [-2, -1, -1, 1, 1, 2][Math.floor(r() * 6)])); if (t % 2 === 0) rang = bonnes.reduce((a, b) => Math.abs(b - rang) < Math.abs(a - rang) ? b : a);
      if (i === 7 && k === rythme.length - 1) rang = 2;
      out.push({ t, d: 2.2, f: NOTES[rang], force: t === 0 ? .8 : .45 + r() * .25, sorte: 'boite' });
    });
    return out;
  }

  const borne = v => Math.max(0, Math.min(1, +v || 0)), NIVEAU = .34;
  // contexte : pour les tests.
  function create({ actif = true, volume = .5, contexte = () => new AudioContext({ latencyHint: 'playback' }) } = {}) {
    let ctx = null, sortie = null, entree = null, n = 0, prochaine = 0, horloge = 0, fin = 0;
    const gain = () => NIVEAU * borne(volume) ** 1.5;

    // Une petite salle : l'écho d'un bruit qui s'éteint.
    function salle() {
      const c = ctx.createConvolver(), l = ctx.sampleRate * 1.7 | 0, b = ctx.createBuffer(1, l, ctx.sampleRate), r = Math.random;
      { const d = b.getChannelData(0); let e = 1; const u = Math.exp(-5.5 / l); for (let i = 0; i < l; i++) { d[i] = (r() * 2 - 1) * e; e *= u; } } c.buffer = b; return c;
    }
    function branche() {
      sortie = ctx.createGain(); sortie.gain.value = 0; sortie.connect(ctx.destination); entree = ctx.createGain(); const doux = ctx.createBiquadFilter(), echo = ctx.createGain(); doux.type = 'lowpass'; doux.frequency.value = 2600; echo.gain.value = .35;
      entree.connect(doux); doux.connect(sortie); const s = salle(); doux.connect(s).connect(echo).connect(sortie);
    }
    function pose({ f, force, sorte }, t, d) {
      const nappe = sorte === 'nappe', g = ctx.createGain(), a = g.gain, haut = force * (nappe ? .075 : .26 * Math.min(1, (500 / f) ** .4)); g.connect(entree);
      a.setValueAtTime(0, t);
      if (nappe) { a.linearRampToValueAtTime(haut, t + 1.3); a.setValueAtTime(haut, t + d - 1.5); a.linearRampToValueAtTime(0, t + d); }
      else { a.linearRampToValueAtTime(haut, t + .012); a.exponentialRampToValueAtTime(haut * .003, t + d); a.linearRampToValueAtTime(0, t + d + .04); }
      for (const [k, v, type] of nappe ? [[1, 1, 'sine'], [1.003, .6, 'triangle']] : [[1, 1, 'sine'], [2, .22, 'sine'], [4.02, .05, 'sine']]) { const o = ctx.createOscillator(), h = ctx.createGain(); o.type = type; o.frequency.value = f * k; h.gain.value = v; o.connect(h).connect(g); o.start(t); o.stop(t + d + .06); }
    }
    // Les mesures sont posées un peu à l'avance : un téléphone occupé à dessiner ne fait pas trébucher la musique.
    function avance() {
      if (!ctx || !sortie) return; const t = ctx.currentTime; if (prochaine < t) prochaine = t + .15;
      while (prochaine < t + 2.5) { for (const q of mesure(n)) pose(q, prochaine + q.t * TEMPS, q.d * TEMPS); n++; prochaine += PAR * TEMPS; }
    }
    function monte() { sortie.gain.cancelScheduledValues(ctx.currentTime); sortie.gain.setTargetAtTime(gain(), ctx.currentTime, .6); }
    function joue() {
      if (!actif || !borne(volume) || (root.document?.hidden)) return;
      try {
        if (!ctx) { if (root.navigator?.audioSession) navigator.audioSession.type = 'ambient'; ctx = contexte(); }
        clearTimeout(fin); fin = 0; if (ctx.state !== 'running') ctx.resume()?.catch(() => {});
        if (!sortie) { branche(); prochaine = 0; } monte(); if (!horloge) { horloge = setInterval(avance, 500); avance(); }
      } catch { ctx = null; }
    }
    // Un fondu, puis plus rien ne tourne : la batterie dit merci.
    function tais(vite) {
      clearInterval(horloge); horloge = 0; if (!ctx || !sortie) return; const s = sortie; sortie = entree = null;
      try { s.gain.cancelScheduledValues(ctx.currentTime); s.gain.setTargetAtTime(0, ctx.currentTime, vite ? .02 : .15); fin = setTimeout(() => { s.disconnect(); if (!sortie) ctx.suspend()?.catch(() => {}); }, vite ? 120 : 900); } catch {}
    }
    // Sur iPhone, seul un vrai toucher peut lancer le son.
    const eveille = () => { if (actif && (!horloge || ctx?.state !== 'running')) joue(); };
    if (root.addEventListener) {
      for (const e of ['pointerup', 'touchend', 'click', 'keydown']) addEventListener(e, eveille, { capture: true, passive: true });
      document.addEventListener('visibilitychange', () => { if (document.hidden) tais(true); else if (ctx) joue(); }); addEventListener('pagehide', () => tais(true));
    }
    return {
      get actif() { return actif; }, set actif(v) { if (!!v === actif) return; actif = !!v; actif ? joue() : tais(); },
      get volume() { return volume; }, set volume(v) { volume = borne(v); if (!actif) return; if (!volume) tais(); else if (sortie) { sortie.gain.cancelScheduledValues(ctx.currentTime); sortie.gain.setTargetAtTime(gain(), ctx.currentTime, .05); } else joue(); },
      avance
    };
  }

  const api = { create, mesure, TEMPS, PAR, NOTES };
  if (typeof module !== 'undefined') module.exports = api; else root.Musique = api;
})(typeof window === 'undefined' ? globalThis : window);
