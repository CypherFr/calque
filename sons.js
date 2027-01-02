// Les sons : tout est fabriqué ici, sans aucun fichier. Ne connaît ni le dessin ni les gestes.
//   const sons = Sons.create({ actif: prefs.sons });       il s'éveille seul au premier toucher et se tait en arrière-plan
//   sons.trace(Sons.allure(px, ms), pinceau)               à chaque mouvement du doigt ; « gomme » est un pinceau comme un autre
//   sons.silence()                                         au lever du doigt, et quand le trait est abandonné
//   sons.forme(rang, total)                                une forme vient d'être remplie : la rang-ième (à partir de 0) sur total
//   sons.fini(etoiles), sons.clic()                        la mélodie de fin ; un petit toc de bouton
//   sons.pieces(n, retard)                                 n pièces qui tintent
//   sons.actif = false                                     coupe tout, tout de suite
//   sons.volume = .5                                       de 0 à 1
// Aucune méthode ne lève d'erreur : sans Web Audio, le jeu est simplement muet.
(function (root) {
  // Cinq notes qui vont toujours bien ensemble (sol pentatonique), sur deux octaves.
  const GAMME = [392, 440, 493.88, 587.33, 659.26, 783.99, 880, 987.77, 1174.66, 1318.51, 1567.98];
  const MELODIES = [[0, 3], [3, 5], [0, 3, 5], [0, 2, 3, 5, 7]];       // rangs dans la gamme, selon les étoiles
  const ACCORD = [5, 7, 8];
  // Le frottement de chaque pinceau : hauteur du souffle (Hz), largeur du filtre, niveau, part de grain.
  const FROTTE = {
    crayon: [900, .5, .9, .35], stylo: [620, .5, .8, .1], plume: [1000, .5, .8, .25], feutre: [480, .5, 1, .08], surligneur: [460, .5, 1, .05],
    pastel: [700, .45, 1, .4], pinceau: [420, .5, .85, .05], aquarelle: [360, .5, .7, 0], aerographe: [800, .4, .6, 0], gomme: [380, .5, .85, .2]
  };
  const DOUX = .055;                                  // niveau du frottement à pleine vitesse : un souffle grave et feutré, comme un pinceau sur du papier épais, sans le « tss » des aigus
  const borne = v => Math.max(0, Math.min(1, +v || 0));
  // La vitesse 0..1 d'un doigt qui a fait px pixels d'écran en ms millisecondes.
  const allure = (px, ms) => borne(px / Math.max(ms, 4) / .9);
  // La note de la rang-ième forme sur total : elle monte toujours, et reste dans la gamme quel que soit le modèle.
  const degre = (rang, total) => Math.max(0, Math.min(GAMME.length - 1, total > GAMME.length ? Math.round(rang / (total - 1) * (GAMME.length - 1)) : rang));

  // Trois secondes de souffle qui bouclent, l'un lisse, l'autre haché par le grain du papier.
  function souffle(ctx, grain) {
    const n = 3 * ctx.sampleRate | 0, b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0), pas = Math.round(ctx.sampleRate / 190), N = Math.ceil(n / pas);
    const bosses = Array.from({ length: N }, () => Math.random() ** 2 * 1.9);
    // Un bruit brun : chaque instant ressemble au précédent, les aigus s'effacent. Ses deux bouts se rejoignent, la boucle ne s'entend pas.
const m = 2048, s = new Float32Array(n + m); let v = 0; for (let i = 0; i < n + m; i++) { const k = (i / pas | 0) % N, t = i / pas % 1, e = bosses[k] + (bosses[(k + 1) % N] - bosses[k]) * t; v = v * .985 + (Math.random() * 2 - 1) * .11; s[i] = v * (grain ? .55 + .45 * e : 1) * 1.5; }
    d.set(s.subarray(0, n)); for (let i = 0; i < m; i++) { const t = i / m; d[i] = s[i] * t + s[n + i] * (1 - t); } return b;
  }

  // contexte : pour les tests.
  function create({ actif = true, volume = 1, contexte = () => new AudioContext({ latencyHint: 'interactive' }) } = {}) {
    let ctx = null, bus = null, voix = null, lisse, grain, appel = -1e9, vu = -1, compte = 0, dernier = -1;

    // Seul un vrai toucher a le droit de lancer le son sur iPhone.
    function eveille() {
      if (!actif || document.hidden) return;
      try {
        // Après un appel ou une longue pause, iOS laisse parfois un contexte qui se dit en marche mais dont l'heure n'avance plus.
        if (ctx && ctx.state === 'running' && performance.now() - appel > 1500) { if (ctx.currentTime === vu) { ctx.close(); ctx = bus = voix = null; } else { vu = ctx.currentTime; appel = performance.now(); } }
        if (!ctx) {
          if (navigator.audioSession) navigator.audioSession.type = 'ambient';      // se mêle à la musique du téléphone, et respecte le bouton silencieux
          ctx = contexte(); lisse = souffle(ctx, false); grain = souffle(ctx, true); vu = -1; dernier = -1;
        }
        if (ctx.state !== 'running') { appel = performance.now(); ctx.resume()?.catch(() => {}); }
      } catch { ctx = null; }
    }
    function endort() { coupe(); try { ctx?.suspend()?.catch(() => {}); } catch {} }
    // Tout ce qui sonne passe par un même fil : le couper suffit, rien ne reprend au retour.
    function coupe() {
      const b = bus; voix = bus = null; if (!b) return;
      b.gain.setTargetAtTime(0, ctx.currentTime, .012); setTimeout(() => b.disconnect(), 120);
    }
    // Lance f(heure), si le son est en marche ou vient d'être demandé.
    function joue(f) {
      if (!actif || !ctx || document.hidden || (ctx.state !== 'running' && performance.now() - appel > 400)) return;
      try { if (!bus) { bus = ctx.createGain(); bus.gain.value = borne(volume) ** 1.5; bus.connect(ctx.destination); } f(ctx.currentTime); } catch {}
    }
    // Une lame de bois frappée doucement : un son pur, et un éclat plus aigu qui s'éteint aussitôt.
    function note(t, f, force, duree) {
      for (const [k, v, d] of [[1, 1, duree], [3.93, .13, duree * .22]]) {
        const o = ctx.createOscillator(), g = ctx.createGain(), a = g.gain, haut = force * v * Math.min(1, (700 / f) ** .5);      // l'oreille trouve l'aigu plus fort
        o.frequency.value = f * k; a.setValueAtTime(0, t); a.linearRampToValueAtTime(haut, t + .007);
        a.exponentialRampToValueAtTime(haut * .004, t + d); a.linearRampToValueAtTime(0, t + d + .03);
        o.connect(g).connect(bus); o.start(t); o.stop(t + d + .05);
      }
    }
    function lance(pinceau, t) {
      const [f, q, niveau, part] = FROTTE[pinceau] || FROTTE.stylo, sortie = ctx.createGain(), filtre = ctx.createBiquadFilter(), doux = ctx.createBiquadFilter(), sources = [];
      filtre.type = 'bandpass'; filtre.Q.value = q; filtre.frequency.value = f * .8; doux.type = 'lowpass'; doux.frequency.value = Math.min(1800, f * 2); sortie.gain.value = 0;
      for (const [b, k] of [[grain, part], [lisse, 1 - part]]) if (k) {
        const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = b; s.loop = true; g.gain.value = k;
        s.connect(g).connect(filtre); s.start(t, Math.random() * 2.9); sources.push(s);
      }
      filtre.connect(doux).connect(sortie).connect(bus);
      return { pinceau, f, niveau, sortie, filtre, sources, t: -1 };
    }
    function silence() {
      const v = voix; voix = null; if (!v) return;
      try { const t = ctx.currentTime, a = v.sortie.gain; a.cancelScheduledValues(t); a.setTargetAtTime(0, t, .07); for (const s of v.sources) s.stop(t + .6); } catch {}
    }

    for (const e of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) addEventListener(e, eveille, { capture: true, passive: true });
    document.addEventListener('visibilitychange', () => { if (document.hidden) endort(); else if (ctx && actif) ctx.resume()?.catch(() => {}); });
    addEventListener('pagehide', endort);

    return {
      get actif() { return actif; },
      set actif(v) { if (!!v === actif) return; actif = !!v; if (actif) eveille(); else endort(); },
      get volume() { return volume; },
      set volume(v) { volume = borne(v); try { bus?.gain.setTargetAtTime(volume ** 1.5, ctx.currentTime, .03); } catch {} },
      trace(vitesse, pinceau) {
        joue(t => {
          if (voix && voix.pinceau !== pinceau) silence();
          voix ||= lance(pinceau, t); if (voix.t >= 0 && t - voix.t < .02) return;
          const v = borne(vitesse), a = voix.sortie.gain; voix.t = t;
          a.cancelScheduledValues(t); a.setTargetAtTime(DOUX * voix.niveau * v ** .8, t, .07);
          a.setTargetAtTime(0, t + .12, .11);                     // le doigt s'arrête sans se lever : plus de nouvelles, plus de bruit
          voix.filtre.frequency.setTargetAtTime(voix.f * (.85 + .3 * v), t, .12);
        });
      },
      silence,
      forme(rang = compte, total = 0) {
        compte = rang + 1;
        joue(t => { if (t - dernier < .07) return; dernier = t; note(t + .01, GAMME[degre(rang, total)], .15, .7); });
      },
      fini(etoiles = 0) {
        compte = 0; silence();
        joue(t => {
          const air = MELODIES[Math.max(0, Math.min(3, etoiles | 0))], pas = .15;
          air.forEach((n, i) => note(t + .05 + i * pas, GAMME[n], .15, .7));
          if (etoiles >= 3) ACCORD.forEach((n, i) => note(t + .1 + air.length * pas + i * .025, GAMME[n], .11, 1.5));
        });
      },
      // Des pièces qui tombent l'une sur l'autre ; retard : en secondes, pour laisser finir la mélodie.
      pieces(n = 1, retard = 0) { joue(t => { for (let i = 0, k = Math.max(1, Math.min(6, n | 0)); i < k; i++) { note(t + retard + .02 + i * .085, 1318.51, .05, .12); note(t + retard + .06 + i * .085, 1975.53, .06, i === k - 1 ? .5 : .16); } }); },
      clic() { joue(t => note(t + .002, 330, .05, .07)); }
    };
  }

  const api = { create, allure, degre, GAMME };
  if (typeof module !== 'undefined') module.exports = api; else root.Sons = api;
})(this);
