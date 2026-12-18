/* Clima do Confinamento — tela Radar: satélite infravermelho (GOES-16, NASA GIBS) e radar de chuva (RainViewer) animados
   sobre o confinamento, com os instrumentos da estação, como um painel de aeronave.
   Fontes abertas, lidas direto pelo navegador: NASA GIBS (sem chave, quadros de 10 min com uns 25 min de atraso),
   RainViewer (sem chave, quadros de 10 min das últimas 2 h; uso livre com crédito), Esri World Imagery (fundo). */
(function () {
  "use strict";
  const CFG = window.CC_CONFIG, C = window.Calc, P = CFG.ponto, K = CFG.conforto;
  const $ = (id) => document.getElementById(id);
  const nf = (d) => new Intl.NumberFormat("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });
  const n = (v, d) => (v == null || !isFinite(v) ? "–" : nf(d || 0).format(v));
  const COR = { ciano: "#39d5ff", verde: "#39e27a", ambar: "#ffb21e", verm: "#ff3d3d", mag: "#ff5ad9", rot: "#7d93a0", borda: "#1b2a35", texto: "#e6f1f5" };
  const RUMOS = ["N", "NNE", "NE", "ENE", "L", "ESE", "SE", "SSE", "S", "SSO", "SO", "OSO", "O", "ONO", "NO", "NNO"];
  const rumo = (g) => (g == null ? "–" : RUMOS[Math.round((g % 360) / 22.5) % 16]);
  const GIBS = "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/GOES-East_ABI_Band13_Clean_Infrared/default/{t}/GoogleMapsCompatible_Level6/{z}/{y}/{x}.png";
  const ESRI = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";
  const LIMITES = "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}";
  const RV = "https://api.rainviewer.com/public/weather-maps.json";
  const PASSO = 600, ATRASO_IR = 30 * 60, QUADROS = 13;   // 10 min por quadro; o GOES chega uns 25–30 min depois; 2 h de animação

  let mapas = null, quadros = [], atual = 0, tocando = true, tAnim = null, ultimaBusca = 0, montado = false, tRenova = null;

  const hhmm = (ts) => { const d = new Date((ts + P.utc * 3600) * 1000); return String(d.getUTCHours()).padStart(2, "0") + ":" + String(d.getUTCMinutes()).padStart(2, "0"); };
  const isoUtc = (ts) => new Date(ts * 1000).toISOString().slice(0, 19) + "Z";

  // ------------------------------------------------------------------ mapas
  function anel(mapa, km) {
    L.circle([P.lat, P.lon], { radius: km * 1000, color: COR.ciano, weight: 1, opacity: 0.55, fill: false, dashArray: km % 100 === 0 ? null : "4 5", interactive: false }).addTo(mapa);
    L.marker(L.latLng(P.lat + km / 111.32, P.lon), { interactive: false, icon: L.divIcon({ className: "anel-rot", html: km + " km", iconSize: [40, 12], iconAnchor: [-4, 6] }) }).addTo(mapa);
  }
  function alvo(mapa) {
    const svg = '<svg viewBox="0 0 40 40" width="40" height="40" style="overflow:visible"><circle cx="20" cy="20" r="6" fill="none" stroke="' + COR.ciano + '" stroke-width="2"/>' +
      '<path d="M20 2v10M20 28v10M2 20h10M28 20h10" stroke="' + COR.ciano + '" stroke-width="2"/></svg><span class="alvo" style="position:absolute;left:44px;top:12px">YPOTI</span>';
    L.marker([P.lat, P.lon], { interactive: false, icon: L.divIcon({ className: "", html: svg, iconSize: [40, 40], iconAnchor: [20, 20] }) }).addTo(mapa);
  }
  function seta(mapa) { // o vento da estação: seta magenta saindo do confinamento para onde o vento sopra
    const m = L.marker([P.lat, P.lon], { interactive: false, icon: L.divIcon({ className: "", html: "", iconSize: [1, 1] }) }).addTo(mapa); return m;
  }
  function criar(id, zoom, comFundo) {
    const m = L.map(id, { center: [P.lat, P.lon], zoom, zoomControl: false, attributionControl: true, minZoom: 3, maxZoom: 9, zoomSnap: 0.5, worldCopyJump: false });
    L.control.zoom({ position: "bottomright" }).addTo(m);
    m.attributionControl.setPrefix(false);
    L.tileLayer(ESRI, { maxZoom: 19, className: "fundo-sat", attribution: "Esri World Imagery" }).addTo(m);
    m.getPane("tilePane").style.filter = "none";
    L.tileLayer(LIMITES, { maxZoom: 19, opacity: 0.55, pane: "shadowPane", attribution: "" }).addTo(m);
    alvo(m);
    return m;
  }
  function montar() {
    if (montado || !window.L) return;
    montado = true;
    const m1 = criar("mapa-sat", 5), m2 = criar("mapa-radar", 7.5);
    // fundo mais escuro e frio, para o realce do IR e do radar aparecer como num display
    for (const m of [m1, m2]) m.getContainer().querySelector(".leaflet-tile-pane").style.cssText += ";filter:saturate(.55) brightness(.62) contrast(1.05)";
    m1.attributionControl.addAttribution("GOES-16 · NASA GIBS");
    m2.attributionControl.addAttribution('<a href="https://www.rainviewer.com" target="_blank" rel="noopener">RainViewer</a>');
    [100, 200, 400].forEach((k) => anel(m1, k)); [25, 50, 100].forEach((k) => anel(m2, k));
    // as camadas animadas ficam num painel acima do fundo, sem o filtro do fundo
    for (const m of [m1, m2]) { m.createPane("anim"); m.getPane("anim").style.zIndex = 350; }
    mapas = { sat: m1, radar: m2, ventoSat: seta(m1), vento: seta(m2), ir: {}, rv: {} };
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
    $("radar-fonte").textContent = passados.length ? "" : "radar indisponível agora";
  }
  function camadaIr(ts) {
    if (!mapas.ir[ts]) mapas.ir[ts] = L.tileLayer(GIBS.replace("{t}", isoUtc(ts)), { pane: "anim", maxNativeZoom: 6, maxZoom: 9, opacity: 0, tileSize: 256, crossOrigin: false, attribution: "" }).addTo(mapas.sat);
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
    const q = quadros[atual], irVis = camadaIr(q.ir), rvVis = camadaRv(q.rv);
    // pré-carrega o próximo para a animação não piscar
    const prox = quadros[(atual + 1) % quadros.length]; camadaIr(prox.ir); camadaRv(prox.rv);
    for (const k in mapas.ir) mapas.ir[k].setOpacity(mapas.ir[k] === irVis ? 0.82 : 0);
    for (const k in mapas.rv) mapas.rv[k].setOpacity(mapas.rv[k] === rvVis ? 0.9 : 0);
    $("hora-sat").textContent = hhmm(q.ir); $("hora-radar").textContent = q.rv ? hhmm(q.t) : "–";
    const fr = quadros.length > 1 ? atual / (quadros.length - 1) : 1;
    $("trilho-feito").style.width = fr * 100 + "%"; $("trilho-cursor").style.left = fr * 100 + "%"; $("trilho").value = atual;
    $("relogio-anim").innerHTML = hhmm(q.t) + "<small>" + (atual === quadros.length - 1 ? "ÚLTIMO QUADRO" : "QUADRO " + (atual + 1) + "/" + quadros.length) + "</small>";
  }
  function tocar(sim) {
    tocando = sim; clearTimeout(tAnim);
    $("bt-play").innerHTML = sim ? '<svg viewBox="0 0 24 24"><path d="M8 5v14M16 5v14" stroke="currentColor" stroke-width="2.4"/></svg>' : '<svg viewBox="0 0 24 24"><path d="M7 4l13 8-13 8z" fill="currentColor"/></svg>';
    if (!sim || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const passo = () => { mostrar(atual + 1); tAnim = setTimeout(passo, atual === quadros.length - 1 ? 2200 : 650); };
    tAnim = setTimeout(passo, 650);
  }
  function marcas() {
    if (!quadros.length) return;
    $("trilho").max = quadros.length - 1;
    $("trilho-marcas").innerHTML = quadros.map((q, i) => (i % 3 === 0 || i === quadros.length - 1 ? '<span style="left:' + (i / (quadros.length - 1)) * 100 + '%">' + hhmm(q.t) + "</span>" : "")).join("");
  }

  // ------------------------------------------------------------------ instrumentos
  const icone = { chuva: '<svg viewBox="0 0 24 24"><path d="M7 15a4 4 0 0 1 .5-8 5.5 5.5 0 0 1 10.6 1.5A3.3 3.3 0 0 1 17.5 15z"/><path d="M8 18l-1 2M12 18l-1 2M16 18l-1 2"/></svg>',
    sol: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
    aviso: '<svg viewBox="0 0 24 24"><path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18v.5"/></svg>' };
  function dial(dir, vel) {
    const ticks = Array.from({ length: 36 }, (_, i) => { const a = i * 10 * Math.PI / 180, r1 = i % 9 === 0 ? 41 : 44, r2 = 48;
      return '<line x1="' + (50 + r1 * Math.sin(a)).toFixed(1) + '" y1="' + (50 - r1 * Math.cos(a)).toFixed(1) + '" x2="' + (50 + r2 * Math.sin(a)).toFixed(1) + '" y2="' + (50 - r2 * Math.cos(a)).toFixed(1) + '" stroke="' + (i % 9 === 0 ? COR.texto : COR.rot) + '" stroke-width="' + (i % 9 === 0 ? 1.6 : 0.8) + '"/>'; }).join("");
    const letras = [["N", 0], ["L", 90], ["S", 180], ["O", 270]].map(([t, g]) => { const a = g * Math.PI / 180; return '<text x="' + (50 + 33 * Math.sin(a)).toFixed(1) + '" y="' + (53.5 - 33 * Math.cos(a)).toFixed(1) + '" fill="' + COR.rot + '" font-size="9" text-anchor="middle" font-family="B612 Mono, monospace">' + t + "</text>"; }).join("");
    const agulha = dir == null || !(vel > 0) ? "" : '<g transform="rotate(' + dir + ' 50 50)"><path d="M50 8 L56 26 L50 22 L44 26 Z" fill="' + COR.mag + '"/><line x1="50" y1="22" x2="50" y2="78" stroke="' + COR.mag + '" stroke-width="2"/><circle cx="50" cy="82" r="3" fill="none" stroke="' + COR.mag + '" stroke-width="1.5"/></g>';
    return '<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="48" fill="#05090d" stroke="' + COR.borda + '"/>' + ticks + letras + agulha + '<circle cx="50" cy="50" r="2.5" fill="' + COR.texto + '"/></svg>';
  }
  function instrumentos(D) {
    const E = D.est || {}, a = E.conectada ? E.agora : null, idade = a && a.t ? Math.round((Date.now() + P.utc * 3600e3 - Date.parse(a.t + ":00Z")) / 60e3) : null;
    const velho = idade == null || idade > 60, chovendo = a && !velho && (a.chuvaHora || 0) > 0;
    let luz;
    if (!a) luz = '<div class="luz ambar">' + icone.aviso + "Estação desligada</div>";
    else if (velho) luz = '<div class="luz ambar">' + icone.aviso + "Sem leitura há " + (idade >= 120 ? Math.round(idade / 60) + " h" : idade + " min") + "</div>";
    else luz = chovendo ? '<div class="luz chuva">' + icone.chuva + "Chovendo</div>" : '<div class="luz seco">' + icone.sol + "Sem chuva</div>";
    $("r-anun").innerHTML = '<div class="rot">Estação do confinamento <b>' + (a ? a.t.slice(11) : "--:--") + "</b></div>" + luz +
      '<div class="linhas"><span>Chuva última hora</span><b class="mono ' + (chovendo ? "c" : "") + '">' + n(a && a.chuvaHora, 1) + ' mm</b><span>Chuva hoje</span><b class="c">' + n(a && a.chuvaHoje, 1) + " mm</b></div>";
    const it = a ? C.itu(a.temp, a.ur) : null, hl = a ? C.hli(a.temp, a.ur, (a.vento || 0) / 3.6, a.rad) : null, lim = K.hliHibrido + (K.ajusteSombra || 0), limZ = K.hliZebu + (K.ajusteSombra || 0);
    const cHli = hl == null ? "" : hl > limZ ? "v" : hl > lim ? "a" : "g", cItu = it == null ? "" : it >= K.ituPerigo ? "v" : it >= K.ituAlerta ? "a" : "g";
    $("r-temp").innerHTML = '<div class="rot">Temperatura <b>OAT</b></div><div class="grande">' + n(a && a.temp, 1) + "<small>°C</small></div>" +
      '<div class="linhas"><span>Sensação</span><b>' + n(a && a.sens, 1) + " °C</b><span>Ponto de orvalho</span><b>" + n(a && a.orvalho, 1) + " °C</b><span>Umidade</span><b>" + n(a && a.ur) + " %</b>" +
      '<span>ITU</span><b class="' + cItu + '">' + n(it, 1) + '</b><span>HLI · limite ' + lim + "/" + limZ + '</span><b class="' + cHli + '">' + n(hl, 1) + "</b></div>";
    $("r-vento").innerHTML = '<div class="rot">Vento <b>' + (a && a.dir != null ? String(Math.round(a.dir)).padStart(3, "0") + "°" : "---°") + "</b></div>" +
      '<div class="vento-corpo">' + dial(a && a.dir, a && a.vento) + '<div><div class="grande" style="font-size:2.1rem">' + n(a && a.vento) + "<small>km/h</small></div>" +
      '<div class="linhas" style="grid-template-columns:auto auto"><span>De</span><b>' + rumo(a && a.dir) + "</b><span>Rajada</span><b>" + n(a && a.rajada) + " km/h</b><span>QNH</span><b>" + n(a && a.pressao, 0) + " hPa</b></div></div></div>";
    // a seta do vento nos dois mapas: aponta para onde o vento vai (direção de onde vem + 180°)
    if (mapas) for (const mk of [mapas.vento, mapas.ventoSat]) {
      const ok = a && !velho && a.dir != null && a.vento > 0, ang = ok ? (a.dir + 180) % 360 : 0;
      mk.setIcon(L.divIcon({ className: "", iconSize: [80, 80], iconAnchor: [40, 40], html: ok ? '<svg viewBox="0 0 80 80" width="80" height="80" style="overflow:visible"><g transform="rotate(' + ang + ' 40 40)"><line x1="40" y1="34" x2="40" y2="4" stroke="' + COR.mag + '" stroke-width="2.5" stroke-dasharray="4 3"/><path d="M40 0 L46 10 L34 10 Z" fill="' + COR.mag + '"/></g></svg>' : "" }));
    }
  }

  // ------------------------------------------------------------------ gráficos da estação (24 h e rosa dos ventos)
  const gr = {};
  function grafico(id, op) { const el = $(id); if (!el) return; if (!gr[id]) gr[id] = echarts.init(el, null, { renderer: "canvas" }); gr[id].setOption(op, true); }
  function graficos(D) {
    const E = D.est || {}, H = (E.horas || []).filter((h) => h.n >= (CFG.estacao.minLeiturasHora || 6)).slice(-24), r = parseFloat(getComputedStyle(document.documentElement).fontSize) || 14;
    const eixo = { axisLine: { lineStyle: { color: "#2b4352" } }, axisTick: { show: false }, axisLabel: { color: COR.rot, fontSize: r * 0.66, fontFamily: "B612 Mono, monospace" }, splitLine: { lineStyle: { color: "rgba(57,213,255,.07)" } } };
    const x = H.map((h) => h.h.slice(11, 13) + "h");
    grafico("g-obs", H.length ? {
      backgroundColor: "transparent", animationDuration: 600, textStyle: { fontFamily: "B612, sans-serif" },
      grid: [{ left: r * 2.6, right: r * 0.8, top: r * 1.6, height: "52%" }, { left: r * 2.6, right: r * 0.8, top: "74%", bottom: r * 1.4 }],
      tooltip: { trigger: "axis", backgroundColor: "rgba(4,7,10,.95)", borderColor: "#2b4352", textStyle: { color: COR.texto, fontSize: r * 0.78, fontFamily: "B612 Mono, monospace" } },
      axisPointer: { link: [{ xAxisIndex: "all" }], lineStyle: { color: COR.ciano } },
      title: [{ text: "TEMPERATURA °C · 24 H", left: r * 2.6, top: 0, textStyle: { color: COR.rot, fontSize: r * 0.64, fontWeight: 400, fontFamily: "B612, sans-serif" } },
        { text: "CHUVA mm/h", left: r * 2.6, top: "64%", textStyle: { color: COR.rot, fontSize: r * 0.64, fontWeight: 400, fontFamily: "B612, sans-serif" } }],
      xAxis: [Object.assign({ type: "category", data: x, gridIndex: 0, axisLabel: Object.assign({}, eixo.axisLabel, { show: false }) }, { axisLine: eixo.axisLine, axisTick: eixo.axisTick }),
        Object.assign({ type: "category", data: x, gridIndex: 1 }, eixo, { splitLine: { show: false } })],
      yAxis: [Object.assign({ type: "value", scale: true, gridIndex: 0, splitNumber: 3 }, eixo), Object.assign({ type: "value", gridIndex: 1, splitNumber: 1, min: 0 }, eixo)],
      series: [
        { name: "Máx.–mín. da hora", type: "line", data: H.map((h) => h.tmin), stack: "f", lineStyle: { opacity: 0 }, symbol: "none", tooltip: { show: false } },
        { name: "_faixa", type: "line", data: H.map((h) => (h.tmax != null && h.tmin != null ? +(h.tmax - h.tmin).toFixed(2) : null)), stack: "f", lineStyle: { opacity: 0 }, symbol: "none", areaStyle: { color: "rgba(57,213,255,.14)" }, tooltip: { show: false } },
        { name: "Temperatura", type: "line", data: H.map((h) => h.tmed), symbol: "none", smooth: 0.2, lineStyle: { color: COR.ciano, width: 2, shadowColor: "rgba(57,213,255,.6)", shadowBlur: 8 }, itemStyle: { color: COR.ciano } },
        { name: "Chuva", type: "bar", xAxisIndex: 1, yAxisIndex: 1, data: H.map((h) => h.chuva), itemStyle: { color: COR.verde, borderRadius: [2, 2, 0, 0] }, barMaxWidth: r * 0.9 },
      ],
    } : { title: { text: "Sem horas da estação", left: "center", top: "middle", textStyle: { color: COR.rot, fontSize: r * 0.8 } } });
    // rosa dos ventos das últimas 24 h: horas por rumo (8 setores), por faixa de velocidade
    const comDir = H.filter((h) => h.dir != null && h.vento > 0), setores = ["N", "NE", "L", "SE", "S", "SO", "O", "NO"], faixas = [[0, 5, "até 5"], [5, 10, "5–10"], [10, 20, "10–20"], [20, 999, "20+ km/h"]];
    const cores = ["#1f6f8b", "#39a9d0", COR.ciano, COR.mag];
    grafico("g-rosa", comDir.length >= 3 ? {
      backgroundColor: "transparent", animationDuration: 600,
      polar: { radius: ["8%", "72%"], center: ["50%", "54%"] }, angleAxis: { type: "category", data: setores, startAngle: 112.5, axisLine: { lineStyle: { color: "#2b4352" } }, axisLabel: { color: COR.rot, fontSize: r * 0.64, fontFamily: "B612 Mono, monospace" }, axisTick: { show: false } },
      radiusAxis: { axisLabel: { show: false }, axisLine: { show: false }, axisTick: { show: false }, splitLine: { lineStyle: { color: "rgba(57,213,255,.1)" } } },
      tooltip: { backgroundColor: "rgba(4,7,10,.95)", borderColor: "#2b4352", textStyle: { color: COR.texto, fontSize: r * 0.78 }, formatter: (p) => p.seriesName + " · de " + p.name + ": " + p.value + " h" },
      legend: { bottom: 0, itemWidth: r * 0.7, itemHeight: r * 0.45, textStyle: { color: COR.rot, fontSize: r * 0.6, fontFamily: "B612 Mono, monospace" } },
      series: faixas.map(([a, b, nome], k) => ({ name: nome, type: "bar", coordinateSystem: "polar", stack: "v", itemStyle: { color: cores[k] },
        data: setores.map((_, s) => comDir.filter((h) => Math.round(h.dir / 45) % 8 === s && h.vento >= a && h.vento < b).length) })),
    } : { title: { text: "A rosa dos ventos aparece quando a estação\njuntar horas com direção do vento", left: "center", top: "middle", textStyle: { color: COR.rot, fontSize: r * 0.7, fontWeight: 400, lineHeight: r * 1.1 } } });
  }

  // ------------------------------------------------------------------ tela
  async function tela(D) {
    if (!window.L) { $("r-aviso").hidden = false; $("r-aviso").textContent = "O mapa não carregou (Leaflet)."; return; }
    montar(); instrumentos(D); graficos(D);
    if (!tRenova) tRenova = setInterval(() => { if (document.getElementById("tela-radar").classList.contains("ativa")) tela(window.ClimaConfinamento.dados); }, 10 * 60 * 1000);
    for (const m of [mapas.sat, mapas.radar]) m.invalidateSize();
    for (const id in gr) gr[id].resize();
    const antes = quadros.length ? quadros[quadros.length - 1].t : null;
    await buscarQuadros(); marcas();
    if (!antes || quadros[quadros.length - 1].t !== antes) mostrar(quadros.length - 1);
    tocar(tocando);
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
