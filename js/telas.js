/* Mercado do Boi — desenho das seis telas (indicadores, gráficos ECharts e tabelas). */
(function () {
  "use strict";
  const C = window.Calc;
  const COR = { py: "#338ced", ypoti: "#e76624", br: "#00a888", amarelo: "#d28e05", magenta: "#e24d8b", violeta: "#9887ef",
    bom: "#0aac23", ruim: "#dc3c3d", tinta: "#EAF2EC", t2: "rgba(234,242,236,.74)", t3: "rgba(234,242,236,.5)",
    grade: "rgba(255,255,255,.07)", eixo: "rgba(255,255,255,.2)", faixa: "rgba(234,242,236,.16)",
    rampa: ["#9dc8f7", "#6aabf1", "#338ced", "#1b64be"] };
  const MES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
  const nf = (d) => new Intl.NumberFormat("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });
  const F = {
    n: (v, d) => (v == null || !isFinite(v) ? "–" : nf(d || 0).format(v)),
    pct: (v, d, sinal) => (v == null || !isFinite(v) ? "–" : (sinal && v > 0 ? "+" : "") + nf(d == null ? 1 : d).format(v * 100) + "%"),
    mesAno: (iso) => MES[+iso.slice(5, 7) - 1] + "/" + iso.slice(2, 4),
    dia: (iso) => iso.slice(8, 10) + "/" + iso.slice(5, 7) + "/" + iso.slice(0, 4),
  };
  const rem = () => parseFloat(getComputedStyle(document.documentElement).fontSize) || 14;
  // meses e dias em português nos eixos de tempo
  echarts.registerLocale("PT", { time: { month: ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"],
    monthAbbr: MES.map((m) => m[0].toUpperCase() + m.slice(1)), dayOfWeek: ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"], dayOfWeekAbbr: ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"] } });
  const graficos = {}; // id → instância
  const opcoes = {};   // id → última opção (para reanimar ao entrar na tela)

  // ------------------------------------------------------------------ base dos gráficos
  function base(extra) {
    const r = rem();
    const o = {
      backgroundColor: "transparent", textStyle: { color: COR.t2, fontFamily: getComputedStyle(document.body).fontFamily, fontSize: r * 0.82 },
      animationDuration: 1100, animationEasing: "cubicOut", animationDurationUpdate: 600,
      grid: { left: r * 0.4, right: r * 3.6, top: r * 2.6, bottom: r * 0.3, containLabel: true },
      legend: { top: 0, left: 0, itemWidth: r * 1.1, itemHeight: r * 0.28, itemGap: r * 0.9, icon: "roundRect", textStyle: { color: COR.t2, fontSize: r * 0.8 }, inactiveColor: COR.t3 },
      tooltip: { trigger: "axis", confine: true, backgroundColor: "rgba(10,28,19,.94)", borderColor: "rgba(255,255,255,.18)", borderWidth: 1,
        textStyle: { color: COR.tinta, fontSize: r * 0.82 }, axisPointer: { type: "line", lineStyle: { color: COR.eixo } }, extraCssText: "backdrop-filter:blur(12px);border-radius:12px;box-shadow:0 12px 32px rgba(0,0,0,.4)" },
    };
    return Object.assign(o, extra || {});
  }
  const eixoX = (extra) => Object.assign({ axisLine: { lineStyle: { color: COR.eixo } }, axisTick: { show: false }, axisLabel: { color: COR.t3, fontSize: rem() * 0.76, hideOverlap: true }, splitLine: { show: false } }, extra || {});
  const eixoY = (fmt, extra) => Object.assign({ type: "value", scale: true, axisLine: { show: false }, axisTick: { show: false }, splitNumber: 4,
    axisLabel: { color: COR.t3, fontSize: rem() * 0.76, formatter: fmt }, splitLine: { lineStyle: { color: COR.grade } } }, extra || {});
  const eixoTempo = (extra) => eixoX(Object.assign({ type: "time", axisLabel: { color: COR.t3, fontSize: rem() * 0.76, hideOverlap: true,
    formatter: { year: "{yyyy}", month: "{MMM}", day: "{d} {MMM}" } } }, extra || {}));
  function linha(nome, dados, cor, extra) {
    return Object.assign({ name: nome, type: "line", data: dados, showSymbol: false, symbol: "circle", symbolSize: rem() * 0.5, lineStyle: { width: 2, color: cor }, itemStyle: { color: cor },
      emphasis: { focus: "series" }, connectNulls: true }, extra || {});
  }
  const rotuloFim = (fmt, cor) => ({ endLabel: { show: true, formatter: (p) => fmt(Array.isArray(p.value) ? p.value[1] : p.value), color: COR.tinta, fontSize: rem() * 0.82, fontWeight: 600, distance: 6,
    backgroundColor: "rgba(6,19,12,.55)", padding: [2, 5], borderRadius: 5, borderColor: cor, borderWidth: 1 }, labelLayout: { moveOverlap: "shiftY" } });
  /** Faixa entre dois quantis em eixo de categorias (duas áreas empilhadas: base invisível + largura). */
  function faixa(nome, min, max) {
    return [
      { name: "_base", type: "line", data: min, stack: "faixa-" + nome, stackStrategy: "all", symbol: "none", lineStyle: { opacity: 0 }, areaStyle: { opacity: 0 }, silent: true, tooltip: { show: false }, legendHoverLink: false },
      { name: nome, type: "line", data: max.map((v, i) => (v == null || min[i] == null ? null : v - min[i])), stack: "faixa-" + nome, stackStrategy: "all", symbol: "none",
        lineStyle: { opacity: 0 }, areaStyle: { color: COR.faixa }, itemStyle: { color: "rgba(234,242,236,.4)" }, silent: true, tooltip: { show: false } },
    ];
  }
  const linhaRef = (nome, valor, cor, fmt) => ({ name: nome, type: "line", data: [], itemStyle: { color: cor }, lineStyle: { color: cor, type: "dashed", width: 1.5 },
    markLine: { silent: true, symbol: "none", data: [{ yAxis: valor }], lineStyle: { color: cor, type: "dashed", width: 1.5 },
      label: { formatter: () => fmt(valor), color: COR.tinta, fontSize: rem() * 0.78, position: "insideEndTop", backgroundColor: "rgba(6,19,12,.55)", padding: [2, 4], borderRadius: 4 } } });

  function desenhar(id, opcao, vazio) {
    const el = document.getElementById(id);
    if (!el) return;
    const aviso = el.parentElement.querySelector(".vazio");
    if (!opcao) {
      if (graficos[id]) { graficos[id].dispose(); delete graficos[id]; delete opcoes[id]; }
      el.hidden = true; if (aviso) { aviso.hidden = false; aviso.textContent = vazio || "Sem dados para mostrar."; }
      return;
    }
    el.hidden = false; if (aviso) aviso.hidden = true;
    if (!graficos[id]) graficos[id] = echarts.init(el, null, { renderer: "canvas", locale: "PT" });
    ajustarLegenda(el, opcao);
    opcoes[id] = opcao;
    graficos[id].setOption(opcao, true);
  }
  /** A legenda quebra em mais de uma linha em cartões estreitos: abre espaço na grade para ela não cobrir o eixo. */
  function ajustarLegenda(el, o) {
    if (!o.legend || o.legend.show === false) return;
    const r = rem(), nomes = (o.legend.data || o.series.filter((x) => x.name && x.name[0] !== "_").map((x) => x.name)).map((x) => (typeof x === "string" ? x : x.name));
    const unicos = [...new Set(nomes)], larg = unicos.reduce((t, n) => t + n.length * r * 0.43 + r * 2.5, 0), linhas = Math.max(1, Math.ceil(larg / Math.max(120, el.clientWidth - r)));
    const extra = (linhas - 1) * r * 1.35;
    if (!extra) return;
    if (Array.isArray(o.grid)) { o.grid.forEach((g) => { if (typeof g.top === "number") g.top += extra; }); (o.title || []).forEach((t) => { if (typeof t.top === "number") t.top += extra; }); }
    else if (o.grid && typeof o.grid.top === "number") o.grid.top += extra;
  }
  const cliques = {};
  /** Liga (uma vez) um clique nos pontos do gráfico; o tratador mais novo vale. */
  function ligarClique(id, f) { cliques[id] = f; const g = graficos[id]; if (g && !g.__clique) { g.__clique = true; g.on("click", (p) => cliques[id] && cliques[id](p)); } }
  /** Liga (uma vez) um clique em qualquer ponto da área do gráfico; devolve o valor do eixo x. */
  function ligarFundo(id, f) { cliques["fundo:" + id] = f; const g = graficos[id]; if (g && !g.__fundo) { g.__fundo = true; g.getZr().on("click", (ev) => { const pt = [ev.offsetX, ev.offsetY];
    if (g.containPixel({ gridIndex: 0 }, pt) && cliques["fundo:" + id]) cliques["fundo:" + id](g.convertFromPixel({ gridIndex: 0 }, pt)[0]); }); } }
  function reanimar(tela) {
    document.querySelectorAll("#tela-" + tela + " .grafico").forEach((el) => {
      const g = graficos[el.id];
      if (g && opcoes[el.id]) { g.resize(); g.clear(); g.setOption(opcoes[el.id], true); }
    });
  }
  function redimensionar() { for (const id in graficos) graficos[id].resize(); }

  // ------------------------------------------------------------------ indicadores (cartões de número)
  function kpis(id, itens) {
    const el = document.getElementById(id);
    el.innerHTML = itens.map((k) => {
      const d = k.delta != null && isFinite(k.delta) ? '<i class="delta ' + (k.delta > 0 ? "sobe" : k.delta < 0 ? "desce" : "") + (k.neutro ? " neutro" : "") + '">' + (k.delta > 0 ? "▲" : k.delta < 0 ? "▼" : "•") + " " + k.deltaTxt + "</i> " : "";
      if (k.texto != null) return '<div class="kpi vidro' + (k.destaque ? " destaque" : "") + '"><span class="r">' + k.rotulo + '</span><b class="v texto">' + k.texto + '</b><span class="nt">' + (k.nota || "") + "</span></div>";
      return '<div class="kpi vidro' + (k.destaque ? " destaque" : "") + '"><span class="r">' + k.rotulo + '</span><b class="v"><span class="num" data-v="' + (k.valor == null ? "" : k.valor) + '" data-d="' + (k.dec || 0) + '" data-p="' + (k.pct ? 1 : 0) + '" data-s="' + (k.sinal ? 1 : 0) + '">' +
        (k.pct ? F.pct(k.valor, k.dec, k.sinal) : (k.sinal && k.valor > 0 ? "+" : "") + F.n(k.valor, k.dec)) + "</span>" + (k.un ? "<small>" + k.un + "</small>" : "") + '</b><span class="nt">' + d + (k.nota || "") + "</span></div>";
    }).join("");
  }
  function contar(tela) { // animação de contagem dos números ao entrar na tela
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    document.querySelectorAll("#tela-" + tela + " .kpi .num").forEach((el) => {
      const v = parseFloat(el.dataset.v); if (!isFinite(v)) return;
      const d = +el.dataset.d, p = el.dataset.p === "1", s = el.dataset.s === "1", t0 = performance.now(), dur = 900;
      const passo = (t) => { const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3), x = v * e;
        el.textContent = p ? F.pct(x, d, s) : (s && x > 0 ? "+" : "") + F.n(x, d); if (k < 1) requestAnimationFrame(passo); };
      requestAnimationFrame(passo);
    });
  }

  // ================================================================== TELA — relação de troca com os futuros
  const ZONA = { bom: { txt: "bom", cor: "#0aac23", fundo: "rgba(10,172,35,.13)" }, ruim: { txt: "ruim", cor: "#dc3c3d", fundo: "rgba(220,60,61,.13)" }, normal: { txt: "na média", cor: "rgba(234,242,236,.74)" } };
  const ORD_TROCA = ["diesel", "milhoPy", "farelo", "soja", "ureia"];
  function telaTroca(M) {
    const X = M.trocaF;
    if (!X) { kpis("kpis-troca", [{ rotulo: "Relação de troca", valor: null, nota: "aguardando os dados" }]); ORD_TROCA.forEach((k) => desenhar("g-troca-" + k, null, "Sem dados agora.")); return; }
    const zTxt = (x) => { const z = ZONA[x.zona] || ZONA.normal; return '<b style="color:' + z.cor + '">' + (x.zona === "bom" ? "● bom" : x.zona === "ruim" ? "● ruim" : "● na média") + "</b>"; };
    kpis("kpis-troca", ORD_TROCA.filter((k) => X[k]).map((k) => { const x = X[k];
      return { rotulo: "Boi × " + x.nome.toLowerCase() + " · " + x.un, valor: x.hoje, dec: x.dec, destaque: x.zona === "bom",
        nota: zTxt(x) + " · percentil " + F.n(x.pos * 100, 0) + " desde " + x.desde.slice(0, 4) + (x.umAno ? " · há 1 ano " + F.n(x.umAno, x.dec) : "") };
    }));
    ORD_TROCA.forEach((k) => desenharTrocaF(k, X[k]));
    // quadro: todas as relações lado a lado
    const q = document.getElementById("quadro-troca");
    if (q) {
      const linhas = ["diesel", "milhoPy", "milho", "farelo", "soja", "sojaPy", "ureia"].filter((k) => X[k]).map((k) => { const x = X[k];
        return "<tr><th>" + x.nome + " <small>" + F.dia(x.dP).slice(0, 5) + "</small></th><td>" + F.n(x.pHoje, x.decP) + " <small>" + x.preco + "</small></td><td class=\"forte\">" + F.n(x.hoje, x.dec) + " <small>" + x.un + "</small></td><td>" +
          F.n(x.p25, x.dec) + "–" + F.n(x.p75, x.dec) + "</td><td>" + F.n(x.pos * 100, 0) + "</td><td>" + zTxt(x) + "</td><td>" + (x.umAno ? F.n(x.umAno, x.dec) : "–") + "</td><td>" + x.desde.slice(0, 4) + "</td></tr>"; });
      q.innerHTML = '<table class="conta exp troca"><thead><tr><th>boi ' + F.n(X.diesel ? X.diesel.boi : (X.milhoPy || {}).boi, 2) + ' US$/kg</th><th>preço</th><th>hoje</th><th>P25–P75</th><th>percentil</th><th>leitura</th><th>há 1 ano</th><th>desde</th></tr></thead><tbody>' + linhas.join("") + "</tbody></table>" +
        '<p class="nota-quadro">Faixa P25–P75: metade das semanas da história ficou aí. Acima dela (verde) o boi compra mais que em três de cada quatro semanas. PROGRAIN até ' + (X.prograinAte ? F.dia(X.prograinAte) : "–") + ".</p>";
    }
  }
  function desenharTrocaF(k, x) {
    const id = "g-troca-" + k, sub = document.getElementById("sub-troca-" + k);
    if (!x) { desenhar(id, null, "Sem a série deste futuro."); return; }
    const r = rem(), t = (d) => Date.parse(d + "T12:00Z"), fmt = (v) => F.n(v, x.dec);
    if (sub) sub.innerHTML = x.unLonga + " · " + x.mercado + (x.cod ? " (" + String(x.cod).replace(/\.(CBT|NYM|CME)$/, "") + ")" : "") + ": <b>" + F.n(x.pHoje, x.decP) + " " + x.preco + "</b> · boi " + F.n(x.boi, 2) + " US$/kg";
    // série semanal; no milho, um buraco onde não há dado da B3 (a StoneX termina em jan/2026)
    const dados = []; x.pts.forEach((p, i) => { if (i && C2.dif(x.pts[i - 1].d, p.d) > 60) dados.push([t(x.pts[i - 1].d) + 864e5 * 7, null]); dados.push([t(p.d), +p.r.toFixed(4)]); });
    const vals = x.pts.map((p) => p.r).concat(x.hoje != null ? [x.hoje] : []).concat(x.comp ? x.comp.pts.filter((p) => p.d >= x.pts[0].d).map((p) => p.r).concat(x.comp.hoje != null ? [x.comp.hoje] : []) : []), lo = Math.min(...vals), hi = Math.max(...vals), pad = (hi - lo) * 0.06;
    const yMin = Math.max(0, lo - pad), yMax = hi + pad, ini = t(x.pts[0].d), fim = Math.max(t(x.pts[x.pts.length - 1].d), t(x.dP || x.pts[x.pts.length - 1].d)) + 864e5 * 10;
    const porT = new Map(x.pts.map((p) => [t(p.d), p])), cp = x.comp && x.comp.pts && x.comp.pts.length ? x.comp : null;
    const cpEm = cp ? (() => { const ds = cp.pts.map((p) => t(p.d)); return (tt) => { let i = ds.length - 1; while (i >= 0 && ds[i] > tt + 3 * 864e5) i--; return i >= 0 && tt - ds[i] < 10 * 864e5 ? cp.pts[i] : null; }; })() : null;
    const lacunas = []; x.pts.forEach((p, i) => { if (i && C2.dif(x.pts[i - 1].d, p.d) > 60) lacunas.push([x.pts[i - 1].d, p.d]); });
    if (x.hoje != null && x.dP && C2.dif(x.pts[x.pts.length - 1].d, x.dP) > 60) lacunas.push([x.pts[x.pts.length - 1].d, x.dP]);
    const faixa = (de, ate, cor, txt, pos) => [{ yAxis: de, itemStyle: { color: cor }, label: { show: true, position: pos, formatter: txt, color: COR.t2, fontSize: r * 0.72, fontWeight: 600 } }, { yAxis: ate }];
    const z = ZONA[x.zona] || ZONA.normal;
    desenhar(id, base({
      grid: Object.assign(base().grid, { right: r * 3.6 }), legend: cp ? Object.assign(base().legend, { data: [x.nome, cp.nome] }) : { show: false },
      xAxis: eixoTempo({ min: ini, max: fim }), yAxis: (() => { const y = eixoY((v) => F.n(v, x.dec >= 2 ? 1 : 0)); y.axisLabel = Object.assign({}, y.axisLabel, { showMinLabel: false, showMaxLabel: false }); return Object.assign(y, { min: +yMin.toFixed(3), max: +yMax.toFixed(3), scale: true }); })(),
      tooltip: Object.assign(base().tooltip, { formatter: (ps) => { const q = porT.get(ps[0].value[0]);
        if (!q) { const hp = ps.find((p) => p.seriesName === "Hoje"); return hp ? "<b>Hoje</b><br>" + fmt(x.hoje) + " " + x.un + "<br>" + x.nome + " " + F.n(x.pHoje, x.decP) + " " + x.preco + " · boi " + F.n(x.boi, 2) + " US$/kg" : ""; }
        const orig = (o) => !o ? "" : o === "stonex" ? (x.nome === "Milho PY" ? " (StoneX produtor + disponível)" : " (CCM spot, StoneX)") : o.indexOf("prograin:") === 0 ? " (PROGRAIN" + (o.indexOf("termo") > 0 ? ", " + o.split(" ").slice(-2).join(" ") + " meses" : "") + ")" : " (" + o + ")";
        const c = cpEm ? cpEm(q.d ? t(q.d) : ps[0].value[0]) : null;
        return "<b>Semana de " + F.dia(q.d) + "</b><br>" + fmt(q.r) + " " + x.un + "<br>" + x.nome + " " + F.n(q.p, x.decP) + " " + x.preco + orig(q.o) + (c ? "<br>" + cp.nome + ": " + F.n(c.r, x.dec) + " " + x.un + " (" + F.n(c.p, cp.decP) + " " + cp.preco + ")" : "") + "<br>boi " + F.n(q.boi, 2) + " US$/kg de carcaça"; } }),
      series: [
        cp ? linha(cp.nome, cp.pts.filter((p) => p.d >= x.pts[0].d).map((p) => [t(p.d), +p.r.toFixed(4)]), COR.amarelo, Object.assign({ lineStyle: { width: 1.4, color: COR.amarelo, type: [5, 4] }, z: 3 }, cp.hoje != null ? {} : rotuloFim(fmt, COR.amarelo))) : null,
        cp && cp.hoje != null ? { name: cp.nome, type: "scatter", data: [[t(cp.dP), +cp.hoje.toFixed(4)]], symbolSize: r * 0.6, z: 5, itemStyle: { color: COR.amarelo }, label: { show: true, position: "left", formatter: () => fmt(cp.hoje), color: COR.amarelo, fontSize: r * 0.72, fontWeight: 600 }, tooltip: { show: false } } : null,
        linha(x.nome, dados, COR.tinta, Object.assign({ connectNulls: false, lineStyle: { width: 2, color: COR.tinta }, z: 4,
          markArea: { silent: true, data: [faixa(x.p75, +yMax.toFixed(3), ZONA.bom.fundo, "bom · o boi compra mais que em 3/4 das semanas", "insideTop"), faixa(+yMin.toFixed(3), x.p25, ZONA.ruim.fundo, "ruim · compra menos que em 3/4 das semanas", "insideBottom")]
            .concat(lacunas.map((g) => [{ xAxis: t(g[0]) + 864e5 * 3, itemStyle: { color: "rgba(6,19,12,.45)" }, label: { show: true, position: "inside", formatter: "sem dado\nda B3", color: COR.t3, fontSize: r * 0.68 } }, { xAxis: t(g[1]) - 864e5 * 3 }])) },
          markLine: { silent: true, symbol: "none", data: [{ yAxis: +x.p50.toFixed(4) }], lineStyle: { color: COR.t3, type: "dashed", width: 1 }, label: { formatter: "mediana " + fmt(x.p50), color: COR.t3, fontSize: r * 0.68, position: "insideStartTop" } } })),
        x.hoje == null ? null : { name: "Hoje", type: "scatter", data: [[t(x.dP), +x.hoje.toFixed(4)]], symbolSize: r * 0.85, z: 6, itemStyle: { color: z.cor === ZONA.normal.cor ? COR.tinta : z.cor, borderColor: "#06130c", borderWidth: 2 },
          label: { show: true, position: "right", formatter: () => fmt(x.hoje), color: COR.tinta, fontSize: r * 0.82, fontWeight: 700, backgroundColor: "rgba(6,19,12,.6)", padding: [2, 5], borderRadius: 5, borderColor: z.cor, borderWidth: 1 } },
      ].filter(Boolean),
    }));
  }
  const C2 = { dif: (a, b) => Math.round((Date.parse(b + "T12:00Z") - Date.parse(a + "T12:00Z")) / 864e5) };

  // ================================================================== TELA 1 — boi gordo e milho
  let modoMilho = null, ultimoMG = null;
  /** Relação de troca: quantos kg de milho 1 kg de carcaça de novillo compra, no Paraguai. */
  function desenharTroca(M) {
    const T = M.troca, r = rem(), d2 = (v) => F.n(v, 2), t = (d) => Date.parse(d + "T12:00Z");
    if (!T || !T.hist.length) { desenhar("g-milho-serie", null, "Sem as séries de boi e milho do Paraguai."); return; }
    const ini = M.milho.inicioJanela, h = T.hist.filter((x) => x.d >= ini);
    const dica = (x, tit) => "<b>" + tit + "</b><br>" + F.n(x.r, 1) + " kg de milho por kg de carcaça<br>novillo US$ " + d2(x.boi) + "/kg · milho disponível US$ " + F.n(x.milho, 0) + "/t" + (x.basis != null ? "<br><span style='opacity:.8'>milho = " + x.cod + " US$ " + F.n(x.milho - x.basis - M.troca.disp, 0) + " " + (x.basis < 0 ? "− " : "+ ") + F.n(Math.abs(x.basis), 0) + " de basis (" + (x.basisDe === "mediana do mês" ? "mediana do mês" : "StoneX de " + F.dia(x.basisDe)) + ") + " + F.n(M.troca.disp, 0) + " de disponível</span>" : "");
    const pontos = [];
    if (T.hoje) pontos.push({ name: "Hoje (Valor Agro ÷ " + T.hoje.cod + " + basis + " + F.n(T.disp, 0) + ")", value: [t(M.hoje), +T.hoje.r.toFixed(2)], x: T.hoje, cor: COR.br, pos: "bottom" });
    if (T.ypoti) pontos.push({ name: "Ypoti hoje (nossa venda ÷ nosso milho)", value: [t(M.hoje), +T.ypoti.r.toFixed(2)], x: T.ypoti, cor: COR.ypoti, pos: "top" });
    const curva = T.curva.filter((c) => c.venc > M.hoje);
    desenhar("g-milho-serie", base({
      legend: Object.assign(base().legend, { data: ["Mercado (novillo ÷ milho disponível)"].concat(T.nosso.length ? ["Novillo ÷ nosso milho"] : [], curva.length ? ["Curva B3 (BGI ÷ CCM, com basis)"] : [], pontos.map((p) => p.name)) }),
      xAxis: eixoTempo({ max: curva.length ? t(curva[curva.length - 1].venc) + 864e5 * 20 : undefined }), yAxis: eixoY((v) => F.n(v, 0)),
      tooltip: Object.assign(base().tooltip, { trigger: "item", formatter: (p) => (p.data && p.data.x ? dica(p.data.x, p.data.tit || p.seriesName) : "") }),
      series: [
        { name: "Mercado (novillo ÷ milho disponível)", type: "line", data: h.map((x) => ({ value: [t(x.d), +x.r.toFixed(2)], x, tit: "Semana de " + F.dia(x.d) })), symbol: "circle", symbolSize: 2, showSymbol: false, lineStyle: { width: 2.2, color: COR.py }, itemStyle: { color: COR.py },
          markArea: { silent: true, itemStyle: { color: "rgba(234,242,236,.06)" }, label: { show: true, position: "insideTopRight", color: COR.t3, fontSize: r * 0.66, formatter: "P10–P90 desde " + T.desde.slice(0, 4) },
            data: [[{ yAxis: +T.p10.toFixed(2) }, { yAxis: +T.p90.toFixed(2) }]] },
          markLine: { silent: true, symbol: "none", data: [{ yAxis: +T.med.toFixed(2) }], lineStyle: { color: COR.t3, type: "dashed", width: 1 },
            label: { color: COR.t3, fontSize: r * 0.68, position: "insideEndBottom", formatter: (q) => "mediana " + F.n(q.value, 1) } } },
        T.nosso.length ? { name: "Novillo ÷ nosso milho", type: "line", data: T.nosso.filter((x) => x.d >= ini).map((x) => ({ value: [t(x.d), +x.r.toFixed(2)], x, tit: "Compras de milho de " + F.mesAno(x.d) })), showSymbol: true, symbolSize: r * 0.45, lineStyle: { width: 1.6, color: COR.ypoti, type: "dotted" }, itemStyle: { color: COR.ypoti } } : null,
        curva.length ? { name: "Curva B3 (BGI ÷ CCM, com basis)", type: "line", data: curva.map((c) => ({ value: [t(c.venc), +c.r.toFixed(2)], x: c, tit: c.bgi + " ÷ " + c.ccm + " · " + F.mesAno(c.venc) })), showSymbol: true, symbolSize: r * 0.5, lineStyle: { width: 2, color: COR.amarelo, type: "dashed" }, itemStyle: { color: COR.amarelo },
          label: { show: true, position: "top", formatter: (q) => F.n(q.value[1], 1), color: COR.amarelo, fontSize: r * 0.7 }, labelLayout: { hideOverlap: true } } : null,
      ].concat(pontos.map((p) => ({ name: p.name, type: "scatter", data: [{ value: p.value, x: p.x, tit: p.name }], symbolSize: r * 0.8, itemStyle: { color: p.cor, borderColor: "#06130C", borderWidth: 2 }, z: 6,
        label: { show: true, position: p.pos, formatter: (q) => F.n(q.value[1], 1), color: COR.tinta, fontSize: r * 0.8, fontWeight: 600 } }))).filter(Boolean),
    }));
  }

  /** Limites teóricos do preço ao produtor (o gráfico da DATAGRO): piso e teto = fração do preço exportado do mês. */
  // cores das duas metodologias: SENACSA (preço exportado) em linha cheia, Novillo Tipo (APPEC) em pontilhado mais claro
  const COR_NT = { teto: "#f39a8e", piso: "#86dc96" };
  function desenharLimites(M) {
    const L = M.sen && M.sen.limites, sub = document.getElementById("sub-limites");
    const S = L ? L.semanas.filter((q) => q.inf != null && q.d >= "2024-01-01") : [];
    if (!S.length) { desenhar("g-limites", null, "Sem o preço ao produtor ou a exportação na planilha do SENACSA."); if (sub) sub.textContent = "US$/kg de carcaça"; return; }
    const r = rem(), t = (d) => Date.parse(d + "T12:00Z"), d2 = (v) => F.n(v, 2), porT = new Map(S.map((q) => [t(q.d), q]));
    const pub = S.filter((q) => !q.est), est = S.filter((q) => q.est);
    if (pub.length && est.length) est.unshift(pub[pub.length - 1]);   // emenda o trecho estimado no último mês publicado
    const h = L.hoje, temNT = S.some((q) => q.ntInf != null);
    if (sub && h) sub.innerHTML = "US$/kg de carcaça · " + (h.va ? "Valor Agro " : "") + F.dia(h.d) + ": <b>" + d2(h.prod) + "</b> · " + F.pct(h.pos, 0) + " da faixa SENACSA (" + d2(h.inf) + "–" + d2(h.sup) + ")" +
      (h.posNT != null ? " · " + F.pct(h.posNT, 0) + " da faixa Novillo Tipo (" + d2(h.ntInf) + "–" + d2(h.ntSup) + ")" : "");
    const ponto = (q, k) => [t(q.d), q[k] == null ? null : +q[k].toFixed(3)];
    const fim = { labelLayout: { moveOverlap: "shiftY" } };
    const lim = (nome, k, cor) => {
      const s = [linha(nome, pub.map((q) => ponto(q, k)), cor, Object.assign({ step: "end", lineStyle: { width: 2.4, color: cor } }, est.length ? {} : Object.assign(rotuloFim(d2, cor), fim)))];
      if (est.length) s.push(linha(nome, est.map((q) => ponto(q, k)), cor, Object.assign({ step: "end", lineStyle: { width: 2.4, color: cor, type: [6, 4] } }, rotuloFim(d2, cor), fim)));
      return s;
    };
    const limNT = (nome, k, cor) => linha(nome, S.filter((q) => q[k] != null).map((q) => ponto(q, k)), cor,
      Object.assign({ step: "end", connectNulls: false, lineStyle: { width: 2.2, color: cor, type: [2, 4], cap: "round" }, z: 4 }, rotuloFim(d2, cor), fim));
    const fimPub = pub.length ? pub[pub.length - 1].d : null;
    const nomes = ["Preço ao produtor", "Teto SENACSA", "Piso SENACSA"].concat(temNT ? ["Teto Novillo Tipo", "Piso Novillo Tipo"] : []);
    desenhar("g-limites", base({
      grid: Object.assign(base().grid, { right: r * 3.8 }),
      legend: Object.assign(base().legend, { data: nomes }),
      xAxis: eixoTempo({ min: t("2024-01-01") }), yAxis: eixoY((v) => F.n(v, 2), { min: Math.floor((Math.min(...S.map((q) => Math.min(q.prod, q.inf, q.ntInf != null ? q.ntInf : q.inf))) - 0.1) * 2) / 2 }),
      tooltip: Object.assign(base().tooltip, { formatter: (ps) => { const q = porT.get(ps[0].value[0]); if (!q) return "";
        return "<b>Semana de " + F.dia(q.d) + "</b>" + (q.va ? " · Valor Agro" : "") + "<br>produtor <b>" + d2(q.prod) + "</b> US$/kg de carcaça" +
          "<br><u>SENACSA</u>: " + d2(q.inf) + " a " + d2(q.sup) + " · " + F.pct((q.prod - q.inf) / (q.sup - q.inf), 0) + " da faixa<br>&nbsp;exportado " + d2(q.exp) + " US$/kg" + (q.est ? " (último mês publicado, " + F.mesAno(L.mesExp + "-01") + ")" : "") + " · ágio " + F.pct(q.agio, 1) +
          (q.ntInf != null ? "<br><u>Novillo Tipo</u>: " + d2(q.ntInf) + " a " + d2(q.ntSup) + " · " + F.pct((q.prod - q.ntInf) / (q.ntSup - q.ntInf), 0) + " da faixa<br>&nbsp;receita do frigorífico " + d2(q.ntKg) + " US$/kg de carcaça" + (q.ntEst ? " (último mês publicado, " + F.mesAno(L.mesNT + "-01") + ")" : "") : ""); } }),
      series: [
        { name: "_base", type: "line", data: S.map((q) => ponto(q, "inf")), stack: "lt", symbol: "none", step: "end", lineStyle: { opacity: 0 }, areaStyle: { opacity: 0 }, silent: true, tooltip: { show: false } },
        { name: "_faixa", type: "line", data: S.map((q) => [t(q.d), +(q.sup - q.inf).toFixed(3)]), stack: "lt", symbol: "none", step: "end", lineStyle: { opacity: 0 }, areaStyle: { color: "rgba(234,242,236,.05)" }, silent: true, tooltip: { show: false },
          markArea: est.length > 1 ? { silent: true, itemStyle: { color: "rgba(234,242,236,.045)" }, label: { show: true, position: "insideBottom", color: COR.t3, fontSize: r * 0.68, formatter: "exportação ainda\nnão publicada" },
            data: [[{ xAxis: t(fimPub) }, { xAxis: t(S[S.length - 1].d) + 864e5 * 6 }]] } : undefined },
        ...lim("Teto SENACSA", "sup", COR.ruim),
        ...lim("Piso SENACSA", "inf", COR.bom),
        temNT ? limNT("Teto Novillo Tipo", "ntSup", COR_NT.teto) : null,
        temNT ? limNT("Piso Novillo Tipo", "ntInf", COR_NT.piso) : null,
        linha("Preço ao produtor", S.map((q) => [t(q.d), q.prod]), COR.tinta, Object.assign({ lineStyle: { width: 2.8, color: COR.tinta }, z: 5 }, rotuloFim(d2, COR.tinta), fim)),
      ].filter(Boolean),
    }));
  }

  function telaGordo(M) {
    ultimoMG = M;
    desenharLimites(M);
    if (modoMilho == null) modoMilho = lembra.ler("mb:modoMilho") || "preco";
    const b = M.boi, m = M.milho, f = b.frente, fm = m.frente;
    kpis("kpis-gordo", [
      { rotulo: "Novillo Paraguai · Valor Agro", valor: b.pyHoje, dec: 2, un: "US$/kg carcaça", delta: b.pySemana != null ? b.pyHoje - b.pySemana : null,
        neutro: true, deltaTxt: F.n(Math.abs(b.pyHoje - b.pySemana), 2) + " na semana", nota: b.dataVA ? "· " + F.dia(b.dataVA) : "" },
      { rotulo: "Nosso preço de venda", valor: b.vendaHoje, dec: 2, un: "US$/kg carcaça", destaque: true, delta: b.premio, deltaTxt: F.n(Math.abs(b.premio), 2) + " sobre o mercado",
        nota: b.vendaHoje != null ? (b.vendaDet ? "· último lote " + F.n(b.vendaDet.ultPreco, 2) : "· " + b.vendaRef) : "aguardando dados da Ypoti" },
      { rotulo: "Basis Paraguai × Brasil", valor: b.basisHoje, pct: true, dec: 1, sinal: true, nota: (f ? "contra " + f.cod + " em dólar" : "sem cotação da B3") + (b.brHoje && b.pyHoje && M.fx.brl ? " · DATAGRO " + F.pct(b.pyHoje / (b.brHoje.rs / 15 / M.fx.brl) - 1, 1, true) : "") },
      { rotulo: "Boi gordo B3 · " + (f ? f.cod : "BGI"), valor: f ? f.reais : null, dec: 2, un: "R$/@", nota: f && f.usd ? "US$ " + F.n(f.usd, 2) + "/kg · Paraguai " + F.n(f.pyMin, 2) + " a " + F.n(f.pyMax, 2) : "" },
      { rotulo: "Milho B3 · " + (fm ? fm.cod : "CCM"), valor: fm ? fm.reais : null, dec: 2, un: "R$/saca", nota: fm && fm.usd ? "US$ " + F.n(fm.usd, 0) + "/t · PY disponível " + F.n(fm.pyMin + m.disp, 0) + " a " + F.n(fm.pyMax + m.disp, 0) + (m.cme.length ? " · CME " + F.n(m.cme[0].usd, 0) : "") : "" },
      { rotulo: "Nosso milho", valor: m.milhoHoje, dec: 0, un: "US$/t", destaque: true, nota: m.milhoHoje != null ? (m.basisNosso != null ? "basis produtor " + F.n(m.basisNosso, 0) + " · " : "") + m.milhoRef : "aguardando dados da Ypoti" },
      { rotulo: "Dólar", valor: M.fx.brl, dec: 3, un: "R$", nota: M.fx.pyg ? "Gs " + F.n(M.fx.pyg, 0) + (M.cambio ? " · BCP" : "") : "" },
    ]);

    // ---- série do novillo
    const ini = b.inicioJanela, par = (D, V) => D.map((d, i) => [d, V[i]]).filter((p) => p[0] >= ini);
    const vendas = [...b.vendaMes.entries()].map(([k, v]) => [k + "-15", +v.toFixed(3)]).filter((p) => p[0] >= ini).sort((x, y) => (x[0] < y[0] ? -1 : 1));
    const u2 = (v) => "US$ " + F.n(v, 2);
    desenhar("g-boi-serie", base({
      xAxis: eixoTempo(), yAxis: eixoY((v) => F.n(v, 1)),
      tooltip: Object.assign(base().tooltip, { valueFormatter: (v) => (v == null ? "–" : u2(v)) }),
      series: [linha("Paraguai (Valor Agro)", par(b.pyD, b.pyV), COR.py, rotuloFim((v) => F.n(v, 2), COR.py)),
        linha("Brasil (DATAGRO)", par(b.brD, b.brV), COR.br, b.brUlt && b.brUlt.d > b.ancFim ? rotuloFim((v) => F.n(v, 2), COR.br) : {}),
        vendas.length ? linha("Ypoti (venda do mês)", vendas, COR.ypoti, Object.assign({ showSymbol: true, symbolSize: rem() * 0.55, lineStyle: { width: 2, color: COR.ypoti } }, rotuloFim((v) => F.n(v, 2), COR.ypoti))) : null].filter(Boolean),
    }));

    // ---- basis sazonal do boi
    const pc = (v) => (v == null ? null : +(v * 100).toFixed(2));
    const anoTxt = String(C.anoDe(M.hoje));
    desenhar("g-boi-basis", base({
      xAxis: eixoX({ type: "category", data: MES, boundaryGap: false }), yAxis: eixoY((v) => F.n(v, 0) + "%"),
      tooltip: Object.assign(base().tooltip, { valueFormatter: (v) => (v == null ? "–" : F.n(v, 1) + "%") }),
      legend: Object.assign(base().legend, { data: ["Faixa P" + Math.round(M.S.qmin * 100) + "–P" + Math.round(M.S.qmax * 100), "Mediana", anoTxt] }),
      series: faixa("Faixa P" + Math.round(M.S.qmin * 100) + "–P" + Math.round(M.S.qmax * 100), b.saz.map((s) => pc(s.qmin)), b.saz.map((s) => pc(s.qmax))).concat([
        linha("Mediana", b.saz.map((s) => pc(s.med)), COR.t2, { lineStyle: { width: 1.5, color: COR.t2, type: "dashed" } }),
        linha(anoTxt, MES.map((_, i) => pc(b.basisAno.get(anoTxt + "-" + String(i + 1).padStart(2, "0")))), COR.py, Object.assign({ showSymbol: true, connectNulls: false }, rotuloFim((v) => F.n(v, 1) + "%", COR.py))),
      ]),
    }));

    // ---- curva do BGI
    const cv = b.curva.filter((c) => c.usd);
    desenhar("g-boi-curva", cv.length ? base({
      xAxis: eixoX({ type: "category", data: cv.map((c) => F.mesAno(c.venc)), boundaryGap: false }), yAxis: eixoY((v) => F.n(v, 2)),
      tooltip: Object.assign(base().tooltip, { formatter: (ps) => { const c = cv[ps[0].dataIndex];
        return "<b>" + c.cod + "</b> · " + F.dia(c.venc) + "<br>B3: R$ " + F.n(c.reais, 2) + "/@" + (c.liquido ? "" : " (ajuste)") + " · dólar " + F.n(c.fx, 3) +
          "<br>Brasil: US$ " + F.n(c.usd, 2) + "/kg<br>Paraguai pela mediana: US$ " + F.n(c.pyMed, 2) + "<br>Faixa do basis: US$ " + F.n(c.pyMin, 2) + " a " + F.n(c.pyMax, 2) +
          "<br><span style='opacity:.7'>basis do mês: " + F.pct(c.bMin, 1, true) + " · " + F.pct(c.bMed, 1, true) + " · " + F.pct(c.bMax, 1, true) + "</span>"; } }),
      legend: Object.assign(base().legend, { data: ["BGI em dólar", "Paraguai (mediana)", "Faixa do basis", "Valor Agro"].concat(b.vendaHoje != null ? ["Ypoti"] : []) }),
      series: faixa("Faixa do basis", cv.map((c) => +c.pyMin.toFixed(3)), cv.map((c) => +c.pyMax.toFixed(3))).concat([
        linha("BGI em dólar", cv.map((c) => +c.usd.toFixed(3)), COR.br, Object.assign({ showSymbol: true }, rotuloFim((v) => F.n(v, 2), COR.br))),
        linha("Paraguai (mediana)", cv.map((c) => +c.pyMed.toFixed(3)), COR.py, Object.assign({ showSymbol: true, lineStyle: { width: 2, color: COR.py, type: "dashed" } }, rotuloFim((v) => F.n(v, 2), COR.py))),
        linhaRef("Valor Agro", b.pyHoje, COR.py, (v) => "Valor Agro " + F.n(v, 2)),
      ]).concat(b.vendaHoje != null ? [linhaRef("Ypoti", +b.vendaHoje.toFixed(3), COR.ypoti, (v) => "Ypoti " + F.n(v, 2))] : []),
    }) : null, "Sem cotação da B3 neste momento.");

    // ---- milho: Paraguai interno × B3
    const iniM = m.inicioJanela, pm = (V) => m.d.map((d, i) => [d, V[i]]).filter((p) => p[0] >= iniM);
    const nossoM = [...m.milhoMes.entries()].map(([k, v]) => [k + "-15", +v.toFixed(1)]).filter((p) => p[0] >= iniM).sort((x, y) => (x[0] < y[0] ? -1 : 1));
    const t0 = (v) => F.n(v, 0);
    desenhar("g-milho-serie", base({
      xAxis: eixoTempo({ max: M.hoje }), yAxis: eixoY(t0),
      tooltip: Object.assign(base().tooltip, { valueFormatter: (v) => (v == null ? "–" : "US$ " + F.n(v, 0) + "/t") }),
      series: [linha("Paraguai interno (produtor)", pm(m.py), COR.py),
        linha("Disponível (produtor + " + F.n(m.disp, 0) + ")", pm(m.py).map((p) => [p[0], p[1] == null ? null : +(p[1] + m.disp).toFixed(1)]), COR.py, { lineStyle: { width: 1.1, color: COR.py, opacity: 0.55 } }),
        linha("CCM B3 à vista", pm(m.b3), COR.br),
        fm && fm.usd ? { name: "CCM hoje", type: "scatter", data: [[M.hoje, +fm.usd.toFixed(1)]], symbolSize: rem() * 0.75, itemStyle: { color: COR.br, borderColor: "#06130C", borderWidth: 2 },
          label: { show: true, position: "left", formatter: (p) => F.n(p.value[1], 0), color: COR.tinta, fontSize: rem() * 0.82, fontWeight: 600 } } : null,
        nossoM.length ? linha("Ypoti (compras do mês)", nossoM, COR.ypoti, Object.assign({ showSymbol: true }, rotuloFim(t0, COR.ypoti))) : null].filter(Boolean),
    }));

    if (modoMilho === "troca") desenharTroca(M);
    document.querySelectorAll("#alt-milho button").forEach((bt) => bt.setAttribute("aria-pressed", String(bt.dataset.modo === modoMilho)));
    document.getElementById("tit-milho-serie").textContent = modoMilho === "troca" ? "Relação de troca boi ÷ milho no Paraguai" : "Milho: Paraguai, B3 e nossas compras";
    document.getElementById("sub-milho-serie").textContent = modoMilho === "troca" ? "kg de milho disponível (produtor + " + F.n(M.milho.disp, 0) + ") por kg de carcaça" : "US$ por tonelada · basis e interno em nível produtor";

    // ---- basis sazonal do milho
    const r1 = (v) => (v == null ? null : +v.toFixed(1));
    const serieNosso = m.basisNosso != null ? [{ name: "Nosso basis hoje (− " + F.n(m.disp, 0) + " de disponível)", type: "scatter", data: [[MES[+M.hoje.slice(5, 7) - 1], r1(m.basisNosso)]], symbolSize: rem() * 0.85, itemStyle: { color: COR.ypoti, borderColor: "#06130C", borderWidth: 2 },
      label: { show: true, position: "top", formatter: (p) => F.n(p.value[1], 0), color: COR.tinta, fontSize: rem() * 0.82, fontWeight: 600 } }] : [];
    desenhar("g-milho-basis", base({
      xAxis: eixoX({ type: "category", data: MES, boundaryGap: false }), yAxis: eixoY(t0),
      tooltip: Object.assign(base().tooltip, { valueFormatter: (v) => (v == null ? "–" : "US$ " + F.n(v, 0) + "/t") }),
      legend: Object.assign(base().legend, { data: ["Faixa P" + Math.round(M.S.qmin * 100) + "–P" + Math.round(M.S.qmax * 100), "Mediana", anoTxt].concat(serieNosso.length ? ["Nosso basis hoje (− " + F.n(m.disp, 0) + " de disponível)"] : []) }),
      series: faixa("Faixa P" + Math.round(M.S.qmin * 100) + "–P" + Math.round(M.S.qmax * 100), m.saz.map((s) => r1(s.qmin)), m.saz.map((s) => r1(s.qmax))).concat([
        linha("Mediana", m.saz.map((s) => r1(s.med)), COR.t2, { lineStyle: { width: 1.5, color: COR.t2, type: "dashed" } }),
        linha(anoTxt, MES.map((_, i) => r1(m.basisAno.get(anoTxt + "-" + String(i + 1).padStart(2, "0")))), COR.py, Object.assign({ showSymbol: true, connectNulls: false }, rotuloFim(t0, COR.py))),
      ]).concat(serieNosso),
    }));

    // ---- curva do CCM (B3) e do milho de Chicago (CME), no tempo
    const cm = m.curva.filter((c) => c.usd), ch = m.cme;
    desenhar("g-milho-curva", cm.length || ch.length ? base({
      xAxis: eixoTempo({ axisLabel: { color: COR.t3, fontSize: rem() * 0.76, hideOverlap: true, formatter: (v) => F.mesAno(new Date(v).toISOString().slice(0, 10)) } }), yAxis: eixoY(t0),
      tooltip: Object.assign(base().tooltip, { formatter: (ps) => { const dia = new Date(ps[0].axisValue).toISOString().slice(0, 10), c = cm.find((x) => x.venc === dia), k = ch.find((x) => x.venc === dia);
        return (c ? "<b>" + c.cod + "</b> · " + F.dia(c.venc) + "<br>B3: R$ " + F.n(c.reais, 2) + "/saca" + (c.liquido ? "" : " (ajuste)") + " · dólar " + F.n(c.fx, 3) +
          "<br>Brasil: US$ " + F.n(c.usd, 0) + "/t<br>Paraguai pela mediana: US$ " + F.n(c.pyMed, 0) + "<br>Faixa do basis: US$ " + F.n(c.pyMin, 0) + " a " + F.n(c.pyMax, 0) +
          "<br><span style='opacity:.7'>basis do mês: " + F.n(c.bMin, 0) + " · " + F.n(c.bMed, 0) + " · " + F.n(c.bMax, 0) + " US$/t</span>" : "") +
          (k ? (c ? "<br>" : "") + "<b>Chicago " + k.cod + "</b> · " + F.dia(k.venc) + "<br>" + F.n(k.cents, 2) + " ¢/bushel = US$ " + F.n(k.usd, 0) + "/t" : ""); } }),
      legend: Object.assign(base().legend, { data: ["CCM em dólar", "Paraguai (mediana)", "Faixa do basis"].concat(ch.length ? ["Chicago (CME)"] : []).concat(m.milhoHoje != null ? ["Ypoti"] : []) }),
      series: [
        { name: "_base", type: "line", data: cm.map((c) => [c.venc, r1(c.pyMin)]), stack: "fx", stackStrategy: "all", symbol: "none", lineStyle: { opacity: 0 }, areaStyle: { opacity: 0 }, silent: true, tooltip: { show: false } },
        { name: "Faixa do basis", type: "line", data: cm.map((c) => [c.venc, r1(c.pyMax - c.pyMin)]), stack: "fx", stackStrategy: "all", symbol: "none", lineStyle: { opacity: 0 }, areaStyle: { color: COR.faixa }, itemStyle: { color: "rgba(234,242,236,.4)" }, silent: true, tooltip: { show: false } },
        linha("CCM em dólar", cm.map((c) => [c.venc, r1(c.usd)]), COR.br, Object.assign({ showSymbol: true }, rotuloFim(t0, COR.br))),
        linha("Paraguai (mediana)", cm.map((c) => [c.venc, r1(c.pyMed)]), COR.py, Object.assign({ showSymbol: true, lineStyle: { width: 2, color: COR.py, type: "dashed" } }, rotuloFim(t0, COR.py))),
      ].concat(ch.length ? [linha("Chicago (CME)", ch.map((c) => [c.venc, r1(c.usd)]), COR.amarelo, Object.assign({ showSymbol: true }, rotuloFim(t0, COR.amarelo)))] : [])
        .concat(m.milhoHoje != null ? [linhaRef("Ypoti", r1(m.milhoHoje), COR.ypoti, (v) => "Ypoti " + F.n(v, 0))] : []),
    }) : null, "Sem cotação da B3 neste momento.");
  }

  // ================================================================== TELA 2 — reposição
  /** Painel de bordo da reposição: os oito números da apresentação "Como ler o preço da reposição: α e β". */
  function bordoReposicao(M) {
    const el = document.getElementById("bordo-reposicao"), B = M.repo.bordo;
    if (!B) { el.innerHTML = '<div class="bd vidro"><span class="r">Painel de bordo</span><span class="l">Sem α e β da planilha de reposição agora.</span></div>'; return; }
    const P = B.par, us0 = (v) => "US$ " + F.n(v, 0), us2 = (v) => "US$ " + F.n(v, 2), pc = (v) => F.pct(v, 1), g = (v) => F.n(v * 1000, 0) + " g/dia";
    const ga = '<span class="ga">α</span>', gb = '<span class="gb">β</span>';
    const var4 = (v) => (v == null ? "" : ' <small class="d4 ' + (v > 0 ? "sobe" : v < 0 ? "desce" : "") + '">' + (v > 0 ? "▲" : v < 0 ? "▼" : "•") + " " + F.pct(Math.abs(v), 0) + " em 4 sem</small>");
    const t = (cls, rot, val, un, ler, dica) => '<div class="bd vidro ' + cls + '" role="listitem" title="' + dica.replace(/"/g, "&quot;") + '"><span class="r">' + rot + '</span><b class="v">' + val + '</b><span class="u">' + un + '</span><span class="l">' + ler + "</span></div>";
    const roaBom = B.roa >= P.i, folgaBoa = B.folga >= 0, intens = B.virada != null && B.beta > B.virada;
    el.innerHTML = [
      t("a", ga + " · serviço da vaca", us0(B.alfa) + var4(B.vA4), "por cabeça · percentil " + F.n(B.pA * 100, 0) + " desde 2019", "Subiu? A cria ganha e o capital da recria rende menos.",
        "α = onde a reta α + β·peso corta o eixo: o que o mercado paga pelo bezerro ter nascido. Mediana desde 2019: US$ " + F.n(B.medA, 0) + ". Câmbio do BCP de cada semana."),
      t("b", gb + " · quilo produzido", us2(B.beta) + var4(B.vB4), "por kg · percentil " + F.n(B.pB * 100, 0) + " desde 2019", "Subiu? A recria ganha: acelere o ritmo.",
        "β = inclinação da reta: quanto vale cada quilo a mais do bezerro ao toretón. Mediana desde 2019: US$ " + F.n(B.medB, 2) + "."),
      t("", ga + " em quilos, " + ga + " ÷ " + gb, F.n(B.kgAlfa, 0) + " kg", "de quilo produzido", "Quanto maior, menor a vantagem do leve (hoje rende " + F.n(B.vantagemLeve, 2) + " vez o pesado).",
        "α ÷ β: o serviço da vaca medido em quilos produzidos. Vantagem do leve = (α + β·" + P.wPesado + ") ÷ (α + β·" + P.wLeve + ")."),
      t("", "Retorno sobre o ativo", pc(B.roa), "ao ano, 365·L ÷ V", "Compare com o juro, de " + pc(P.i) + ' ao ano: <b class="' + (roaBom ? "bom" : "ruim") + '">' + (roaBom ? "acima" : "abaixo") + "</b>.",
        "L = β·g − c = " + us2(B.beta) + " × " + F.n(P.g, 2) + " − " + us2(P.c) + " = " + us2(B.L) + " por cabeça-dia. V = α + β·" + P.wLeve + " = " + us0(B.V) + ". Sem custo do capital."),
      t("b", "GMD mínimo a " + pc(P.i), g(B.gMin), "exemplo: " + g(P.g),
        folgaBoa ? "Folga de " + g(B.folga) + " sobre o mínimo." : '<b class="ruim">Faltam ' + g(-B.folga) + "</b> para render o juro.",
        "g* = c ÷ β + i·α ÷ (365·β) + i·w ÷ 365: o ganho que paga a diária e o juro do capital parado no animal. Sem juro: " + g(B.gMinSemJuro) + "."),
      t("b", "Virada da intensificação", B.virada != null ? us2(B.virada) : "–", "por kg, Δc ÷ Δg",
        B.virada != null ? gb + " está " + F.pct(Math.abs(B.acimaVirada), 0) + (intens ? ' acima: <b class="bom">intensificar paga</b>.' : ' abaixo: <b class="ruim">intensificar não paga</b>.') : "Configure os sistemas na engrenagem.",
        "Sistema A: " + F.n(P.gA, 2) + " kg/dia a US$ " + F.n(P.cA, 0) + "/mês; B: " + F.n(P.gB, 2) + " kg/dia a US$ " + F.n(P.cB, 0) + "/mês. B ganha se β > Δc ÷ Δg."),
      t("a", "Fatia de " + ga + " do estoque", F.pct(B.fatiaLeve, 0) + " · " + F.pct(B.fatiaPesado, 0), "no leve (" + P.wLeve + " kg) · no pesado (" + P.wPesado + " kg)", "É a parte do capital que não é quilo.",
        "s = α ÷ (α + β·w). O leve é uma posição em α (segue o ciclo da cria); o pesado, em β (anda com o boi gordo)."),
      t("", "Teto da vaca", us0(B.teto), "por vaca-ano · desmama " + F.pct(P.t, 0), "Sua vaca custa menos? Produza o bezerro.",
        "K* = t·(α + β·w) = " + us0(B.tetoAlfa) + " de α + " + us0(B.teto - B.tetoAlfa) + " dos quilos. Custo anual completo da vaca, já descontada a venda de descartes."),
    ].join("");
  }

  function telaReposicao(M) {
    const R = M.repo, u = R.u, a = R.ant, ag = R.agioHoje;
    bordoReposicao(M);
    const semDados = "A planilha de reposição não respondeu.";
    const var_ = (x, y) => (x != null && y ? x / y - 1 : null);
    kpis("kpis-reposicao", u ? [
      { rotulo: "Macho 180 kg", valor: u.m180, un: "Gs/kg", neutro: true, delta: a ? var_(u.m180, a.m180) : null, deltaTxt: a ? F.pct(Math.abs(var_(u.m180, a.m180)), 1) + " na semana" : "", nota: M.fx.pyg ? "· US$ " + F.n(u.m180 / M.fx.pyg, 2) : "" },
      { rotulo: "Macho 360 kg", valor: u.m360, un: "Gs/kg", neutro: true, delta: a ? var_(u.m360, a.m360) : null, deltaTxt: a ? F.pct(Math.abs(var_(u.m360, a.m360)), 1) + " na semana" : "", nota: M.fx.pyg ? "· US$ " + F.n(u.m360 / M.fx.pyg, 2) : "" },
      { rotulo: "β · quilo produzido", valor: u.beta, un: "Gs/kg", nota: R.quadHoje ? "2º grau: " + F.n(R.quadHoje.b180, 0) + " em 180 kg · " + F.n(R.quadHoje.b360, 0) + " em 360 kg" : (M.fx.pyg ? "US$ " + F.n(u.beta / M.fx.pyg, 2) + " por kg vivo" : "") },
      { rotulo: "α · serviço da vaca (macho)", valor: u.aM / 1000, un: "mil Gs/cab", nota: "fêmea " + F.n(u.aF / 1000, 0) + " · peso do ágio aos 180 kg " + F.pct(u.aM / (u.aM + u.beta * 180), 0) },
      { rotulo: "Ágio do bezerro sobre o gordo", valor: ag ? ag.a180 : null, pct: true, dec: 0, sinal: true, nota: "180 kg, kg vivo · 360 kg " + F.pct(ag ? ag.a360 : null, 0, true) },
      { rotulo: "Nossas compras × mercado", valor: R.desvioRec != null ? Math.exp(R.desvioRec) - 1 : null, pct: true, dec: 1, sinal: true, destaque: true,
        nota: R.desvioRec != null ? F.n(R.cabRec, 0) + " cab · " + R.nRec + " compras · " + M.S.diasCompras + " dias · " + ({ vendedor: "peso do vendedor", balanca: "peso de balança", posto: "posto fazenda" })[R.baseCompra] : "aguardando dados da Ypoti" },
    ] : [{ rotulo: "Reposição", valor: null, nota: semDados }]);

    const ini = R.inicioJanela, ind = R.ind.filter((r) => r.d >= ini);
    const gs = (v) => F.n(v / 1000, 1);
    // negócios de leilão por fonte (machos), bolinha proporcional às cabeças; clicar abre a página da fonte
    const fontes = [...new Set(R.negocios.map((l) => l.fonte || "Outros"))].sort(), paleta = [COR.br, COR.amarelo, COR.magenta, COR.violeta, COR.t2];
    const corFonte = {}; fontes.forEach((f, i) => { corFonte[f] = paleta[Math.min(i, paleta.length - 1)]; });
    const pk = R.negocios.filter((l) => l.d >= ini).map((l) => l.pkg).concat(ind.map((r) => r.m180), ind.map((r) => r.m360)).filter((v) => v > 0).sort((x, y) => x - y);
    const yMin = pk.length ? Math.floor(C.quantil(pk, 0.01) / 1000) * 1000 : null, yMax = pk.length ? Math.ceil(C.quantil(pk, 0.99) / 1000) * 1000 : null;
    const tamNeg = (cab) => Math.max(rem() * 0.34, Math.min(rem() * 1.05, Math.sqrt(cab || 25) * rem() * 0.05));
    const dicaNeg = (p) => { const l = p.data.l, ref = M.repo.ind.length ? C.ultimoAte(M.repo.ind.map((r) => r.d), M.repo.ind)(l.d) : null, pr = ref ? C.precoKg(ref.beta, ref.cM, l.peso) : null;
      return "<b>" + l.fonte + "</b> · " + F.dia(l.d) + (l.feria ? "<br>" + l.feria + (l.lote ? " · lote " + l.lote : "") : "") +
        "<br>" + (l.catOrig || l.cat || "") + (l.cab ? " · " + F.n(l.cab, 0) + " cab" : " · cabeças não informadas") + " · " + F.n(l.peso, 0) + " kg" +
        "<br><b>Gs " + F.n(l.pkg, 0) + "/kg</b> · Gs " + F.n(l.pcab, 0) + "/cab" + (pr ? "<br>" + F.pct(l.pkg / pr - 1, 1, true) + " contra o indicador nesse peso" : "") +
        (l.depto ? "<br>" + l.depto + (l.vendedor ? " · " + l.vendedor : "") : (l.vendedor ? "<br>" + l.vendedor : "")) + (l.carimbo ? "<br>" + l.carimbo : "") + (l.obs ? "<br><span style='opacity:.75'>" + l.obs + "</span>" : "") +
        (l.url ? "<br><span style='opacity:.6'>clique para abrir a página da fonte</span>" : ""); };
    desenhar("g-repo-pesos", ind.length ? base({
      xAxis: eixoTempo(), yAxis: eixoY(gs, { min: yMin, max: yMax }),
      tooltip: Object.assign(base().tooltip, { trigger: "item", formatter: (p) => (p.data && p.data.l ? dicaNeg(p) : "<b>" + p.seriesName + "</b> · semana de " + F.dia(String(p.value[0]).slice(0, 10)) + "<br>Gs " + F.n(p.value[1], 0) + "/kg") }),
      series: [["180 kg", "m180"], ["230 kg", "m230"], ["300 kg", "m300"], ["360 kg", "m360"]].map(([n, k], i) =>
        linha(n, ind.map((r) => [r.d, r[k]]), COR.rampa[i], Object.assign(rotuloFim((v) => F.n(v, 0), COR.rampa[i]), { z: 4, showSymbol: true, symbolSize: rem() * 0.24, lineStyle: { width: 2.4, color: COR.rampa[i] } })))
        .concat(fontes.map((f) => ({ name: f, type: "scatter", z: 2, clip: true, data: R.negocios.filter((l) => (l.fonte || "Outros") === f && l.d >= ini).map((l) => ({ value: [l.d, l.pkg, l.cab], l })), symbolSize: (v) => tamNeg(v[2]),
          itemStyle: { color: corFonte[f], opacity: 0.42, borderColor: "rgba(6,19,12,.6)", borderWidth: 0.5 }, emphasis: { scale: 1.8, itemStyle: { opacity: 1 } } }))),
    }) : null, semDados);
    ligarClique("g-repo-pesos", (p) => { if (p.data && p.data.l && p.data.l.url) window.open(p.data.l.url, "_blank", "noopener"); });

    const agio = R.agio.filter((r) => r.d >= ini), nossas = R.compras.filter((c) => c.d >= ini && c.agio != null && c.sexo === "Macho");
    const nossasMes = [...C.porMes(nossas.map((c) => ({ d: c.d, v: c.agio, w: c.cab }))).entries()].sort((x, y) => (x[0] < y[0] ? -1 : 1)).map(([k, v]) => [k + "-15", +(v * 100).toFixed(1)]);
    desenhar("g-repo-agio", agio.length ? base({
      xAxis: eixoTempo(), yAxis: eixoY((v) => F.n(v, 0) + "%"),
      tooltip: Object.assign(base().tooltip, { valueFormatter: (v) => (v == null ? "–" : F.n(v, 0) + "%") }),
      series: [linha("Bezerro 180 kg", agio.map((r) => [r.d, r.a180 == null ? null : +(r.a180 * 100).toFixed(1)]), COR.rampa[0], rotuloFim((v) => F.n(v, 0) + "%", COR.rampa[0])),
        linha("Toretón 360 kg", agio.map((r) => [r.d, r.a360 == null ? null : +(r.a360 * 100).toFixed(1)]), COR.rampa[3], rotuloFim((v) => F.n(v, 0) + "%", COR.rampa[3])),
        nossasMes.length ? linha("Nossas compras (média do mês)", nossasMes, COR.ypoti, Object.assign({ showSymbol: true }, rotuloFim((v) => F.n(v, 0) + "%", COR.ypoti))) : null].filter(Boolean),
    }) : null, semDados);

    // ---- α no tempo (serviço da vaca)
    const daInd = (k, div) => ind.map((x) => [x.d, x[k] == null ? null : +(x[k] / div).toFixed(3)]);
    desenhar("g-repo-alfa", ind.length ? base({
      xAxis: eixoTempo(), yAxis: eixoY((v) => F.n(v, 1)),
      tooltip: Object.assign(base().tooltip, { valueFormatter: (v) => (v == null ? "–" : "Gs " + F.n(v, 2) + " milhões/cab") }),
      series: [linha("α macho", daInd("aM", 1e6), COR.py, rotuloFim((v) => F.n(v, 2), COR.py)), linha("α fêmea", daInd("aF", 1e6), COR.magenta, rotuloFim((v) => F.n(v, 2), COR.magenta))],
    }) : null, semDados);

    // ---- nuvem α + β·w (valor por cabeça) e hipérbole do ágio (preço por kg)
    if (u) {
      const mk = (sexo) => R.nuvem.filter((l) => l.sexo === sexo), W = [80, 110, 140, 170, 200, 230, 260, 290, 320, 350, 380, 410, 440];
      const nos = R.comprasRec.filter((c) => c.sexo === "Macho");
      const tam = (cab) => Math.max(rem() * 0.6, Math.min(rem() * 1.5, Math.sqrt(cab || 30) * rem() * 0.07));
      const tamL = (cab) => Math.max(rem() * 0.32, Math.min(rem() * 0.95, Math.sqrt(cab || 25) * rem() * 0.045));
      const pontos = (arr, ix, fy, cor, op, nome) => ({ name: nome, type: "scatter", xAxisIndex: ix, yAxisIndex: ix, data: arr.map((l) => [l.peso, fy(l), l.d, l.cab, (l.fonte || "Ypoti") + (l.feria ? " · " + l.feria : ""), l.pkg]), symbolSize: (v) => tamL(v[3]),
        itemStyle: { color: cor, opacity: op }, emphasis: { scale: 1.6 } });
      const nosso = (ix, fy) => ({ name: "Nossas compras", type: "scatter", xAxisIndex: ix, yAxisIndex: ix, z: 5, data: nos.map((c) => [c.peso, fy(c), c.d, c.cab, c.destino, c.pkg, c.desvio]), symbolSize: (v) => tam(v[3]),
        itemStyle: { color: COR.ypoti, opacity: 0.92, borderColor: "#06130C", borderWidth: 2 } });
      const reta = (nome, ix, f, cor) => ({ name: nome, type: "line", xAxisIndex: ix, yAxisIndex: ix, data: W.map((w) => [w, f(w)]), showSymbol: false, smooth: ix === 1, lineStyle: { width: 2.5, color: cor }, itemStyle: { color: cor }, z: 4, tooltip: { show: false } });
      const gq = R.quadHoje && R.quadHoje.d === u.d ? R.quadHoje.g : null;
      const estreito = (document.getElementById("g-repo-nuvem").clientWidth || 999) < 620;
      const r = rem(), tip = (p) => { const v = p.value; return "<b>" + p.seriesName + "</b> · " + F.dia(v[2]) + "<br>" + (v[3] ? F.n(v[3], 0) + " cab · " : "") + F.n(v[0], 0) + " kg<br>Gs " + F.n(v[5], 0) + "/kg · Gs " + F.n(v[5] * v[0], 0) + "/cab" +
        (v[4] ? "<br><span style='opacity:.7'>" + v[4] + "</span>" : "") + (v[6] != null ? "<br>" + F.pct(Math.exp(v[6]) - 1, 1, true) + " contra o indicador" : ""); };
      desenhar("g-repo-nuvem", base({
        tooltip: Object.assign(base().tooltip, { trigger: "item", formatter: tip }),
        legend: Object.assign(base().legend, { data: ["Leilões · macho", "Leilões · fêmea", "α + β·w macho", "α + β·w fêmea"].concat(gq ? ["Macho, 2º grau"] : []).concat(R.ajustePond ? ["Macho ponderado por cabeças"] : []).concat(nos.length ? ["Nossas compras"] : []) }),
        // no celular os dois painéis ficam um sobre o outro
        grid: estreito ? [{ left: r * 0.4, right: r * 1.2, top: r * 5.2, height: "34%", containLabel: true }, { left: r * 0.4, right: r * 1.2, top: "60%", bottom: r * 1.6, containLabel: true }]
          : [{ left: r * 0.4, right: "52%", top: r * 3.4, bottom: r * 1.6, containLabel: true }, { left: "52%", right: r * 1.2, top: r * 3.4, bottom: r * 1.6, containLabel: true }],
        title: [{ text: "Valor por cabeça = α + β · peso   (milhões de Gs)", left: r * 0.4, top: estreito ? r * 3.6 : r * 1.7, textStyle: { color: COR.t3, fontSize: r * 0.76, fontWeight: 400 } },
          { text: "Preço por quilo = β + α ÷ peso   (mil Gs/kg)", left: estreito ? r * 0.4 : "52%", top: estreito ? "55%" : r * 1.7, textStyle: { color: COR.t3, fontSize: r * 0.76, fontWeight: 400 } }],
        xAxis: [0, 1].map((i) => eixoX({ type: "value", gridIndex: i, min: 60, max: 460, name: "peso vivo (kg)", nameLocation: "middle", nameGap: r * 1.5, nameTextStyle: { color: COR.t3, fontSize: r * 0.74 } })),
        yAxis: [eixoY((v) => F.n(v, 1), { gridIndex: 0, scale: false }), eixoY((v) => F.n(v, 0), { gridIndex: 1 })],
        series: [pontos(mk("Fêmea"), 0, (l) => l.pkg * l.peso / 1e6, COR.magenta, 0.4, "Leilões · fêmea"), pontos(mk("Macho"), 0, (l) => l.pkg * l.peso / 1e6, COR.py, 0.55, "Leilões · macho"),
          reta("α + β·w fêmea", 0, (w) => (u.aF + u.beta * w) / 1e6, COR.magenta), reta("α + β·w macho", 0, (w) => (u.aM + u.beta * w) / 1e6, COR.py),
          pontos(mk("Fêmea"), 1, (l) => l.pkg / 1000, COR.magenta, 0.4, "Leilões · fêmea"), pontos(mk("Macho"), 1, (l) => l.pkg / 1000, COR.py, 0.55, "Leilões · macho"),
          reta("α + β·w fêmea", 1, (w) => (u.beta + u.aF / w) / 1000, COR.magenta),
          Object.assign(reta("α + β·w macho", 1, (w) => (u.beta + u.aM / w) / 1000, COR.py), { markLine: { silent: true, symbol: "none", data: [{ yAxis: u.beta / 1000 }], lineStyle: { color: COR.t2, type: "dashed", width: 1.2 },
            label: { formatter: "β = " + F.n(u.beta, 0), color: COR.tinta, fontSize: r * 0.76, position: "insideStartTop" } } }),
        ].concat(gq ? [0, 1].map((ix) => Object.assign(reta("Macho, 2º grau", ix, (w) => (ix ? u.beta * (gq.k + gq.c / w + gq.q * w) / 1000 : u.beta * (gq.k * w + gq.c + gq.q * w * w) / 1e6), COR.violeta),
          { smooth: true, lineStyle: { width: 2.2, color: COR.violeta } })) : [])
          .concat(R.ajustePond ? [0, 1].map((ix) => Object.assign(reta("Macho ponderado por cabeças", ix, (w) => (ix ? (R.ajustePond.beta + R.ajustePond.alfa / w) / 1000 : (R.ajustePond.alfa + R.ajustePond.beta * w) / 1e6), COR.tinta), { lineStyle: { width: 1.6, color: COR.tinta, type: "dashed" } })) : [])
          .concat(nos.length ? [nosso(0, (c) => c.pcab / 1e6), nosso(1, (c) => c.pkg / 1000)] : []),
      }));

      // ---- β: a reta (igual em todo peso) e a curva de 2º grau (derivada em 180 e 360 kg)
      const Q = R.quad.filter((q) => q.d >= ini), mil = (v) => (v == null || !isFinite(v) ? null : +(v / 1000).toFixed(2));
      desenhar("g-repo-beta", base({
        xAxis: eixoTempo(), yAxis: eixoY((v) => F.n(v, 0)),
        tooltip: Object.assign(base().tooltip, { valueFormatter: (v) => (v == null ? "–" : "Gs " + F.n(v * 1000, 0) + "/kg") }),
        series: [linha("β da reta", daInd("beta", 1000), COR.amarelo, Object.assign({ lineStyle: { width: 2.6, color: COR.amarelo } }, rotuloFim((v) => F.n(v, 1), COR.amarelo)))]
          .concat(Q.length ? [linha("Curva em 180 kg", Q.map((q) => [q.d, mil(q.b180)]), COR.rampa[0], rotuloFim((v) => F.n(v, 1), COR.rampa[0])),
            linha("Curva em 360 kg", Q.map((q) => [q.d, mil(q.b360)]), COR.rampa[3], rotuloFim((v) => F.n(v, 1), COR.rampa[3]))] : []),
      }));
      // ---- valor do kg produzido ÷ preço do kg do animal (elasticidade do valor ao peso), em 180 e 360 kg
      const pc = (v) => (v == null || !isFinite(v) ? null : +(v * 100).toFixed(1));
      desenhar("g-repo-razao", Q.length ? base({
        xAxis: eixoTempo(), yAxis: eixoY((v) => F.n(v, 0) + "%"),
        legend: Object.assign(base().legend, { data: ["180 kg", "360 kg", { name: "Pela reta", itemStyle: { color: COR.t3 } }] }),
        tooltip: Object.assign(base().tooltip, { formatter: (ps) => { const q = Q[ps[0].dataIndex]; if (!q) return "";
          return "<b>Semana de " + F.dia(q.d) + "</b><br>180 kg: o kg a mais vale " + F.pct(q.rQ180, 0) + " do preço do kg<br>&nbsp;&nbsp;Gs " + F.n(q.b180, 0) + " ÷ Gs " + F.n(q.p180, 0) +
            "<br>360 kg: " + F.pct(q.rQ360, 0) + " · Gs " + F.n(q.b360, 0) + " ÷ Gs " + F.n(q.p360, 0) + "<br><span style='opacity:.7'>pela reta: " + F.pct(q.rL180, 0) + " e " + F.pct(q.rL360, 0) + "</span>"; } }),
        series: [linha("180 kg", Q.map((q) => [q.d, pc(q.rQ180)]), COR.rampa[0], rotuloFim((v) => F.n(v, 0) + "%", COR.rampa[0])),
          linha("360 kg", Q.map((q) => [q.d, pc(q.rQ360)]), COR.rampa[3], rotuloFim((v) => F.n(v, 0) + "%", COR.rampa[3])),
          linha("Pela reta", Q.map((q) => [q.d, pc(q.rL180)]), COR.rampa[0], { lineStyle: { width: 1.2, type: "dashed", color: COR.rampa[0], opacity: 0.7 } }),
          linha("Pela reta", Q.map((q) => [q.d, pc(q.rL360)]), COR.rampa[3], { lineStyle: { width: 1.2, type: "dashed", color: COR.rampa[3], opacity: 0.7 } })],
      }) : null, "Faltam lotes para estimar a curva de 2º grau.");
    } else { ["g-repo-nuvem", "g-repo-beta", "g-repo-razao"].forEach((id) => desenhar(id, null, semDados)); }
  }

  // ================================================================== TELA 3 — lucratividade
  const lembra = { ler(k, p) { try { return localStorage.getItem(k) || p; } catch (e) { return p; } }, gravar(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* só nesta sessão */ } } };
  let lucroModo = lembra.ler("mb:lucroModo", "usd"), operModo = lembra.ler("mb:operModo", "real"), mesFixo = null, ultimoM = null;
  let janMoedas = lembra.ler("mb:janMoedas", "1a");
  /** Solta o mês fixado pelo clique (ao trocar de tela a conta volta para hoje). */
  function soltarMes() { mesFixo = null; }

  function telaLucro(M) {
    ultimoM = M;
    const L = M.lucro, r = rem(), fix = mesFixo ? L.serie.find((s) => s.mes === mesFixo) : null;
    const A = fix ? fix.r : L.atual, G = A.global, R = A.recria, K = A.conf, p = fix ? fix.r.entrada : L.pHoje, quando = fix ? F.mesAno(fix.mes + "-01") : "hoje";
    const u0 = (v) => F.n(v, 0), sufixo = fix ? " · " + quando : "";
    kpis("kpis-lucro", [
      { rotulo: "Lucro do ciclo completo" + sufixo, valor: G.lucro, dec: 0, un: "US$/cab", destaque: true, nota: "desmamante de 180 kg até o abate · " + F.n(G.ciclo, 0) + " dias" },
      { rotulo: "TIR do ciclo" + sufixo, valor: G.tir, pct: true, dec: 1, nota: "ao ano, sobre o que foi desembolsado" },
      { rotulo: "Recria (com a RIP)", valor: R.lucro, dec: 0, un: "US$/cab", nota: "TIR " + F.pct(R.tir, 0) + " · 180 → " + F.n(R.pesoFim, 0) + " kg" },
      { rotulo: "Confinamento", valor: K.lucro, dec: 0, un: "US$/cab", nota: "TIR " + F.pct(K.tir, 0) + " · " + F.n(K.dias, 0) + " dias de cocho" },
      { rotulo: "Ponto de equilíbrio do gordo", valor: G.equilibrio, dec: 2, un: "US$/kg carcaça", nota: (fix ? "preço do mês " : "nosso preço ") + F.n(p.venda, 2) + " · folga " + F.n(p.venda - G.equilibrio, 2) },
      { rotulo: "Equilíbrio só do confinamento", valor: K.equilibrio, dec: 2, un: "US$/kg carcaça", nota: "comprando o toretón a " + F.n(p.toreton, 0) + " Gs/kg" },
    ]);

    // ---- resultado (US$/cab) ou TIR (ao ano) de cada etapa; clicar num mês fixa a conta naquele mês
    const S = L.serie, x = S.map((s) => s.mes + "-15"), tir = lucroModo === "tir";
    const val = (s, k) => { const e = s.r[k], v = tir ? (e.tir == null ? null : e.tir * 100) : e.lucro; return v == null || !isFinite(v) ? null : +v.toFixed(1); };
    const fy = tir ? (v) => F.n(v, 0) + "%" : u0;
    const marcaMes = fix ? [{ xAxis: fix.mes + "-15", lineStyle: { color: COR.tinta, width: 1.5, type: "solid" }, label: { show: true, formatter: quando, color: COR.tinta, fontSize: r * 0.78, position: "insideEndTop", backgroundColor: "rgba(6,19,12,.6)", padding: [2, 5], borderRadius: 4 } }] : [];
    const etapa = (nome, k, cor, extra) => linha(nome, S.map((s, i) => [x[i], val(s, k)]), cor, Object.assign(rotuloFim(fy, cor), extra || {}));
    document.getElementById("sub-lucro-serie").textContent = tir ? "TIR ao ano de cada etapa, com os preços e a zootecnia de cada mês" : "US$ por cabeça, com os preços e a zootecnia de cada mês";
    document.querySelectorAll("#alt-lucro button").forEach((bt) => bt.setAttribute("aria-pressed", String(bt.dataset.modo === lucroModo)));
    desenhar("g-lucro-serie", S.length > 1 ? base({
      xAxis: eixoTempo(), yAxis: eixoY(fy, { scale: false }),
      tooltip: Object.assign(base().tooltip, { valueFormatter: (v) => (v == null ? "–" : tir ? F.n(v, 0) + "% ao ano" : "US$ " + F.n(v, 0) + "/cab") }),
      series: [etapa("Ciclo completo", "global", COR.tinta, { lineStyle: { width: 3, color: COR.tinta }, z: 5 }), etapa("Recria (com a RIP)", "recria", COR.br),
        etapa("Confinamento", "conf", COR.violeta, { markLine: { silent: true, symbol: "none", data: [{ yAxis: 0, lineStyle: { color: COR.eixo, width: 1 }, label: { show: false } }].concat(marcaMes) } })],
    }) : null, "Sem lotes abatidos para montar a série (a ponte de dados não respondeu).");
    ligarFundo("g-lucro-serie", (dataX) => {
      const alvo = new Date(dataX).toISOString().slice(0, 7), perto = S.reduce((a, s) => (Math.abs(C.difDias(s.mes + "-15", alvo + "-15")) < Math.abs(C.difDias(a.mes + "-15", alvo + "-15")) ? s : a), S[0]);
      mesFixo = perto.mes === mesFixo || perto.mes === S[S.length - 1].mes ? null : perto.mes; telaLucro(ultimoM);
    });

    // ---- a operação do confinamento mês a mês (réplica do gráfico da apresentação): compra + engorda contra a receita
    const mercado = operModo === "mercado", Op = S.filter((s) => s.oper.receita != null && s.oper.engorda != null && (mercado || s.oper.compra != null));
    const xo = Op.map((s) => s.mes + "-15"), compra = Op.map((s) => +(mercado ? s.oper.compraMercado : s.oper.compra).toFixed(1));
    const corCompra = "#a8dcc3", corEngorda = "#2f8a5f";
    document.querySelectorAll("#alt-oper button").forEach((bt) => bt.setAttribute("aria-pressed", String(bt.dataset.modo === operModo)));
    document.getElementById("sub-lucro-oper").textContent = mercado ? "US$/cab, toretón a preço do mês" : "US$/cab, custos e receita reais";
    desenhar("g-lucro-oper", Op.length > 1 ? base({
      xAxis: eixoTempo(), yAxis: eixoY(u0, { scale: false }),
      legend: Object.assign(base().legend, { data: [mercado ? "Compra do boi magro (toretón do mês)" : "Custo de compra do boi magro", "Custo de engorda", "Receita com a venda"] }),
      tooltip: Object.assign(base().tooltip, { formatter: (ps) => { const i = ps[0].dataIndex, s = Op[i], c = compra[i], e = s.oper.engorda, v = s.oper.receita;
        return "<b>" + F.mesAno(s.mes + "-01") + "</b><br>Compra do boi magro: US$ " + u0(c) + "<br>Engorda: US$ " + u0(e) + "<br>Receita: US$ " + u0(v) + "<br><b>Margem: US$ " + u0(v - c - e) + "/cab</b>"; } }),
      series: [
        { name: mercado ? "Compra do boi magro (toretón do mês)" : "Custo de compra do boi magro", type: "line", stack: "custo", data: xo.map((d, i) => [d, compra[i]]), symbol: "none", lineStyle: { width: 0 }, areaStyle: { color: corCompra, opacity: 0.55 }, itemStyle: { color: corCompra }, smooth: 0.3 },
        { name: "Custo de engorda", type: "line", stack: "custo", data: xo.map((d, i) => [d, +Op[i].oper.engorda.toFixed(1)]), symbol: "none", lineStyle: { width: 0 }, areaStyle: { color: corEngorda, opacity: 0.85 }, itemStyle: { color: corEngorda }, smooth: 0.3 },
        linha("Receita com a venda", xo.map((d, i) => [d, +Op[i].oper.receita.toFixed(1)]), COR.tinta, Object.assign({ lineStyle: { width: 2.6, color: COR.tinta }, smooth: 0.3, z: 5 }, rotuloFim(u0, COR.tinta),
          marcaMes.length ? { markLine: { silent: true, symbol: "none", data: marcaMes } } : {})),
      ],
    }) : null, "Sem resultados de confinamento para montar o gráfico.");

    // ---- sensibilidade (lucro do ciclo × preço do gordo × preço do desmamante), no mês fixado ou hoje
    const sens = fix ? { dv: L.sens.dv, db: L.sens.db, z: L.sens.db.map((b) => L.sens.dv.map((v) => C.lucroYpoti(C.mesclar(p, { venda: p.venda + v, desmamante: p.desmamante * (1 + b) })).global.lucro)) } : L.sens;
    const z = sens.z, flat = [].concat.apply([], z), lim = Math.max.apply(null, flat.map(Math.abs)) || 1;
    document.getElementById("sub-lucro-sens").textContent = "Lucro do ciclo completo, US$ por cabeça" + (fix ? ", com os preços de " + quando : "");
    desenhar("g-lucro-sens", base({
      grid: { left: r * 0.4, right: r * 0.6, top: r * 1.9, bottom: r * 1.8, containLabel: true }, legend: { show: false },
      tooltip: Object.assign(base().tooltip, { trigger: "item", formatter: (q) => "Gordo a US$ " + F.n(p.venda + sens.dv[q.value[0]], 2) + "/kg<br>Desmamante a Gs " + F.n(p.desmamante * (1 + sens.db[q.value[1]]), 0) + "/kg<br><b>US$ " + F.n(q.value[2], 0) + "/cab</b>" }),
      xAxis: eixoX({ type: "category", data: sens.dv.map((d) => F.n(p.venda + d, 2)), name: "preço do gordo (US$/kg carcaça)", nameLocation: "middle", nameGap: r * 1.7, nameTextStyle: { color: COR.t3, fontSize: r * 0.74 }, splitArea: { show: false } }),
      yAxis: { type: "category", data: sens.db.map((d) => F.n(p.desmamante * (1 + d) / 1000, 1)), name: "desmamante (mil Gs/kg)", nameTextStyle: { color: COR.t3, fontSize: r * 0.74, align: "left" }, nameGap: r * 0.5,
        axisLine: { show: false }, axisTick: { show: false }, axisLabel: { color: COR.t3, fontSize: r * 0.76 } },
      visualMap: { show: false, min: -lim, max: lim, dimension: 2, inRange: { color: ["#b23233", "#5a3030", "#2c3330", "#1f5a2a", "#0c8f22"] } },
      series: [{ type: "heatmap", data: [].concat.apply([], z.map((lin, j) => lin.map((v, i) => (i === 3 && j === 3 ? { value: [i, j, +v.toFixed(0)], itemStyle: { borderColor: COR.tinta, borderWidth: 3 } } : [i, j, +v.toFixed(0)])))), itemStyle: { borderColor: "rgba(6,19,12,.9)", borderWidth: 2, borderRadius: 5 },
        label: { show: true, color: COR.tinta, fontSize: r * 0.8, fontWeight: 600, formatter: (q) => F.n(q.value[2], 0) }, emphasis: { itemStyle: { borderColor: COR.tinta } } }],
    }));

    // ---- a conta (como na apresentação): de hoje ou do mês fixado
    const H = L.atual, ph = L.pHoje;
    const lin = (rot, a, b2, g, cls) => "<tr" + (cls ? ' class="' + cls + '"' : "") + "><th>" + rot + "</th><td>" + a + "</td><td>" + b2 + "</td><td>" + g + "</td></tr>";
    const comp = (nome, vMes, vHoje, dec, un) => "<tr><th>" + nome + "</th>" + (fix ? "<td class='forte'>" + F.n(vMes, dec) + (un || "") + "</td>" : "") +
      "<td class='" + (fix ? "apagado" : "forte") + "'>" + F.n(vHoje, dec) + (un || "") + "</td></tr>";
    document.getElementById("tit-lucro-conta").textContent = fix ? "A conta de " + quando : "A conta de hoje";
    document.getElementById("bt-hoje").hidden = !fix;
    document.getElementById("conta-lucro").innerHTML =
      '<table class="conta"><thead><tr><th></th><th>Recria</th><th>Confin.</th><th>Ciclo</th></tr></thead><tbody>' +
      lin("Peso de entrada → saída (kg)", u0(R.pesoIni) + " → " + u0(R.pesoFim), u0(K.pesoIni) + " → " + u0(K.pesoFim), u0(R.pesoIni) + " → " + u0(K.pesoFim)) +
      lin("Dias", u0(R.dias), u0(K.dias), u0(G.ciclo)) +
      lin("Receita", u0(R.receita), u0(K.receita), u0(K.receita), "sep") +
      lin("Compra do animal", u0(R.compra), u0(K.compra), u0(R.compra)) +
      lin("Custo da etapa", u0(R.custo), u0(K.engorda), u0(R.custo + K.engorda)) +
      lin("Lucro (US$/cab)", u0(R.lucro), u0(K.lucro), u0(G.lucro), "total") +
      lin("TIR ao ano", F.pct(R.tir, 0), F.pct(K.tir, 0), F.pct(G.tir, 1)) +
      "</tbody></table>" +
      '<table class="conta premissas"><thead><tr><th>O que entrou na conta</th>' + (fix ? "<th>" + quando + "</th>" : "") + "<th>Hoje</th></tr></thead><tbody>" +
      comp("Desmamante 180 kg (Gs/kg)", p.desmamante, ph.desmamante, 0) + comp("Toretón, entrada do confinamento (Gs/kg)", p.toreton, ph.toreton, 0) +
      comp("Gordo, nosso preço (US$/kg carcaça)", p.venda, ph.venda, 2) + comp("Câmbio (Gs/US$)", p.cambio, ph.cambio, 0) +
      comp("Custo da recria (US$/cab)", p.custoRecria, ph.custoRecria, 0) +
      comp("Peso de entrada no confinamento (kg)", p.pesoEntrada, ph.pesoEntrada, 0) + comp("Peso de saída (kg)", p.pesoSaida, ph.pesoSaida, 0) +
      comp("Rendimento de carcaça", p.rc * 100, ph.rc * 100, 1, "%") + comp("Dias de cocho", p.dias, ph.dias, 0) +
      comp("Diária, dieta e operacional (US$/cab)", p.diaria, ph.diaria, 2) + comp("Custo do kg ganho no cocho (US$)", K.custoKgGanho, H.conf.custoKgGanho, 2) +
      "</tbody></table>" +
      '<table class="conta premissas"><thead><tr><th>Fluxo de caixa do ciclo</th><th>Dia</th><th>US$/cab</th></tr></thead><tbody>' +
      G.fluxos.map((f) => "<tr><th>" + f.evento + "</th><td>" + F.n(f.dia, 0) + "</td><td>" + (f.valor > 0 ? "+" : "") + F.n(f.valor, 0) + "</td></tr>").join("") +
      "<tr class='total'><th>Lucro · TIR " + F.pct(G.tir, 1) + " ao ano</th><td>" + F.n(G.ciclo, 0) + "</td><td>" + F.n(G.lucro, 0) + "</td></tr></tbody></table>" +
      '<p class="nota-conta">' + (fix ? "Conta de " + quando + ": " + (L.usaYpoti ? "desmamante e toretón pelo que a Ypoti pagou no mês (ou na última compra)" : "desmamante e toretón pelo indicador dos leilões") +
          ", câmbio médio do mês, " + (fix.vendaEstimada ? "preço do gordo estimado (mês sem venda nossa)" : "a nossa venda média do mês") +
          (fix.zootEstimada ? " e zootecnia interpolada (mês sem abate)." : " e pesos, dias, diária e rendimento dos lotes abatidos no mês.") :
        "Hoje: " + (L.usaYpoti ? "desmamante e toretón pela média das compras da Ypoti dos últimos 60 dias" : "desmamante e toretón pelo indicador dos leilões") + "; zootecnia dos lotes abatidos em " +
          L.fechados.map((m) => F.mesAno(m + "-01")).join(", ") + " (" + F.n(L.nLotes, 0) + " cab); preço do gordo: " + L.vendaRef + ".") +
      " A recria leva a RIP junto, a custo fixo por cabeça, como na apresentação Rentabilidade Histórica. Clique num mês do gráfico para ver a conta daquele mês.</p>";
  }

  // ================================================================== TELA 4 — câmbio (BCP) e análise técnica
  const NOTAS = [{ t: "Forte queda", c: "#dc3c3d" }, { t: "Queda", c: "#c4776f" }, { t: "Neutro", c: "#8c9a92" }, { t: "Alta", c: "#6dbd80" }, { t: "Forte alta", c: "#0aac23" }];
  const notaDe = (v) => (v == null || !isFinite(v) ? null : NOTAS[v >= 1.2 ? 4 : v >= 0.4 ? 3 : v > -0.4 ? 2 : v > -1.2 ? 1 : 0]);

  /** Gs/US$, R$/US$ e DXY em índice 100 no começo do período escolhido: as três sobem quando o dólar se fortalece. */
  function moedasIndice(M) {
    ultimoM = M;
    const Mo = M.moedas || {}, r = rem(), meses = { "3m": 3, "6m": 6, "1a": 12, "3a": 36, "5a": 60 }[janMoedas] || 12;
    document.querySelectorAll("#alt-moedas button").forEach((bt) => bt.setAttribute("aria-pressed", String(bt.dataset.modo === janMoedas)));
    const fim = [Mo.pyg, Mo.brl, Mo.dxy].filter(Boolean).map((s) => s.d[s.d.length - 1]).sort().pop();
    if (!fim) { desenhar("g-cambio-moedas", null, "Aguardando as séries do guarani, do real e do DXY (robô do repositório)."); return; }
    const ini = new Date(Date.parse(fim + "T12:00Z") - meses * 30.44 * 864e5).toISOString().slice(0, 10);
    const defs = [["Gs/US$ (BCP)", Mo.pyg, COR.py, 0], ["R$/US$ (PTAX)", Mo.brl, COR.br, 3], ["DXY", Mo.dxy, COR.amarelo, 2]];
    const series = [], niveis = {};
    for (const [nome, s, cor, dec] of defs) {
      if (!s) continue;
      // base = último valor até o início do período (ou o primeiro depois dele)
      let k = s.d.findIndex((d) => d > ini); if (k < 0) continue; if (k > 0) k--;
      const b = s.v[k], pts = []; niveis[nome] = { s, dec };
      for (let i = k; i < s.d.length; i++) pts.push([s.d[i], +(s.v[i] / b * 100).toFixed(2)]);
      series.push(linha(nome, pts, cor, rotuloFim((v) => F.n(v, 1), cor)));
    }
    const nivel = (nome, d) => { const N = niveis[nome]; if (!N) return ""; const i = N.s.d.indexOf(d); return i < 0 ? "" : " · " + F.n(N.s.v[i], N.dec); };
    document.getElementById("sub-moedas").textContent = "Índice 100 em " + F.dia(ini);
    desenhar("g-cambio-moedas", base({
      xAxis: eixoTempo(), yAxis: eixoY((v) => F.n(v, 0)),
      tooltip: Object.assign(base().tooltip, { formatter: (ps) => { const d = new Date(ps[0].value[0]).toISOString().slice(0, 10);
        return F.dia(d) + ps.map((p) => "<br>" + p.marker + p.seriesName + ": <b>" + F.n(p.value[1], 1) + "</b>" + nivel(p.seriesName, d)).join(""); } }),
      legend: Object.assign(base().legend, { data: series.map((s) => s.name) }),
      series: series.concat([linhaRef("_100", 100, COR.t3, () => "100")]),
    }));
  }

  // ---- travas de câmbio (NDF)
  const COR_NDF = "#5fd0e8";
  /** Começo do período das travas: 60 dias antes do primeiro vencimento ou 30 antes da primeira contratação, o que vier antes. */
  function inicioTravas(N) { const t = (d) => Date.parse(d + "T12:00Z"); return Math.min(t(N.ops[0].venc) - 60 * 864e5, N.origens.length ? t(N.origens[0].d) - 30 * 864e5 : Infinity); }
  /** IFR 14 desde o começo das travas, com um losango no dia de cada contratação: acima de 70 o dólar tinha subido rápido (bom para vender a termo). */
  function ifrTravas(N, hoje) {
    const r = rem(), t = (d) => Date.parse(d + "T12:00Z"), g0 = (v) => F.n(v, 0), ini = inicioTravas(N), fim = t(hoje) + 6 * 864e5;
    const pts = N.ifr.d.map((d, i) => (N.ifr.v[i] == null ? null : [t(d), +N.ifr.v[i].toFixed(1)])).filter((q) => q && q[0] >= ini), porT = new Map(pts.map((q) => [q[0], q[1]]));
    const zona = (a, b, cor) => [{ yAxis: a, itemStyle: { color: cor } }, { yAxis: b }], og = N.origens.filter((o) => o.ifr != null);
    return base({
      grid: { left: r * 0.4, right: r * 2.2, top: r * 0.8, bottom: r * 0.3, containLabel: true }, legend: { show: false },
      xAxis: eixoTempo({ min: ini, max: fim }),
      yAxis: eixoY(g0, { scale: false, min: 0, max: 100, interval: 10, axisLabel: { color: COR.t3, fontSize: r * 0.76, formatter: (v) => (v === 30 || v === 50 || v === 70 || v === 0 || v === 100 ? v : "") }, splitLine: { show: false } }),
      tooltip: Object.assign(base().tooltip, { formatter: (ps) => { const q = ps.find((x) => x.seriesName === "IFR 14"); if (!q) return ""; const o = og.find((x) => t(x.d) === q.value[0]), v = q.value[1];
        return "<b>" + F.dia(new Date(q.value[0]).toISOString().slice(0, 10)) + "</b><br>IFR 14: " + g0(v) + (v >= 70 ? " · sobrecomprado" : v <= 30 ? " · sobrevendido" : " · zona neutra") +
          (o ? "<br><b style='color:" + COR_NDF + "'>◆ " + o.ops.length + " trava" + (o.ops.length > 1 ? "s" : "") + "</b> · US$ " + F.n(o.vol / 1e6, 1) + " mi · dólar a " + g0(o.s0) : ""); } }),
      series: [
        linha("IFR 14", pts, COR.tinta, Object.assign({ lineStyle: { width: 2, color: COR.tinta },
          markLine: { silent: true, symbol: "none", data: [{ yAxis: 70 }, { yAxis: 30 }], lineStyle: { color: COR.t3, type: "dashed", width: 1 }, label: { show: false } },
          markArea: { silent: true, label: { show: false }, data: [zona(70, 100, "rgba(220,60,61,.22)"), zona(30, 70, "rgba(234,242,236,.05)"), zona(0, 30, "rgba(10,172,35,.2)")] } }, rotuloFim(g0, COR.tinta))),
        { name: "Travas", type: "scatter", data: og.map((o) => Object.assign({ value: [t(o.d), +o.ifr.toFixed(1)], o }, o.ifr < 50 ? { label: { position: "bottom" } } : {})), symbol: "diamond", symbolSize: r * 1.2, z: 8, itemStyle: { color: "#06130C", borderColor: COR_NDF, borderWidth: 2.5 }, tooltip: { show: false },
          label: { show: true, position: "top", distance: r * 0.4, formatter: (q) => q.data.o.ops.length + " trava" + (q.data.o.ops.length > 1 ? "s" : "") + " · " + F.dia(q.data.o.d).slice(0, 5) + "\nIFR " + F.n(q.value[1], 0), color: COR_NDF, fontSize: r * 0.72, fontWeight: 700, lineHeight: r * 0.92, align: "center",
            backgroundColor: "rgba(6,19,12,.7)", padding: [2, 5], borderRadius: 4 }, labelLayout: { moveOverlap: "shiftY" } },
      ],
    });
  }
  /** Mapa das travas no tempo: dólar do BCP, o ponto de origem (contratação, no spot do dia) ligado a cada taxa travada no vencimento. */
  function mapaTravas(N, P, V, X) {
    const r = rem(), t = (d) => Date.parse(d + "T12:00Z"), g0 = (v) => F.n(v, 0), bi = (v) => (v > 0 ? "+" : v < 0 ? "−" : "") + F.n(Math.abs(v) / 1e9, 2) + " bi", mi = (v) => F.n(v / 1e6, 1);
    const ini = inicioTravas(N), fim = t(N.ops[N.ops.length - 1].venc) + 18 * 864e5, hoje = X.dias[X.dias.length - 1].d;
    const bcp = N.serie.d.map((d, i) => [t(d), +N.serie.v[i].toFixed(1)]).filter((q) => q[0] >= ini);
    const ligacoes = N.ops.filter((o) => o.dc && o.s0 != null).map((o) => ({ name: "_lig", type: "line", data: [[t(o.dc), o.s0], [t(o.venc), o.taxa]], symbol: "none", silent: true, tooltip: { show: false }, z: 3,
      lineStyle: { color: COR_NDF, width: 1, type: [3, 4], opacity: 0.75 } }));
    const barras = N.ops.filter((o) => o.vencido && o.liq != null).map((o) => ({ name: "_res", type: "line", data: [[t(o.venc), o.taxa], [t(o.venc), +o.liq.toFixed(1)]], symbol: "none", silent: true, tooltip: { show: false }, z: 4,
      lineStyle: { color: o.res >= 0 ? COR.bom : COR.ruim, width: 3, type: o.liqEst ? [4, 3] : "solid", opacity: 0.9 } }));
    const ponto = (o) => ({ value: [t(o.venc), o.taxa], o, symbolSize: r * (0.55 + 0.38 * Math.sqrt(o.vol / 1e6)) });
    const rot = (q) => { const o = q.data.o; return F.n(o.taxa, 0) + (o.res != null ? "\n" + (o.liqEst ? "≈ " : "") + bi(o.res) : ""); };
    const venc = N.ops.filter((o) => o.vencido), ab = N.ops.filter((o) => !o.vencido);
    const dica = (o) => "<b>NDF nº " + (o.n || "") + "</b> · US$ " + mi(o.vol) + " mi<br>taxa travada <b>" + g0(o.taxa) + "</b> para " + F.dia(o.venc) +
      (o.dc ? "<br>contratado em " + F.dia(o.dc) + " com o dólar a " + g0(o.s0) + (o.s0Est ? " (BCP do dia)" : "") + (o.premio != null ? " · " + F.pct(o.premio, 1, true) + " sobre o spot, " + o.prazo + " dias" : "") : "<br><span style='opacity:.75'>falta a data da contratação na planilha</span>") +
      (o.vencido ? "<br>dólar no vencimento " + g0(o.liq) + (o.liqEst ? " (BCP do dia, estimado)" : "") + " · resultado <b>" + (o.liqEst ? "≈ " : "") + bi(o.res) + " Gs</b>"
        : "<br>faltam " + o.faltam + " dias · contra o dólar de hoje (" + g0(N.spot) + "): " + bi(o.mtm) + " Gs");
    const pf = P.filter((q) => t(q.d) <= fim), bt = base().tooltip;
    return base({
      grid: { left: r * 0.4, right: r * 1.6, top: r * 2.6, bottom: r * 0.3, containLabel: true },
      legend: Object.assign(base().legend, { data: ["Dólar BCP", { name: "Contratação (spot do dia)", itemStyle: { color: "#06130C", borderColor: COR_NDF, borderWidth: 2 } }, "Taxa travada · em aberto", { name: "Taxa travada · vencida", itemStyle: { color: COR.bom } }].concat(pf.length ? ["Previsão v2 (centro)"] : []) }),
      xAxis: eixoTempo({ min: ini, max: fim }), yAxis: eixoY(g0, (() => { const vs = bcp.map((q) => q[1]).concat(N.ops.map((o) => o.taxa), pf.map((q) => q.i1), pf.map((q) => q.s1)), lo = Math.min(...vs), hi = Math.max(...vs);
        return { min: Math.floor((lo - 40) / 100) * 100, max: Math.ceil((hi + 110) / 100) * 100 }; })()),
      tooltip: { trigger: "item", confine: true, backgroundColor: bt.backgroundColor, borderColor: bt.borderColor, borderWidth: 1, textStyle: bt.textStyle, extraCssText: bt.extraCssText,
        formatter: (q) => (q.seriesName === "Contratação (spot do dia)" ? "<b>Contratação de " + F.dia(q.data.o.d) + "</b><br>" + q.data.o.ops.length + " trava" + (q.data.o.ops.length > 1 ? "s" : "") + " · US$ " + mi(q.data.o.vol) + " mi · dólar a " + g0(q.data.o.s0) +
          (q.data.o.ifr != null ? "<br>IFR 14 no dia: " + F.n(q.data.o.ifr, 0) : "") + (q.data.o.pos != null ? " · dólar a " + F.pct(q.data.o.pos, 0) + " da faixa de 250 pregões" : "") + "<br>taxas de " + g0(q.data.o.ops[0].taxa) + " a " + g0(q.data.o.ops[q.data.o.ops.length - 1].taxa)
          : q.data && q.data.o ? dica(q.data.o) : "") },
      series: [
        linha("Dólar BCP", bcp, COR.tinta, { lineStyle: { width: 1.8, color: COR.tinta }, silent: true, z: 2,
          markLine: { silent: true, symbol: "none", data: [{ xAxis: t(hoje) }], lineStyle: { color: COR.t3, width: 1, type: "solid" }, label: { formatter: "hoje " + g0(N.spot), color: COR.t2, fontSize: r * 0.72, position: "insideEndTop" } } }),
      ].concat(pf.length ? [
        { name: "_l0", type: "line", data: pf.map((q) => [t(q.d), +q.i1.toFixed(1)]), stack: "lq", symbol: "none", lineStyle: { opacity: 0 }, areaStyle: { opacity: 0 }, silent: true, tooltip: { show: false }, z: 1 },
        { name: "_l1", type: "line", data: pf.map((q) => [t(q.d), +(q.s1 - q.i1).toFixed(1)]), stack: "lq", symbol: "none", lineStyle: { opacity: 0 }, areaStyle: { color: "rgba(234,242,236,.12)" }, silent: true, tooltip: { show: false }, z: 1 },
        linha("Previsão v2 (centro)", [[t(hoje), +V.referencial.toFixed(1)]].concat(pf.map((q) => [t(q.d), +q.med.toFixed(1)])), COR.tinta, { lineStyle: { width: 1.6, color: COR.tinta, type: "dashed" }, silent: true, z: 2 }),
      ] : []).concat(ligacoes, barras, [
        { name: "Contratação (spot do dia)", type: "scatter", data: N.origens.map((o) => { const aperto = N.ops.some((x) => Math.abs(t(x.venc) - t(o.d)) <= 25 * 864e5 && x.taxa > o.s0);   // há uma taxa travada logo acima: o rótulo desce
          return Object.assign({ value: [t(o.d), +o.s0.toFixed(1)], o }, aperto ? { label: { position: "left", offset: [r * 1.5, r * 2.3], align: "center" } } : {}); }), symbol: "diamond", symbolSize: r * 1.25, z: 8, itemStyle: { color: "#06130C", borderColor: COR_NDF, borderWidth: 2.5 },
          label: { show: true, position: "top", distance: r * 0.4, offset: [0, -r * 3.4], formatter: (q) => q.data.o.ops.length + " trava" + (q.data.o.ops.length > 1 ? "s" : "") + " · " + F.dia(q.data.o.d).slice(0, 5) + "\nspot " + F.n(q.value[1], 0), color: COR_NDF, fontSize: r * 0.74, fontWeight: 700, lineHeight: r * 0.95, align: "center", backgroundColor: "rgba(6,19,12,.7)", padding: [2, 5], borderRadius: 4 } },
        { name: "Taxa travada · vencida", type: "scatter", data: venc.map((o) => Object.assign(ponto(o), { itemStyle: { color: o.res >= 0 ? COR.bom : COR.ruim } })), z: 7, itemStyle: { color: COR.bom, borderColor: "#06130C", borderWidth: 1.5 },
          label: { show: true, position: "top", distance: r * 0.3, formatter: rot, color: COR.tinta, fontSize: r * 0.72, fontWeight: 600, lineHeight: r * 0.9, align: "center" }, labelLayout: { moveOverlap: "shiftY" } },
        { name: "Taxa travada · em aberto", type: "scatter", data: ab.map(ponto), z: 7, itemStyle: { color: COR_NDF, borderColor: "#06130C", borderWidth: 1.5 },
          label: { show: true, position: "top", distance: r * 0.3, formatter: (q) => F.n(q.value[1], 0), color: COR_NDF, fontSize: r * 0.74, fontWeight: 700 } },
      ]),
    });
  }
  /** Quadro das travas: resumo do programa, o que se sabe do momento da contratação e a lista dos contratos. */
  function quadroTravas(N, bi, mi, g0) {
    const dm = (d) => d.slice(8, 10) + "/" + d.slice(5, 7) + "/" + d.slice(2, 4), V = N.vencidos, A = N.abertos, cor = (v) => (v > 0 ? "sobe" : v < 0 ? "desce" : "");
    const linhas = N.ops.map((o) => "<tr><th>" + (o.n || "") + "</th><td>" + (o.dc ? dm(o.dc).slice(0, 5) + " · " + g0(o.s0) : "<span class='apagado'>falta</span>") + "</td><td>" + dm(o.venc) + "</td><td class='forte'>" + g0(o.taxa) + "</td><td>" + mi(o.vol) + "</td><td>" +
      (o.vencido ? "<span class='" + cor(o.res) + "'>" + (o.liqEst ? "≈ " : "") + bi(o.res) + "</span>" : "<span class='apagado'>hoje " + bi(o.mtm) + "</span>") + "</td></tr>").join("");
    return '<table class="conta premissas"><thead><tr><th>Programa de travas</th><th></th></tr></thead><tbody>' +
      "<tr><th>Total</th><td>" + N.ops.length + " travas · US$ " + mi(N.vol) + " mi · média " + g0(N.taxa) + "</td></tr>" +
      "<tr><th>Vencidas</th><td>" + V.n + " (" + V.ganhos + " com ganho) · <span class='" + cor(V.res) + "'>" + bi(V.res) + "</span> apurado" + (V.nEst ? "<br><span class='apagado'>e ≈ " + bi(V.resEst) + " em " + V.nEst + ", pelo BCP do dia</span>" : "") + "</td></tr>" +
      "<tr><th>Em aberto</th><td>" + A.n + " · US$ " + mi(A.vol) + " mi a " + g0(A.taxa) + "<br>contra o dólar de hoje (" + g0(N.spot) + "): <span class='" + cor(A.mtm) + "'>" + bi(A.mtm) + "</span></td></tr>" +
      N.origens.map((o) => "<tr><th>Contratado em " + dm(o.d).slice(0, 5) + "</th><td>dólar a " + g0(o.s0) + (o.ifr != null ? " · IFR 14 em " + F.n(o.ifr, 0) : "") + (o.pos != null ? "<br>" + F.pct(o.pos, 0) + " da faixa de 250 pregões" : "") + "</td></tr>").join("") +
      "</tbody></table>" +
      '<table class="conta exp ndf"><thead><tr><th>nº</th><th>contratado</th><th>vence</th><th>taxa</th><th>US$ mi</th><th>resultado</th></tr></thead><tbody>' + linhas + "</tbody></table>" +
      "<p class='nota-conta'>≈ = sem a liquidação na planilha: estimado pelo dólar do BCP no dia do vencimento. Em aberto: diferença contra o dólar de hoje, sem o prêmio do prazo." +
      (N.semData ? " Faltam a data e o spot da contratação de " + N.semData + " travas: preencha na planilha das travas e elas entram no mapa." : "") + "</p>";
  }

  let ultimoMC = null;
  function telaCambio(M) {
    ultimoMC = M;
    noticias(M);
    moedasIndice(M);
    const X = M.cambio, r = rem(), semDados = M.S.chave ? "Aguardando o câmbio do BCP (ponte de dados não respondeu)." : "Entre com o seu usuário do Ypoti Campo: abra a engrenagem (⚙) e toque em Entrar.";
    const ids = ["g-cambio-hist", "g-cambio-termo", "g-cambio-dia", "g-cambio-ifr"];
    if (!X) {
      kpis("kpis-cambio", [{ rotulo: "Dólar BCP", valor: null, nota: "aguardando dados" }]);
      ids.forEach((id) => desenhar(id, null, semDados)); document.getElementById("tecnica-cambio").innerHTML = '<p class="vazio">' + semDados + "</p>"; document.getElementById("metodos-cambio").innerHTML = ""; document.getElementById("termo-hist").innerHTML = ""; return;
    }
    const u = X.ult, n = X.dias.length, g0 = (v) => F.n(v, 0), g2 = (v) => F.n(v, 2), dm = (iso) => iso.slice(8, 10) + "/" + iso.slice(5, 7);
    const viva = X.aberto ? '<i class="luz-viva"></i>' : "";
    const bps = (v) => (v > 0 ? "+" : "") + F.n(v, 1) + " bps";
    // ---- modelo v2 (regra de negócio v2): tendência de 7 a 90 dias com faixas de 1 e 2 desvios; velocímetro pelo de 7 dias
    const V = X.v2, VT = V ? V.tendencia : [], vh = (d) => VT.find((t) => t.dias === d) || null, v7 = vh(7), v30 = vh(30), v90 = vh(90);
    const notaV = (t) => (!t ? null : t.estado === "apagado" ? { t: "Apagado", c: COR.t3, k: 2 } : t.nivel === "neutro" ? Object.assign({ k: 2 }, NOTAS[2]) :
      Object.assign({ k: (t.direcao === "alta" ? 3 : 1) + (t.nivel === "forte" ? (t.direcao === "alta" ? 1 : -1) : 0) }, NOTAS[(t.direcao === "alta" ? 3 : 1) + (t.nivel === "forte" ? (t.direcao === "alta" ? 1 : -1) : 0)]));
    const agulha = (t) => { if (!t || t.estado === "apagado" || t.z == null) return 0; const z = t.z, s = t.var_pct >= 0 ? 1 : -1;
      return s * (z < 0.1 ? (z / 0.1) * 0.4 : z < 0.25 ? 0.4 + ((z - 0.1) / 0.15) * 0.8 : 1.2 + Math.min((z - 0.25) / 0.25, 1) * 0.8); };
    const pctV = (v) => (v == null ? "–" : (v > 0 ? "+" : v < 0 ? "−" : "") + F.n(Math.abs(v), 2) + "%"), acertoV = (t) => (t && t.prob_acerto != null ? F.n(t.prob_acerto * 100, 0) + "%" : "–");
    const sv = notaV(v7);
    // leque: dias úteis até 90 dias, interpolando variação e desvio entre os nós do modelo (0, 7, 30, 60 e 90 dias)
    const P = [];
    if (V && VT.length) {
      const nos = [[0, 0, 0]].concat(VT.map((t) => [t.dias, t.var_pct, t.desvio_pct])), o = Date.parse(V.origem + "T12:00Z");
      const interp = (dd, j) => { for (let k = 1; k < nos.length; k++) if (dd <= nos[k][0]) { const a = nos[k - 1], b = nos[k], w = (dd - a[0]) / (b[0] - a[0]); return a[j] + w * (b[j] - a[j]); } return nos[nos.length - 1][j]; };
      let d = Date.parse(X.dias[n - 1].d + "T12:00Z");
      while (true) { d += 864e5; const dt = new Date(d), dd = Math.round((d - o) / 864e5); if (dd > 90) break; if (dt.getUTCDay() === 0 || dt.getUTCDay() === 6 || dd <= 0) continue;
        const vp = interp(dd, 1), sg = interp(dd, 2), e = (k) => V.referencial * Math.exp((vp + k * sg) / 100);
        P.push({ d: dt.toISOString().slice(0, 10), dias: dd, med: e(0), i1: e(-1), s1: e(1), i2: e(-2), s2: e(2) }); }
    }
    const pNo = (dias) => { let m = -1, best = 1e9; P.forEach((q, i) => { const dd = Math.abs(q.dias - dias); if (dd < best) { best = dd; m = i; } }); return m; }, i30 = pNo(30), i90 = pNo(90);
    kpis("kpis-cambio", [
      { rotulo: viva + "Compra · BCP", valor: u.compra, dec: 2, un: "Gs/US$", destaque: true, nota: u.h + " · " + dm(X.hoje.d) + (X.aberto ? " · mercado aberto" : " · fechado") },
      { rotulo: viva + "Venda · BCP", valor: u.venda, dec: 2, un: "Gs/US$", destaque: true, nota: "média do dia " + g2(X.ref) },
      { rotulo: "Spread compra–venda", valor: u.spread, dec: 0, un: "bps", nota: "mediana de 30 dias: " + F.n(X.spread30, 0) + " bps" },
      { rotulo: "Dólar no dia", valor: X.varDia, pct: true, dec: 2, sinal: true, neutro: true, delta: X.varDia, deltaTxt: X.ontem ? "contra " + g2(X.ontem.c) + " de ontem" : "", nota: "" },
      { rotulo: "Velocímetro · 7 dias", texto: sv ? '<span style="color:' + sv.c + '">' + sv.t + "</span>" : "–",
        nota: !v7 ? "sem a previsão v2" : v7.estado === "apagado" ? "desligado: não vem ganhando de “não muda”" : pctV(v7.var_pct) + " esperado · acerto " + acertoV(v7) },
      { rotulo: "Projeção para 30 dias", valor: v30 ? v30.centro : null, dec: 0, un: "Gs/US$", nota: v30 ? "1 desvio (≈ 4 em 5 vezes): " + g0(v30.faixa1[0]) + " a " + g0(v30.faixa1[1]) : "sem a previsão v2" },
      { rotulo: "Melhor hora para trocar", texto: "10:30", nota: "janela boa das 10:00 às 11:30 · evitar 09:00, 09:30 e 13:00" },
    ]);

    // ---- histórico em velas, médias, picos e vales + leque da projeção (≈ 60 dias)
    const datas = X.dias.map((x) => dm(x.d)), cat = datas.concat(P.map((q) => dm(q.d))), conf = X.pv, ultF = +X.fech[n - 1].toFixed(1);
    const p30 = i30 >= 0 ? P[i30] : null, p90 = i90 >= 0 ? P[i90] : null;
    const marca = (tipo) => conf.filter((q) => q.tipo === tipo).map((q) => ({ value: [q.i, +q.v.toFixed(1)], confirmado: q.confirmado }));
    const fut = (f) => X.dias.map((_, i) => (i === n - 1 ? f(null) : null)).concat(P.map((q) => +f(q).toFixed(1)));
    const leque = (nome, f, cor) => ({ name: nome, type: "line", data: fut(f), stack: "leque", stackStrategy: "all", symbol: "none", lineStyle: { opacity: 0 }, areaStyle: { color: cor, opacity: 1 }, itemStyle: { color: cor }, silent: true, tooltip: { show: false }, connectNulls: false, z: 1 });
    const c80 = "rgba(234,242,236,.10)", c50 = "rgba(234,242,236,.22)";   // 2 desvios e 1 desvio
    const optHist = base({
      grid: { left: r * 0.4, right: r * 1.4, top: r * 2.6, bottom: r * 0.3, containLabel: true },
      legend: Object.assign(base().legend, { data: ["Dólar (vela do dia)", "Média de 10 dias", "Média de 50 dias", "Picos", "Vales"].concat(P.length ? ["Previsão v2 (centro)", { name: "1 desvio (≈ 4 em 5)", itemStyle: { color: "rgba(234,242,236,.5)" } }, { name: "2 desvios (≈ 19 em 20)", itemStyle: { color: "rgba(234,242,236,.25)" } }] : []) }),
      xAxis: eixoX({ type: "category", data: cat, boundaryGap: true, axisLabel: { color: COR.t3, fontSize: r * 0.76, hideOverlap: true, interval: Math.max(0, Math.floor(cat.length / 13) - 1) } }),
      yAxis: eixoY(g0, (() => { const vs = X.dias.flatMap((x) => [x.l, x.h]).concat(P.flatMap((q) => [q.i1, q.s1])), lo = Math.min(...vs), hi = Math.max(...vs), m = (hi - lo) * 0.09;
        return { min: Math.floor((lo - m) / 50) * 50, max: Math.ceil((hi + m) / 50) * 50 }; })()),
      tooltip: Object.assign(base().tooltip, { formatter: (ps) => { const i = ps[0].dataIndex;
        if (i >= n) { const q = P[i - n]; return "<b>Previsão v2 para " + F.dia(q.d) + "</b> · " + q.dias + " dias depois de " + dm(V.origem) + "<br>centro " + g0(q.med) + "<br>1 desvio (≈ 4 em 5 vezes): " + g0(q.i1) + " a " + g0(q.s1) + "<br>2 desvios (≈ 19 em 20): " + g0(q.i2) + " a " + g0(q.s2) +
          "<br><span style='opacity:.8'>entre os prazos do modelo (7, 30, 60 e 90 dias), interpolado</span>"; }
        const x = X.dias[i];
        return "<b>" + F.dia(x.d) + "</b><br>abertura " + g2(x.o) + " · máxima " + g2(x.h) + "<br>mínima " + g2(x.l) + " · fechamento " + g2(x.c) + "<br>compra " + g2(x.compra) + " · venda " + g2(x.venda) +
          (X.m10[i] != null ? "<br>média 10: " + g2(X.m10[i]) : "") + (X.m50[i] != null ? " · média 50: " + g2(X.m50[i]) : "") + (X.ifr[i] != null ? "<br>IFR 14: " + F.n(X.ifr[i], 0) : ""); } }),
      series: [
        { name: "Dólar (vela do dia)", type: "candlestick", data: X.dias.map((x) => [+x.o.toFixed(1), +x.c.toFixed(1), +x.l.toFixed(1), +x.h.toFixed(1)]), barMaxWidth: r * 0.55,
          itemStyle: { color: COR.bom, color0: COR.ruim, borderColor: COR.bom, borderColor0: COR.ruim },
          markLine: { silent: true, symbol: "none", data: [X.resistencia ? { yAxis: +X.resistencia.toFixed(1), name: "Resistência" } : null, X.suporte ? { yAxis: +X.suporte.toFixed(1), name: "Suporte" } : null].filter(Boolean),
            lineStyle: { color: COR.t2, type: "dashed", width: 1.2 }, label: { formatter: (q) => q.name + " " + F.n(q.value, 0), color: COR.tinta, fontSize: r * 0.76, position: "insideStartTop", backgroundColor: "rgba(6,19,12,.55)", padding: [2, 4], borderRadius: 4 } } },
        linha("Média de 10 dias", X.m10.map((v) => (v == null ? null : +v.toFixed(1))), COR.amarelo, { connectNulls: false }),
        linha("Média de 50 dias", X.m50.map((v) => (v == null ? null : +v.toFixed(1))), COR.violeta, { connectNulls: false }),
        { name: "_zz", type: "line", data: conf.map((q) => [q.i, +q.v.toFixed(1)]), symbol: "none", lineStyle: { color: COR.t3, width: 1, type: "dotted" }, silent: true, tooltip: { show: false }, z: 1 },
        { name: "Picos", type: "scatter", data: marca("pico"), symbol: "triangle", symbolRotate: 180, symbolSize: r * 0.8, symbolOffset: [0, -r * 0.75], itemStyle: { color: COR.magenta, borderColor: "#06130C", borderWidth: 1 }, z: 6, tooltip: { show: false },
          label: { show: true, position: "top", distance: r * 0.9, formatter: (q) => F.n(q.value[1], 0), color: COR.tinta, fontSize: r * 0.74, fontWeight: 600 }, labelLayout: { hideOverlap: true } },
        { name: "Vales", type: "scatter", data: marca("vale"), symbol: "triangle", symbolSize: r * 0.8, symbolOffset: [0, r * 0.75], itemStyle: { color: COR.py, borderColor: "#06130C", borderWidth: 1 }, z: 6, tooltip: { show: false },
          label: { show: true, position: "bottom", distance: r * 0.9, formatter: (q) => F.n(q.value[1], 0), color: COR.tinta, fontSize: r * 0.74, fontWeight: 600 }, labelLayout: { hideOverlap: true } },
      ].concat(P.length ? [
        leque("_leque", (q) => (q ? q.i2 : V.referencial), "rgba(0,0,0,0)"), leque("_2a", (q) => (q ? q.i1 - q.i2 : 0), c80), leque("1 desvio (≈ 4 em 5)", (q) => (q ? q.s1 - q.i1 : 0), c50), leque("2 desvios (≈ 19 em 20)", (q) => (q ? q.s2 - q.s1 : 0), c80),
        linha("Previsão v2 (centro)", fut((q) => (q ? q.med : V.referencial)), COR.tinta, { connectNulls: false, lineStyle: { width: 2, color: COR.tinta, type: "dashed" }, z: 5,
          markLine: { silent: true, symbol: "none", data: [{ xAxis: n - 1 }], lineStyle: { color: COR.t3, width: 1, type: "solid" }, label: { formatter: "hoje", color: COR.t2, fontSize: r * 0.72, position: "insideEndTop" } } }),
        { name: "_marcos", type: "scatter", data: [p30 ? [n + i30, +p30.med.toFixed(1), "30 dias"] : null, p90 ? [n + i90, +p90.med.toFixed(1), "90 dias"] : null].filter(Boolean), symbolSize: r * 0.6, itemStyle: { color: COR.tinta, borderColor: "#06130C", borderWidth: 2 }, z: 7, tooltip: { show: false },
          label: { show: true, position: "top", distance: r * 0.5, formatter: (q) => q.value[2] + "\n" + F.n(q.value[1], 0), color: COR.tinta, fontSize: r * 0.76, fontWeight: 600, lineHeight: r * 0.95, backgroundColor: "rgba(6,19,12,.6)", padding: [3, 6], borderRadius: 5, align: "center" } },
      ] : []),
    });
    // ---- travas de câmbio (NDF) por cima das velas: onde contratamos (losango no spot do dia) e as taxas travadas no vencimento
    const N = M.ndf, bi = (v) => (v == null ? "–" : (v > 0 ? "+" : v < 0 ? "−" : "") + F.n(Math.abs(v) / 1e9, 2) + " bi"), mi = (v) => F.n(v / 1e6, 1);
    const altH = document.getElementById("alt-hist"); if (altH) { altH.hidden = !N; altH.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.modo === modoHist))); }
    const ixDe = (d) => { if (d <= X.dias[n - 1].d) { if (d < X.dias[0].d) return null; let i = n - 1; while (i > 0 && X.dias[i].d > d) i--; return i; }
      const j = P.findIndex((q) => q.d >= d); return j < 0 ? null : n + j; };
    const ndfIfr = [];
    if (N) {
      const porIx = new Map(), poe = (i, t) => porIx.set(i, (porIx.get(i) || "") + "<br>" + t);
      const og = N.origens.map((o) => { const i = ixDe(o.d); if (i == null) return null; poe(i, "<b style='color:" + COR_NDF + "'>◆ NDF contratado</b>: " + o.ops.length + " trava" + (o.ops.length > 1 ? "s" : "") + ", US$ " + mi(o.vol) + " mi · spot " + g0(o.s0) + " → taxas " + g0(o.ops[0].taxa) + " a " + g0(o.ops[o.ops.length - 1].taxa));
        if (i < n && X.ifr[i] != null) ndfIfr.push({ value: [i, +X.ifr[i].toFixed(1)], o }); return { value: [i, +o.s0.toFixed(1)], o }; }).filter(Boolean);
      const tv = N.ops.map((o) => { const i = ixDe(o.venc); if (i == null) return null; poe(i, "<b style='color:" + COR_NDF + "'>● NDF nº " + (o.n || "") + "</b> vence: taxa " + g0(o.taxa) + " · US$ " + mi(o.vol) + " mi" + (o.res != null ? " · resultado " + (o.liqEst ? "≈ " : "") + bi(o.res) : ""));
        return { value: [i, o.taxa], o, itemStyle: { color: o.vencido ? (o.res >= 0 ? COR.bom : COR.ruim) : COR_NDF } }; }).filter(Boolean);
      if (og.length || tv.length) {
        optHist.legend.data = optHist.legend.data.concat(["NDF · contratação", "NDF · taxa travada"]);
        optHist.series.push({ name: "NDF · contratação", type: "scatter", data: og, symbol: "diamond", symbolSize: r * 1.15, z: 8, itemStyle: { color: "#06130C", borderColor: COR_NDF, borderWidth: 2.5 }, tooltip: { show: false },
          label: { show: true, position: "bottom", distance: r * 0.4, formatter: (q) => "NDF " + q.data.o.ops.length + "×\n" + F.n(q.value[1], 0), color: COR_NDF, fontSize: r * 0.72, fontWeight: 700, lineHeight: r * 0.9, backgroundColor: "rgba(6,19,12,.7)", padding: [2, 5], borderRadius: 4 } });
        optHist.series.push({ name: "NDF · taxa travada", type: "scatter", data: tv, symbol: "circle", symbolSize: r * 0.8, z: 8, itemStyle: { color: COR_NDF, borderColor: "#06130C", borderWidth: 1.5 }, tooltip: { show: false },
          label: { show: true, position: "top", distance: r * 0.3, formatter: (q) => F.n(q.value[1], 0), color: COR_NDF, fontSize: r * 0.72, fontWeight: 700 }, labelLayout: { hideOverlap: true } });
        const vsN = og.concat(tv).map((q) => q.value[1]), y = optHist.yAxis; y.min = Math.min(y.min, Math.floor((Math.min(...vsN) - 20) / 50) * 50); y.max = Math.max(y.max, Math.ceil((Math.max(...vsN) + 20) / 50) * 50);
        const f0 = optHist.tooltip.formatter; optHist.tooltip.formatter = (ps) => f0(ps) + (porIx.get(ps[0].dataIndex) || "");
      }
    }
    const tituloHist = document.getElementById("tit-cambio-hist"), subHist = document.getElementById("sub-cambio-hist");
    if (N && modoHist === "ndf") {
      if (tituloHist) tituloHist.textContent = "Travas de câmbio (NDF): onde contratamos e as taxas travadas";
      if (subHist) subHist.innerHTML = N.ops.length + " travas · US$ " + mi(N.vol) + " mi · taxa média " + g0(N.taxa) + " · em aberto US$ " + mi(N.abertos.vol) + " mi a <b>" + g0(N.abertos.taxa) + "</b> (dólar hoje " + g0(N.spot) + ")";
      desenhar("g-cambio-hist", mapaTravas(N, P, V, X));
    } else {
      if (tituloHist) tituloHist.textContent = "Dólar em guaranis: velas, médias, picos, vales e previsão";
      if (subHist) subHist.textContent = "Gs por US$, preço médio entre compra e venda do BCP";
      desenhar("g-cambio-hist", optHist);
    }

    // ---- velocímetro (modelo v2, 7 dias): direção e força pelo z = |previsão| ÷ desvio; sinal fraco = neutro; chave desligada = apagado
    const elT = document.getElementById("g-cambio-termo"), wT = elT.clientWidth || 300, hT = elT.clientHeight || 150, raio = Math.max(36, Math.min(hT * 0.6, wT * 0.4));
    desenhar("g-cambio-termo", v7 ? { backgroundColor: "transparent", animationDuration: 1400, animationEasing: "elasticOut",
      series: [{ type: "gauge", min: -2, max: 2, startAngle: 180, endAngle: 0, center: [wT / 2, hT * 0.68], radius: raio, splitNumber: 4,
        axisLine: { roundCap: false, lineStyle: { width: Math.max(8, raio * 0.16), color: NOTAS.map((q, i) => [(i + 1) / 5, v7.estado === "apagado" ? "rgba(140,154,146,.35)" : q.c]) } },
        pointer: { length: "68%", width: Math.max(4, r * 0.34), itemStyle: { color: v7.estado === "apagado" ? COR.t3 : COR.tinta } }, anchor: { show: true, size: r * 0.75, itemStyle: { color: COR.tinta, borderColor: "#06130C", borderWidth: 2 } },
        axisTick: { show: false }, splitLine: { show: false }, axisLabel: { show: false }, title: { show: false },
        detail: { show: true, offsetCenter: [0, "30%"], formatter: () => "{t|" + sv.t.toUpperCase() + "}" + (v7.prob_acerto != null ? "  {g|acerto " + acertoV(v7) + "}" : ""), backgroundColor: "rgba(6,19,12,.5)", padding: [3, 8], borderRadius: 6,
          rich: { t: { color: sv.c, fontSize: r * 1.02, fontWeight: 700 }, g: { color: COR.tinta, fontSize: r * 0.78, fontWeight: 600 } } },
        data: [{ value: +agulha(v7).toFixed(3) }] }] } : null, "Aguardando a previsão do modelo v2 (robô do repositório).");
    // ao lado do ponteiro: os quatro prazos do modelo e o de 6 meses (só faixa)
    const elH = document.getElementById("termo-hist");
    if (!V) elH.innerHTML = '<p class="th-rod">Sem o arquivo da previsão v2 agora.</p>';
    else {
      const linhaV = (t) => { const nv = notaV(t); return "<tr><th>" + t.horizonte + "</th><td>" + (t.estado === "apagado" ? "–" : pctV(t.var_pct)) + "</td><td>" + g0(t.faixa1[0]) + " a " + g0(t.faixa1[1]) +
        "</td><td style='color:" + nv.c + "'>" + nv.t + (t.estado === "apagado" ? "" : " · " + acertoV(t)) + "</td></tr>"; };
      const L = V.longo;
      elH.innerHTML = '<p class="th-tit">Modelo v2 · ' + (V.grade === "sexta" ? "fechamento de sexta " : "referencial de ") + F.dia(V.origem) + ": " + g2(V.referencial) + "</p>" +
        '<table class="th-tab"><thead><tr><th></th><th>esperado</th><th>1 desvio</th><th>leitura · acerto</th></tr></thead><tbody>' + VT.map(linhaV).join("") +
        (L ? "<tr><th>6 meses</th><td>–</td><td>" + g0(L.faixa1[0]) + " a " + g0(L.faixa1[1]) + "</td><td class='apagado'>sem previsão</td></tr>" : "") +
        '</tbody></table><p class="th-rod">1 desvio: cerca de 4 em 5 resultados ficaram dentro. Acerto: o sentido confirmado, 2004–2026, com sinais dessa força. Tendência, não recomendação.</p>';
    }
    // a análise técnica fica como contexto: não entra no velocímetro
    const escala = (nota) => '<span class="escala">' + NOTAS.map((q, i) => '<i' + (nota != null && i === nota + 2 ? ' class="on" style="background:' + q.c + '"' : "") + "></i>").join("") + "</span>";
    const linhaMet = (m) => "<tr><th>" + m.nome + "<small>" + m.det + "</small></th><td>" + escala(m.nota) + "</td><td class='rec' style='color:" + (m.nota == null ? "inherit" : NOTAS[m.nota + 2].c) + "'>" + (m.nota == null ? "–" : NOTAS[m.nota + 2].t) + "</td></tr>";
    const grupo = (tipo, titulo) => { const ms = X.metodos.filter((m) => m.tipo === tipo); return ms.length ? "<tr class='grupo'><th colspan='3'>" + titulo + "</th></tr>" + ms.map(linhaMet).join("") : ""; };
    const sint = notaDe(X.sintese);
    document.getElementById("metodos-cambio").innerHTML = '<table class="conta metodos"><tbody>' +
      "<tr class='grupo'><th colspan='3'>Análise técnica · contexto, não entra no velocímetro" + (sint ? " · resumo: <span style='color:" + sint.c + "'>" + sint.t.toLowerCase() + "</span>" : "") + "</th></tr>" +
      grupo("tendência", "Seguidores de tendência · dizem para onde o dólar está indo") + grupo("oscilador", "Osciladores · avisam de exagero, leitura contrária") + "</tbody></table>";

    // ---- o dia: compra e venda de hoje sobre o dia típico dos últimos 60 pregões
    const cortes = [...new Set(["08:30", "09:00", "09:30", "10:00", "10:30", "11:00", "11:30", "12:00", "12:30", "13:00"].concat(X.tipico.map((t) => t.h)))].sort();
    const reaisHoje = X.hoje.cortes.filter((c) => !c.semNeg), refHoje = C.media(reaisHoje.map((c) => c.medio));
    const doDia = (campo) => cortes.map((h) => { const c = reaisHoje.find((q) => q.h === h); return c ? +c[campo].toFixed(2) : null; });
    const tipo = (campo) => cortes.map((h) => { const t = X.tipico.find((q) => q.h === h && q.n >= 10); return t ? +(refHoje * (1 + t[campo] / 1e4)).toFixed(2) : null; });
    const tc = tipo("compra"), tv = tipo("venda");
    desenhar("g-cambio-dia", base({
      xAxis: eixoX({ type: "category", data: cortes, boundaryGap: false }), yAxis: eixoY(g0),
      legend: Object.assign(base().legend, { data: ["Compra hoje", "Venda hoje", { name: "Dia típico (60 pregões)", itemStyle: { color: "rgba(234,242,236,.4)" } }] }),
      tooltip: Object.assign(base().tooltip, { formatter: (ps) => { const h = ps[0].axisValue, c = reaisHoje.find((q) => q.h === h), t = X.tipico.find((q) => q.h === h);
        return "<b>" + h + "</b>" + (c ? "<br>hoje: compra " + g2(c.compra) + " · venda " + g2(c.venda) + "<br>spread de hoje: " + F.n(c.spread, 0) + " bps" : "<br>hoje: sem corte neste horário") +
          (t ? "<br><span style='opacity:.8'>dia típico, contra a média do dia:<br>compra " + bps(t.compra) + " · venda " + bps(t.venda) + "<br>spread típico " + F.n(t.spread, 0) + " bps · " + t.n + " pregões</span>" : ""); } }),
      series: [
        { name: "_base", type: "line", data: tc, stack: "tip", stackStrategy: "all", symbol: "none", lineStyle: { color: COR.py, width: 1, type: "dashed", opacity: 0.7 }, areaStyle: { opacity: 0 }, silent: true, tooltip: { show: false } },
        { name: "Dia típico (60 pregões)", type: "line", data: tv.map((v, i) => (v == null || tc[i] == null ? null : +(v - tc[i]).toFixed(2))), stack: "tip", stackStrategy: "all", symbol: "none", lineStyle: { color: COR.magenta, width: 1, type: "dashed", opacity: 0.7 }, areaStyle: { color: COR.faixa },
          itemStyle: { color: "rgba(234,242,236,.4)" }, silent: true, tooltip: { show: false } },
        linha("Compra hoje", doDia("compra"), COR.py, Object.assign({ showSymbol: true, connectNulls: false, lineStyle: { width: 2.5, color: COR.py },
          markLine: { silent: true, symbol: "none", data: [{ xAxis: "10:30" }], lineStyle: { color: COR.tinta, width: 1.2, type: "dashed" }, label: { formatter: "melhor horário · 10:30", color: COR.tinta, fontSize: r * 0.74, position: "insideEndTop", backgroundColor: "rgba(6,19,12,.55)", padding: [2, 4], borderRadius: 4 } },
          markArea: { silent: true, data: [[{ xAxis: "10:00", itemStyle: { color: "rgba(10,172,35,.10)" }, label: { show: true, formatter: "janela boa", position: "insideBottom", color: COR.t2, fontSize: r * 0.7 } }, { xAxis: "11:30" }],
            [{ xAxis: "08:30", itemStyle: { color: "rgba(220,60,61,.08)" }, label: { show: true, formatter: "evitar", position: "insideBottom", color: COR.t3, fontSize: r * 0.7 } }, { xAxis: "09:30" }],
            [{ xAxis: "12:30", itemStyle: { color: "rgba(220,60,61,.08)" } }, { xAxis: "13:00" }]] } }, rotuloFim(g0, COR.py))),
        linha("Venda hoje", doDia("venda"), COR.magenta, Object.assign({ showSymbol: true, connectNulls: false, lineStyle: { width: 2.5, color: COR.magenta } }, rotuloFim(g0, COR.magenta))),
      ],
    }));

    // ---- força relativa, com as zonas coloridas
    const zona = (a, b, cor) => [{ yAxis: a, itemStyle: { color: cor } }, { yAxis: b }];
    const rotZona = { name: "_zonas", type: "scatter", symbolSize: 0, silent: true, tooltip: { show: false }, z: 1, data: [[0, 96, "Sobrecomprado · subiu rápido demais, costuma corrigir para baixo"], [0, 66, "Zona neutra · sem exagero"], [0, 26, "Sobrevendido · caiu rápido demais, costuma repicar para cima"]],
      label: { show: true, position: "right", distance: r * 0.3, formatter: (q) => q.value[2], color: COR.t2, fontSize: r * 0.72, verticalAlign: "top" } };
    const subIfr = document.getElementById("sub-cambio-ifr");
    if (subIfr) subIfr.textContent = N && modoHist === "ndf" ? "Losango = dia em que travamos; acima de 70 o dólar tinha subido rápido" : "Mede se o dólar subiu ou caiu rápido demais";
    if (N && modoHist === "ndf") desenhar("g-cambio-ifr", ifrTravas(N, X.dias[n - 1].d));
    else desenhar("g-cambio-ifr", base({
      grid: { left: r * 0.4, right: r * 3.2, top: r * 0.8, bottom: r * 0.3, containLabel: true }, legend: { show: false },
      xAxis: eixoX({ type: "category", data: datas, boundaryGap: false, axisLabel: { color: COR.t3, fontSize: r * 0.76, hideOverlap: true, interval: Math.max(0, Math.floor(n / 6) - 1) } }),
      yAxis: eixoY(g0, { scale: false, min: 0, max: 100, interval: 10, axisLabel: { color: COR.t3, fontSize: r * 0.76, formatter: (v) => (v === 30 || v === 50 || v === 70 || v === 0 || v === 100 ? v : "") }, splitLine: { show: false } }),
      tooltip: Object.assign(base().tooltip, { formatter: (ps) => { ps = ps.filter((q) => q.seriesName === "IFR 14"); if (!ps.length) return ""; const v = ps[0].value; return "<b>" + F.dia(X.dias[ps[0].dataIndex].d) + "</b><br>IFR 14: " + (v == null ? "–" : F.n(v, 0) + (v >= 70 ? " · sobrecomprado" : v <= 30 ? " · sobrevendido" : " · zona neutra")); } }),
      series: [linha("IFR 14", X.ifr.map((v) => (v == null ? null : +v.toFixed(1))), COR.tinta, Object.assign({ connectNulls: false, lineStyle: { width: 2.2, color: COR.tinta },
        markLine: { silent: true, symbol: "none", data: [{ yAxis: 70 }, { yAxis: 30 }], lineStyle: { color: COR.t3, type: "dashed", width: 1 }, label: { show: false } },
        markArea: { silent: true, label: { show: false }, data: [zona(70, 100, "rgba(220,60,61,.22)"), zona(30, 70, "rgba(234,242,236,.05)"), zona(0, 30, "rgba(10,172,35,.2)")] } }, rotuloFim(g0, COR.tinta))), rotZona]
        .concat(ndfIfr.length ? [{ name: "NDF", type: "scatter", data: ndfIfr, symbol: "diamond", symbolSize: r * 1.1, z: 8, itemStyle: { color: "#06130C", borderColor: COR_NDF, borderWidth: 2.5 }, tooltip: { show: false },
          label: { show: true, position: "top", distance: r * 0.35, formatter: (q) => "NDF " + q.data.o.ops.length + "× · IFR " + F.n(q.value[1], 0), color: COR_NDF, fontSize: r * 0.72, fontWeight: 700, backgroundColor: "rgba(6,19,12,.6)", padding: [2, 4], borderRadius: 4 } }] : []),
    }));

    // ---- leitura técnica: níveis, projeção e últimos picos e vales
    const ult4 = X.pv.slice(-4), dist = (nivel) => (nivel ? F.pct(nivel / u.medio - 1, 1, true) : "–");
    const linhasPv = ult4.map((q, k) => { const ant = k > 0 ? ult4[k - 1] : X.pv[X.pv.length - ult4.length - 1];
      return "<tr><th>" + (q.tipo === "pico" ? '<i class="tri pico"></i>Pico' : '<i class="tri vale"></i>Vale') + (q.confirmado ? "" : " <span class='apagado'>(em formação)</span>") + "</th><td>" + dm(X.dias[q.i].d) + "</td><td>" + g0(q.v) +
        "</td><td>" + (ant ? F.pct(q.v / ant.v - 1, 1, true) : "–") + "</td><td>" + (ant ? q.i - ant.i : "–") + "</td></tr>"; }).reverse().join("");
    const Q = (V && V.qualidade) || {};
    const linProj = (t) => "<tr><th>" + t.horizonte + " <span class='apagado'>· " + dm(t.alvo) + (t.selo === "instavel" ? " · instável" : "") + "</span></th><td>" +
      (t.estado === "apagado" ? "<span class='apagado'>apagado · </span>" : "") + g0(t.centro) + "</td><td>" + g0(t.faixa1[0]) + "–" + g0(t.faixa1[1]) + "</td><td>" + g0(t.faixa2[0]) + "–" + g0(t.faixa2[1]) + "</td></tr>";
    const ganhos = VT.map((t) => { const q = (Q[t.horizonte] || {}).publicado; return q ? t.horizonte.replace(" dias", " d") + " " + (q.ganho_pct > 0 ? "+" : "") + F.n(q.ganho_pct, 1) + "%" : null; }).filter(Boolean).join(" · ");
    const LV = V && V.longo;
    const titTec = document.getElementById("tit-cambio-tec"), subTec = document.getElementById("sub-cambio-tec");
    if (titTec) titTec.textContent = N && modoHist === "ndf" ? "Travas: operações e resultado" : "Previsão e níveis";
    if (subTec) subTec.textContent = N && modoHist === "ndf" ? "Resultado = (taxa travada − câmbio da liquidação) × volume" : "De 7 a 90 dias com faixas de 1 e 2 desvios; níveis técnicos";
    if (N && modoHist === "ndf") { document.getElementById("tecnica-cambio").innerHTML = quadroTravas(N, bi, mi, g0); return; }
    document.getElementById("tecnica-cambio").innerHTML =
      (V ? '<table class="conta"><thead><tr><th>Prazo</th><th>Centro</th><th>1 desvio</th><th>2 desvios</th></tr></thead><tbody>' + VT.map(linProj).join("") +
        (LV ? "<tr><th>6 meses <span class='apagado'>· " + dm(LV.alvo) + "</span></th><td><span class='apagado'>sem previsão</span></td><td>" + g0(LV.faixa1[0]) + "–" + g0(LV.faixa1[1]) + "</td><td>" + g0(LV.faixa2[0]) + "–" + g0(LV.faixa2[1]) + "</td></tr>" : "") +
        "</tbody></table>" + (ganhos ? "<p class='nota-conta'>Ganho sobre “não muda”, 2004 a hoje: " + ganhos + ". 1 desvio conteve cerca de 4 em 5 resultados; 2 desvios, 19 em 20.</p>" : "") : '<p class="vazio">Sem a previsão do modelo v2 agora.</p>') +
      '<table class="conta premissas"><thead><tr><th>Níveis de hoje</th><th></th></tr></thead><tbody>' +
      "<tr><th>Resistência (último pico confirmado)</th><td>" + g0(X.resistencia) + " <span class='apagado'>" + dist(X.resistencia) + "</span></td></tr>" +
      "<tr><th>Suporte (último vale confirmado)</th><td>" + g0(X.suporte) + " <span class='apagado'>" + dist(X.suporte) + "</span></td></tr>" +
      "<tr><th>Média de 10 · média de 50</th><td>" + g0(X.m10[n - 1]) + " · " + g0(X.m50[n - 1]) + "</td></tr>" +
      "<tr><th>Variação em 20 e em 60 pregões</th><td>" + F.pct(X.mom20, 1, true) + " · " + F.pct(X.mom60, 1, true) + "</td></tr>" +
      "<tr><th>Máxima e mínima desde " + dm(X.dias[0].d) + "</th><td>" + g0(X.max) + " · " + g0(X.min) + "</td></tr>" +
      "</tbody></table>" +
      '<table class="conta premissas"><thead><tr><th>Picos e vales</th><th>Data</th><th>Gs/US$</th><th>Variação</th><th>Pregões</th></tr></thead><tbody>' + linhasPv + "</tbody></table>" +
      '<p class="nota-conta">' + (V ? "Modelo v2 do estudo do câmbio: média de um ridge e de um random forest sobre 24 sinais (o próprio dólar, o real, o dólar contra emergentes, VIX, bolsa e juro dos EUA, risco-país, inflação, juros, reservas e câmbio real), reestimados só com o passado. " +
        "Ganho = quanto o modelo errou menos que “o câmbio não muda”, nas previsões de 2004 até hoje. Cada prazo é desligado quando as últimas 260 previsões vencidas não ganharam de “não muda”. De 6 meses em diante nenhum modelo venceu: só a faixa. " : "") +
      "Os níveis e os picos e vales são leitura técnica, para contexto.</p>";
  }

  // ================================================================== TELA 2 — abate e exportação (SENACSA), preço ao produtor e limites teóricos
  const MES_ABREV = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
  const COR_DEST = ["#338ced", "#e76624", "#00a888", "#d28e05", "#e24d8b", "#9887ef", "#6aabf1", "#c4776f"];
  let modoAbate = lembra.ler("mb:modoAbate") || "tot", modoPreco = lembra.ler("mb:modoPreco") || "py", modoLim = lembra.ler("mb:modoLim") || "agio", modoHist = lembra.ler("mb:modoHist") || "tec";
  let ultimoMA = null;
  function telaAbate(M) {
    ultimoMA = M;
    const X = M.sen, r = rem(), g0 = (v) => F.n(v, 0), mesAno = (d) => MES_ABREV[+d.slice(5, 7) - 1] + "/" + d.slice(2, 4);
    const ids = ["g-abate-mensal", "g-abate-ciclo", "g-abate-limites", "g-abate-volume", "g-abate-preco"];
    if (!X || !X.abate) {
      kpis("kpis-abate", [{ rotulo: "SENACSA", valor: null, nota: "aguardando a planilha" }]);
      ids.forEach((id) => desenhar(id, null, "Sem os dados do SENACSA agora.")); document.getElementById("tab-abate-exp").innerHTML = '<p class="vazio">Sem os dados do SENACSA agora.</p>'; return;
    }
    const A = X.abate, u = A.ult, E = X.exp, L = X.limites, Lu = L.semanas.length ? L.semanas[L.semanas.length - 1] : null;
    const fem = A.campos.fem, peso = A.campos.pesoTor, mi = u.m - 1;
    const femMed = fem.faixa.med[mi], pesoMax = peso.faixa.max[mi];
    kpis("kpis-abate", [
      { rotulo: "Abate de " + MES_ABREV[mi] + "/" + String(u.a).slice(2), valor: u.tot, dec: 0, un: "cab", destaque: true, delta: A.ant ? u.tot / A.ant.tot - 1 : null, deltaTxt: A.ant ? F.pct(u.tot / A.ant.tot - 1, 1, true) + " contra " + MES_ABREV[mi] + "/" + String(u.a - 1).slice(2) : "", nota: "" },
      { rotulo: "Abate no ano (jan–" + MES_ABREV[mi] + ")", valor: A.ytd.atual / 1e6, dec: 2, un: "mi cab", delta: A.ytd.atual / A.ytd.anterior - 1, deltaTxt: F.pct(A.ytd.atual / A.ytd.anterior - 1, 1, true) + " contra " + (u.a - 1), nota: "" },
      { rotulo: "Fêmeas no abate", valor: u.fem, pct: true, dec: 1, nota: "mediana de " + MES_ABREV[mi] + " em " + A.anosFaixa[0] + "–" + A.anosFaixa[1] + ": " + F.pct(femMed, 1) + " · no ano " + F.pct(A.ytd.femAtual, 1) },
      { rotulo: "Carcaça dos toros", valor: u.pesoTor, dec: 1, un: "kg/cab", nota: "máximo de " + MES_ABREV[mi] + " em 10 anos: " + F.n(pesoMax, 1) + " kg" },
      E ? { rotulo: "Exportação de " + mesAno(E.ult.d), valor: E.ult.vol / 1e3, dec: 0, un: "t", delta: E.tabela[E.tabela.length - 1].vYoY, deltaTxt: F.pct(E.tabela[E.tabela.length - 1].vYoY, 1, true) + " no ano a ano", neutro: true, nota: "" } : { rotulo: "Exportação", valor: null, nota: "sem dados" },
      E ? { rotulo: "Preço exportado", valor: E.ult.preco, dec: 2, un: "US$/kg", delta: E.tabela[E.tabela.length - 1].pYoY, deltaTxt: F.pct(E.tabela[E.tabela.length - 1].pYoY, 1, true) + " no ano a ano", nota: "todos os destinos" } : { rotulo: "Preço exportado", valor: null },
      Lu ? { rotulo: "Produtor × faixa teórica", valor: Lu.prod, dec: 2, un: "US$/kg", nota: "faixa " + F.n(Lu.inf, 2) + " a " + F.n(Lu.sup, 2) + (Lu.est ? " (exportado de " + mesAno(E.ult.d) + ")" : "") + " · " + F.dia(Lu.d) } : { rotulo: "Produtor × faixa teórica", valor: null },
    ]);
    document.querySelectorAll("#alt-abate button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.modo === modoAbate)));
    document.querySelectorAll("#alt-preco button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.modo === modoPreco)));

    // ---- abate mensal: ano corrente e anterior sobre a faixa mínimo–máximo de 10 anos
    const C1 = A.campos[modoAbate], fmt1 = modoAbate === "fem" ? (v) => F.pct(v, 1) : modoAbate === "pesoTor" ? (v) => F.n(v, 1) : (v) => F.n(v / 1e3, 0) + " mil";
    const val1 = (v) => (v == null ? null : modoAbate === "fem" ? +(v * 100).toFixed(2) : modoAbate === "tot" ? Math.round(v / 100) / 10 : +v.toFixed(1));
    const titulo1 = { tot: "Cabeças abatidas por mês (mil)", fem: "Fêmeas no total abatido (%)", pesoTor: "Peso médio de carcaça dos toros (kg/cab)" }[modoAbate];
    document.getElementById("sub-abate-mensal").textContent = titulo1 + " · SENACSA";
    desenhar("g-abate-mensal", base({
      legend: Object.assign(base().legend, { data: [{ name: "Faixa " + A.anosFaixa[0] + "–" + A.anosFaixa[1], itemStyle: { color: "rgba(234,242,236,.4)" } }, "Mediana", String(u.a - 1), String(u.a)] }),
      xAxis: eixoX({ type: "category", data: MES_ABREV, boundaryGap: false }), yAxis: eixoY((v) => (modoAbate === "fem" ? v + "%" : F.n(v, 0))),
      tooltip: Object.assign(base().tooltip, { formatter: (ps) => { const i = ps[0].dataIndex; return "<b>" + MES_ABREV[i] + "</b><br>" + u.a + ": " + (C1.atual[i] == null ? "–" : fmt1(C1.atual[i])) + "<br>" + (u.a - 1) + ": " + (C1.anterior[i] == null ? "–" : fmt1(C1.anterior[i])) +
        "<br><span style='opacity:.8'>" + A.anosFaixa[0] + "–" + A.anosFaixa[1] + ": " + fmt1(C1.faixa.min[i]) + " a " + fmt1(C1.faixa.max[i]) + " · mediana " + fmt1(C1.faixa.med[i]) + "</span>"; } }),
      series: faixa("Faixa " + A.anosFaixa[0] + "–" + A.anosFaixa[1], C1.faixa.min.map(val1), C1.faixa.max.map(val1)).concat([
        linha("Mediana", C1.faixa.med.map(val1), COR.t3, { lineStyle: { width: 1.2, type: "dashed", color: COR.t3 } }),
        linha(String(u.a - 1), C1.anterior.map(val1), COR.amarelo, { lineStyle: { width: 1.8, color: COR.amarelo } }),
        linha(String(u.a), C1.atual.map(val1), COR.py, Object.assign({ showSymbol: true, connectNulls: false, lineStyle: { width: 2.6, color: COR.py } }, rotuloFim((v) => (modoAbate === "fem" ? F.n(v, 1) + "%" : F.n(v, modoAbate === "tot" ? 0 : 1)), COR.py))),
      ]),
    }));

    // ---- ciclo: abate anual (barras) e participação de fêmeas (linha), em dois painéis com o mesmo eixo de anos
    const an = A.anual, anos = an.map((q) => String(q.a) + (q.meses < 12 ? "*" : ""));
    desenhar("g-abate-ciclo", base({
      legend: { show: false },
      grid: [{ left: r * 0.4, right: r * 3.2, top: r * 1.6, height: "44%", containLabel: true }, { left: r * 0.4, right: r * 3.2, top: "62%", bottom: r * 0.3, containLabel: true }],
      title: [{ text: "Abate (milhões de cabeças)", left: 0, top: 0, textStyle: { color: COR.t2, fontSize: r * 0.76, fontWeight: 500 } }, { text: "Fêmeas no abate (%)", left: 0, top: "54%", textStyle: { color: COR.t2, fontSize: r * 0.76, fontWeight: 500 } }],
      xAxis: [eixoX({ type: "category", data: anos, gridIndex: 0, axisLabel: { show: false } }), eixoX({ type: "category", data: anos, gridIndex: 1, axisLabel: { color: COR.t3, fontSize: r * 0.72, interval: 4 } })],
      yAxis: [eixoY((v) => F.n(v, 1), { gridIndex: 0, scale: false, splitNumber: 3 }), eixoY((v) => v + "%", { gridIndex: 1, splitNumber: 3 })],
      axisPointer: { link: [{ xAxisIndex: "all" }] },
      tooltip: Object.assign(base().tooltip, { formatter: (ps) => { const q = an[ps[0].dataIndex]; return "<b>" + q.a + (q.meses < 12 ? " (jan–" + MES_ABREV[q.meses - 1] + ")" : "") + "</b><br>abate " + F.n(q.tot, 0) + " cab<br>machos " + F.n(q.mac, 0) + " · fêmeas " + F.n(q.hem, 0) + "<br>fêmeas no abate " + F.pct(q.fem, 1); } }),
      series: [
        { name: "Abate", type: "bar", xAxisIndex: 0, yAxisIndex: 0, data: an.map((q) => ({ value: +(q.tot / 1e6).toFixed(3), itemStyle: { color: q.meses < 12 ? "rgba(51,140,237,.45)" : COR.py, borderRadius: [3, 3, 0, 0] } })), barMaxWidth: r * 0.8 },
        linha("Fêmeas no abate", an.map((q) => +(q.fem * 100).toFixed(1)), COR.magenta, Object.assign({ xAxisIndex: 1, yAxisIndex: 1, lineStyle: { width: 2.2, color: COR.magenta },
          markLine: { silent: true, symbol: "none", data: [{ yAxis: 40 }], lineStyle: { color: COR.t3, type: "dashed", width: 1 }, label: { formatter: "40%", color: COR.t3, fontSize: r * 0.7, position: "insideEndTop" } } }, rotuloFim((v) => F.n(v, 1) + "%", COR.magenta))),
      ],
    }));

    // ---- modo "Novillo Tipo": produtor ÷ valor do novilho tipo desde 2000, com os percentis que fazem o piso e o teto
    document.querySelectorAll("#alt-lim button").forEach((bt) => bt.setAttribute("aria-pressed", String(bt.dataset.modo === modoLim)));
    const NT = X.nt, subL = document.getElementById("sub-abate-limites");
    if (modoLim === "nt" && NT) {
      const tm = (d) => Date.parse(d + "-15T12:00Z"), pc = (v) => F.n(v * 100, 1) + "%";
      if (subL) subL.textContent = "Compra do gado ÷ valor do Novillo Tipo (APPEC); faixa = percentis " + F.n(NT.pInf * 100, 0) + " e " + F.n(NT.pSup * 100, 0) + " desde " + NT.desde;
      desenhar("g-abate-limites", base({
        legend: Object.assign(base().legend, { data: ["Produtor ÷ Novillo Tipo", "Margem do frigorífico"] }),
        xAxis: eixoTempo(), yAxis: [eixoY((v) => F.n(v * 100, 0) + "%"), Object.assign(eixoY((v) => F.n(v * 100, 0) + "%"), { show: false })],
        tooltip: Object.assign(base().tooltip, { formatter: (ps) => { const x = NT.meses.find((q) => tm(q.d) === ps[0].value[0]); if (!x) return "";
          return "<b>" + F.mesAno(x.d + "-01") + "</b><br>produtor ÷ novilho " + pc(x.rho) + "<br>valor do novilho " + F.n(x.nt, 0) + " US$/cab (" + F.n(x.kg, 2) + " US$/kg de carcaça)<br>custo de compra " + F.n(x.compra, 0) + " US$/cab (" + F.n(x.prod, 2) + " US$/kg)<br>margem bruta do frigorífico " + F.n(x.mbi, 0) + " US$/cab (" + pc(x.mbiPct) + ")"; } }),
        series: [
          linha("Produtor ÷ Novillo Tipo", NT.meses.map((x) => [tm(x.d), +x.rho.toFixed(4)]), COR.amarelo, Object.assign({ lineStyle: { width: 2, color: COR.amarelo },
            markArea: { silent: true, data: [[{ xAxis: tm(NT.desde + "-01"), yAxis: NT.fInf, itemStyle: { color: "rgba(234,242,236,.07)" }, label: { show: false } }, { xAxis: tm(NT.ult.d), yAxis: NT.fSup }]] },
            markLine: { silent: true, symbol: "none", lineStyle: { type: "dashed", width: 1 }, data: [{ yAxis: NT.fSup, lineStyle: { color: COR.ruim }, label: { formatter: "teto " + pc(NT.fSup), color: COR.ruim, fontSize: r * 0.68, position: "insideEndTop" } },
              { yAxis: NT.fInf, lineStyle: { color: COR.bom }, label: { formatter: "piso " + pc(NT.fInf), color: COR.bom, fontSize: r * 0.68, position: "insideEndBottom" } }] } }, rotuloFim(pc, COR.amarelo))),
        ],
      }));
    } else {
    if (subL) subL.textContent = "Preço exportado ÷ preço ao produtor − 1; a faixa equivale aos limites teóricos";
    // ---- ágio do preço exportado sobre o preço ao produtor (o outro lado dos limites teóricos da tela do boi)
    const sem = L.semanas.filter((q) => q.exp != null), t = (d) => Date.parse(d + "T12:00Z");
    const aInf = 1 / L.fSup - 1, aSup = 1 / L.fInf - 1, aMed = (() => { const v = sem.filter((q) => !q.va).map((q) => q.agio).sort((a, b) => a - b); return v.length ? v[Math.floor(v.length / 2)] : null; })();
    desenhar("g-abate-limites", sem.length ? base({
      legend: Object.assign(base().legend, { data: ["Ágio", { name: "Faixa dos limites", itemStyle: { color: "rgba(234,242,236,.4)" } }] }),
      xAxis: eixoTempo(), yAxis: eixoY((v) => F.n(v, 0) + "%"),
      tooltip: Object.assign(base().tooltip, { formatter: (ps) => { const q = sem.find((x) => t(x.d) === ps[ps.length - 1].value[0]); if (!q) return "";
        return "<b>Semana de " + F.dia(q.d) + "</b><br>ágio " + F.pct(q.agio, 1) + "<br>exportado " + F.n(q.exp, 2) + (q.est ? " (último mês publicado)" : "") + " · produtor " + F.n(q.prod, 2) + (q.va ? " (Valor Agro)" : "") + " US$/kg"; } }),
      series: [
        { name: "_b", type: "line", data: sem.map((q) => [t(q.d), +(aInf * 100).toFixed(2)]), stack: "ag", symbol: "none", lineStyle: { opacity: 0 }, areaStyle: { opacity: 0 }, silent: true, tooltip: { show: false } },
        { name: "Faixa dos limites", type: "line", data: sem.map((q) => [t(q.d), +((aSup - aInf) * 100).toFixed(2)]), stack: "ag", symbol: "none", lineStyle: { opacity: 0 }, areaStyle: { color: COR.faixa }, itemStyle: { color: "rgba(234,242,236,.4)" }, silent: true, tooltip: { show: false } },
        linha("Ágio", sem.map((q) => [t(q.d), +(q.agio * 100).toFixed(2)]), COR.amarelo, Object.assign({ lineStyle: { width: 2.2, color: COR.amarelo },
          markLine: aMed == null ? undefined : { silent: true, symbol: "none", data: [{ yAxis: +(aMed * 100).toFixed(1) }], lineStyle: { color: COR.t3, type: "dashed", width: 1 }, label: { formatter: "mediana " + F.n(aMed * 100, 0) + "%", color: COR.t3, fontSize: r * 0.68, position: "insideStartTop" } } },
          rotuloFim((v) => F.n(v, 0) + "%", COR.amarelo))),
      ],
    }) : null, "Sem o preço ao produtor na planilha.");
    }

    // ---- exportação: volume mensal por destino (empilhado), desde jan do ano anterior ao último
    if (E) {
      const ms = E.meses.filter((x) => x.a >= E.ult.a - 2).slice(-24), dests = E.destinos;
      const outros = ms.map((x) => { let s = x.vol; dests.forEach((q) => { const v = x.porPais.get(q.k); if (v) s -= v[0]; }); return +(s / 1e3).toFixed(0); });
      desenhar("g-abate-volume", base({
        legend: Object.assign(base().legend, { data: dests.map((q) => q.nome).concat(["Outros"]) }),
        xAxis: eixoX({ type: "category", data: ms.map((x) => mesAno(x.d)) }), yAxis: eixoY((v) => F.n(v / 1e3, 0) + " mil"),
        tooltip: Object.assign(base().tooltip, { axisPointer: { type: "shadow" }, formatter: (ps) => { const x = ms[ps[0].dataIndex];
          return "<b>" + mesAno(x.d) + "</b> · " + F.n(x.vol / 1e3, 0) + " t · " + F.n(x.preco, 2) + " US$/kg<br>" + ps.filter((p) => p.value).sort((a, b) => b.value - a.value).map((p) => p.marker + p.seriesName + ": " + F.n(p.value, 0) + " t (" + F.pct(p.value * 1e3 / x.vol, 0) + ")").join("<br>"); } }),
        series: dests.map((q, i) => ({ name: q.nome, type: "bar", stack: "v", data: ms.map((x) => { const v = x.porPais.get(q.k); return v ? +(v[0] / 1e3).toFixed(0) : 0; }), itemStyle: { color: COR_DEST[i % COR_DEST.length] }, barMaxWidth: r * 1.2 }))
          .concat([{ name: "Outros", type: "bar", stack: "v", data: outros, itemStyle: { color: "rgba(234,242,236,.28)", borderRadius: [3, 3, 0, 0] }, barMaxWidth: r * 1.2 }]),
      }));
      // ---- preço por destino, ou Argentina × Paraguai
      if (modoPreco === "ar") {
        const t2 = (d) => Date.parse((d.length === 7 ? d + "-15" : d) + "T12:00Z");
        desenhar("g-abate-preco", base({
          legend: Object.assign(base().legend, { data: X.nowcast.map((q) => q.nome + " · PY").concat(X.nowcast.map((q) => q.nome.replace(" (AR) × Taiwan (PY)", "") + " · AR")) }),
          xAxis: eixoTempo({ min: Date.parse(String(E.ult.a - 3) + "-01-01") }), yAxis: eixoY((v) => F.n(v, 1)),
          series: X.nowcast.flatMap((q, i) => [linha(q.nome + " · PY", q.py.map((p) => [t2(p[0]), +p[1].toFixed(3)]), COR_DEST[[0, 2, 1, 3][i]], { lineStyle: { width: 2.2, color: COR_DEST[[0, 2, 1, 3][i]] } }),
            linha(q.nome.replace(" (AR) × Taiwan (PY)", "") + " · AR", q.ar.map((p) => [t2(p[0]), +p[1].toFixed(3)]), COR_DEST[[0, 2, 1, 3][i]], { lineStyle: { width: 1.4, type: "dashed", color: COR_DEST[[0, 2, 1, 3][i]] } })]),
        }));
        document.getElementById("sub-abate-preco").textContent = "US$/kg · linha cheia: Paraguai (SENACSA, mensal); tracejada: Argentina (APEA, quinzenal), que sai antes";
      } else {
        const ms2 = E.meses.filter((x) => x.a >= E.ult.a - 2);
        desenhar("g-abate-preco", base({
          legend: Object.assign(base().legend, { data: ["Média"].concat(dests.map((q) => q.nome)) }),
          xAxis: eixoX({ type: "category", data: ms2.map((x) => mesAno(x.d)), boundaryGap: false }), yAxis: eixoY((v) => F.n(v, 1)),
          series: [linha("Média", ms2.map((x) => +x.preco.toFixed(3)), COR.tinta, Object.assign({ lineStyle: { width: 3, color: COR.tinta }, z: 5 }, rotuloFim((v) => F.n(v, 2), COR.tinta)))]
            .concat(dests.map((q, i) => linha(q.nome, ms2.map((x) => { const v = x.porPais.get(q.k); return v && v[0] > 1000 ? +(v[1] / v[0]).toFixed(3) : null; }), COR_DEST[i % COR_DEST.length], { connectNulls: false, lineStyle: { width: 1.4, color: COR_DEST[i % COR_DEST.length] } }))),
        }));
        document.getElementById("sub-abate-preco").textContent = "US$/kg por destino, mês a mês (receita ÷ volume); média de todos os destinos";
      }
      // ---- quadro do último mês por destino
      const pc = (v) => (v == null || !isFinite(v) ? "–" : "<span class='" + (v > 0.0005 ? "sobe" : v < -0.0005 ? "desce" : "") + "'>" + F.pct(v, 1, true) + "</span>");
      document.getElementById("tab-abate-exp").innerHTML = '<table class="conta exp"><thead><tr><th>' + mesAno(E.ult.d) + '</th><th>Volume (t)</th><th>mês</th><th>ano</th><th>no ano</th><th>US$/kg</th><th>mês</th><th>ano</th><th>no ano</th></tr></thead><tbody>' +
        E.tabela.map((l) => "<tr" + (l.k ? "" : " class='total'") + "><th>" + l.nome + (l.k && l.part != null ? "<small>" + F.pct(l.part, 0) + " do volume</small>" : "") + "</th><td>" + F.n(l.vol / 1e3, 0) + "</td><td>" + pc(l.vMoM) + "</td><td>" + pc(l.vYoY) + "</td><td>" + pc(l.vYTD) +
          "</td><td>" + F.n(l.preco, 2) + "</td><td>" + pc(l.pMoM) + "</td><td>" + pc(l.pYoY) + "</td><td>" + pc(l.pYTD) + "</td></tr>").join("") + "</tbody></table>" +
        "<p class='nota-conta'>mês = contra o mês anterior; ano = contra o mesmo mês do ano passado; no ano = acumulado de janeiro até " + MES_ABREV[E.ult.m - 1] + " contra o mesmo período do ano passado. Preço = receita ÷ volume. Fonte: SENACSA, pela planilha de atualização manual" + (X.fonte === "planilha" ? "" : " (cópia de reserva: a planilha não abriu)") + ".</p>";
    } else { desenhar("g-abate-volume", null, "Sem exportação."); desenhar("g-abate-preco", null, "Sem exportação."); }
  }

  // ================================================================== TELA 5 — câmbio intradiário (modelo v2, módulos B e C)
  const HORAS_CORTE = ["09:00", "09:30", "10:00", "10:30", "11:00", "11:30", "12:00", "12:30", "13:00"];
  /** Os n cortes seguintes a (dia, hora), pulando fins de semana (feriados do Paraguai não entram: o BCP não publica e o corte seguinte vale). */
  function proximosCortes(dia, hora, n) {
    const saida = []; let d = Date.parse(dia + "T12:00Z"), i = HORAS_CORTE.indexOf(hora);
    while (saida.length < n) { i++; if (i >= HORAS_CORTE.length) { i = 0; do { d += 864e5; } while ([0, 6].includes(new Date(d).getUTCDay())); }
      saida.push({ d: new Date(d).toISOString().slice(0, 10), h: HORAS_CORTE[i] }); }
    return saida;
  }
  const CURTO_K = { 1: "30 min", 2: "1 h", 4: "2 h", 6: "3 h", 12: "6 h", 24: "12 h" };
  const CURTO_SINAL = { ret_dia: "Dia contra ref. anterior", g_acum: "Corte contra o acumulado", g_ema3: "Contra a média de 3 cortes", g_ema9: "Contra a média de 9 cortes",
    g_ema45: "Contra a média de 45 cortes", r1: "Último movimento", r2: "Movimento anterior", r3: "Movimento de 1h30 atrás", g_ib: "Clientes contra interbancário", hs: "Meio-spread",
    sn: "Corte sem negócios", g_c: "Compra contra a acumulada", g_v: "Venda contra a acumulada", tend_d: "Tendência diária", mom5d: "Variação de 5 pregões", mom20d: "Variação de 20 pregões",
    brl1d: "Real no último dia", brl5d: "Real em 5 dias", vol: "Volatilidade", hora: "Hora do dia" };
  const notaIntra = (p) => (!p ? NOTAS[2] : p.nivel === "neutro" || p.direcao === "neutro" ? NOTAS[2] : NOTAS[(p.direcao === "alta" ? 3 : 1) + (p.nivel === "forte" ? (p.direcao === "alta" ? 1 : -1) : 0)]);
  const LEITURA_SINAL = {
    ret_dia: (v) => (v > 0 ? "dólar acima do referencial anterior" : "dólar abaixo do referencial anterior"),
    g_acum: (v) => (v > 0 ? "corte acima da média do dia" : "corte abaixo da média do dia"),
    g_ema3: (v) => (v > 0 ? "acima da média curta" : "abaixo da média curta"),
    g_ema9: (v) => (v > 0 ? "acima da média de 9 cortes" : "abaixo da média de 9 cortes"),
    g_ema45: (v) => (v > 0 ? "acima da média de 45 cortes (≈ 5 pregões)" : "abaixo da média de 45 cortes (≈ 5 pregões)"),
    r1: (v) => (v > 0 ? "subiu no último corte" : v < 0 ? "caiu no último corte" : "parado no último corte"),
    g_ib: (v) => (v > 0 ? "clientes acima do interbancário" : "clientes abaixo do interbancário"),
    hs: (v, p) => (p >= 70 ? "spread largo: trocar agora custa mais" : p <= 30 ? "spread estreito: bom momento de custo" : "spread normal"),
    vol: (v, p) => (p >= 70 ? "mercado agitado: faixa mais larga" : p <= 30 ? "mercado calmo" : "agitação normal"),
    tend_d: (v) => (v > 0 ? "tendência diária de alta" : "tendência diária de queda"),
    mom5d: (v) => (v > 0 ? "dólar subiu na semana" : "dólar caiu na semana"),
    brl1d: (v) => (v > 0 ? "real se desvalorizou ontem" : "real se valorizou ontem"),
  };

  function telaIntradia(M) {
    const J = M.intra, r = rem(), g0 = (v) => F.n(v, 0), g2 = (v) => F.n(v, 2), dm = (iso) => iso.slice(8, 10) + "/" + iso.slice(5, 7);
    const bpsT = (v) => (v == null ? "–" : (v > 0 ? "+" : v < 0 ? "−" : "") + F.n(Math.abs(v), 1) + " bps");
    if (!J) {
      kpis("kpis-intradia", [{ rotulo: "Câmbio intradiário", valor: null, nota: "aguardando o robô" }]);
      ["g-intra-proj", "g-intra-contrib"].forEach((id) => desenhar(id, null, "Sem a projeção intradiária agora (robô do repositório, de hora em hora no pregão)."));
      document.getElementById("tab-intradia").innerHTML = document.getElementById("tec-intradia").innerHTML = '<p class="vazio">Sem a projeção intradiária agora.</p>';
      return;
    }
    const B0 = J.base, PJ = J.projecoes || [], pk = (k) => PJ.find((p) => p.cortes === k) || null, A = J.amanha;
    const aberto = J.pregao === "aberto", viva = aberto ? '<i class="luz-viva"></i>' : "";
    const idadeMin = Math.round((Date.now() - Date.parse(J.gerado)) / 60000);
    const quando = new Date(J.gerado).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Asuncion" });
    const kp = (k, rot) => { const p = pk(k); if (!p) return { rotulo: rot, valor: null, nota: "sem projeção" };
      const nt = notaIntra(p);
      return { rotulo: rot, valor: p.media, dec: 0, un: "Gs/US$", delta: p.var_bps, neutro: true, deltaTxt: bpsT(p.var_bps),
        nota: '<span style="color:' + nt.c + '">' + nt.t + "</span>" + (p.prob_acerto != null ? " · acerto " + F.n(p.prob_acerto * 100, 0) + "%" : "") }; };
    const ntA = A ? notaIntra(A) : null;
    kpis("kpis-intradia", [
      { rotulo: viva + "Último corte · BCP", valor: B0.media, dec: 2, un: "Gs/US$", destaque: true, nota: B0.hora + " de " + dm(B0.data) + " · compra e venda " + g0(B0.compra) + " / " + g0(B0.venda) },
      kp(1, "Em 30 minutos"), kp(2, "Em 1 hora"), kp(6, "Em 3 horas"), kp(24, "Em 12 horas de pregão"),
      A ? { rotulo: "Referencial " + (A.rotulo === "hoje" ? "de hoje" : "do próximo pregão"), valor: A.centro, dec: 0, un: "Gs/US$", delta: A.var_pct * 100, neutro: true, deltaTxt: bpsT(A.var_pct * 100),
        nota: '<span style="color:' + ntA.c + '">' + ntA.t + "</span>" + (A.prob_acerto != null ? " · acerto " + F.n(A.prob_acerto * 100, 0) + "%" : "") + " · " + dm(A.alvo) } : { rotulo: "Referencial do próximo pregão", valor: null, nota: "sai depois do corte das 13:00" },
      { rotulo: "Modelo intradiário", texto: J.estado === "so_faixa" ? '<span style="color:' + COR.t3 + '">Só faixa</span>' : "Ligado",
        nota: "rodada das " + quando + (idadeMin > 150 && aberto ? " · atrasada" : "") + (J.qualidade_30min && J.qualidade_30min.ganho != null ? " · ganho de 30 min " + F.n(J.qualidade_30min.ganho, 0) + "%" : "") },
    ]);

    // ---- gráfico: os cortes dos últimos pregões e o leque dos próximos 24 (12 horas de pregão)
    const hist = J.cortes.map((c) => ({ d: c[0], h: c[1], compra: c[2], venda: c[3], mid: c[4], ib: c[5] }));
    const fut = proximosCortes(B0.data, B0.hora, 24);
    const nos = [[0, 0, 0]].concat(PJ.map((p) => [p.cortes, p.var_bps, p.desvio_bps]));
    const interp = (k, j) => { for (let q = 1; q < nos.length; q++) if (k <= nos[q][0]) { const a = nos[q - 1], b = nos[q], w = (k - a[0]) / (b[0] - a[0]); return a[j] + w * (b[j] - a[j]); } return nos[nos.length - 1][j]; };
    const P = fut.map((s, i) => { const k = i + 1, v = interp(k, 1), dsv = interp(k, 2), c = B0.media * Math.exp(v / 1e4);
      return Object.assign(s, { k, c, i1: c * Math.exp(-dsv / 1e4), s1: c * Math.exp(dsv / 1e4), no: pk(k) }); });
    // o que já aconteceu depois da projeção (cortes ao vivo da ponte, quando o painel tem a chave)
    const vivos = {};
    if (M.cambio) for (const x of M.cambio.dias.slice(-3)) for (const c of x.cortes) if (!c.semNeg && HORAS_CORTE.includes(c.h)) vivos[x.d + "T" + c.h] = c;
    const nH = hist.length, rot = hist.map((c) => c.d + "T" + c.h).concat(P.map((q) => q.d + "T" + q.h));
    const real = P.map((q) => { const c = vivos[q.d + "T" + q.h]; return c ? +c.medio.toFixed(1) : null; }), temReal = real.some((v) => v != null);
    const futS = (f) => hist.map((_, i) => (i === nH - 1 ? f(null) : null)).concat(P.map((q) => +f(q).toFixed(1)));
    const leque = (nome, f, cor) => ({ name: nome, type: "line", data: futS(f), stack: "leque", stackStrategy: "all", symbol: "none", lineStyle: { opacity: 0 }, areaStyle: { color: cor, opacity: 1 }, itemStyle: { color: cor }, silent: true, tooltip: { show: false }, connectNulls: false, z: 1 });
    const vs = hist.flatMap((c) => [c.compra, c.venda]).concat(P.flatMap((q) => [q.i1, q.s1])), lo = Math.min(...vs), hi = Math.max(...vs), mg = (hi - lo) * 0.08;
    const marcos = P.filter((q) => q.no && [1, 2, 6, 12, 24].includes(q.k)).map((q) => [nH + q.k - 1, +q.c.toFixed(1), CURTO_K[q.k]]);
    document.getElementById("sub-intra-proj").textContent = "Média entre compra e venda de cada corte de 30 min; leque de 1 desvio · projeção a partir do corte das " + B0.hora + " de " + dm(B0.data);
    desenhar("g-intra-proj", base({
      grid: { left: r * 0.4, right: r * 1.4, top: r * 2.6, bottom: r * 0.3, containLabel: true },
      legend: Object.assign(base().legend, { data: ["Média do corte", "Compra", "Venda", "Projeção (centro)", { name: "1 desvio (≈ 4 em 5)", itemStyle: { color: "rgba(234,242,236,.4)" } }].concat(temReal ? ["Realizado depois"] : []) }),
      xAxis: eixoX({ type: "category", data: rot, boundaryGap: false, axisLabel: { color: COR.t3, fontSize: r * 0.74, interval: (i, v) => v.slice(11) === "09:00" || (v.slice(11) === "11:00" && (document.getElementById("g-intra-proj").clientWidth || 0) > 700),
        formatter: (v) => (v.slice(11) === "09:00" ? dm(v) + "\n09:00" : v.slice(11)), lineHeight: r * 0.95 } }),
      yAxis: eixoY(g0, { min: Math.floor((lo - mg) / 10) * 10, max: Math.ceil((hi + mg) / 10) * 10 }),
      tooltip: Object.assign(base().tooltip, { formatter: (ps) => { const i = ps[0].dataIndex;
        if (i >= nH) { const q = P[i - nH], c = vivos[q.d + "T" + q.h];
          return "<b>Projeção para " + q.h + " de " + dm(q.d) + "</b> · " + (q.k === 1 ? "30 min" : F.n(q.k / 2, q.k % 2 ? 1 : 0) + " h de pregão") + " depois do corte das " + B0.hora +
            "<br>centro " + g0(q.c) + " · 1 desvio " + g0(q.i1) + " a " + g0(q.s1) + (q.no ? "<br>prazo do modelo: compra " + g2(q.no.compra) + " · venda " + g2(q.no.venda) : "<br><span style='opacity:.8'>entre os prazos do modelo, interpolado</span>") +
            (c ? "<br><b>realizado: " + g2(c.medio) + "</b> (compra " + g2(c.compra) + " · venda " + g2(c.venda) + ")" : ""); }
        const c = hist[i];
        return "<b>" + c.h + " de " + dm(c.d) + "</b><br>compra " + g2(c.compra) + " · venda " + g2(c.venda) + "<br>média " + g2(c.mid) + (c.ib ? " · interbancário " + g2(c.ib) : ""); } }),
      series: [
        linha("Compra", hist.map((c) => +c.compra.toFixed(1)).concat(P.map(() => null)), COR.py, { connectNulls: false, lineStyle: { width: 1.2, color: COR.py, opacity: 0.75 } }),
        linha("Venda", hist.map((c) => +c.venda.toFixed(1)).concat(P.map(() => null)), COR.magenta, { connectNulls: false, lineStyle: { width: 1.2, color: COR.magenta, opacity: 0.75 } }),
        linha("Média do corte", hist.map((c) => +c.mid.toFixed(1)).concat(P.map(() => null)), COR.tinta, Object.assign({ connectNulls: false, lineStyle: { width: 2.4, color: COR.tinta }, z: 4,
          markLine: { silent: true, symbol: "none", data: [{ xAxis: nH - 1 }], lineStyle: { color: COR.t3, width: 1, type: "solid" }, label: { formatter: "último corte", color: COR.t2, fontSize: r * 0.72, position: "insideEndTop" } },
          markArea: { silent: true, data: [...new Set(rot.map((v) => v.slice(0, 10)))].filter((_, j) => j % 2 === 1).map((d) => { const a = rot.findIndex((v) => v.startsWith(d)), b = rot.length - 1 - [...rot].reverse().findIndex((v) => v.startsWith(d));
            return [{ xAxis: a, itemStyle: { color: "rgba(255,255,255,.025)" } }, { xAxis: b }]; }) } })),
        leque("_base", (q) => (q ? q.i1 : B0.media), "rgba(0,0,0,0)"), leque("1 desvio (≈ 4 em 5)", (q) => (q ? q.s1 - q.i1 : 0), "rgba(234,242,236,.2)"),
        linha("Projeção (centro)", futS((q) => (q ? q.c : B0.media)), COR.amarelo, { connectNulls: false, lineStyle: { width: 2.2, color: COR.amarelo, type: "dashed" }, z: 5 }),
        { name: "_marcos", type: "scatter", data: marcos, symbolSize: r * 0.55, itemStyle: { color: COR.amarelo, borderColor: "#06130C", borderWidth: 2 }, z: 7, tooltip: { show: false },
          label: { show: true, position: "top", distance: r * 0.4, formatter: (q) => q.value[2] + "\n" + F.n(q.value[1], 0), color: COR.tinta, fontSize: r * 0.72, fontWeight: 600, lineHeight: r * 0.92, backgroundColor: "rgba(6,19,12,.6)", padding: [2, 5], borderRadius: 5, align: "center" }, labelLayout: { hideOverlap: true } },
      ].concat(temReal ? [linha("Realizado depois", hist.map(() => null).concat(real), COR.br, { showSymbol: true, connectNulls: false, lineStyle: { width: 2, color: COR.br }, z: 6 })] : []),
    }));

    // ---- quadro por prazo
    const linhaP = (p) => { const nt = notaIntra(p), rc = p.recente || {};
      return "<tr><th>" + p.horizonte + "<small>" + p.alvo.slice(11) + (p.alvo.slice(0, 10) !== B0.data ? " de " + dm(p.alvo) : "") + "</small></th><td>" + g0(p.media) + "<small>" + bpsT(p.var_bps) + "</small></td><td>" + g0(p.compra) + " · " + g0(p.venda) +
        "</td><td>" + g0(p.faixa1[0]) + "–" + g0(p.faixa1[1]) + "</td><td class='rec' style='color:" + nt.c + "'>" + nt.t + "<small>" + (p.prob_acerto != null ? "acerto " + F.n(p.prob_acerto * 100, 0) + "%" : "sinal fraco") +
        (rc.acerto != null ? " · recente " + F.n(rc.acerto, 0) + "%" : "") + "</small></td></tr>"; };
    const linhaA = A ? "<tr><th>Referencial " + (A.rotulo === "hoje" ? "de hoje" : "do próximo pregão") + "<small>" + dm(A.alvo) + " · módulo B</small></th><td>" + g0(A.centro) + "<small>" + bpsT(A.var_pct * 100) + "</small></td><td>–</td><td>" +
      g0(A.faixa1[0]) + "–" + g0(A.faixa1[1]) + "</td><td class='rec' style='color:" + ntA.c + "'>" + ntA.t + "<small>" + (A.prob_acerto != null ? "acerto " + F.n(A.prob_acerto * 100, 0) + "%" : "") + "</small></td></tr>" : "";
    const ganhos = PJ.map((p) => (p.recente && p.recente.ganho != null ? CURTO_K[p.cortes] + " " + (p.recente.ganho > 0 ? "+" : "") + F.n(p.recente.ganho, 0) + "%" : null)).filter(Boolean).join(" · ");
    document.getElementById("tab-intradia").innerHTML = '<table class="conta metodos intra"><thead><tr><th>Prazo</th><th>Média</th><th>Compra · venda</th><th>1 desvio</th><th>Leitura</th></tr></thead><tbody>' +
      PJ.map(linhaP).join("") + linhaA + "</tbody></table>" +
      (J.estado === "so_faixa" ? "<p class='nota-conta'><b>Só faixa:</b> o ganho das últimas 2.000 projeções de 30 minutos caiu abaixo de 5%; o centro fica no corte atual até voltar.</p>" : "") +
      "<p class='nota-conta'>Horas contadas em pregão (9 cortes por dia, das 09:00 às 13:00): 12 horas são cerca de 2 pregões e meio. Ganho sobre “repete o corte atual” nas últimas " + F.n((J.qualidade_30min || {}).vencidas || 0, 0) + " projeções vencidas: " + (ganhos || "–") +
      ". Acerto = o sentido confirmado com sinais dessa força no estudo (2016–2026); recente = nas últimas projeções vencidas. É o valor esperado da cotação do BCP, não um sinal de operação: comprar e vender de volta pagando o spread deu prejuízo em todos os prazos.</p>";

    // ---- análise técnica do intradiário
    const T5 = J.tecnica || {}, barra = (p) => '<span class="pct-barra"><i style="left:' + Math.max(0, Math.min(100, p)) + '%"></i></span>';
    const linhaS = (s) => "<tr><th>" + s.nome + "<small>" + (LEITURA_SINAL[s.sinal] ? LEITURA_SINAL[s.sinal](s.bps, s.percentil) : "") + "</small></th><td>" + bpsT(s.bps).replace(" bps", "") + "</td><td>" + bpsT(s.mediana).replace(" bps", "") + "</td><td>" + (s.percentil == null ? "–" : barra(s.percentil) + " " + s.percentil) + "</td></tr>";
    const ifr = T5.ifr14, bb = T5.bollinger || {}, cruz = T5.ema9 != null && T5.ema45 != null ? (T5.ema9 > T5.ema45 ? { t: "curta acima da longa: alta", c: NOTAS[3].c } : { t: "curta abaixo da longa: queda", c: NOTAS[1].c }) : null;
    document.getElementById("tec-intradia").innerHTML =
      '<table class="conta metodos sinais"><thead><tr><th>Sinal do modelo no último corte</th><th>Agora</th><th>Normal</th><th>Percentil (1 ano)</th></tr></thead><tbody>' + (T5.sinais || []).map(linhaS).join("") + "</tbody></table>" +
      '<table class="conta premissas"><thead><tr><th>Indicadores clássicos nos cortes · contexto, fora do modelo</th><th></th></tr></thead><tbody>' +
      "<tr><th>IFR de 14 cortes</th><td>" + (ifr == null ? "–" : F.n(ifr, 0) + " <span class='apagado'>" + (ifr >= 70 ? "sobrecomprado" : ifr <= 30 ? "sobrevendido" : "zona neutra") + "</span>") + "</td></tr>" +
      "<tr><th>Bandas de Bollinger (20 cortes, 2 desvios)</th><td>" + g0(bb.inf) + " · " + g0(bb.media) + " · " + g0(bb.sup) + (bb.pct_b != null ? " <span class='apagado'>%B " + F.n(bb.pct_b, 0) + "</span>" : "") + "</td></tr>" +
      "<tr><th>Médias exponenciais de 9 e 45 cortes</th><td>" + g0(T5.ema9) + " · " + g0(T5.ema45) + (cruz ? " <span style='color:" + cruz.c + "'>" + cruz.t + "</span>" : "") + "</td></tr>" +
      "</tbody></table><p class='nota-conta'>Em pontos-base (0,01%). “Normal” é a mediana do último ano de cortes; o percentil diz onde o valor de agora cai nesse ano (50 = típico).</p>";

    // ---- o que empurra a projeção (ridge): 30 minutos e 3 horas
    const C30 = (T5.contribuicoes || {})["30 min"] || [], C3 = (T5.contribuicoes || {})["3 horas"] || [];
    const nomesC = [...new Set(C30.slice(0, 6).concat(C3.slice(0, 6)).map((c) => c.sinal))];
    const val = (L, n) => { const c = L.find((q) => q.sinal === n); return c ? c.bps : 0; };
    nomesC.sort((a, b) => Math.abs(val(C30, a)) + Math.abs(val(C3, a)) - Math.abs(val(C30, b)) - Math.abs(val(C3, b)));
    desenhar("g-intra-contrib", nomesC.length ? base({
      grid: { left: r * 1.6, right: r * 2.4, top: r * 2.2, bottom: r * 0.3, containLabel: true },
      legend: Object.assign(base().legend, { data: ["30 minutos", "3 horas"] }),
      tooltip: Object.assign(base().tooltip, { axisPointer: { type: "shadow" }, formatter: (ps) => "<b>" + (CURTO_SINAL[ps[0].axisValue] || ps[0].axisValue) + "</b>" + ps.map((q) => "<br>" + q.seriesName + ": " + bpsT(q.value)).join("") + "<br><span style='opacity:.8'>positivo empurra o dólar para cima</span>" }),
      xAxis: eixoY((v) => F.n(v, 0), { scale: false }), yAxis: eixoX({ type: "category", data: nomesC, axisLine: { show: false, onZero: false }, axisLabel: { color: COR.t2, fontSize: r * 0.74, formatter: (n) => CURTO_SINAL[n] || n } }),
      series: [["30 minutos", C30, COR.py], ["3 horas", C3, COR.amarelo]].map(([nome, L, cor]) => ({ name: nome, type: "bar", data: nomesC.map((n) => val(L, n)), barMaxWidth: r * 0.7, barGap: "15%",
        itemStyle: { color: cor, borderRadius: 3 }, label: { show: true, position: "right", formatter: (q) => (q.value > 0 ? "+" : "") + F.n(q.value, 1), color: COR.t2, fontSize: r * 0.7 } })),
    }) : null, "Sem as contribuições do modelo agora.");
  }

  // ================================================================== notícias (faixa na tela de câmbio)
  const esc = (t) => String(t == null ? "" : t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  function haQuanto(iso) { const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000)); return m < 60 ? "há " + m + " min" : m < 1440 ? "há " + Math.round(m / 60) + " h" : "há " + Math.round(m / 1440) + " d"; }
  /** Efeito provável de uma manchete sobre o dólar (e o dólar em guaranis): alta, baixa ou neutro, forte ou moderado.
   *  Regras por palavras, em português, espanhol e inglês: o próprio dólar subindo ou caindo; Fed duro (alta) ou brando (baixa);
   *  inflação e emprego dos EUA acima (alta) ou abaixo (baixa); BCP subindo juros (baixa) ou cortando (alta); crise bancária
   *  no Paraguai (alta). "Forte": movimento grande (dispara, despenca, 1% ou mais, recorde) ou decisão de juros. */
  function efeitoDolar(n) {
    const t = " " + String(n.t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "") + " ", R = n.regiao || "";
    const tem = (re) => re.test(t);
    if (tem(/\bno (detecta|hay|habra|registra)\b|\bnao (ha|vai)\b|\bsin (cambios|presion)\b/)) return { dir: "neutro", forca: "neutra", porque: "sem pressão" };
    let alta = 0, baixa = 0, porque = [];
    const soma = (lado, peso, motivo) => { if (lado > 0) alta += peso; else baixa += peso; porque.push(motivo); };
    const dolar = /(d[o]lar|dollar|greenback|\bdxy\b|usd)/;
    if (dolar.test(t)) {
      if (tem(/(dolar|dollar|greenback|dxy|usd)[^.;,]{0,22}\b(sobe|sube|subiu|alta|avanca|avanza|dispara|salta|fortalece|firma|rises|rise|gains|gain|rall|jumps|surges|climbs|strengthen|higher|up)\b|\bstronger dollar|dollar strength|\bon stronger dollar/)) soma(1, 2, "dólar subindo");
      if (tem(/(dolar|dollar|greenback|dxy|usd)[^.;,]{0,22}\b(cai|cae|caiu|baja|recua|retrocede|despenca|desaba|cede|perde|pierde|debilita|falls|fall|drops|slides|slips|tumbles|slumps|weakens|weaker|lower|down)\b|\bweaker dollar|dollar weakness/)) soma(-1, 2, "dólar caindo");
    }
    if (tem(/hawkish|rate hike|raise rates|hikes? rates|tightening|higher for longer|aperto monetario|endurec|mais duro|more hawkish/)) soma(1, 2, "Fed mais duro");
    if (tem(/dovish|rate cuts?\b|cuts? rates|cut interest|easing|corte de juros|recorte de tasas|afrouxa/) && !tem(/\b(rba|ecb|boe|boj|pboc|china|japan|europe|australia|bcb|copom|selic|bcp)\b/)) soma(-1, 2, "Fed mais brando");
    const outroPais = tem(/japan|china|chinese|macau|hong kong|\buk\b|britain|euro(zone|pe)|germany|canada|australia|india|korea|mexico|turkey|swiss/);
    if (!outroPais && (tem(/\bu\.?s\.?\b|american|\bfed\b/) || (R === "EUA" && tem(/\b(cpi|pce|payrolls|nonfarm)\b/)))) {
      if (tem(/(inflation|cpi|pce)[^.]{0,30}\b(climbs|rises|accelerat|hotter|jumps|above|beats|tops)/)) soma(1, 1, "inflação dos EUA acima");
      if (tem(/(inflation|cpi|pce)[^.]{0,30}\b(cools|eases|slows|below|falls|softer|misses)/)) soma(-1, 1, "inflação dos EUA abaixo");
      if (tem(/(payrolls|jobs|employment)[^.]{0,30}\b(beat|strong|surge|jump|blowout)/)) soma(1, 1, "emprego forte nos EUA");
      if (tem(/(payrolls|jobs|employment)[^.]{0,30}\b(miss|weak|slow|cool|fall)/)) soma(-1, 1, "emprego fraco nos EUA");
    }
    if (R === "Paraguai") {
      if (tem(/(bcp|tasa)[^.]{0,40}\b(sube|eleva|aumenta|incrementa)/)) soma(-1, 2, "BCP subindo juros");
      if (tem(/(bcp|tasa)[^.]{0,40}\b(baja|reduce|recorta)/)) soma(1, 2, "BCP cortando juros");
      if (tem(/agujero|corrida|quiebra|crisis bancaria|salida de depositos|fuga de|intervenci/) || tem(/deficit|riesgo|perdida/) && tem(/ueno|banco|bancari|financier/)) soma(1, 1, "risco no sistema financeiro");
    }
    if (alta === baixa) return { dir: "neutro", forca: "neutra", porque: porque.length ? "sinais opostos" : "sem direção clara" };
    const pct = (t.match(/(\d+)[.,](\d+)\s?%/) || [])[1], moveDolar = porque.some((m) => /^dólar/.test(m));
    const forte = tem(/dispara|despenca|desaba|plunge|soar|tumble|recorde|\brecord\b|maior (alta|queda)|crisis|corrida|decide|decision|decisao/) || (moveDolar && pct != null && +pct >= 1) || Math.abs(alta - baixa) >= 3;
    return { dir: alta > baixa ? "alta" : "baixa", forca: forte ? "forte" : "moderada", porque: porque.join(" · ") };
  }
  function noticias(M) {
    const el = document.getElementById("noticias-cambio"); if (!el) return;
    // um pouco de cada praça (Paraguai, EUA, Brasil), as mais recentes de cada, depois em ordem de hora
    const COTA = { Paraguai: 8, EUA: 6, Brasil: 4 }, SIGLA = { Paraguai: "PY", EUA: "EUA", Brasil: "BR" }, usados = {};
    const itens = (M.noticias || []).filter((n) => { const r = n.regiao || ""; usados[r] = (usados[r] || 0) + 1; return usados[r] <= (COTA[r] || 4); })
      .sort((a, b) => (a.quando < b.quando ? 1 : -1)).slice(0, 18);
    if (!itens.length) { el.hidden = true; return; }
    const SETA = { alta: { forte: "▲▲", moderada: "▲" }, baixa: { forte: "▼▼", moderada: "▼" } }, NOME = { alta: "alta", baixa: "baixa", neutro: "neutra" };
    const html = itens.map((n) => { const e = efeitoDolar(n);
      return '<a class="nt ef-' + e.dir + " f-" + e.forca + '" title="Efeito provável no dólar: ' + (e.dir === "neutro" ? "neutro" : NOME[e.dir] + " " + e.forca) + " (" + esc(e.porque) + ')" href="' + esc(n.url) + '" target="_blank" rel="noopener">' +
        (e.dir === "neutro" ? '<i class="ef">•</i>' : '<i class="ef">' + SETA[e.dir][e.forca] + "</i>") + '<b class="tag t-' + esc((n.temas || [])[0] || "").normalize("NFD").replace(/[^a-z]/gi, "").toLowerCase() + '">' + esc([SIGLA[n.regiao]].concat(n.temas || []).filter(Boolean).join(" · ")) + "</b>" +
      "<time>" + haQuanto(n.quando) + "</time>" + esc(n.t) + (n.fonte ? '<span class="fonte"> · ' + esc(n.fonte) + "</span>" : "") + "</a>"; }).join("");
    el.hidden = false;
    el.innerHTML = '<span class="nt-rot">Notícias</span><div class="nt-janela"><div class="nt-trilho" style="--dur:' + Math.max(70, itens.length * 11) + 's">' + html + html + "</div></div>";
  }

  // ================================================================== cotações do cabeçalho
  const tkAntes = {};
  /** Faixa de cotações do topo: verde ou vermelho pelo acumulado do dia; pisca quando o número muda. */
  function cotacoes(M) {
    const el = document.getElementById("cotacoes"); if (!el || !M.tk) return;
    el.innerHTML = M.tk.map((t) => { const dir = t.var == null || Math.abs(t.var) < 5e-5 ? "" : t.var > 0 ? " sobe" : " desce";
      return '<span class="tk' + dir + (t.vivo ? " vivo" : "") + (t.opc ? " opc" : "") + '" data-id="' + t.id + '" title="' + t.dica + '">' + (t.vivo ? '<i class="luz-viva"></i>' : "") + "<em>" + t.rot + "</em><b>" + F.n(t.val, t.dec) +
        (t.val2 != null ? "<s>·</s>" + F.n(t.val2, t.dec) : "") + "</b>" + (t.var != null ? '<span class="var">' + (t.var > 0 ? "▲" : t.var < 0 ? "▼" : "•") + " " + F.pct(Math.abs(t.var), Math.abs(t.var) < 0.001 ? 2 : 1) + "</span>" : "") + "</span>"; }).join("");
    M.tk.forEach((t) => { const a = tkAntes[t.id]; tkAntes[t.id] = t.val;
      if (a != null && a !== t.val) { const q = el.querySelector('[data-id="' + t.id + '"]'); if (q) q.classList.add(t.val > a ? "piscou-alta" : "piscou-baixa"); } });
    caberCotacoes();
  }
  /** Se a faixa não couber no cabeçalho, esconde primeiro as cotações secundárias. */
  function caberCotacoes() {
    const el = document.getElementById("cotacoes"); if (!el) return;
    const opc = [...el.querySelectorAll(".tk.opc")]; opc.forEach((q) => (q.hidden = false));
    if (matchMedia("(max-width: 1100px)").matches) return;
    while (el.scrollWidth > el.clientWidth + 1 && opc.length) opc.pop().hidden = true;
  }
  /** Clarão nos números do câmbio quando chega um corte novo. */
  function piscar(subiu) {
    document.querySelectorAll("#kpis-cambio .kpi.destaque").forEach((el) => { el.classList.remove("piscou-alta", "piscou-baixa"); void el.offsetWidth; el.classList.add(subiu ? "piscou-alta" : "piscou-baixa"); });
  }

  // ------------------------------------------------------------------ controles dentro dos cartões
  document.getElementById("alt-lucro").addEventListener("click", (e) => { const bt = e.target.closest("button[data-modo]"); if (!bt) return; lucroModo = bt.dataset.modo; lembra.gravar("mb:lucroModo", lucroModo); if (ultimoM) telaLucro(ultimoM); });
  document.getElementById("alt-oper").addEventListener("click", (e) => { const bt = e.target.closest("button[data-modo]"); if (!bt) return; operModo = bt.dataset.modo; lembra.gravar("mb:operModo", operModo); if (ultimoM) telaLucro(ultimoM); });
  document.getElementById("alt-moedas").addEventListener("click", (e) => { const bt = e.target.closest("button[data-modo]"); if (!bt) return; janMoedas = bt.dataset.modo; lembra.gravar("mb:janMoedas", janMoedas); if (ultimoM) moedasIndice(ultimoM); });
  document.getElementById("alt-milho").addEventListener("click", (e) => { const bt = e.target.closest("button[data-modo]"); if (!bt) return; modoMilho = bt.dataset.modo; lembra.gravar("mb:modoMilho", modoMilho); if (ultimoMG) telaGordo(ultimoMG); });
  document.getElementById("alt-abate").addEventListener("click", (e) => { const bt = e.target.closest("button[data-modo]"); if (!bt) return; modoAbate = bt.dataset.modo; lembra.gravar("mb:modoAbate", modoAbate); if (ultimoMA) telaAbate(ultimoMA); });
  const altHist = document.getElementById("alt-hist");
  if (altHist) altHist.addEventListener("click", (e) => { const bt = e.target.closest("button[data-modo]"); if (!bt) return; modoHist = bt.dataset.modo; lembra.gravar("mb:modoHist", modoHist); if (ultimoMC) telaCambio(ultimoMC); });
  const altLim = document.getElementById("alt-lim");
  if (altLim) altLim.addEventListener("click", (e) => { const bt = e.target.closest("button[data-modo]"); if (!bt) return; modoLim = bt.dataset.modo; lembra.gravar("mb:modoLim", modoLim); if (ultimoMA) telaAbate(ultimoMA); });
  document.getElementById("alt-preco").addEventListener("click", (e) => { const bt = e.target.closest("button[data-modo]"); if (!bt) return; modoPreco = bt.dataset.modo; lembra.gravar("mb:modoPreco", modoPreco); if (ultimoMA) telaAbate(ultimoMA); });
  document.getElementById("bt-hoje").addEventListener("click", () => { mesFixo = null; if (ultimoM) telaLucro(ultimoM); });

  // ================================================================== TELA — desempenho do confinamento
  // Planilha de resultados (BD RESULT CONF) pela ponte: um registro por lote abatido. Médias ponderadas por cabeças (como o Power BI).
  const GRUPO = { proprio: { nome: "Próprio", cor: COR.ypoti }, boitel: { nome: "Boitel", cor: COR.py }, parceria: { nome: "Parceria", cor: COR.br } };
  const COR_PARC = [COR.br, COR.amarelo, COR.violeta, COR.magenta, "#9dc8f7", "#f2a36f", "#e9e4c4"]; // na ordem de MB_CONFIG.parceiros
  const MET = [ // métrica, rótulo, unidade, casas, melhor quando sobe?
    { k: "gmd", nome: "GMD", un: "kg/dia", dec: 3, eixo: 2, sobe: true }, { k: "gmc", nome: "GMC", un: "kg carcaça/dia", dec: 3, eixo: 2, sobe: true },
    { k: "rc", nome: "Rendimento de carcaça", un: "%", dec: 1, eixo: 0, pct: true, sobe: true }, { k: "conv", nome: "Conversão", un: "kg MS/kg PV", dec: 2, eixo: 1, sobe: false }];
  let confJan = lembra.ler("mb:confJan", "12m"), confGrupo = lembra.ler("mb:confGrupo", "todos"), confPer = lembra.ler("mb:confPer", "lotes") === "anos" ? "anos" : "lotes", confAbate = lembra.ler("mb:confAbate", "ano"), confDet = false, ultimoConf = null;
  const anoMes = (d) => d.slice(0, 7);
  function telaConf(M) {
    ultimoConf = M;
    const K = M.conf, r = rem();
    document.querySelectorAll("#alt-conf-grupo button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.modo === confGrupo)));
    document.querySelectorAll("#alt-conf-per button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.modo === confPer)));
    document.querySelectorAll("#alt-conf-abate button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.modo === confAbate)));
    const JAN = K ? K.JANELAS : [];
    document.getElementById("alt-conf-jan").innerHTML = (JAN.length ? JAN : [{ k: "12m", nome: "12 meses" }]).map((j) => '<button data-modo="' + j.k + '" aria-pressed="' + (j.k === confJan) + '">' + j.nome + "</button>").join("");
    if (!K || !K.L.length) {
      document.getElementById("nota-conf").textContent = "Entre com o usuário do Ypoti Campo (⚙ › Entrar) para ver os resultados do confinamento.";
      kpis("kpis-conf", ["Cabeças abatidas", "GMD", "GMC", "Conversão", "Rendimento de carcaça", "CMS % do peso vivo", "CMS", "Peso de entrada", "Peso de saída", "Peso de carcaça", "Carcaça produzida", "Dias de cocho"]
        .map((n) => ({ rotulo: n, valor: null, nota: "só com o login" })));
      const msg = "Sem os resultados do confinamento: a planilha chega pela ponte, só para quem entra com o login.";
      ["g-conf-per", "g-conf-abate"].forEach((id) => desenhar(id, null, msg));
      document.getElementById("t-conf-lotes").innerHTML = '<p class="vazio">' + msg + "</p>";
      return;
    }
    const naJan = (j) => (v) => !j.desde || v.d > j.desde, doGrupo = (v) => confGrupo === "todos" || v.grupo === confGrupo;
    const J = JAN.find((j) => j.k === confJan) || JAN[3], Lg = K.L.filter(doGrupo), A = K.agregar(Lg.filter(naJan(J))), T = K.agregar(Lg);
    const nomeG = confGrupo === "todos" ? "todo o gado" : GRUPO[confGrupo].nome.toLowerCase(), semConv = !K.L.some((v) => v.conv > 0);
    document.getElementById("nota-conf").textContent = "Último abate em " + F.dia(K.ultimo) + " · " + nomeG + " · " + J.nome.toLowerCase() + (semConv ? " · conversão = CMS/GMD de cada lote" : "") + (K.semLista ? " · sem a lista de parceiros (⚙): parceria conta como boitel" : "");

    // ---- os 12 números (os do painel do Power BI), contra a média desde 2017 do mesmo gado
    const dl = (k, dec, pct) => (J.desde && A[k] != null && T[k] != null ? { delta: A[k] - T[k], deltaTxt: (pct ? F.n((A[k] - T[k]) * 100, 1) + " pp" : F.n(Math.abs(A[k] - T[k]), dec)) + " vs. desde 2017" } : {});
    const kp = (rotulo, k, dec, un, extra) => Object.assign({ rotulo, valor: A[k] == null ? null : (extra && extra.pct ? A[k] * 100 : A[k]), dec, un, nota: A.cab ? "" : "sem abate no período" }, dl(k, dec, extra && extra.pct), extra || {});
    kpis("kpis-conf", [
      { rotulo: "Cabeças abatidas", valor: A.cab, dec: 0, destaque: true, nota: F.n(A.lotes, 0) + (A.lotes === 1 ? " lote" : " lotes") + (A.ini ? " · " + F.dia(A.ini) + " a " + F.dia(A.fim) : "") },
      kp("GMD", "gmd", 3, "kg/dia"), kp("GMC", "gmc", 3, "kg carcaça/dia"), Object.assign(kp("Conversão", "conv", 2, "kg MS/kg PV", { neutro: true }), J.desde && A.conv != null && T.conv != null ? { deltaTxt: F.n(Math.abs(A.conv - T.conv), 2) + (A.conv > T.conv ? " pior" : " melhor") + " que desde 2017" } : {}),
      Object.assign(kp("Rendimento de carcaça", "rc", 2, "%"), { valor: A.rc == null ? null : A.rc * 100 }, dl("rc", 2, true)),
      kp("CMS % do peso vivo", "cmsPv", 2, "%", { neutro: true }), kp("CMS", "cms", 2, "kg MS/cab/dia", { neutro: true }),
      kp("Peso de entrada", "pe", 1, "kg", { neutro: true }), kp("Peso de saída", "ps", 1, "kg", { neutro: true }), kp("Peso de carcaça", "pc", 1, "kg", { neutro: true }),
      kp("Carcaça produzida", "kgc", 1, "kg/cab", { neutro: true }), kp("Dias de cocho", "dias", 1, "dias", { neutro: true }),
    ].map((x) => { if (x.delta != null && x.neutro) x.neutro = true; return x; }));

    // ---- desempenho: quatro gráficos pequenos (GMD, GMC, rendimento, conversão). "cada lote": um ponto por lote abatido no
    //      período escolhido no topo (tamanho = cabeças, cor = próprio/boitel/parceria) e a reta de tendência ponderada por cabeças;
    //      "por ano": média ponderada de cada ano de abate.
    const fmtM = (m) => (v) => (v == null ? "–" : F.n(v, m.dec) + (m.pct ? "%" : ""));
    const yDe = (v, m) => { const x = v[{ gmd: "gmd", gmc: "gmc", rc: "rcFin", conv: "convC" }[m.k]]; return x == null || !isFinite(x) ? null : m.pct ? x * 100 : x; };
    const FX = { gmd: [0.3, 3], gmc: [0.2, 2], rc: [45, 65], conv: [3, 15] };
    const series = [], eixosX = [], eixosY = [], tend = {};
    const grids = MET.map((m, i) => ({ left: (i % 2 ? 52 : 1) + "%", width: "46%", top: i < 2 ? r * 2.2 : "53.5%", height: "39%", containLabel: true }));
    const tDia = (d) => Date.parse(d + "T12:00:00Z") / 864e5;
    let sub, porAnoT = false;
    if (confPer === "anos") {
      const anos = [...new Set(Lg.map((v) => v.d.slice(0, 4)))].sort(), porAno = anos.map((a) => K.agregar(Lg.filter((v) => v.d.slice(0, 4) === a)));
      const cats = anos.map((a) => (a === M.hoje.slice(0, 4) ? a.slice(2) + "*" : a.slice(2))), corG = confGrupo === "todos" ? COR.tinta : GRUPO[confGrupo].cor;
      MET.forEach((m, i) => {
        series.push({ name: m.nome, type: "line", xAxisIndex: i, yAxisIndex: i, symbol: "circle", symbolSize: r * 0.6, data: porAno.map((o) => (o[m.k] == null ? null : +(m.pct ? o[m.k] * 100 : o[m.k]).toFixed(m.dec + 1))),
          lineStyle: { color: corG, width: 1.8 }, itemStyle: { color: corG, borderColor: "rgba(6,19,12,.9)", borderWidth: 2 } });
        eixosX.push(eixoX({ type: "category", gridIndex: i, data: cats, axisLabel: { color: COR.t3, fontSize: r * 0.62, interval: 0 } }));
        eixosY.push(eixoY(fmtM(m), { gridIndex: i, splitNumber: 2, axisLabel: { color: COR.t3, fontSize: r * 0.62, formatter: fmtM(m) } }));
      });
      sub = "Média ponderada por cabeças, por ano de abate · " + nomeG + (cats.some((c) => c.endsWith("*")) ? " · * ano em curso" : "");
    } else {
      const unid = J.k === "30d" ? "dia" : J.k === "24m" || J.k === "total" ? "mês" : "semana";  // a linha: média de cada dia, semana ou mês
      porAnoT = unid === "mês"; tend.unid = unid;
      const Lw = Lg.filter(naJan(J)), x0 = J.desde || (Lw.length ? Lw[0].d : M.hoje), grupos = Object.keys(GRUPO).filter((g) => Lw.some((v) => v.grupo === g));
      const tam = (cab) => Math.max(r * 0.22, Math.min(r * 0.52, Math.sqrt(cab) * r * 0.036));
      const balde = (d) => { if (unid === "dia") return d; if (porAnoT) return d.slice(0, 7); const t = new Date(d + "T12:00:00Z"); t.setUTCDate(t.getUTCDate() - ((t.getUTCDay() + 6) % 7)); return t.toISOString().slice(0, 10); };
      MET.forEach((m, i) => {
        const pts = Lw.map((v) => ({ v, y: yDe(v, m) })).filter((p) => p.y != null && p.y >= FX[m.k][0] && p.y <= FX[m.k][1]);
        for (const g of grupos) series.push({ name: GRUPO[g].nome, type: "scatter", xAxisIndex: i, yAxisIndex: i, z: 2,
          data: pts.filter((p) => p.v.grupo === g).map((p) => ({ value: [p.v.d, +p.y.toFixed(4)], lote: p.v })), symbolSize: (val, p) => tam(p.data.lote.cab),
          itemStyle: { color: GRUPO[g].cor, opacity: 0.45, borderWidth: 0 }, emphasis: { itemStyle: { opacity: 1, borderColor: "#fff", borderWidth: 1 } } });
        // média de cada semana (ou mês), ponderada por cabeças, no dia médio dos abates daquele período, ligada ponto a ponto
        const B = new Map();
        for (const p of pts) { const k = balde(p.v.d), o = B.get(k) || { w: 0, y: 0, t: 0, n: 0 }; o.w += p.v.cab; o.y += p.v.cab * p.y; o.t += p.v.cab * tDia(p.v.d); o.n++; B.set(k, o); }
        const med = [...B.entries()].sort((u, w) => (u[0] < w[0] ? -1 : 1)).map(([k, o]) => ({ k, y: o.y / o.w, d: new Date(Math.round(o.t / o.w) * 864e5).toISOString().slice(0, 10), n: o.n, w: o.w }));
        tend[m.k] = med.length ? med[med.length - 1] : null;
        if (med.length) series.push({ name: "_media" + i, type: "line", xAxisIndex: i, yAxisIndex: i, z: 4, symbol: "circle", symbolSize: r * 0.34, showSymbol: med.length <= 80, connectNulls: true,
          data: med.map((o) => ({ value: [o.d, +o.y.toFixed(4)], media: o })), lineStyle: { color: COR.tinta, width: 2 }, itemStyle: { color: COR.tinta } });
        // eixo y pelos percentis 2–98 dos lotes, para um lote fora da curva não achatar o resto
        const ys = pts.map((p) => p.y).sort((u, w) => u - w), q = (f) => ys[Math.min(ys.length - 1, Math.max(0, Math.round(f * (ys.length - 1))))];
        const lo = ys.length ? q(0.02) : null, hi = ys.length ? q(0.98) : null, folga = lo != null ? Math.max((hi - lo) * 0.08, m.k === "rc" ? 0.3 : m.k === "conv" ? 0.1 : 0.01) : 0;
        const bruto = lo != null ? (hi - lo + 2 * folga) / 4 : 1, mag = Math.pow(10, Math.floor(Math.log10(bruto))), passo = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((k) => k >= bruto) || 10 * mag;
        const yMin = lo == null ? null : Math.floor((lo - folga) / passo) * passo, yMax = hi == null ? null : Math.ceil((hi + folga) / passo) * passo;
        eixosX.push(eixoTempo({ gridIndex: i, min: x0, max: M.hoje, splitNumber: 3, axisLabel: { color: COR.t3, fontSize: r * 0.62, hideOverlap: true } }));
        eixosY.push(eixoY(fmtM(m), { gridIndex: i, min: yMin == null ? null : +yMin.toFixed(4), max: yMax == null ? null : +yMax.toFixed(4), interval: lo == null ? null : passo, axisLabel: { color: COR.t3, fontSize: r * 0.62, formatter: (v) => F.n(v, passo < 0.1 ? m.eixo : passo < 1 ? Math.max(1, m.eixo - 1) : 0) + (m.pct ? "%" : "") } }));
      });
      sub = F.n(Lw.length, 0) + (Lw.length === 1 ? " lote abatido" : " lotes abatidos") + " · " + J.nome.toLowerCase() + " · " + nomeG + " · ponto = lote (laranja próprio, azul boitel, verde parceria; tamanho = cabeças) · linha = média de cada " + unid + ", ponderada por cabeças";
    }
    const titulos = MET.map((m, i) => { const u = tend[m.k], ref = A[m.k] == null ? null : m.pct ? A[m.k] * 100 : A[m.k], bom = u == null || ref == null ? null : m.sobe ? u.y >= ref : u.y <= ref;
      return { text: "{t|" + m.nome + "}  {u|" + m.un + "}" + (u == null ? "" : "   {" + (bom ? "b" : "m") + "|" + (porAnoT ? "último mês " : tend.unid === "dia" ? "último dia " : "última semana ") + fmtM(m)(u.y) + "}"),
        left: (i % 2 ? 52 : 1) + "%", top: i < 2 ? r * 0.2 : "48.5%",
        textStyle: { rich: { t: { color: COR.tinta, fontSize: r * 0.82, fontWeight: 600 }, u: { color: COR.t3, fontSize: r * 0.68 }, b: { color: COR.bom, fontSize: r * 0.7, fontWeight: 600 }, m: { color: "#ff8a8a", fontSize: r * 0.7, fontWeight: 600 } } } }; });
    document.getElementById("sub-conf-per").textContent = sub;
    desenhar("g-conf-per", base({ grid: grids, title: titulos, xAxis: eixosX, yAxis: eixosY, series,
      legend: { show: false },
      tooltip: Object.assign(base().tooltip, { trigger: "item", formatter: (p) => { const m = MET[series[p.seriesIndex].xAxisIndex || 0];
        if (p.data && p.data.media) { const o = p.data.media; return "<b>" + (o.k.length === 7 ? "Mês de " + F.mesAno(o.k + "-01") : (tend.unid === "dia" ? "Dia " : "Semana de ") + F.dia(o.k)) + "</b><br>" + m.nome + ": <b>" + fmtM(m)(o.y) + "</b> " + (m.pct ? "" : m.un) + "<br>" + o.n + (o.n === 1 ? " lote · " : " lotes · ") + F.n(o.w, 0) + " cab"; }
        if (!p.data || !p.data.lote) return "<b>" + p.name + "</b><br>" + m.nome + ": <b>" + fmtM(m)(p.value) + "</b>";
        const v = p.data.lote; return "<b>" + esc(v.lote) + "</b> · abate " + F.dia(v.d) + "<br>" + (v.grupo === "proprio" ? "Próprio" : v.grupo === "parceria" ? "Parceria · " + esc(v.parceiro) : "Boitel · " + esc(v.dono)) + " · " + (v.zebu ? "Cebu" : "Híbrido") +
          "<br>" + F.n(v.cab, 0) + " cab · " + F.n(v.dias, 0) + " dias · " + F.n(v.pesoIni, 0) + " → " + F.n(v.pesoFim, 0) + " kg<br>" + m.nome + ": <b>" + fmtM(m)(p.value[1]) + "</b> " + (m.pct ? "" : m.un); } }) }));

    // ---- abate: próprio, boitel e parceria (por ano ou nos últimos 24 meses)
    const porMes = confAbate === "mes", chave = porMes ? anoMes : (d) => d.slice(0, 4);
    let xs;
    if (porMes) { xs = []; const t = new Date(M.hoje.slice(0, 7) + "-15T12:00:00Z"); for (let i = 23; i >= 0; i--) { const u = new Date(t); u.setUTCMonth(u.getUTCMonth() - i); xs.push(u.toISOString().slice(0, 7)); } }
    else xs = [...new Set(K.L.map((v) => v.d.slice(0, 4)))].sort();
    const rotX = (x) => (porMes ? F.mesAno(x + "-01") : x === M.hoje.slice(0, 4) ? x + "*" : x);
    const soma = (f) => xs.map((x) => K.L.filter((v) => chave(v.d) === x && f(v)).reduce((t, v) => t + v.cab, 0));
    const tot = soma(() => true);
    const sAb = Object.entries(GRUPO).map(([g, G], i, arr) => ({ name: G.nome, type: "bar", stack: "a", data: soma((v) => v.grupo === g).map((v) => v || null), barMaxWidth: r * 2.6,
      itemStyle: { color: G.cor, opacity: confGrupo === "todos" || confGrupo === g ? 1 : 0.3, borderRadius: i === arr.length - 1 ? [4, 4, 0, 0] : 0, borderColor: "rgba(6,19,12,.9)", borderWidth: 1 },
      label: i === arr.length - 1 ? { show: !porMes, position: "top", color: COR.t2, fontSize: r * 0.66, formatter: (p) => F.n(tot[p.dataIndex], 0) } : undefined }));
    const det = confDet, btDet = document.getElementById("bt-conf-det");
    btDet.textContent = det ? "Voltar ao abate" : "Ver detalhamento"; btDet.setAttribute("aria-pressed", String(det));
    document.getElementById("tit-conf-abate").textContent = det ? "Parceria por parceiro" : "Abate";
    if (!det) {
    document.getElementById("sub-conf-abate").textContent = (porMes ? "Cabeças abatidas por mês, últimos 24 meses" : "Cabeças abatidas por ano") + " · * até " + F.dia(K.ultimo);
    desenhar("g-conf-abate", base({ grid: Object.assign(base().grid, { right: r * 0.6 }), xAxis: eixoX({ type: "category", data: xs.map(rotX) }), yAxis: eixoY((v) => F.n(v / 1000, 0) + " mil", { scale: false }),
      tooltip: Object.assign(base().tooltip, { axisPointer: { type: "shadow" }, formatter: (ps) => "<b>" + ps[0].name + "</b> · " + F.n(tot[ps[0].dataIndex], 0) + " cab<br>" +
        ps.filter((p) => p.value).map((p) => p.marker + p.seriesName + ": " + F.n(p.value, 0) + " (" + F.pct(p.value / tot[p.dataIndex], 0) + ")").join("<br>") }), series: sAb }));
    }

    // ---- parceria por parceiro
    const Lp = K.L.filter((v) => v.grupo === "parceria"), nomes = K.parceiros.filter((n) => Lp.some((v) => v.parceiro === n));
    const xp = porMes ? xs : [...new Set(Lp.map((v) => v.d.slice(0, 4)))].sort();
    const totP = xp.map((x) => Lp.filter((v) => chave(v.d) === x).reduce((t, v) => t + v.cab, 0));
    if (det) {
    document.getElementById("sub-conf-abate").textContent = (porMes ? "Cabeças por mês, últimos 24 meses" : "Cabeças abatidas por ano") + " · " + F.n(Lp.reduce((t, v) => t + v.cab, 0), 0) + " cabeças desde " + (Lp.length ? Lp[0].d.slice(0, 4) : "–");
    desenhar("g-conf-abate", Lp.length ? base({ grid: Object.assign(base().grid, { right: r * 0.6 }), xAxis: eixoX({ type: "category", data: xp.map(rotX) }), yAxis: eixoY((v) => F.n(v, 0), { scale: false }),
      tooltip: Object.assign(base().tooltip, { axisPointer: { type: "shadow" }, formatter: (ps) => "<b>" + ps[0].name + "</b> · " + F.n(totP[ps[0].dataIndex], 0) + " cab<br>" + ps.filter((p) => p.value).map((p) => p.marker + p.seriesName + ": " + F.n(p.value, 0)).join("<br>") }),
      series: nomes.map((n, i) => ({ name: n, type: "bar", stack: "p", barMaxWidth: r * 2.6, data: xp.map((x) => Lp.filter((v) => v.parceiro === n && chave(v.d) === x).reduce((t, v) => t + v.cab, 0) || null),
        itemStyle: { color: COR_PARC[K.parceiros.indexOf(n) % COR_PARC.length], borderColor: "rgba(6,19,12,.9)", borderWidth: 1, borderRadius: i === nomes.length - 1 ? [4, 4, 0, 0] : 0 },
        label: i === nomes.length - 1 ? { show: !porMes, position: "top", color: COR.t2, fontSize: r * 0.66, formatter: (p) => F.n(totP[p.dataIndex], 0) } : undefined })) }) : null, "Nenhum lote de parceria na planilha.");
    }

    // ---- últimos lotes do período e do gado escolhidos, com a cor contra a média do período
    const lotes = Lg.filter(naJan(J)).slice().sort((a, b) => (a.d < b.d ? 1 : a.d > b.d ? -1 : 0)).slice(0, 60);
    const cl = (x, ref, sobe) => (x == null || ref == null ? "" : (sobe ? x / ref - 1 : ref / x - 1) >= 0.03 ? "bom" : (sobe ? x / ref - 1 : ref / x - 1) <= -0.03 ? "ruim" : "");
    const quem = (v) => (v.grupo === "proprio" ? "Próprio" : v.grupo === "parceria" ? v.parceiro : esc((v.dono || "").replace(/\s+(S\.?A\.?|SA)$/i, "")));
    document.getElementById("tit-conf-lotes").textContent = "Últimos lotes abatidos · " + J.nome.toLowerCase();
    document.getElementById("sub-conf-lotes").textContent = lotes.length ? F.n(A.lotes, 0) + (A.lotes === 1 ? " lote no período" : " lotes no período") + (A.lotes > lotes.length ? ", os " + lotes.length + " mais recentes" : "") + " · verde/vermelho: 3% melhor/pior que a média do período" : "";
    document.getElementById("t-conf-lotes").innerHTML = lotes.length ? '<table class="conta lotes"><thead><tr><th>Abate</th><th>Lote</th><th>Dono</th><th>Cab.</th><th>Dias</th><th>GMD</th><th>GMC</th><th>RC</th><th>Conv.</th></tr></thead><tbody>' +
      lotes.map((v) => '<tr title="' + (v.zebu ? "Cebu" : "Híbrido") + " · " + F.n(v.pesoIni, 0) + " → " + F.n(v.pesoFim, 0) + ' kg"><td>' + F.dia(v.d).slice(0, 5) + "/" + v.d.slice(2, 4) + "</td><td>" + esc(v.lote.replace(/^LOTE\s+/i, "")) + "</td><td><i class=\"g\" style=\"background:" + GRUPO[v.grupo].cor + '"></i>' + quem(v) +
        "</td><td>" + F.n(v.cab, 0) + "</td><td>" + F.n(v.dias, 0) + '</td><td class="' + cl(v.gmd, A.gmd, true) + '">' + F.n(v.gmd, 3) + '</td><td class="' + cl(v.gmc, A.gmc, true) + '">' + F.n(v.gmc, 3) +
        '</td><td class="' + cl(v.rcFin, A.rc, true) + '">' + F.pct(v.rcFin, 1) + '</td><td class="' + cl(v.convC, A.conv, false) + '">' + F.n(v.convC, 2) + "</td></tr>").join("") + "</tbody></table>"
      : '<p class="vazio">Nenhum lote abatido nesse período para ' + nomeG + ".</p>";
  }
  for (const [id, f] of [["alt-conf-jan", (m) => { confJan = m; lembra.gravar("mb:confJan", m); }], ["alt-conf-grupo", (m) => { confGrupo = m; lembra.gravar("mb:confGrupo", m); }],
    ["alt-conf-per", (m) => { confPer = m; lembra.gravar("mb:confPer", m); }], ["alt-conf-abate", (m) => { confAbate = m; lembra.gravar("mb:confAbate", m); }]])
    document.getElementById(id).addEventListener("click", (e) => { const bt = e.target.closest("button[data-modo]"); if (!bt) return; f(bt.dataset.modo); if (ultimoConf) { telaConf(ultimoConf); contar("conf"); } });
  document.getElementById("bt-conf-det").addEventListener("click", () => { confDet = !confDet; if (ultimoConf) telaConf(ultimoConf); });

  window.Telas = { F, COR, telaGordo, telaAbate, telaTroca, telaReposicao, telaLucro, telaConf, telaCambio, telaIntradia, cotacoes, caberCotacoes, piscar, reanimar, redimensionar, contar, soltarMes };
})();
