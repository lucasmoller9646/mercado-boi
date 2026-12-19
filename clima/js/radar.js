/* Clima do Confinamento — tela Radar: satélite infravermelho (GOES-16, NASA GIBS) e radar de chuva (RainViewer) animados
   sobre o confinamento, com os instrumentos da estação, como um painel de aeronave.
   Fontes abertas, lidas direto pelo navegador: NASA GIBS (sem chave, quadros de 10 min com uns 25 min de atraso),
   RainViewer (sem chave, quadros de 10 min das últimas 2 h; uso livre com crédito), Esri Dark Gray Canvas (mapa político de fundo).
   Do infravermelho fica só o que é colorido (topos frios das tempestades): o cinza das nuvens baixas e do chão é apagado no navegador. */
(function () {
  "use strict";
  const CFG = window.CC_CONFIG, C = window.Calc, P = CFG.ponto, K = CFG.conforto;
  const $ = (id) => document.getElementById(id);
  const nf = (d) => new Intl.NumberFormat("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });
  const n = (v, d) => (v == null || !isFinite(v) ? "–" : nf(d || 0).format(v));
  const COR = { anel: "rgba(234,242,236,.55)", alvo: "#8FE3B0", vento: "#e76624", rot: "rgba(234,242,236,.5)", borda: "rgba(255,255,255,.14)", texto: "#EAF2EC", ok: "#5FD38F" };
  const RUMOS = ["N", "NNE", "NE", "ENE", "L", "ESE", "SE", "SSE", "S", "SSO", "SO", "OSO", "O", "ONO", "NO", "NNO"];
  const rumo = (g) => (g == null ? "–" : RUMOS[Math.round((g % 360) / 22.5) % 16]);
  const GIBS = "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/GOES-East_ABI_Band13_Clean_Infrared/default/{t}/GoogleMapsCompatible_Level6/{z}/{y}/{x}.png";
  const FUNDO = "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}";
  const NOMES = "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}";
  const RV = "https://api.rainviewer.com/public/weather-maps.json";
  const PASSO = 600, ATRASO_IR = 30 * 60, QUADROS = 13;   // 10 min por quadro; o GOES chega uns 25–30 min depois; 2 h de animação
  // depois das 2 h observadas, 72 h de chuva prevista (ECMWF IFS pela Open-Meteo, blocos de 3 h), gravada pelo robô clima_mapa.yml
  const MAPA = "https://raw.githubusercontent.com/lucasmoller9646/mercado-boi/clima-mapa/mapa-chuva.json";
  // mesma paleta do radar (RainViewer, esquema 6), em mm acumulados em 3 h
  const ESCALA = [[0.5, [4, 233, 231]], [1, [1, 159, 244]], [2, [2, 253, 2]], [4, [1, 197, 1]], [7, [253, 248, 2]], [12, [253, 149, 0]], [20, [253, 0, 0]], [35, [188, 0, 0]], [60, [248, 0, 253]]];
  const ESC_OBS_IR = 'topo frio<i style="background:linear-gradient(90deg,#38e0ff,#2ad44a,#fff23a,#ff8a00,#ff1d1d,#7a0010,#f272c3,#fff4fc)"></i>tempestade forte';
  const ESC_OBS_RV = 'fraca<i style="background:linear-gradient(90deg,#04e9e7,#019ff4,#02fd02,#01c501,#fdf802,#fd9500,#fd0000,#bc0000,#f800fd)"></i>forte';
  const ESC_PREV = 'previsão · 0,5<i style="background:linear-gradient(90deg,#04e9e7,#019ff4,#02fd02,#01c501,#fdf802,#fd9500,#fd0000,#bc0000,#f800fd)"></i>60 mm em 3 h';

  let mapas = null, quadros = [], atual = 0, tocando = true, tAnim = null, ultimaBusca = 0, montado = false, tRenova = null, mapa = null, mapaBusca = 0, nObs = 0;

  const hhmm = (ts) => { const d = new Date((ts + P.utc * 3600) * 1000); return String(d.getUTCHours()).padStart(2, "0") + ":" + String(d.getUTCMinutes()).padStart(2, "0"); };
  const isoUtc = (ts) => new Date(ts * 1000).toISOString().slice(0, 19) + "Z";
  const DIAS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
  const diaHora = (ts) => { const d = new Date((ts + P.utc * 3600) * 1000); return DIAS[d.getUTCDay()] + " " + String(d.getUTCHours()).padStart(2, "0") + ":00"; };

  // ------------------------------------------------------------------ mapas
  function anel(mapa, km) {
    L.circle([P.lat, P.lon], { radius: km * 1000, color: COR.anel, weight: 1, opacity: 1, fill: false, dashArray: km % 100 === 0 ? null : "4 5", interactive: false }).addTo(mapa);
    L.marker(L.latLng(P.lat + km / 111.32, P.lon), { interactive: false, icon: L.divIcon({ className: "anel-rot", html: km + " km", iconSize: [40, 12], iconAnchor: [-4, 6] }) }).addTo(mapa);
  }
  function alvo(mapa) {
    const svg = '<svg viewBox="0 0 40 40" width="40" height="40" style="overflow:visible"><circle cx="20" cy="20" r="6" fill="none" stroke="' + COR.alvo + '" stroke-width="2"/>' +
      '<path d="M20 2v10M20 28v10M2 20h10M28 20h10" stroke="' + COR.alvo + '" stroke-width="2"/></svg><span class="alvo" style="position:absolute;left:44px;top:12px">YPOTI</span>';
    L.marker([P.lat, P.lon], { interactive: false, icon: L.divIcon({ className: "", html: svg, iconSize: [40, 40], iconAnchor: [20, 20] }) }).addTo(mapa);
  }
  function seta(mapa) { // o vento da estação: seta magenta saindo do confinamento para onde o vento sopra
    const m = L.marker([P.lat, P.lon], { interactive: false, icon: L.divIcon({ className: "", html: "", iconSize: [1, 1] }) }).addTo(mapa); return m;
  }
  function criar(id, zoom, comFundo) {
    const m = L.map(id, { center: [P.lat, P.lon], zoom, zoomControl: false, attributionControl: true, minZoom: 3, maxZoom: 9, zoomSnap: 0.5, worldCopyJump: false });
    L.control.zoom({ position: "bottomright" }).addTo(m);
    m.attributionControl.setPrefix(false);
    // mapa político escuro, puxado para o verde-escuro do painel
    L.tileLayer(FUNDO, { maxZoom: 16, className: "fundo-mapa", attribution: "Esri, HERE, Garmin, © OpenStreetMap" }).addTo(m);
    m.createPane("nomes"); m.getPane("nomes").style.zIndex = 450; m.getPane("nomes").style.pointerEvents = "none";
    L.tileLayer(NOMES, { maxZoom: 16, pane: "nomes", opacity: 0.85, attribution: "" }).addTo(m);
    alvo(m);
    return m;
  }
  function montar() {
    if (montado || !window.L) return;
    montado = true;
    const m1 = criar("mapa-sat", 5), m2 = criar("mapa-radar", 7.5);
    for (const m of [m1, m2]) m.getContainer().querySelectorAll(".fundo-mapa").forEach(() => {});
    m1.attributionControl.addAttribution("GOES-16 · NASA GIBS");
    m2.attributionControl.addAttribution('<a href="https://www.rainviewer.com" target="_blank" rel="noopener">RainViewer</a>');
    for (const m of [m1, m2]) m.attributionControl.addAttribution('Previsão: ECMWF IFS via <a href="https://open-meteo.com" target="_blank" rel="noopener">Open-Meteo</a>');
    [100, 200, 400].forEach((k) => anel(m1, k)); [25, 50, 100].forEach((k) => anel(m2, k));
    // as camadas animadas ficam num painel acima do fundo, sem o filtro do fundo
    for (const m of [m1, m2]) { m.createPane("anim"); m.getPane("anim").style.zIndex = 350; }
    mapas = { sat: m1, radar: m2, ventoSat: seta(m1), vento: seta(m2), ir: {}, rv: {}, prev: {} };
    m1.on("moveend zoomend", () => sincronizarAlvo());
  }
  function sincronizarAlvo() { /* reservado: os dois mapas têm zoom próprio */ }

  // ------------------------------------------------------------------ quadros
  async function buscarQuadros() {
    const agora = Math.floor(Date.now() / 1000);
    if (agora - ultimaBusca < 300 && quadros.length) return;
    ultimaBusca = agora;
    let rv = null;
    try { const r = await fetch(RV, { cache: "no-store" }); if (r.ok) rv = await r.json(); } catch (e) { console.warn("[Clima] RainViewer:", e.message); }
    const passados = rv && rv.radar && rv.radar.past ? rv.radar.past.slice(-QUADROS) : [];
    const ultIr = Math.floor((agora - ATRASO_IR) / PASSO) * PASSO;
    const base = passados.length ? passados.map((f) => f.time) : Array.from({ length: QUADROS }, (_, i) => ultIr - (QUADROS - 1 - i) * PASSO);
    quadros = base.map((t, i) => ({ t, rv: passados[i] ? rv.host + passados[i].path : null, ir: Math.min(Math.floor(t / PASSO) * PASSO, ultIr) }));
    nObs = quadros.length;
    await buscarMapa();
    const ultObs = quadros.length ? quadros[quadros.length - 1].t : agora;
    if (mapa) mapa.t.forEach((t, k) => { if (t > ultObs && t <= agora + 75 * 3600) quadros.push({ t, prev: k }); });
    $("radar-fonte").textContent = (passados.length ? "últimas 2 h" : "radar indisponível agora") + (mapa ? " + previsão de 72 h" : "");
  }
  async function buscarMapa() {
    if (mapa && Date.now() - mapaBusca < 30 * 60000) return;
    try {
      const r = await fetch(MAPA + "?t=" + Math.floor(Date.now() / 600000), { cache: "no-store" });
      if (!r.ok) throw new Error("HTTP " + r.status);
      const j = await r.json();
      if (!j || !Array.isArray(j.t) || !j.grades || !j.grades.perto || !j.grades.longe) throw new Error("formato");
      if (!mapa || mapa.gerado !== j.gerado) { if (mapas) for (const k in mapas.prev) mapas.prev[k].forEach((o) => o.remove()); if (mapas) mapas.prev = {}; }
      mapa = j; mapa.img = { perto: {}, longe: {} }; mapaBusca = Date.now();
    } catch (e) { console.warn("[Clima] mapa da previsão:", e.message); }
  }
  // cada grade vira uma imagem suave (interpolação bilinear) colorida pela escala do radar, com a borda esmaecida
  function imagemPrev(k, nome) {
    if (mapa.img[nome][k]) return mapa.img[nome][k];
    const G = mapa.grades[nome], nl = G.nlat, nc = G.nlon, g = G.mm[k], F = 12, W = (nc - 1) * F + 1, H = (nl - 1) * F + 1, BORDA = 1.5 * F;
    const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
    const ctx = cv.getContext("2d"), im = ctx.createImageData(W, H), px = im.data;
    const v = (i, j) => { const x = g[i * nc + j]; return x == null ? 0 : x; };
    for (let y = 0; y < H; y++) {
      const fi = (H - 1 - y) / F, i0 = Math.min(nl - 2, Math.floor(fi)), di = fi - i0;   // linha 0 da imagem = norte
      for (let x = 0; x < W; x++) {
        const fj = x / F, j0 = Math.min(nc - 2, Math.floor(fj)), dj = fj - j0;
        const mm = v(i0, j0) * (1 - di) * (1 - dj) + v(i0, j0 + 1) * (1 - di) * dj + v(i0 + 1, j0) * di * (1 - dj) + v(i0 + 1, j0 + 1) * di * dj;
        if (mm < ESCALA[0][0]) continue;
        let c = ESCALA[0][1]; for (const [lim, cor] of ESCALA) if (mm >= lim) c = cor;
        const esm = Math.min(1, Math.min(x, y, W - 1 - x, H - 1 - y) / BORDA);
        const o = (y * W + x) * 4; px[o] = c[0]; px[o + 1] = c[1]; px[o + 2] = c[2]; px[o + 3] = (mm < 1 ? 105 : mm < 4 ? 165 : 210) * esm;   // garoa bem transparente, chuva forte quase opaca
      }
    }
    ctx.putImageData(im, 0, 0);
    return (mapa.img[nome][k] = cv.toDataURL("image/png"));
  }
  function camadaPrev(k) {
    if (k == null || !mapa) return null;
    if (!mapas.prev[k]) {
      const lim = (G) => [[G.lat0, G.lon0], [G.lat0 + (G.nlat - 1) * G.passo, G.lon0 + (G.nlon - 1) * G.passo]];
      const op = { pane: "anim", opacity: 0, interactive: false, className: "prev-chuva" };
      mapas.prev[k] = [L.imageOverlay(imagemPrev(k, "longe"), lim(mapa.grades.longe), op).addTo(mapas.sat),
        L.imageOverlay(imagemPrev(k, "perto"), lim(mapa.grades.perto), op).addTo(mapas.radar)];
    }
    return mapas.prev[k];
  }
  // camada do infravermelho em que só fica o colorido: cada ladrilho passa por um canvas e o que é cinza (pouca saturação) some
  /* O infravermelho realçado do GOES pinta em cinza tanto o que é quente (chão, nuvem baixa) quanto os topos mais frios
     de todos, o miolo das tempestades fortes, depois do vermelho e do magenta. Apagar todo cinza abria um "buraco" bem no
     núcleo da tempestade. Regra: o cinza só fica se, olhando nas 8 direções, o primeiro pixel colorido que se encontra é
     vermelho ou magenta (o anel frio que cerca o núcleo) em pelo menos 3 direções e em no máximo 1 é uma cor quente
     (amarelo, verde, ciano, azul). Esse cinza vira branco, a cor do topo mais frio na legenda. */
  function filtrarIr(p, W, H) {
    const N = W * H, cls = new Uint8Array(N), L = 120;   // 0 cinza, 1 frio (vermelho/magenta), 2 quente (as outras cores)
    for (let k = 0, i = 0; k < N; k++, i += 4) {
      const r = p[i], g = p[i + 1], b = p[i + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b), sat = mx - mn;
      if (p[i + 3] === 0 || sat < 45) continue;
      let h = mx === r ? ((g - b) / sat) % 6 : mx === g ? (b - r) / sat + 2 : (r - g) / sat + 4; h *= 60; if (h < 0) h += 360;
      cls[k] = h >= 280 || h < 20 ? 1 : 2;
    }
    const frio = new Uint8Array(N), quente = new Uint8Array(N), prim = new Uint8Array(N), dist = new Uint8Array(N);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
      // percorre na ordem em que o vizinho (x−dx, y−dy) já foi visto: prim = classe do primeiro colorido naquela direção
      const ys = dy >= 0 ? [0, H, 1] : [H - 1, -1, -1], xs = dx >= 0 ? [0, W, 1] : [W - 1, -1, -1];
      for (let y = ys[0]; y !== ys[1]; y += ys[2]) for (let x = xs[0]; x !== xs[1]; x += xs[2]) {
        const k = y * W + x, px = x - dx, py = y - dy;
        if (px < 0 || py < 0 || px >= W || py >= H) { prim[k] = 0; dist[k] = 0; continue; }
        const v = py * W + px;
        if (cls[v]) { prim[k] = cls[v]; dist[k] = 1; } else if (prim[v] && dist[v] < L) { prim[k] = prim[v]; dist[k] = dist[v] + 1; } else { prim[k] = 0; dist[k] = 0; }
        if (!cls[k]) { if (prim[k] === 1) frio[k]++; else if (prim[k] === 2) quente[k]++; }
      }
    }
    for (let k = 0, i = 0; k < N; k++, i += 4) {
      if (cls[k]) { const mx = Math.max(p[i], p[i + 1], p[i + 2]), mn = Math.min(p[i], p[i + 1], p[i + 2]); p[i + 3] = Math.min(255, (mx - mn - 45) * 5); continue; }
      if (frio[k] >= 3 && quente[k] <= 1) { p[i] = 255; p[i + 1] = 244; p[i + 2] = 252; p[i + 3] = 235; } else p[i + 3] = 0;
    }
  }
  const Tempestades = L.GridLayer.extend({
    createTile(c, pronto) {
      const cv = document.createElement("canvas"), img = new Image(); cv.width = cv.height = 256;
      img.crossOrigin = "anonymous";
      img.onload = () => { try {
        const g = cv.getContext("2d"); g.drawImage(img, 0, 0, 256, 256); const d = g.getImageData(0, 0, 256, 256);
        filtrarIr(d.data, 256, 256);
        g.putImageData(d, 0, 0); } catch (e) { /* sem CORS: fica o ladrilho como veio */ } pronto(null, cv); };
      img.onerror = () => pronto(null, cv);
      img.src = this.options.url.replace("{z}", c.z).replace("{x}", c.x).replace("{y}", c.y);
      return cv;
    } });
  function camadaIr(ts) {
    if (!mapas.ir[ts]) mapas.ir[ts] = new Tempestades({ url: GIBS.replace("{t}", isoUtc(ts)), pane: "anim", maxNativeZoom: 6, maxZoom: 9, opacity: 0, tileSize: 256 }).addTo(mapas.sat);
    return mapas.ir[ts];
  }
  function camadaRv(url) {
    if (!url) return null;
    // esquema 6 = NEXRAD (verde → amarelo → vermelho), suavizado, com neve; o RainViewer serve até o zoom 7
    if (!mapas.rv[url]) mapas.rv[url] = L.tileLayer(url + "/256/{z}/{x}/{y}/6/1_1.png", { pane: "anim", maxNativeZoom: 7, maxZoom: 9, opacity: 0, attribution: "" }).addTo(mapas.radar);
    return mapas.rv[url];
  }
  function mostrar(i) {
    if (!quadros.length || !mapas) return;
    atual = (i + quadros.length) % quadros.length;
    const q = quadros[atual], prevista = q.prev != null;
    const irVis = prevista ? null : camadaIr(q.ir), rvVis = prevista ? null : camadaRv(q.rv), pvVis = prevista ? camadaPrev(q.prev) : null;
    // pré-carrega o próximo para a animação não piscar
    const prox = quadros[(atual + 1) % quadros.length];
    if (prox.prev != null) camadaPrev(prox.prev); else { camadaIr(prox.ir); camadaRv(prox.rv); }
    for (const k in mapas.ir) mapas.ir[k].setOpacity(mapas.ir[k] === irVis ? 0.92 : 0);
    for (const k in mapas.rv) mapas.rv[k].setOpacity(mapas.rv[k] === rvVis ? 0.9 : 0);
    for (const k in mapas.prev) mapas.prev[k].forEach((o) => o.setOpacity(mapas.prev[k] === pvVis ? 0.85 : 0));
    const horas = prevista ? Math.round((q.t - quadros[nObs - 1].t) / 3600) : 0;
    $("hora-sat").textContent = prevista ? "previsão +" + horas + " h" : hhmm(q.ir);
    $("hora-radar").textContent = prevista ? "previsão +" + horas + " h" : q.rv ? hhmm(q.t) : "–";
    document.querySelectorAll("#tela-radar .mapa").forEach((c) => c.classList.toggle("prevendo", prevista));
    const esc = document.querySelectorAll("#tela-radar .mapa .escala");
    if (esc[0]) esc[0].innerHTML = prevista ? ESC_PREV : ESC_OBS_IR; if (esc[1]) esc[1].innerHTML = prevista ? ESC_PREV : ESC_OBS_RV;
    const fr = quadros.length > 1 ? atual / (quadros.length - 1) : 1;
    $("trilho-feito").style.width = fr * 100 + "%"; $("trilho-cursor").style.left = fr * 100 + "%"; $("trilho").value = atual;
    $("relogio-anim").classList.toggle("prev", prevista);
    $("relogio-anim").innerHTML = prevista ? diaHora(q.t) + "<small>previsão ECMWF · +" + horas + " h</small>"
      : hhmm(q.t) + "<small>" + (atual === nObs - 1 ? "agora (último radar)" : "observado · quadro " + (atual + 1) + " de " + nObs) + "</small>";
  }
  function tocar(sim) {
    tocando = sim; clearTimeout(tAnim);
    $("bt-play").innerHTML = sim ? '<svg viewBox="0 0 24 24"><path d="M8 5v14M16 5v14"/></svg>' : '<svg viewBox="0 0 24 24"><path d="M7 4l13 8-13 8z" fill="currentColor"/></svg>';
    if (!sim) return;
    const espera = () => (atual === quadros.length - 1 ? 2600 : atual === nObs - 1 ? 1500 : quadros[atual].prev != null ? 750 : 600);
    const passo = () => { mostrar(atual + 1); tAnim = setTimeout(passo, espera()); };
    tAnim = setTimeout(passo, espera());
  }
  function marcas() {
    if (!quadros.length) return;
    $("trilho").max = quadros.length - 1;
    const N = quadros.length - 1, pos = (i) => (N > 0 ? (i / N) * 100 : 100);
    const ag = quadros[nObs - 1] ? quadros[nObs - 1].t : 0, marca = [];
    marca.push('<span style="left:' + pos(0) + '%">' + hhmm(quadros[0].t) + "</span>");
    marca.push('<span class="agora" style="left:' + pos(nObs - 1) + '%">agora</span>');
    for (const h of [24, 48, 72]) { const i = quadros.findIndex((q) => q.prev != null && q.t - ag >= h * 3600 - 1800); if (i > 0) marca.push('<span style="left:' + pos(i) + '%">+' + h + " h</span>"); }
    $("trilho-marcas").innerHTML = marca.join("");
    const fut = $("trilho-futuro"); if (fut) { fut.style.left = pos(nObs - 1) + "%"; fut.hidden = nObs >= quadros.length; }
  }

  // ------------------------------------------------------------------ instrumentos
  const icone = { chuva: '<svg viewBox="0 0 24 24"><path d="M7 15a4 4 0 0 1 .5-8 5.5 5.5 0 0 1 10.6 1.5A3.3 3.3 0 0 1 17.5 15z"/><path d="M8 18l-1 2M12 18l-1 2M16 18l-1 2"/></svg>',
    sol: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
    aviso: '<svg viewBox="0 0 24 24"><path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18v.5"/></svg>' };
  function dial(dir, vel) {
    const ticks = Array.from({ length: 36 }, (_, i) => { const a = i * 10 * Math.PI / 180, r1 = i % 9 === 0 ? 41 : 44, r2 = 48;
      return '<line x1="' + (50 + r1 * Math.sin(a)).toFixed(1) + '" y1="' + (50 - r1 * Math.cos(a)).toFixed(1) + '" x2="' + (50 + r2 * Math.sin(a)).toFixed(1) + '" y2="' + (50 - r2 * Math.cos(a)).toFixed(1) + '" stroke="' + (i % 9 === 0 ? COR.texto : COR.rot) + '" stroke-width="' + (i % 9 === 0 ? 1.6 : 0.8) + '"/>'; }).join("");
    const letras = [["N", 0], ["L", 90], ["S", 180], ["O", 270]].map(([t, g]) => { const a = g * Math.PI / 180; return '<text x="' + (50 + 33 * Math.sin(a)).toFixed(1) + '" y="' + (53.5 - 33 * Math.cos(a)).toFixed(1) + '" fill="' + COR.rot + '" font-size="9" font-weight="600" text-anchor="middle">' + t + "</text>"; }).join("");
    const anel = [16, 26].map((r) => '<circle cx="50" cy="50" r="' + r + '" fill="none" stroke="rgba(255,255,255,.08)"/>').join("");
    const agulha = dir == null || !(vel > 0) ? "" : '<g transform="rotate(' + dir + ' 50 50)"><path d="M50 8 L56 26 L50 22 L44 26 Z" fill="' + COR.vento + '"/><line x1="50" y1="22" x2="50" y2="78" stroke="' + COR.vento + '" stroke-width="2"/><circle cx="50" cy="82" r="3" fill="none" stroke="' + COR.vento + '" stroke-width="1.5"/></g>';
    return '<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="48" fill="rgba(0,0,0,.25)" stroke="' + COR.borda + '"/>' + anel + ticks + letras + agulha + '<circle cx="50" cy="50" r="2.5" fill="' + COR.texto + '"/></svg>';
  }
  function instrumentos(D) {
    const E = D.est || {}, a = E.conectada ? E.agora : null, idade = a && a.t ? Math.round((Date.now() + P.utc * 3600e3 - Date.parse(a.t + ":00Z")) / 60e3) : null;
    const velho = idade == null || idade > 60, chovendo = a && !velho && (a.chuvaHora || 0) > 0;
    let luz;
    if (!a) luz = '<div class="luz aviso">' + icone.aviso + "Estação desligada</div>";
    else if (velho) luz = '<div class="luz aviso">' + icone.aviso + "Sem leitura há " + (idade >= 120 ? Math.round(idade / 60) + " h" : idade + " min") + "</div>";
    else luz = chovendo ? '<div class="luz chuva">' + icone.chuva + "Chovendo agora</div>" : '<div class="luz seco">' + icone.sol + "Sem chuva</div>";
    $("r-hora-est").textContent = a ? a.t.slice(11) : "--:--";
    $("r-anun").innerHTML = luz + '<div class="linhas"><span>Chuva na última hora</span><b>' + n(a && a.chuvaHora, 1) + " mm</b><span>Chuva hoje</span><b>" + n(a && a.chuvaHoje, 1) + " mm</b></div>";
    const it = a ? C.itu(a.temp, a.ur) : null, hl = a ? C.hli(a.temp, a.ur, (a.vento || 0) / 3.6, a.rad) : null, lim = K.hliHibrido + (K.ajusteSombra || 0), limZ = K.hliZebu + (K.ajusteSombra || 0);
    const cHli = hl == null ? "" : hl > limZ ? "v" : hl > lim ? "a" : "g", cItu = it == null ? "" : it >= K.ituPerigo ? "v" : it >= K.ituAlerta ? "a" : "g";
    $("r-temp").innerHTML = '<div class="grande">' + n(a && a.temp, 1) + "<small>°C</small></div>" +
      '<div class="linhas"><span>Sensação</span><b>' + n(a && a.sens, 1) + " °C</b><span>Ponto de orvalho</span><b>" + n(a && a.orvalho, 1) + " °C</b><span>Umidade</span><b>" + n(a && a.ur) + " %</b>" +
      '<span>ITU</span><b class="' + cItu + '">' + n(it, 1) + '</b><span>HLI · limites ' + lim + " e " + limZ + '</span><b class="' + cHli + '">' + n(hl, 1) + "</b></div>";
    $("r-rumo").textContent = a && a.dir != null ? String(Math.round(a.dir)).padStart(3, "0") + "° · " + rumo(a.dir) : "---°";
    $("r-vento").innerHTML = '<div class="vento-corpo">' + dial(a && a.dir, a && a.vento) + '<div><div class="grande" style="font-size:2rem">' + n(a && a.vento) + "<small>km/h</small></div>" +
      '<div class="linhas" style="grid-template-columns:auto auto"><span>Rajada</span><b>' + n(a && a.rajada) + " km/h</b><span>Pressão</span><b>" + n(a && a.pressao, 0) + " hPa</b></div></div></div>";
    // a seta do vento nos dois mapas: aponta para onde o vento vai (direção de onde vem + 180°)
    if (mapas) for (const mk of [mapas.vento, mapas.ventoSat]) {
      const ok = a && !velho && a.dir != null && a.vento > 0, ang = ok ? (a.dir + 180) % 360 : 0;
      mk.setIcon(L.divIcon({ className: "", iconSize: [80, 80], iconAnchor: [40, 40], html: ok ? '<svg viewBox="0 0 80 80" width="80" height="80" style="overflow:visible"><g transform="rotate(' + ang + ' 40 40)"><line x1="40" y1="34" x2="40" y2="4" stroke="' + COR.vento + '" stroke-width="2.5" stroke-dasharray="4 3"/><path d="M40 0 L46 10 L34 10 Z" fill="' + COR.vento + '"/></g></svg>' : "" }));
    }
  }

  // ------------------------------------------------------------------ gráficos da estação (24 h e rosa dos ventos), no estilo dos outros gráficos do painel
  const gr = {};
  function grafico(id, op) { const el = $(id); if (!el) return; if (!gr[id]) gr[id] = echarts.init(el, null, { renderer: "canvas" }); gr[id].setOption(op, true); }
  function graficos(D) {
    const E = D.est || {}, H = (E.horas || []).filter((h) => h.n >= (CFG.estacao.minLeiturasHora || 6)).slice(-24), r = parseFloat(getComputedStyle(document.documentElement).fontSize) || 14;
    const fonte = getComputedStyle(document.body).fontFamily, dica = { backgroundColor: "rgba(10,28,19,.94)", borderColor: "rgba(255,255,255,.18)", textStyle: { color: COR.texto, fontSize: r * 0.8 }, extraCssText: "backdrop-filter:blur(12px);border-radius:12px" };
    const eixo = { axisLine: { lineStyle: { color: "rgba(255,255,255,.2)" } }, axisTick: { show: false }, axisLabel: { color: COR.rot, fontSize: r * 0.7 }, splitLine: { lineStyle: { color: "rgba(255,255,255,.07)" } } };
    const x = H.map((h) => h.h.slice(11, 13) + "h");
    grafico("g-obs", H.length ? {
      backgroundColor: "transparent", animationDuration: 600, textStyle: { fontFamily: fonte },
      grid: [{ left: r * 2.4, right: r * 0.6, top: r * 1.5, height: "50%" }, { left: r * 2.4, right: r * 0.6, top: "74%", bottom: r * 1.4 }],
      tooltip: Object.assign({ trigger: "axis" }, dica), axisPointer: { link: [{ xAxisIndex: "all" }], lineStyle: { color: "rgba(255,255,255,.3)" } },
      title: [{ text: "Temperatura (°C)", left: r * 2.4, top: 0, textStyle: { color: COR.rot, fontSize: r * 0.7, fontWeight: 400 } },
        { text: "Chuva (mm por hora)", left: r * 2.4, top: "64%", textStyle: { color: COR.rot, fontSize: r * 0.7, fontWeight: 400 } }],
      xAxis: [{ type: "category", data: x, gridIndex: 0, axisLabel: { show: false }, axisLine: eixo.axisLine, axisTick: eixo.axisTick },
        Object.assign({ type: "category", data: x, gridIndex: 1 }, eixo, { splitLine: { show: false } })],
      yAxis: [Object.assign({ type: "value", scale: true, gridIndex: 0, splitNumber: 3 }, eixo), Object.assign({ type: "value", gridIndex: 1, splitNumber: 1, min: 0 }, eixo)],
      series: [
        { name: "_min", type: "line", data: H.map((h) => h.tmin), stack: "f", lineStyle: { opacity: 0 }, symbol: "none", tooltip: { show: false } },
        { name: "_faixa", type: "line", data: H.map((h) => (h.tmax != null && h.tmin != null ? +(h.tmax - h.tmin).toFixed(2) : null)), stack: "f", lineStyle: { opacity: 0 }, symbol: "none", areaStyle: { color: "rgba(231,102,36,.16)" }, tooltip: { show: false } },
        { name: "Temperatura", type: "line", data: H.map((h) => h.tmed), symbol: "none", smooth: 0.2, lineStyle: { color: "#e76624", width: 2.2 }, itemStyle: { color: "#e76624" }, tooltip: { valueFormatter: (v) => n(v, 1) + " °C" } },
        { name: "Chuva", type: "bar", xAxisIndex: 1, yAxisIndex: 1, data: H.map((h) => h.chuva), itemStyle: { color: "#338ced", borderRadius: [3, 3, 0, 0] }, barMaxWidth: r * 0.9, tooltip: { valueFormatter: (v) => n(v, 1) + " mm" } },
      ],
    } : { title: { text: "Sem horas da estação", left: "center", top: "middle", textStyle: { color: COR.rot, fontSize: r * 0.8 } } });
    // rosa dos ventos das últimas 24 h: horas por rumo (8 setores), por faixa de velocidade
    const comDir = H.filter((h) => h.dir != null && h.vento > 0), setores = ["N", "NE", "L", "SE", "S", "SO", "O", "NO"], faixas = [[0, 5, "até 5"], [5, 10, "5–10"], [10, 20, "10–20"], [20, 999, "20+ km/h"]];
    const cores = ["#9dc8f7", "#6aabf1", "#338ced", "#e76624"];
    grafico("g-rosa", comDir.length >= 3 ? {
      backgroundColor: "transparent", animationDuration: 600, textStyle: { fontFamily: fonte },
      polar: { radius: ["6%", "62%"], center: ["50%", "44%"] }, angleAxis: { type: "category", data: setores, startAngle: 112.5, axisLine: { lineStyle: { color: "rgba(255,255,255,.2)" } }, axisLabel: { color: COR.rot, fontSize: r * 0.66 }, axisTick: { show: false } },
      radiusAxis: { axisLabel: { show: false }, axisLine: { show: false }, axisTick: { show: false }, splitLine: { lineStyle: { color: "rgba(255,255,255,.08)" } } },
      tooltip: Object.assign({ formatter: (p) => p.seriesName + " · de " + p.name + ": " + p.value + " h" }, dica),
      legend: { bottom: 0, itemWidth: r * 0.8, itemHeight: r * 0.3, icon: "roundRect", textStyle: { color: COR.rot, fontSize: r * 0.62 } },
      series: faixas.map(([a, b, nome], k) => ({ name: nome, type: "bar", coordinateSystem: "polar", stack: "v", itemStyle: { color: cores[k] },
        data: setores.map((_, s) => comDir.filter((h) => Math.round(h.dir / 45) % 8 === s && h.vento >= a && h.vento < b).length) })),
    } : { title: { text: "A rosa aparece quando a estação\njuntar horas com a direção do vento", left: "center", top: "middle", textStyle: { color: COR.rot, fontSize: r * 0.72, fontWeight: 400, lineHeight: r * 1.1 } } });
  }

  // ------------------------------------------------------------------ tela
  async function tela(D, renovar) {
    if (!window.L) { $("r-aviso").hidden = false; $("r-aviso").textContent = "O mapa não carregou (Leaflet)."; return; }
    montar(); instrumentos(D); graficos(D);
    if (!tRenova) tRenova = setInterval(() => { if (document.getElementById("tela-radar").classList.contains("ativa")) tela(window.ClimaConfinamento.dados, true); }, 10 * 60 * 1000);
    for (const m of [mapas.sat, mapas.radar]) m.invalidateSize();
    for (const id in gr) gr[id].resize();
    const antes = quadros.length ? quadros[quadros.length - 1].t : null;
    await buscarQuadros(); marcas();
    // ao entrar na aba a animação começa sozinha, do primeiro quadro observado até +72 h; na renovação de 10 min segue de onde está
    if (!renovar) { mostrar(0); tocar(true); }
    else { if (!antes || quadros[nObs - 1].t !== antes) mostrar(Math.min(atual, quadros.length - 1)); tocar(tocando); }
  }
  function ligar() {
    $("bt-play").addEventListener("click", () => tocar(!tocando));
    $("bt-ant").addEventListener("click", () => { tocar(false); mostrar(atual - 1); });
    $("bt-prox").addEventListener("click", () => { tocar(false); mostrar(atual + 1); });
    $("bt-ult").addEventListener("click", () => { tocar(false); mostrar(quadros.length - 1); });
    $("trilho").addEventListener("input", (e) => { tocar(false); mostrar(+e.target.value); });
    addEventListener("resize", () => { if (mapas) { mapas.sat.invalidateSize(); mapas.radar.invalidateSize(); } for (const id in gr) gr[id].resize(); });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", ligar); else ligar();
  window.Radar = { tela, parar: () => { clearTimeout(tAnim); } };
})();
