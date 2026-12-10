/* =====================================================================
   Cockpit granulés · export PDF de la grille tarifaire (A4 paysage, texte vectoriel, Poppins)
   Reprend le modèle de la grille Hympyr Energies (outil hym_grille_tarifaire) :
   logo en haut à gauche, pastille « document interne · confidentiel », titre, encadré de date à droite,
   bandeaux de famille, cartes produits, cellules de prix TTC (HT en dessous), zone de prise de commande, pied de page.
   Charte Hympyr Granulés : Brun écorce #3D2408, Orange action #98612A, Orange granulé #CB7A28, Matière #EEE2D0,
   fond Craie. Pas de code couleur propre aux palettes ou au vrac (demande de Quentin, 30/11/2026).
   Variations : comparées à la dernière grille Hympyr archivée dans l'historique avant la date d'effet
   (vert = hausse, rouge = baisse, même convention que la grille Energies).
   Remplace l'ancien export A4 portrait d'exports.js (APP.exporterPdfGrille).
   ===================================================================== */
(function () {
  'use strict';
  var APP = window.APP, H = APP.H, S = APP.store;
  var JSPDF = 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js';
  var FONTS = 'https://cdn.jsdelivr.net/gh/google/fonts@main/ofl/poppins/';
  var MARQUE = 'Hympyr Granulés';
  var TITRE = 'Grille Tarifaire - ' + MARQUE;
  var K = { deep: '#3D2408', action: '#98612A', accent: '#CB7A28', matiere: '#EEE2D0', graphite: '#1D2226', gris: '#5B636A', filet: '#DEDCD5', craie: '#F5F4F0', blanc: '#FFFFFF',
    hausse: '#1E9E5A', baisse: '#D93B3B', neutre: '#8A9096' };
  var W = 297, Hp = 210, M = 12;
  var SACS = H.CONFIG.SACS_PALETTE, KG_SAC = H.CONFIG.KG_SAC;   // palette de 72 sacs de 15 kg

  var cache = {};
  function b64(buf) { var s = '', a = new Uint8Array(buf); for (var i = 0; i < a.length; i += 0x8000) s += String.fromCharCode.apply(null, a.subarray(i, i + 0x8000)); return btoa(s); }
  function charger() {
    if (window.jspdf) return Promise.resolve();
    return new Promise(function (ok, ko) { var s = document.createElement('script'); s.src = JSPDF; s.crossOrigin = 'anonymous'; s.onload = ok; s.onerror = function () { ko(new Error('Bibliothèque PDF indisponible (connexion ?).')); }; document.head.appendChild(s); });
  }
  function police(f) {
    if (cache[f] !== undefined) return Promise.resolve(cache[f]);
    return fetch(FONTS + f).then(function (r) { if (!r.ok) throw 0; return r.arrayBuffer(); }).then(function (b) { return (cache[f] = b64(b)); }, function () { return (cache[f] = null); });
  }
  /* Logo SVG (intégré dans la page au build) -> PNG haute définition : jsPDF n'intègre pas le SVG */
  function logo() {
    if (cache.logo !== undefined) return Promise.resolve(cache.logo);
    var src = window.HYM_LOGO_PDF || ((document.querySelector('img.logo[alt]') || {}).src) || '';
    if (!src) return Promise.resolve(cache.logo = null);
    return new Promise(function (res) {
      var im = new Image();
      im.onload = function () {
        try {
          var r = (im.naturalWidth || 2782) / (im.naturalHeight || 457), w = 1600, h = Math.round(w / r);
          var c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(im, 0, 0, w, h);
          cache.logo = { data: c.toDataURL('image/png'), r: r };
        } catch (e) { cache.logo = null; }
        res(cache.logo);
      };
      im.onerror = function () { res(cache.logo = null); };
      im.src = src;
    });
  }
  function rgb(h) { return h.replace('#', '').match(/../g).map(function (x) { return parseInt(x, 16); }); }
  function teinte(h, p) { return '#' + rgb(h).map(function (v) { return Math.round(255 - (255 - v) * p).toString(16).padStart(2, '0'); }).join(''); }
  // espaces insécables du format français -> espace simple (absents de certaines polices PDF)
  function txt(s) { return String(s === null || s === undefined ? '' : s).replace(/[  ]/g, ' '); }
  function euro(n) { return txt(H.eur(n)); }
  function nomProduit(k) { return /^piveteau$/i.test(String(k).trim()) ? 'Piveteau Bois' : k; }

  /* Dernière grille Hympyr archivée avant la date d'effet : base des variations (null si aucune) */
  function grillePrecedente(e) {
    var d0 = H.dateIso(e.date_grille), lignes = (e.historique || []).filter(function (l) { return l.type_acteur === 'Interne' && /^hympyr/i.test(l.acteur || '') && l.date && l.date < d0; });
    if (!lignes.length) return null;
    var d = lignes.reduce(function (m, l) { return l.date > m ? l.date : m; }, '');
    var p = { date: d, palettes: {}, vrac: {} };
    lignes.filter(function (l) { return l.date === d; }).forEach(function (l) {
      if (l.conditionnement === 'Palette') p.palettes[l.produit] = Number(l.prix_ttc);
      else if (l.conditionnement === 'Vrac' && l.palier_t !== null) p.vrac[Number(l.palier_t)] = Number(l.prix_ttc);
    });
    return p;
  }

  function construire(e) {
    var prec = grillePrecedente(e);
    return charger().then(function () {
      return Promise.all(['Poppins-Regular.ttf', 'Poppins-SemiBold.ttf', 'Poppins-Bold.ttf'].map(police).concat([logo()]));
    }).then(function (res) {
      var J = window.jspdf.jsPDF, doc = new J({ unit: 'mm', format: 'a4', orientation: 'landscape', compress: true });
      doc.setProperties({ title: TITRE, subject: 'Grille tarifaire granulés de bois en vigueur à partir du ' + H.dateFr(e.date_grille) + ' · document interne et confidentiel', author: MARQUE, creator: 'Cockpit granulés Hympyr' });

      // Poppins si disponible, sinon Helvetica (le PDF reste lisible hors ligne)
      var F = 'helvetica', lg = res[3];
      if (res[0] && res[1] && res[2]) {
        doc.addFileToVFS('P-r.ttf', res[0]); doc.addFont('P-r.ttf', 'Poppins', 'normal');
        doc.addFileToVFS('P-sb.ttf', res[1]); doc.addFont('P-sb.ttf', 'Poppins', 'semibold');
        doc.addFileToVFS('P-b.ttf', res[2]); doc.addFont('P-b.ttf', 'Poppins', 'bold');
        F = 'Poppins';
      }
      function font(style, size, color) { doc.setFont(F, F === 'helvetica' && style === 'semibold' ? 'bold' : style); doc.setFontSize(size); doc.setTextColor.apply(doc, rgb(color || K.graphite)); }
      function fill(c) { doc.setFillColor.apply(doc, rgb(c)); }
      function stroke(c, w) { doc.setDrawColor.apply(doc, rgb(c)); doc.setLineWidth(w || .2); }
      function box(x, y, w, h, rr, c, line) { fill(c); if (line) { stroke(line[0], line[1]); doc.roundedRect(x, y, w, h, rr, rr, 'FD'); } else doc.roundedRect(x, y, w, h, rr, rr, 'F'); }
      /* Variation : pastille verte (hausse), rouge (baisse), grise (inchangé), centrée en (cx, y) */
      function variation(cx, y, delta, largeur) {
        if (delta === null || isNaN(delta)) return;
        delta = H.r2(delta);
        var up = delta > 0, down = delta < 0, coul = up ? K.hausse : down ? K.baisse : K.neutre;
        var lib = up ? '+' + euro(delta) : down ? '−' + euro(-delta) : 'Inchangé';
        var ts = 6.2; font('semibold', ts, K.blanc);
        while (largeur && doc.getTextWidth(lib) + 8 > largeur && ts > 4.4) { ts -= .2; font('semibold', ts, K.blanc); }
        var w = doc.getTextWidth(lib) + 8, h = 4.4, x = cx - w / 2;
        box(x, y, w, h, 2.2, coul); fill(K.blanc);
        var ax = x + 3, ay = y + h / 2;
        if (up) doc.triangle(ax - 1.4, ay + .9, ax + 1.4, ay + .9, ax, ay - 1.1, 'F');
        else if (down) doc.triangle(ax - 1.4, ay - .9, ax + 1.4, ay - .9, ax, ay + 1.1, 'F');
        else { doc.rect(ax - 1.3, ay - .8, 2.6, .5, 'F'); doc.rect(ax - 1.3, ay + .3, 2.6, .5, 'F'); }
        doc.text(lib, x + 5.2, ay + 1.05);
      }
      /* Bandeau de famille (Brun écorce), comme FIOUL / GNR sur la grille Energies */
      function bandeau(x, y, w, titre, detail) {
        box(x, y, w, 8.5, 2.6, K.deep);
        font('bold', 9.6, K.blanc); doc.text(titre, x + 4, y + 5.9, { charSpace: .5 });
        if (detail) { var tw = doc.getTextWidth(titre) + titre.length * .5; font('normal', 6.8, K.matiere); doc.text(txt(detail), x + 4 + tw + 5, y + 5.8); }
      }
      function libelle(x, y, w, h, t1, t2) {
        box(x, y, w, h, 2.6, K.blanc, [K.filet, .25]);
        font('bold', 8.6, K.deep); doc.text(t1, x + 4, y + h / 2 + (t2 ? .1 : 1.2));
        if (t2) { font('normal', 6.2, K.gris); doc.text(txt(t2), x + 4, y + h / 2 + 3.9); }
      }
      /* Cellule de prix : TTC mis en valeur, HT lisible dessous, ligne d'aide et variation éventuelles */
      /* Texte centré qui tient dans sa largeur : la taille baisse jusqu'à `min` (pas de débord, quel que soit le nombre de colonnes) */
      function ajuste(t, style, taille, largeur, min) { var s = taille; font(style, s); while (doc.getTextWidth(t) > largeur && s > (min || 4.5)) { s -= .2; font(style, s); } return s; }
      function centre(t, cx, y, style, taille, couleur, largeur, min) {
        var s = taille; font(style, s, couleur);
        while (doc.getTextWidth(t) > largeur && s > (min || 4.5)) { s -= .2; font(style, s, couleur); }
        doc.text(t, cx, y, { align: 'center' });
      }
      /* Cellule de prix : TTC mis en valeur, HT lisible dessous, ligne d'aide et variation éventuelles */
      function prix(x, y, w, h, ttc, ht, aide, delta, grand, tailles) {
        box(x, y, w, h, 2.6, teinte(K.matiere, .55));
        fill(K.accent); doc.roundedRect(x + 1.3, y + 2.2, 1.1, h - 4.4, .55, .55, 'F');   // filet Orange granulé
        var lu = w - 3.8, cx = x + 2.8 + lu / 2, top = y + (grand ? 7.6 : 6.4);   // largeur utile : à droite du filet
        centre(euro(ttc), cx, top, 'bold', tailles ? tailles[0] : grand ? 13.6 : 10.4, K.deep, lu);
        centre('HT ' + euro(ht), cx, top + (grand ? 4.4 : 3.7), 'bold', tailles ? tailles[1] : grand ? 7.8 : 6.6, K.graphite, lu);
        if (aide) centre(txt(aide), cx, top + (grand ? 8.4 : 7.2), 'normal', grand ? 6.4 : 5.8, K.gris, lu);
        if (delta !== undefined && delta !== null) variation(cx, y + h - 6, delta, lu);
      }

      var tm = Number(e.tva_march), tl = Number(e.tva_livr);

      // fond Craie (charte : remplace le blanc pur des grands aplats) et halo orange discret en haut à gauche
      fill(K.craie); doc.rect(0, 0, W, Hp, 'F');
      fill(teinte(K.accent, .08)); doc.circle(-6, -10, 60, 'F');
      fill(teinte(K.accent, .13)); doc.circle(-14, -18, 44, 'F');

      /* ---------- 1. en-tête ---------- */
      var lh = 11, lw = lg ? lh * lg.r : 66;
      if (lg) doc.addImage(lg.data, 'PNG', M, M, lw, lh);
      else { font('bold', 16, K.deep); doc.text('HYMPYR GRANULÉS', M, M + 8); }

      font('semibold', 6.4, K.blanc);
      var conf = 'DOCUMENT INTERNE · CONFIDENTIEL', cwr = doc.getTextWidth(conf) + conf.length * .28 + 10;
      box(M + lw + 6, M + 2.6, cwr, 5.8, 2.9, K.deep);
      fill(K.accent); doc.circle(M + lw + 9.2, M + 5.5, .9, 'F');
      doc.text(conf, M + lw + 11.4, M + 6.6, { charSpace: .28 });

      font('bold', 17, K.deep); doc.text(TITRE, M, M + 22);
      font('semibold', 8.6, K.action); doc.text('TARIFS TTC · GRANULÉS DE BOIS EN PALETTE ET EN VRAC', M, M + 27.6, { charSpace: .2 });
      font('normal', 7.8, K.gris);
      doc.text(txt('Prix en € · HT = TTC ÷ ' + H.dec(1 + tm, 2) + ' · TVA marchandise ' + H.tauxFmt(tm) + ', TVA livraison ' + H.tauxFmt(tl)), M, M + 32);

      // date d'effet : encadré distinctif, en haut à droite
      var pw = 74, ph = 31, px = W - M - pw, py = M;
      box(px, py, pw, ph, 4, K.deep);
      fill(K.action); doc.roundedRect(px, py + ph - 9.5, pw, 9.5, 4, 4, 'F'); doc.rect(px, py + ph - 9.5, pw, 4, 'F');
      font('semibold', 6.4, K.accent); doc.text("DATE D'EFFET", px + pw / 2, py + 6.8, { align: 'center', charSpace: .45 });
      font('bold', 12.5, K.blanc); doc.text('à partir du ' + H.dateFr(e.date_grille), px + pw / 2, py + 14.4, { align: 'center' });
      font('normal', 6.6, K.matiere); doc.text(txt('Éditée le ' + H.dateFr(APP.aujourdhui())), px + pw / 2, py + 19.2, { align: 'center' });
      font('normal', 6.4, K.blanc);
      doc.text(prec ? txt('Variations comparées à la grille du ' + H.dateFr(prec.date)) : 'Aucune grille archivée : pas de variation', px + pw / 2, py + ph - 3.7, { align: 'center' });

      // dépôt et contact (à la place des codes dépôt de la grille Energies)
      var dw = 58, dx = px - 5 - dw;
      box(dx, py, dw, ph, 4, K.blanc, [K.filet, .25]);
      font('semibold', 6.4, K.action); doc.text('DÉPÔT ET COMMANDES', dx + 4.5, py + 6.4, { charSpace: .45 });
      [['Dépôt', 'Saint-Sulpice-la-Pointe (81)'], ['Téléphone', H.CONFIG.TELEPHONE], ['Palette', SACS + ' sacs de ' + KG_SAC + ' kg'], ['Vrac', 'à partir de 2 tonnes']].forEach(function (l, i) {
        var yy = py + 11.4 + i * 4.6;
        fill(K.matiere); doc.circle(dx + 6.1, yy - 1, 1.6, 'F');
        fill(K.accent); doc.circle(dx + 6.1, yy - 1, .6, 'F');
        font('semibold', 6.8, K.deep); doc.text(l[0], dx + 9.6, yy + .2);
        font('normal', 6.8, K.graphite); doc.text(txt(l[1]), dx + 24, yy + .2);
      });

      var gap = 1.2, lab = 40, y = py + ph + 5;

      /* ---------- 2. palettes (à gauche) et frais de livraison des palettes (à droite) ---------- */
      var marques = Object.keys(e.palettes || {});
      var gW = 120, x0 = M + lab + gap, pcw = (M + gW - x0 - (marques.length - 1) * gap) / Math.max(1, marques.length);
      bandeau(M + lab + gap, y, M + gW - x0, 'PALETTE', SACS + ' sacs de ' + KG_SAC + ' kg, soit ' + H.dec(SACS * KG_SAC / 1000, 2) + ' t');
      var zx = M + gW + 6, zW = W - M - zx, zl = 22;
      bandeau(zx, y, zW, 'LIVRAISON PALETTES', 'selon la distance routière depuis le dépôt');
      y += 8.5 + gap;

      // cartes produits (marques) et en-têtes de zones
      var prodH = 12;
      font('semibold', 6.6, K.gris); doc.text('PRIX PAR PALETTE', M + 2, y + prodH - 2.2, { charSpace: .35 });
      marques.forEach(function (k, i) {
        var x = x0 + i * (pcw + gap);
        box(x, y, pcw, prodH, 2.6, K.action);
        var tz = 8.4; font('bold', tz, K.blanc); while (doc.getTextWidth(txt(nomProduit(k))) > pcw - 6 && tz > 6) { tz -= .2; font('bold', tz, K.blanc); }   // le nom tient dans sa carte
        doc.text(txt(nomProduit(k)), x + pcw / 2, y + 5.6, { align: 'center' });
        font('normal', 6.2, K.matiere); doc.text('Granulés de bois en sacs', x + pcw / 2, y + prodH - 2.4, { align: 'center' });
      });
      var zones = H.libellesZones(e.zones || [], tl), zcw = (zW - zl - gap - (zones.length - 1) * gap) / Math.max(1, zones.length);
      zones.forEach(function (z, i) {
        var x = zx + zl + gap + i * (zcw + gap);
        box(x, y, zcw, prodH, 2.6, K.action);
        centre(txt(z.Zone), x + zcw / 2, y + 5.4, 'bold', 8, K.blanc, zcw - 3);
        centre(txt(z.Distance).replace('≤', 'jusqu\'à').replace(/^>\s*/, 'plus de '), x + zcw / 2, y + prodH - 2.4, 'normal', 6.2, K.matiere, zcw - 3);
      });
      y += prodH + gap;

      // prix des palettes (grande cellule sur la hauteur des deux lignes de livraison)
      var lh2 = 12.4, bloc = 2 * lh2 + gap;
      libelle(M, y, lab, bloc, 'La palette', 'Prix unitaire, hors livraison');
      marques.forEach(function (k, i) {
        var p = e.palettes[k], x = x0 + i * (pcw + gap);
        var d = prec && prec.palettes[k] !== undefined ? Number(p.ttc) - prec.palettes[k] : null;
        var sac = H.prixSac(p);   // même calcul que le simulateur et la grille web
        prix(x, y, pcw, bloc, p.ttc, p.ht, null, d, true);
        // prix au sac, HT et TTC, lisible sous le prix palette (au-dessus de la pastille de variation)
        var lu = pcw - 3.8, cx = x + 2.8 + lu / 2;
        centre('LE SAC DE ' + KG_SAC + ' KG', cx, y + 15.6, 'semibold', 5.6, K.action, lu);
        centre(euro(sac.ttc) + ' TTC  ·  ' + euro(sac.ht) + ' HT', cx, y + 19, 'bold', 7.4, K.deep, lu);
      });
      [['72 h', '72 h TTC', '72 h HT', 'Livraison express'], ['15 j', '15 j TTC', '15 j HT', 'Livraison standard']].forEach(function (d, j) {
        var yy = y + j * (lh2 + gap);
        box(zx, yy, zl, lh2, 2.6, K.blanc, [K.filet, .25]);
        font('bold', 8.4, K.deep); doc.text(d[0], zx + 3.2, yy + lh2 / 2 + .1);
        font('normal', 5.6, K.gris); doc.text(d[3], zx + 3.2, yy + lh2 / 2 + 3.6);
        zones.forEach(function (z, i) { prix(zx + zl + gap + i * (zcw + gap), yy, zcw, lh2, z[d[1]], z[d[2]]); });
      });
      y += bloc + 2;
      font('normal', 6.4, K.gris);
      doc.text('Frais de livraison facturés une seule fois par commande, quel que soit le nombre de palettes.', zx, y + 2.4);
      y += 6;

      /* ---------- 3. vrac : les paliers consécutifs au même prix partagent une colonne de prix (ex. « 8 à 14 t »),
         le total de la commande reste affiché pour chaque quantité, sur la ligne du dessous ---------- */
      var paliers = Object.keys(e.vrac || {}).map(Number).sort(function (a, b) { return a - b; });
      var vx0 = M + lab + gap;
      var groupes = [];
      paliers.forEach(function (t, i) {
        var p = e.vrac[t], g = groupes[groupes.length - 1];
        if (g && Number(e.vrac[g.t[0]].ttc) === Number(p.ttc) && Number(e.vrac[g.t[0]].ht) === Number(p.ht)) g.t.push(t);
        else groupes.push({ i: i, t: [t] });
      });
      // une colonne par prix, toutes de même largeur (demande de Quentin, 30/11)
      var gw = (W - M - vx0 - (groupes.length - 1) * gap) / Math.max(1, groupes.length);
      groupes.forEach(function (g, k) { g.x = vx0 + k * (gw + gap); g.w = gw; });
      bandeau(vx0, y, W - M - vx0, 'VRAC', 'prix à la tonne selon la quantité livrée, à partir de 2 t');
      y += 8.5 + gap;
      var palH = 8;
      font('semibold', 6.6, K.gris); doc.text('QUANTITÉ LIVRÉE', M + 2, y + palH - 2.4, { charSpace: .35 });
      groupes.forEach(function (g) {
        box(g.x, y, g.w, palH, 2.6, K.action);
        var a = H.dec(g.t[0], 0), z = H.dec(g.t[g.t.length - 1], 0);
        var lt = g.t.length === 1 ? a + ' tonne' + (g.t[0] > 1 ? 's' : '') : 'de ' + a + ' à ' + z + ' tonnes';
        font('bold', 8.6, K.blanc); if (doc.getTextWidth(lt) > g.w - 3) lt = g.t.length === 1 ? a + ' t' : a + ' à ' + z + ' t';
        centre(lt, g.x + g.w / 2, y + 5.3, 'bold', 8.6, K.blanc, g.w - 3);
      });
      y += palH + gap;
      // prix à la tonne : une cellule par groupe ; variation affichée si elle est la même pour tout le groupe
      var vh = prec ? 18 : 13;
      libelle(M, y, lab, vh, 'Prix à la tonne', 'Granulés vrac');
      // même taille de prix pour tous les groupes : celle qui tient dans le plus étroit
      var tv = [10.4, 6.6];
      groupes.forEach(function (g) { var p = e.vrac[g.t[0]], lu = g.w - 3.8; tv[0] = Math.min(tv[0], ajuste(euro(p.ttc), 'bold', 10.4, lu)); tv[1] = Math.min(tv[1], ajuste('HT ' + euro(p.ht), 'bold', 6.6, lu)); });
      groupes.forEach(function (g) {
        var p = e.vrac[g.t[0]], ds = g.t.map(function (t) { return prec && prec.vrac[t] !== undefined ? H.r2(Number(e.vrac[t].ttc) - prec.vrac[t]) : null; });
        var d = ds.every(function (v) { return v !== null && v === ds[0]; }) ? ds[0] : null;
        prix(g.x, y, g.w, vh, p.ttc, p.ht, null, d, false, tv);
      });
      y += vh + gap;
      // total TTC de la commande pour chaque quantité, listé dans la colonne de son prix
      var dispo = function (g) { return { c: 1, r: g.t.length }; };
      var lh3 = 3.2, th = Math.max(12.5, 4 + Math.max.apply(null, groupes.map(function (g) { return dispo(g).r; })) * lh3);
      libelle(M, y, lab, th, 'Total de la commande', 'TTC, prix à la tonne × quantité');
      groupes.forEach(function (g) {
        box(g.x, y, g.w, th, 2.6, K.blanc, [K.filet, .25]);
        var p = e.vrac[g.t[0]];
        if (g.t.length === 1) {
          var cx = g.x + g.w / 2, t = g.t[0];
          centre(H.dec(t, 0) + ' tonne' + (t > 1 ? 's' : ''), cx, y + th / 2 - 2.2, 'semibold', 6.2, K.action, g.w - 3);
          centre(euro(H.r2(t * p.ttc)), cx, y + th / 2 + 2.6, 'bold', 9.6, K.deep, g.w - 3);
          return;
        }
        var d = dispo(g), cw = (g.w - 3) / d.c, y0 = y + (th - d.r * lh3) / 2 + 2.7;
        g.t.forEach(function (t, j) {
          var col = Math.floor(j / d.r), row = j % d.r, x = g.x + 1.5 + col * cw, yy = y0 + row * lh3;
          font('semibold', 6.2, K.action); doc.text(H.dec(t, 0) + ' t', x + 1.2, yy);
          var v = euro(H.r2(t * p.ttc)), sz = 7.2; font('bold', sz, K.deep);
          while (doc.getTextWidth(v) > cw - 8 && sz > 5) { sz -= .2; font('bold', sz, K.deep); }
          doc.text(v, x + cw - 1.2, yy, { align: 'right' });
          if (col > 0 && row === 0) { stroke(K.filet, .25); doc.line(x, y + 2, x, y + th - 2); }
        });
      });
      y += th + 2;
      font('normal', 6.4, K.gris);
      doc.text(txt('Livraison vrac offerte jusqu\'à ' + H.dec(e.franchise_km, 0) + ' km du dépôt. Au-delà : ' + euro(e.prix_km_ttc) + ' TTC (' + euro(e.prix_km_ht) + ' HT) par kilomètre supplémentaire, sur la distance routière réelle.'), M, y + 2.4);
      y += 7;

      /* ---------- 4. prise de commande (zone à remplir à la main, comme la grille Energies) ---------- */
      font('semibold', 6.4, K.action); doc.text('PRISE DE COMMANDE', M, y + 2.2, { charSpace: .45 });
      var lpc = doc.getTextWidth('PRISE DE COMMANDE') + 17 * .45 + 4;
      font('normal', 6.4, K.gris); doc.text('Notez la quantité, le délai et les commentaires, pas le tarif.', M + lpc, y + 2.2);
      y += 3.8;
      var rh = 6, rows = ['Palette', 'Vrac'], cols = [M + lab + gap / 2, M + 120, M + 190];
      rows.forEach(function (t, i) {
        var yy = y + i * rh;
        fill(i % 2 ? K.craie : K.blanc); doc.rect(M, yy, W - 2 * M, rh, 'F');
        font('semibold', 7, K.graphite); doc.text(t, M + 4, yy + 3.9);
      });
      stroke(K.filet, .25);
      doc.roundedRect(M, y, W - 2 * M, rows.length * rh, 1.6, 1.6, 'S');
      doc.line(M, y + rh, W - M, y + rh);
      cols.forEach(function (cx) { doc.line(cx, y, cx, y + rows.length * rh); });

      /* ---------- 5. pied de page ---------- */
      stroke(K.filet, .3); doc.line(M, Hp - 8 - 4.2, W - M, Hp - 8 - 4.2);
      fill(K.deep); doc.roundedRect(M, Hp - 8 - 2.4, 2.6, 2.6, .6, .6, 'F');
      font('semibold', 6.6, K.deep); doc.text('Document interne et confidentiel', M + 4.2, Hp - 8 - .3);
      font('normal', 6.6, K.gris); doc.text(' · réservé aux équipes ' + MARQUE + ', ne pas transmettre aux clients. Taux de TVA à confirmer par la comptabilité.', M + 4.2 + doc.getTextWidth('Document interne et confidentiel') + .4, Hp - 8 - .3);
      doc.text(txt(MARQUE + ' · ' + H.CONFIG.TELEPHONE), W - M, Hp - 8 - .3, { align: 'right' });
      return doc;
    });
  }

  APP.exporterPdfGrille = function () {
    APP.toast('Préparation du PDF…');
    return construire(S.etat).then(function (doc) {
      doc.save('grille_tarifaire_granules_' + String(S.etat.date_grille || APP.aujourdhui()).replace(/-/g, '') + '.pdf');
      APP.toast('PDF téléchargé.');
    }).catch(function (err) { APP.toast((err && err.message) || 'Export PDF impossible.', 'err'); throw err; });
  };
  APP.construirePdfGrille = construire;   // utilisé par les tests de rendu
})();
