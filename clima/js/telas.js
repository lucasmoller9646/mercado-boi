/* Clima do Confinamento — desenho das duas telas: Passado (estação + API pública) e Futuro (modelos de previsão). */
(function () {
  "use strict";
  const C = window.Calc, CFG = window.CC_CONFIG;
  const COR = { ifs: "#338ced", gfs: "#e76624", aifs: "#00a888", ext: "#9887ef", estacao: "#338ced", publico: "#9dc8f7", tmax: "#e76624", tmin: "#338ced",
    seco: "#b8742a", umido: "#00a888", frio: "#338ced", quente: "#dc3c3d", neutro: "rgba(234,242,236,.3)",
    tinta: "#EAF2EC", t2: "rgba(234,242,236,.74)", t3: "rgba(234,242,236,.5)", grade: "rgba(255,255,255,.07)", eixo: "rgba(255,255,255,.2)", faixa: "rgba(234,242,236,.16)",
    rampaChuva: ["#9dc8f7", "#338ced", "#1b64be"], rampaCalor: ["#f3b089", "#e76624", "#b3400f"] };
  const MES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"], DS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
  const nf = (d) => new Intl.NumberFormat("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });
  const F = {
    n: (v, d) => (v == null || !isFinite(v) ? "–" : nf(d || 0).format(v)),
    mm: (v) => (v == null || !isFinite(v) ? "–" : nf(v < 9.95 ? 1 : 0).format(v)),
    pct: (v, d, sinal) => (v == null || !isFinite(v) ? "–" : (sinal && v > 0 ? "+" : "") + nf(d == null ? 0 : d).format(v * 100) + "%"),
    dm: (iso) => iso.slice(8, 10) + "/" + iso.slice(5, 7),
    ds: (iso) => DS[new Date(iso + "T12:00:00Z").getUTCDay()],
    mesAno: (ym) => MES[+ym.slice(5, 7) - 1] + "/" + ym.slice(2, 4),
  };
  const faixaTxt = (r, f) => (r && r.p10 != null ? (f || F.mm)(r.p10) + "–" + (f || F.mm)(r.p90) : "");
  const rem = () => parseFloat(getComputedStyle(document.documentElement).fontSize) || 14;
  echarts.registerLocale("PT", { time: { month: ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"],
    monthAbbr: MES.map((m) => m[0].toUpperCase() + m.slice(1)), dayOfWeek: ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"], dayOfWeekAbbr: DS } });
  const graficos = {}, opcoes = {};

  // ------------------------------------------------------------------ base dos gráficos (a mesma do Mercado do Boi)
  function base(extra) {
    const r = rem(), leg = extra && extra.legend;
    const o = Object.assign({ backgroundColor: "transparent", textStyle: { color: COR.t2, fontFamily: getComputedStyle(document.body).fontFamily, fontSize: r * 0.82 },
      animationDuration: 1100, animationEasing: "cubicOut", animationDurationUpdate: 600,
      grid: { left: r * 0.4, right: r * 1.2, top: r * 2.6, bottom: r * 0.3, containLabel: true },
      legend: { top: 0, left: 0, itemWidth: r * 1.1, itemHeight: r * 0.5, itemGap: r * 0.9, icon: "roundRect", textStyle: { color: COR.t2, fontSize: r * 0.8 }, inactiveColor: COR.t3 },
      tooltip: { trigger: "axis", confine: true, backgroundColor: "rgba(10,28,19,.94)", borderColor: "rgba(255,255,255,.18)", borderWidth: 1,
        textStyle: { color: COR.tinta, fontSize: r * 0.82 }, axisPointer: { type: "shadow", shadowStyle: { color: "rgba(255,255,255,.05)" } }, extraCssText: "backdrop-filter:blur(12px);border-radius:12px;box-shadow:0 12px 32px rgba(0,0,0,.4)" } }, extra || {}, leg ? { legend: undefined } : {});
    if (leg) o.legend = Object.assign({ top: 0, left: 0, itemWidth: r * 1.1, itemHeight: r * 0.5, itemGap: r * 0.9, icon: "roundRect", textStyle: { color: COR.t2, fontSize: r * 0.8 }, inactiveColor: COR.t3 }, leg);
    return o;
  }
  const eixoX = (extra) => Object.assign({ type: "category", axisLine: { lineStyle: { color: COR.eixo } }, axisTick: { show: false }, axisLabel: { color: COR.t3, fontSize: rem() * 0.76, hideOverlap: true }, splitLine: { show: false } }, extra || {});
  const eixoY = (fmt, extra) => Object.assign({ type: "value", axisLine: { show: false }, axisTick: { show: false }, splitNumber: 4,
    axisLabel: { color: COR.t3, fontSize: rem() * 0.76, formatter: fmt }, splitLine: { lineStyle: { color: COR.grade } } }, extra || {});
  const linha = (nome, dados, cor, extra) => Object.assign({ name: nome, type: "line", data: dados, showSymbol: false, symbol: "circle", symbolSize: rem() * 0.5, lineStyle: { width: 2, color: cor }, itemStyle: { color: cor },
    emphasis: { focus: "series" }, connectNulls: false }, extra || {});
  /** Faixa entre dois limites em eixo de categorias (duas áreas empilhadas). */
  function faixa(nome, min, max, cor, grupo) {
    return [
      { name: "_b" + nome, type: "line", data: min, stack: "f-" + (grupo || nome), stackStrategy: "all", symbol: "none", lineStyle: { opacity: 0 }, areaStyle: { opacity: 0 }, silent: true, tooltip: { show: false } },
      { name: nome, type: "line", data: max.map((v, i) => (v == null || min[i] == null ? null : v - min[i])), stack: "f-" + (grupo || nome), stackStrategy: "all", symbol: "none",
        lineStyle: { opacity: 0 }, areaStyle: { color: cor, opacity: 0.22 }, itemStyle: { color: cor, opacity: 0.5 }, silent: true, tooltip: { show: false } },
    ];
  }
  /** Barra com a mediana e um traço do P10 ao P90, lado a lado com as outras séries do mesmo dia (posição `pos` de `total`). */
  function barraFaixa(nome, cor, pos, total, dados) {
    return { name: nome, type: "custom", itemStyle: { color: cor }, clip: true, z: 3,
      data: dados.map((d, i) => [i, d ? d.med : NaN, d && d.p10 != null ? d.p10 : NaN, d && d.p90 != null ? d.p90 : NaN]), encode: { x: 0, y: [1, 2, 3] },
      renderItem: (p, api) => {
        const i = api.value(0), med = api.value(1), lo = api.value(2), hi = api.value(3); if (med == null || isNaN(med)) return null;
        const banda = api.size([1, 0])[0], util = banda * 0.8, passo = util / total, w = Math.max(2, passo - 2), x = api.coord([i, 0])[0] - util / 2 + (pos + 0.5) * passo;
        const y0 = api.coord([i, 0])[1], ym = api.coord([i, med])[1], filhos = [{ type: "rect", shape: { x: x - w / 2, y: ym, width: w, height: Math.max(1, y0 - ym), r: [Math.min(4, w / 2), Math.min(4, w / 2), 0, 0] }, style: { fill: cor } }];
        if (!isNaN(lo) && !isNaN(hi)) { const yl = api.coord([i, lo])[1], yh = api.coord([i, hi])[1], c = Math.min(w * 0.3, 5), tr = { stroke: COR.tinta, lineWidth: 1.4, opacity: 0.9 };
          filhos.push({ type: "line", shape: { x1: x, y1: yl, x2: x, y2: yh }, style: tr }, { type: "line", shape: { x1: x - c, y1: yh, x2: x + c, y2: yh }, style: tr }, { type: "line", shape: { x1: x - c, y1: yl, x2: x + c, y2: yl }, style: tr }); }
        return { type: "group", children: filhos };
      } };
  }
  /** Ponto de uma rodada única, alinhado sobre a barra do conjunto da mesma família. */
  function pontoModelo(nome, cor, pos, total, valores) {
    return { name: nome, type: "custom", itemStyle: { color: cor, borderColor: COR.tinta, borderWidth: 1.5 }, clip: true, z: 6, data: valores.map((v, i) => [i, v == null ? NaN : v]), encode: { x: 0, y: 1 },
      renderItem: (p, api) => { const i = api.value(0), v = api.value(1); if (v == null || isNaN(v)) return null;
        const banda = api.size([1, 0])[0], util = banda * 0.8, passo = util / total, x = api.coord([i, 0])[0] - util / 2 + (pos + 0.5) * passo, y = api.coord([i, v])[1], r = Math.max(3.5, Math.min(6, passo * 0.28));
        return { type: "circle", shape: { cx: x, cy: y, r }, style: { fill: cor, stroke: "#0A2216", lineWidth: 2 } }; } };
  }
  const alvoMudo = (n) => ({ name: "_alvo", type: "bar", data: new Array(n).fill(0), barWidth: "100%", itemStyle: { opacity: 0 }, silent: true, tooltip: { show: false }, legendHoverLink: false });
  const semOcultas = (o) => { if (o.legend && !o.legend.data) o.legend.data = o.series.filter((s) => s.name && s.name[0] !== "_").map((s) => (s.__icone ? { name: s.name, icon: s.__icone } : s.name)); return o; };

  function desenhar(id, opcao, vazio) {
    const el = document.getElementById(id); if (!el) return;
    const aviso = el.parentElement.querySelector(".vazio");
    if (!opcao) { if (graficos[id]) { graficos[id].dispose(); delete graficos[id]; delete opcoes[id]; } el.hidden = true; if (aviso) { aviso.hidden = false; aviso.textContent = vazio || "Sem dados para mostrar."; } return; }
    el.hidden = false; if (aviso) aviso.hidden = true;
    if (!graficos[id]) graficos[id] = echarts.init(el, null, { renderer: "canvas", locale: "PT" });
    semOcultas(opcao); ajustarLegenda(el, opcao); opcoes[id] = opcao; graficos[id].setOption(opcao, true);
  }
  function ajustarLegenda(el, o) {
    if (!o.legend || o.legend.show === false) return;
    const r = rem(), nomes = (o.legend.data || []).map((x) => (typeof x === "string" ? x : x.name));
    const larg = nomes.reduce((t, n) => t + n.length * r * 0.43 + r * 2.5, 0), linhas = Math.max(1, Math.ceil(larg / Math.max(120, el.clientWidth - r))), extra = (linhas - 1) * r * 1.35;
    if (!extra) return;
    if (Array.isArray(o.grid)) o.grid.forEach((g) => { if (typeof g.top === "number") g.top += extra; }); else if (o.grid && typeof o.grid.top === "number") o.grid.top += extra;
  }
  function reanimar(tela) { document.querySelectorAll("#tela-" + tela + " .grafico").forEach((el) => { const g = graficos[el.id]; if (g && opcoes[el.id]) { g.resize(); g.clear(); g.setOption(opcoes[el.id], true); } }); }
  function redimensionar() { for (const id in graficos) graficos[id].resize(); }

  function kpis(id, itens) {
    document.getElementById(id).innerHTML = itens.map((k) => {
      const d = k.delta != null && isFinite(k.delta) ? '<i class="delta ' + (k.delta > 0 ? "sobe" : k.delta < 0 ? "desce" : "") + ' neutro">' + (k.delta > 0 ? "▲" : k.delta < 0 ? "▼" : "•") + " " + k.deltaTxt + "</i> " : "";
      if (k.texto != null) return '<div class="kpi vidro' + (k.destaque ? " destaque" : "") + '"><span class="r">' + k.rotulo + '</span><b class="v texto">' + k.texto + '</b><span class="nt">' + (k.nota || "") + "</span></div>";
      return '<div class="kpi vidro' + (k.destaque ? " destaque" : "") + '"><span class="r">' + k.rotulo + '</span><b class="v"><span class="num" data-v="' + (k.valor == null ? "" : k.valor) + '" data-d="' + (k.dec || 0) + '" data-p="' + (k.pct ? 1 : 0) + '" data-s="' + (k.sinal ? 1 : 0) + '">' +
        (k.pct ? F.pct(k.valor, k.dec, k.sinal) : (k.sinal && k.valor > 0 ? "+" : "") + F.n(k.valor, k.dec)) + "</span>" + (k.un ? "<small>" + k.un + "</small>" : "") + '</b><span class="nt">' + d + (k.nota || "") + "</span></div>";
    }).join("");
  }
  function contar(tela) {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    document.querySelectorAll("#tela-" + tela + " .kpi .num").forEach((el) => { const v = parseFloat(el.dataset.v); if (!isFinite(v)) return;
      const d = +el.dataset.d, p = el.dataset.p === "1", s = el.dataset.s === "1", t0 = performance.now();
      const passo = (t) => { const k = Math.min(1, (t - t0) / 900), x = v * (1 - Math.pow(1 - k, 3)); el.textContent = p ? F.pct(x, d, s) : (s && x > 0 ? "+" : "") + F.n(x, d); if (k < 1) requestAnimationFrame(passo); };
      requestAnimationFrame(passo); });
  }
  /** Chave de alternância de um cartão (lembra a escolha no navegador). */
  const modos = {};
  function modo(id, padrao) { if (modos[id]) return modos[id]; let v = null; try { v = localStorage.getItem("cc:modo:" + id); } catch (e) { /* sem armazenamento */ }
    const el = document.getElementById(id), ok = el && [...el.querySelectorAll("button")].some((b) => b.dataset.modo === v); return (modos[id] = ok ? v : padrao); }
  function ligarAlterna(id, padrao, aoMudar) {
    const el = document.getElementById(id); if (!el) return; const atual = modo(id, padrao);
    el.querySelectorAll("button").forEach((b) => { b.setAttribute("aria-pressed", String(b.dataset.modo === atual));
      if (!b.__lig) { b.__lig = true; b.addEventListener("click", () => { modos[id] = b.dataset.modo; try { localStorage.setItem("cc:modo:" + id, b.dataset.modo); } catch (e) { /* idem */ }
        el.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x === b))); aoMudar(); }); } });
  }
  const txt = (id, t) => { const el = document.getElementById(id); if (el) el.textContent = t; };
  const html = (id, t) => { const el = document.getElementById(id); if (el) el.innerHTML = t; };
  const dica = (linhas) => linhas.filter(Boolean).join("<br>");
  const bolinha = (cor) => '<i style="display:inline-block;width:.6em;height:.6em;border-radius:50%;background:' + cor + ';margin-right:.4em"></i>';

  // ================================================================== TELA — PASSADO
  const NOME_FONTE = { estacao: "estação", om: "Open-Meteo", power: "NASA POWER" };
  const K = CFG.conforto, LIM_H = K.hliHibrido + K.ajusteSombra, LIM_Z = K.hliZebu + K.ajusteSombra;
  const CORC = { hibrido: "#e76624", zebu: "#00a888", alerta: "#d28e05", perigo: "#e76624", emerg: "#dc3c3d", calmo: "#9dc8f7", ur: "#00a888", vento: "#9887ef" };
  const ATALHOS = [["48h", "48 h"], ["7d", "7 dias"], ["30d", "30 dias"], ["mes", "Este mês"], ["mesant", "Mês passado"], ["90d", "90 dias"], ["ano", "Este ano"], ["12m", "12 meses"]];
  let escolha = null, pedido = 0, ctx = null, est = null;   // escolha do período; contexto dos dados; estado do período desenhado
  const rosa = (g) => ["N", "NE", "L", "SE", "S", "SO", "O", "NO"][Math.round(((g || 0) % 360) / 45) % 8];
  const media = (v) => { const a = v.filter((x) => x != null && isFinite(x)); return a.length ? a.reduce((t, x) => t + x, 0) / a.length : null; };
  const dataHora = (h) => F.dm(h.slice(0, 10)) + " " + h.slice(11, 13) + "h";
  function datasDe(e, hoje, minimo) {
    const ym = hoje.slice(0, 7); let ini, fim = hoje;
    if (e.ini && e.fim) { ini = e.ini; fim = e.fim; }
    else if (e.atalho === "48h") ini = C.soma(hoje, -2); else if (e.atalho === "7d") ini = C.soma(hoje, -6); else if (e.atalho === "90d") ini = C.soma(hoje, -89);
    else if (e.atalho === "mes") ini = ym + "-01"; else if (e.atalho === "mesant") { fim = C.soma(ym + "-01", -1); ini = fim.slice(0, 7) + "-01"; }
    else if (e.atalho === "ano") ini = hoje.slice(0, 4) + "-01-01"; else if (e.atalho === "12m") ini = C.soma(hoje, -364); else ini = C.soma(hoje, -29);
    if (fim > hoje) fim = hoje; if (ini > fim) ini = fim; if (ini < minimo) ini = minimo; if (fim < minimo) fim = minimo;
    return { ini, fim };
  }
  function guardarEscolha() { try { localStorage.setItem("cc:periodo", JSON.stringify(escolha)); } catch (e) { /* sem armazenamento */ } }

  /** Os números grandes: o que a estação publicou por último (ou, sem a estação, a hora corrente do modelo). */
  function kpisAgora(D) {
    const E = D.est || {}, a = E.conectada && E.agora ? E.agora : null, H = D.obs.horas, i = H ? H.h.indexOf(window.Dados.horaAgora()) : -1;
    const conf = (t, ur, vMs, rad) => { const h = C.hli(t, ur, vMs, rad), it = C.itu(t, ur); if (h == null) return { rotulo: "Conforto do gado agora", valor: null, nota: "sem dado" };
      const acima = h > LIM_Z ? "acima do limite do zebu" : h > LIM_H ? "acima do limite do híbrido" : "dentro dos limites";
      return { rotulo: "Conforto do gado agora · HLI", valor: h, dec: 0, destaque: h > LIM_H, nota: acima + " · ITU " + F.n(it) + (C.faixaItu(it) !== "normal" ? " (" + C.faixaItu(it) + ")" : "") }; };
    if (a) { const velho = E.atrasoMin > CFG.estacao.atrasoMaxMin * 4;
      kpis("kpis-agora", [
        { rotulo: "Estação agora · " + (velho ? F.dm(a.t.slice(0, 10)) + " " : "") + a.t.slice(11), valor: a.temp, dec: 1, un: "°C", destaque: !velho, nota: (velho ? "sem leitura nova · " : "") + "sensação " + F.n(a.sens, 1) + "° · orvalho " + F.n(a.orvalho, 1) + "°" },
        { rotulo: "Umidade do ar", valor: a.ur, dec: 0, un: "%", nota: "relativa" },
        { rotulo: "Vento", valor: a.vento, dec: 0, un: "km/h", nota: (a.dir != null ? "de " + rosa(a.dir) + " · " : "") + "rajada " + F.n(a.rajada) + " km/h" },
        { rotulo: "Chuva hoje", valor: a.chuvaHoje, dec: 1, un: "mm", nota: "última hora " + F.n(a.chuvaHora, 1) + " mm" },
        { rotulo: "Radiação solar", valor: a.rad, dec: 0, un: "W/m²", nota: a.uv != null ? "índice UV " + F.n(a.uv) : "" },
        { rotulo: "Pressão", valor: a.pressao, dec: 0, un: "hPa", nota: "ao nível do mar" },
        conf(a.temp, a.ur, a.vento == null ? null : a.vento / 3.6, a.rad) ]);
    } else if (i >= 0) { const hj = D.obs.dias.get(D.hoje), f = K.vento10mPara2m;
      kpis("kpis-agora", [
        { rotulo: "Agora · modelo, sem a estação", valor: H.temp[i], dec: 1, un: "°C", nota: "Open-Meteo, " + H.h[i].slice(11) + " · estação não ligada" },
        { rotulo: "Umidade do ar", valor: H.ur[i], dec: 0, un: "%", nota: "relativa" },
        { rotulo: "Vento", valor: H.vento[i], dec: 0, un: "km/h", nota: "a 10 m de altura" },
        { rotulo: "Chuva hoje", valor: hj && hj.chuva, dec: 1, un: "mm", nota: "estimada para o ponto" },
        { rotulo: "Radiação solar", valor: H.rad ? H.rad[i] : null, dec: 0, un: "W/m²", nota: "" },
        conf(H.temp[i], H.ur[i], H.vento[i] == null ? null : H.vento[i] * f / 3.6, H.rad ? H.rad[i] : null) ]);
    } else kpis("kpis-agora", [{ rotulo: "Agora", valor: null, nota: "estação sem leitura e API pública sem resposta" }]);
  }

  function telaPassado(D) {
    kpisAgora(D);
    const O = C.observado(D); ctx = { D, O };
    const ids = ["g-p-temp", "g-p-chuva", "g-p-urv", "g-p-itu", "g-p-hli"];
    if (!O.serie.length) { kpis("kpis-periodo", [{ rotulo: "Período", valor: null, nota: "sem resposta da estação nem da API pública" }]); ids.forEach((g) => desenhar(g, null, "Sem dados agora.")); html("t-p-tab", ""); return; }
    if (!escolha) { try { escolha = JSON.parse(localStorage.getItem("cc:periodo")); } catch (e) { escolha = null; } if (!escolha || (!escolha.atalho && !(escolha.ini && escolha.fim))) escolha = { atalho: "30d" }; }
    montarBarra();
    ligarAlterna("alt-p-chuva", "barras", () => { if (est) desenharChuva(); });
    desenharPeriodo();
  }
  function montarBarra() {
    const elI = document.getElementById("p-ini"), elF = document.getElementById("p-fim"), at = document.getElementById("p-atalhos"), minimo = ctx.O.serie[0].d, hoje = ctx.D.hoje;
    elI.min = elF.min = minimo; elI.max = elF.max = hoje;
    if (!at.__lig) { at.__lig = true;
      at.innerHTML = ATALHOS.map((a) => '<button data-modo="' + a[0] + '" aria-pressed="false">' + a[1] + "</button>").join("");
      at.addEventListener("click", (ev) => { const b = ev.target.closest("button"); if (!b) return; escolha = { atalho: b.dataset.modo }; guardarEscolha(); desenharPeriodo(); });
      const mudou = () => { if (!elI.value || !elF.value) return; let a = elI.value, b = elF.value; if (a > b) { const t = a; a = b; b = t; } escolha = { ini: a, fim: b }; guardarEscolha(); desenharPeriodo(); };
      elI.addEventListener("change", mudou); elF.addEventListener("change", mudou);
      document.getElementById("bt-excel").addEventListener("click", exportarExcel);
    }
  }
  function desenharPeriodo() {
    const D = ctx.D, O = ctx.O, hoje = D.hoje, p = datasDe(escolha, hoje, O.serie[0].d), n = Math.round((Date.parse(p.fim) - Date.parse(p.ini)) / 864e5) + 1;
    const g = n <= 5 ? "hora" : n <= 92 ? "dia" : "mes", dias = O.serie.filter((x) => x.d >= p.ini && x.d <= p.fim);
    document.getElementById("p-ini").value = p.ini; document.getElementById("p-fim").value = p.fim;
    document.querySelectorAll("#p-atalhos button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.modo === escolha.atalho)));
    txt("p-gran", n + (n === 1 ? " dia" : " dias") + " · gráficos por " + { hora: "hora", dia: "dia", mes: "mês" }[g]);
    est = { ini: p.ini, fim: p.fim, n, g, dias, horas: null, cdias: null, corte48: escolha.atalho === "48h", carregando: true };
    desenharTudo();
    const meu = ++pedido;
    window.Dados.horas(C.soma(p.ini, -3), p.fim, D).then((hs) => { if (meu !== pedido) return;
      let c = C.conforto(hs).filter((x) => x.h >= p.ini + "T00:00");
      if (est.corte48 && c.length > 48) c = c.slice(-48);
      // como o servidor: conforto e carga acumulada só com as horas da estação (3 dias antes para a carga), nos dias com 20 horas medidas
      const ce = C.conforto(hs.filter((x) => x.fonte === "estacao")).filter((x) => x.h >= p.ini + "T00:00"), cde = C.confortoDias(ce), cd = C.confortoDias(c);
      est.dias.forEach((x) => { if (x.fonte === "estacao" && x.conforto && cde.has(x.d)) cd.set(x.d, cde.get(x.d)); });
      est.horas = c; est.cdias = cd; est.cdiasEst = cde; est.carregando = false; desenharTudo();
    }).catch((e) => { if (meu !== pedido) return; console.warn("[Clima] horas do período: " + e.message); est.horas = []; est.cdias = new Map(); est.carregando = false; desenharTudo(); });
  }
  function desenharTudo() { kpisPeriodo(); desenharTemp(); desenharChuva(); desenharUrVento(); desenharItu(); desenharHli(); tabelaPeriodo(); }

  /** Linhas por mês do período (a partir dos dias e, se já chegaram, das horas). */
  function meses() {
    const m = new Map();
    est.dias.forEach((x) => { const k = x.d.slice(0, 7); let o = m.get(k); if (!o) m.set(k, (o = { ym: k, chuva: 0, n: 0, est: 0, tx: [], tn: [], ur: [], ve: [], raj: null, hH: 0, hZ: 0, hAlerta: 0, hPerigo: 0, hEmerg: 0, ituMax: null, hliMax: null, comConforto: 0 }));
      if (x.chuva != null) { o.chuva += x.chuva; o.n++; } if (x.fonte === "estacao") o.est++; if (x.tmax != null) o.tx.push(x.tmax); if (x.tmin != null) o.tn.push(x.tmin);
      const c = est.cdias && est.cdias.get(x.d); const ur = c && c.ur != null ? c.ur : x.ur, ve = c && c.vento != null ? c.vento : x.vento; if (ur != null) o.ur.push(ur); if (ve != null) o.ve.push(ve);
      const rj = c && c.rajada != null ? c.rajada : x.rajada; if (rj != null && (o.raj == null || rj > o.raj)) o.raj = rj;
      if (c) { o.comConforto++; o.hH += c.hH; o.hZ += c.hZ; o.hAlerta += c.hAlerta; o.hPerigo += c.hPerigo; o.hEmerg += c.hEmerg; if (c.ituMax != null && (o.ituMax == null || c.ituMax > o.ituMax)) o.ituMax = c.ituMax; if (c.hliMax != null && (o.hliMax == null || c.hliMax > o.hliMax)) o.hliMax = c.hliMax; } });
    return [...m.values()].map((o) => Object.assign(o, { normal: C.normalChuva(est.dias.filter((x) => x.d.slice(0, 7) === o.ym).map((x) => x.d)), txMed: media(o.tx), tnMed: media(o.tn), txAbs: o.tx.length ? Math.max(...o.tx) : null, tnAbs: o.tn.length ? Math.min(...o.tn) : null, urMed: media(o.ur), veMed: media(o.ve) }));
  }
  const diaUr = (x) => { const c = est.cdias && est.cdias.get(x.d); return c && c.ur != null ? c.ur : x.ur; };
  const diaVento = (x) => { const c = est.cdias && est.cdias.get(x.d); return c && c.vento != null ? c.vento : x.vento; };
  const diaRajada = (x) => { const c = est.cdias && est.cdias.get(x.d); return c && c.rajada != null ? c.rajada : x.rajada; };
  const rotDias = (dias) => ({ data: dias.map((x) => F.dm(x.d)), axisLabel: { color: COR.t3, fontSize: rem() * 0.76, interval: Math.max(0, Math.ceil(dias.length / 8) - 1) } });
  const rotHoras = (hs) => ({ data: hs.map((x) => x.h), axisLabel: { color: COR.t3, fontSize: rem() * 0.74, interval: (i) => hs[i].h.slice(11, 13) === "00" || (hs.length <= 60 && hs[i].h.slice(11, 13) === "12"), formatter: (v) => (v.slice(11, 13) === "00" ? F.dm(v.slice(0, 10)) : "12h") } });
  const rotMeses = (ms) => ({ data: ms.map((m) => F.mesAno(m.ym)), axisLabel: { color: COR.t3, fontSize: rem() * 0.74, interval: Math.max(0, Math.ceil(ms.length / 9) - 1) } });
  const esperando = (id) => desenhar(id, null, est.carregando ? "Buscando os dados hora a hora…" : "Sem dados hora a hora para este período.");
  const linhaTempo = { type: "line", lineStyle: { color: COR.eixo } };

  function kpisPeriodo() {
    const S = est.dias, com = S.filter((x) => x.chuva != null), tot = com.length ? com.reduce((t, x) => t + x.chuva, 0) : null, norm = C.normalChuva(S.map((x) => x.d));
    const chuvosos = com.filter((x) => x.chuva >= 1), maior = com.reduce((a, x) => (!a || x.chuva > a.chuva ? x : a), null);
    let seq = 0, maxSeq = 0, fimSeq = null; com.forEach((x) => { if (x.chuva < 1) { seq++; if (seq > maxSeq) { maxSeq = seq; fimSeq = x.d; } } else seq = 0; });
    const mx = S.filter((x) => x.tmax != null).reduce((a, x) => (!a || x.tmax > a.tmax ? x : a), null), mn = S.filter((x) => x.tmin != null).reduce((a, x) => (!a || x.tmin < a.tmin ? x : a), null);
    const nEst = S.filter((x) => x.fonte === "estacao").length, nEstK = nEst;
    // conforto como no "Clima por período" do servidor: só os dias da estação com 20 horas medidas, hora a hora;
    // sem nenhum deles, o ITU do dia da Open-Meteo (máxima × umidade média) e sem HLI.
    const diasConf = S.filter((x) => x.fonte === "estacao" && x.conforto), cd = est.cdiasEst ? diasConf.map((x) => est.cdiasEst.get(x.d)).filter(Boolean) : null;
    const pico = (lista, k) => lista.reduce((a, c) => (c[k] != null && (!a || c[k] > a[k]) ? c : a), null);
    const ituMx = cd && cd.length ? pico(cd, "ituMax") : null, hH = cd && cd.length ? cd.reduce((t, c) => t + c.hH, 0) : null, hZ = cd && cd.length ? cd.reduce((t, c) => t + c.hZ, 0) : null;
    const aH = cd && cd.length ? pico(cd, "ahlH") : null, aZ = cd && cd.length ? pico(cd, "ahlZ") : null, aguarde = est.carregando ? "calculando…" : "só nos dias medidos pela estação";
    const ituDia = !diasConf.length ? S.filter((x) => x.fonte !== "estacao" && x.tmax != null && x.ur != null).map((x) => ({ d: x.d, v: C.itu(x.tmax, x.ur) })).reduce((a, x) => (!a || x.v > a.v ? x : a), null) : null;
    kpis("kpis-periodo", [
      { rotulo: nEstK === 0 ? "Chuva no período · estimativa" : "Chuva no período", valor: tot, dec: 1, un: "mm", delta: tot != null && norm > 0 ? tot / norm - 1 : null, deltaTxt: F.pct(tot / norm - 1, 0, true), nota: "· normal " + F.n(norm) + " mm" },
      { rotulo: "Dias com chuva", valor: chuvosos.length, dec: 0, un: "de " + com.length, nota: maior && maior.chuva > 0 ? "maior: " + F.mm(maior.chuva) + " mm em " + F.dm(maior.d) : "nenhuma chuva" },
      { rotulo: "Maior sequência seca", valor: maxSeq, dec: 0, un: maxSeq === 1 ? "dia" : "dias", nota: fimSeq ? "até " + F.dm(fimSeq) + " · menos de 1 mm por dia" : "choveu todos os dias" },
      { rotulo: "Máxima do período", valor: mx && mx.tmax, dec: 1, un: "°C", nota: (mx ? F.dm(mx.d) + (mx.tmaxH ? " às " + mx.tmaxH : "") + " · " : "") + "média das máx. " + F.n(media(S.map((x) => x.tmax)), 1) + "°" },
      { rotulo: "Mínima do período", valor: mn && mn.tmin, dec: 1, un: "°C", nota: (mn ? F.dm(mn.d) + (mn.tminH ? " às " + mn.tminH : "") + " · " : "") + "média das mín. " + F.n(media(S.map((x) => x.tmin)), 1) + "°" },
      ituMx ? { rotulo: "ITU máximo", valor: ituMx.ituMax, dec: 1, nota: F.dm(ituMx.d) + " às " + ituMx.ituH + " · estação, hora a hora · " + C.faixaItu(ituMx.ituMax) }
        : ituDia ? { rotulo: "ITU máximo · estimativa", valor: ituDia.v, dec: 1, nota: F.dm(ituDia.d) + " · do dia (máxima × umidade média) · " + C.faixaItu(ituDia.v) }
        : { rotulo: "ITU máximo", valor: null, nota: aguarde },
      cd && cd.length ? { rotulo: "Horas de calor · híbrido / zebu", texto: F.n(hH) + " h / " + F.n(hZ) + " h", destaque: hH > 0, nota: "HLI > " + LIM_H + " / > " + LIM_Z + " · em " + cd.filter((c) => c.hH > 0).length + " dia(s)" }
        : { rotulo: "Horas de calor · híbrido / zebu", valor: null, nota: aguarde },
      cd && cd.length ? { rotulo: "Carga acumulada máx. · híbrido / zebu", texto: F.n(aH ? aH.ahlH : 0, 1) + " / " + F.n(aZ ? aZ.ahlZ : 0, 1), destaque: (aH ? aH.ahlH : 0) >= 20,
          nota: "AHL · " + (aH && aH.ahlH > 0 ? F.dm(aH.d) : "–") + " / " + (aZ && aZ.ahlZ > 0 ? F.dm(aZ.d) : "–") }
        : { rotulo: "Carga acumulada máx. · híbrido / zebu", valor: null, nota: aguarde },
    ]);
    const elF = document.getElementById("p-fonte"), semEst = nEst === 0;
    const Ea = ctx.D.est, parada = Ea && Ea.conectada && Ea.agora && Ea.atrasoMin > 90 && est.fim >= Ea.agora.t.slice(0, 10);
    elF.textContent = (parada ? "⚠ A estação não manda leitura nova desde " + F.dm(Ea.agora.t.slice(0, 10)) + " " + Ea.agora.t.slice(11) + " (dias depois disso são estimativa). " : "") + (semEst ? "⚠ Sem a estação neste período: os números são estimativa de modelo, não medição" : nEst < S.length ? nEst + " de " + S.length + " dias medidos pela estação; os outros são estimativa de modelo" : "todos os " + S.length + " dias medidos pela estação");
    elF.classList.toggle("alerta", nEst < S.length || !!parada);
  }

  function desenharTemp() {
    const g = est.g, r = rem(), N = ctx.D.obs.normalTemp; let o;
    if (g === "hora") {
      const H = est.horas; if (!H || !H.length) { esperando("g-p-temp"); return; }
      txt("sub-p-temp", "°C, hora a hora · pontos: máxima e mínima do período");
      o = base({ legend: { show: false }, grid: { left: r * 0.4, right: r * 1.2, top: r * 1.6, bottom: r * 0.3, containLabel: true }, xAxis: eixoX(Object.assign(rotHoras(H), { boundaryGap: false })), yAxis: eixoY((v) => F.n(v) + "°", { scale: true }),
        series: [linha("Temperatura", H.map((x) => x.temp), COR.tmax, { lineStyle: { width: 2.4, color: COR.tmax }, areaStyle: { color: COR.tmax, opacity: 0.1 }, smooth: 0.25,
          markPoint: { symbol: "circle", symbolSize: r * 0.6, itemStyle: { color: COR.tinta, borderColor: COR.tmax, borderWidth: 2 }, label: { show: true, position: "top", color: COR.tinta, fontSize: r * 0.78, fontWeight: 600, formatter: (p) => F.n(p.value, 1) + "°" },
            data: [{ type: "max", name: "máx." }, { type: "min", name: "mín.", label: { position: "bottom" } }] } })] });
      o.tooltip.axisPointer = linhaTempo;
      o.tooltip.formatter = (ps) => { const x = H[ps[0].dataIndex]; return dica(["<b>" + F.ds(x.h.slice(0, 10)) + " " + dataHora(x.h) + "</b>", bolinha(COR.tmax) + "Temperatura: <b>" + F.n(x.temp, 1) + " °C</b>", "Umidade: " + F.n(x.ur) + "%", "Fonte: " + NOME_FONTE[x.fonte]]); };
    } else if (g === "dia") {
      const S = est.dias; txt("sub-p-temp", "°C, máxima e mínima de cada dia" + (N ? " · tracejado: normal do mês" : ""));
      const nx = N ? S.map((x) => N.tmaxMes[+x.d.slice(5, 7) - 1]) : null, nn = N ? S.map((x) => N.tminMes[+x.d.slice(5, 7) - 1]) : null;
      o = base({ legend: { data: ["Máxima", "Mínima"].concat(N ? ["Normal do mês"] : []) }, xAxis: eixoX(Object.assign(rotDias(S), { boundaryGap: false })), yAxis: eixoY((v) => F.n(v) + "°", { scale: true }),
        series: faixa("Amplitude", S.map((x) => x.tmin), S.map((x) => x.tmax), COR.tmax, "amp").concat([linha("Máxima", S.map((x) => x.tmax), COR.tmax, { lineStyle: { width: 2.4, color: COR.tmax } }), linha("Mínima", S.map((x) => x.tmin), COR.tmin, { lineStyle: { width: 2.4, color: COR.tmin } })])
          .concat(N ? [linha("Normal do mês", nx, COR.t3, { lineStyle: { width: 1.2, type: "dashed", color: COR.t3 }, itemStyle: { color: COR.t3 }, step: "middle" }), linha("_nmin", nn, COR.t3, { lineStyle: { width: 1.2, type: "dashed", color: COR.t3 }, step: "middle" })] : []) });
      o.tooltip.axisPointer = linhaTempo;
      o.tooltip.formatter = (ps) => { const i = ps[0].dataIndex, x = S[i]; return dica(["<b>" + F.ds(x.d) + " " + F.dm(x.d) + "</b>", bolinha(COR.tmax) + "Máxima: <b>" + F.n(x.tmax, 1) + " °C</b>" + (x.tmaxH ? " às " + x.tmaxH : ""), bolinha(COR.tmin) + "Mínima: <b>" + F.n(x.tmin, 1) + " °C</b>" + (x.tminH ? " às " + x.tminH : ""),
        x.tmax != null && x.tmin != null ? "Amplitude: " + F.n(x.tmax - x.tmin, 1) + " °C" : "", N ? "Normal do mês: " + F.n(nx[i], 1) + "° / " + F.n(nn[i], 1) + "°" : "", "Fonte: " + (NOME_FONTE[x.fonte] || "–")]); };
    } else {
      const ms = meses(); txt("sub-p-temp", "°C por mês · linhas: média das máximas e das mínimas · faixa: extremos do mês");
      o = base({ legend: { data: ["Média das máximas", "Média das mínimas", "Extremos"] }, xAxis: eixoX(Object.assign(rotMeses(ms), { boundaryGap: false })), yAxis: eixoY((v) => F.n(v) + "°", { scale: true }),
        series: faixa("Extremos", ms.map((m) => m.tnAbs), ms.map((m) => m.txAbs), COR.t2, "ext").concat([linha("Média das máximas", ms.map((m) => m.txMed && +m.txMed.toFixed(1)), COR.tmax, { showSymbol: true, lineStyle: { width: 2.4, color: COR.tmax } }), linha("Média das mínimas", ms.map((m) => m.tnMed && +m.tnMed.toFixed(1)), COR.tmin, { showSymbol: true, lineStyle: { width: 2.4, color: COR.tmin } })]) });
      o.tooltip.axisPointer = linhaTempo;
      o.tooltip.formatter = (ps) => { const m = ms[ps[0].dataIndex]; return dica(["<b>" + F.mesAno(m.ym) + "</b>", bolinha(COR.tmax) + "Média das máximas: <b>" + F.n(m.txMed, 1) + " °C</b>", bolinha(COR.tmin) + "Média das mínimas: <b>" + F.n(m.tnMed, 1) + " °C</b>", "Extremos: " + F.n(m.tnAbs, 1) + "° a " + F.n(m.txAbs, 1) + "°"]); };
    }
    desenhar("g-p-temp", o);
  }

  function desenharChuva() {
    const g = est.g, r = rem(), acum = modo("alt-p-chuva", "barras") === "acum"; let o, itens, cats, rotulo;
    if (g === "hora") { const H = est.horas; if (!H || !H.length) { esperando("g-p-chuva"); return; } itens = H.map((x) => ({ k: x.h, chuva: x.chuva, fonte: x.fonte, normal: CFG.normalChuva[+x.h.slice(5, 7) - 1] / C.diasNoMes(x.h.slice(0, 7)) / 24 })); cats = rotHoras(H); rotulo = (x) => F.ds(x.k.slice(0, 10)) + " " + dataHora(x.k); }
    else if (g === "dia") { itens = est.dias.map((x) => ({ k: x.d, chuva: x.chuva, fonte: x.fonte, parcial: x.parcial, normal: C.normalChuva([x.d]) })); cats = rotDias(est.dias); rotulo = (x) => F.ds(x.k) + " " + F.dm(x.k); }
    else { const ms = meses(); itens = ms.map((m) => ({ k: m.ym, chuva: m.n ? m.chuva : null, fonte: m.est >= 15 ? "estacao" : "om", normal: m.normal, est: m.est })); cats = rotMeses(ms); rotulo = (x) => F.mesAno(x.k); }
    const un = { hora: "por hora", dia: "por dia", mes: "por mês" }[g];
    if (acum) {
      let a = 0, n = 0; const ac = itens.map((x) => { if (x.chuva != null) a += x.chuva; return Math.round(a * 10) / 10; }), nc = itens.map((x) => { n += x.normal; return Math.round(n * 10) / 10; });
      txt("sub-p-chuva", "mm acumulados no período · tracejado: normal (GPCC 1991–2020)");
      o = base({ xAxis: eixoX(Object.assign(cats, { boundaryGap: false })), yAxis: eixoY((v) => F.n(v), { min: 0 }),
        series: [linha("Chuva acumulada", ac, COR.estacao, { lineStyle: { width: 2.6, color: COR.estacao }, areaStyle: { color: COR.estacao, opacity: 0.14 } }), linha("Normal acumulada", nc, COR.t2, { lineStyle: { width: 1.5, type: "dashed", color: COR.t2 }, itemStyle: { color: COR.t2 } })] });
      o.tooltip.axisPointer = linhaTempo;
      o.tooltip.formatter = (ps) => { const i = ps[0].dataIndex; return dica(["<b>até " + rotulo(itens[i]) + "</b>", bolinha(COR.estacao) + "Acumulado: <b>" + F.n(ac[i], 1) + " mm</b>", "Normal: " + F.n(nc[i], 1) + " mm", "Diferença: " + (ac[i] - nc[i] > 0 ? "+" : "") + F.n(ac[i] - nc[i]) + " mm"]); };
    } else {
      txt("sub-p-chuva", "mm " + un + " · azul forte: estação · azul claro: API pública" + (g === "mes" ? " · traço branco: normal" : ""));
      const de = (f) => itens.map((x) => (x.chuva != null && (f === "estacao") === (x.fonte === "estacao") ? Math.round(x.chuva * 10) / 10 : null)), larg = g === "mes" ? r * 2 : r * 1.3;
      o = base({ xAxis: eixoX(cats), yAxis: eixoY((v) => F.n(v), { min: 0 }),
        series: [{ name: "Estação", type: "bar", stack: "c", data: de("estacao"), itemStyle: { color: COR.estacao, borderRadius: [3, 3, 0, 0] }, barMaxWidth: larg }, { name: "API pública", type: "bar", stack: "c", data: de("publico"), itemStyle: { color: COR.publico, opacity: 0.78, borderRadius: [3, 3, 0, 0] }, barMaxWidth: larg }]
          .concat(g === "mes" ? [{ name: "Normal (GPCC)", type: "scatter", data: itens.map((x) => Math.round(x.normal)), symbol: "rect", symbolSize: [r * 1.9, 3], itemStyle: { color: COR.tinta }, z: 5 }] : []) });
      o.tooltip.formatter = (ps) => { const x = itens[ps[0].dataIndex]; return dica(["<b>" + rotulo(x) + (x.parcial ? " (em curso)" : "") + "</b>", x.chuva == null ? "sem dado" : "Chuva: <b>" + F.n(x.chuva, 1) + " mm</b>", g === "mes" ? "Normal: " + F.n(x.normal) + " mm (" + F.pct(x.chuva / x.normal - 1, 0, true) + ")" : "",
        g === "mes" ? (x.est ? x.est + " dias medidos pela estação" : "API pública") : "Fonte: " + (NOME_FONTE[x.fonte] || "–")]); };
    }
    desenhar("g-p-chuva", o);
  }

  function desenharUrVento() {
    const g = est.g, r = rem(); let cats, ur, ve, rj, rot;
    if (g === "hora") { const H = est.horas; if (!H || !H.length) { esperando("g-p-urv"); return; } cats = rotHoras(H); ur = H.map((x) => x.ur); ve = H.map((x) => x.vento); rj = H.map((x) => (x.rajada == null ? null : x.rajada)); rot = (i) => F.ds(H[i].h.slice(0, 10)) + " " + dataHora(H[i].h); }
    else if (g === "dia") { const S = est.dias; cats = rotDias(S); ur = S.map(diaUr); ve = S.map(diaVento); rj = S.map(diaRajada); rot = (i) => F.ds(S[i].d) + " " + F.dm(S[i].d); }
    else { const ms = meses(); cats = rotMeses(ms); ur = ms.map((m) => m.urMed); ve = ms.map((m) => m.veMed); rj = ms.map((m) => m.raj); rot = (i) => F.mesAno(ms[i].ym); }
    const um = (v) => v.map((x) => (x == null ? null : Math.round(x * 10) / 10));
    ur = um(ur); ve = um(ve); rj = um(rj);
    if (!ur.some((x) => x != null) && !ve.some((x) => x != null)) { desenhar("g-p-urv", null, est.carregando ? "Buscando os dados hora a hora…" : "Sem umidade e vento para este período."); return; }
    const temRaj = rj.some((x) => x != null);
    txt("sub-p-urv", (g === "hora" ? "hora a hora" : g === "dia" ? "média de cada dia" : "média de cada mês") + " · em cima a umidade (%), embaixo o vento (km/h)" + (temRaj ? " e a maior rajada" : ""));
    const o = base({ legend: { data: ["Umidade", "Vento"].concat(temRaj ? ["Rajada"] : []) },
      grid: [{ left: r * 0.4, right: r * 1.2, top: r * 2.4, height: "36%", containLabel: true }, { left: r * 0.4, right: r * 1.2, top: "58%", bottom: r * 0.3, containLabel: true }],
      xAxis: [eixoX(Object.assign({}, cats, { gridIndex: 0, boundaryGap: false, axisLabel: { show: false } })), eixoX(Object.assign({}, cats, { gridIndex: 1, boundaryGap: false }))],
      yAxis: [eixoY((v) => v + "%", { gridIndex: 0, scale: true, max: 100, splitNumber: 3 }), eixoY((v) => F.n(v), { gridIndex: 1, min: 0, splitNumber: 3 })],
      series: [linha("Umidade", ur, CORC.ur, { xAxisIndex: 0, yAxisIndex: 0, areaStyle: { color: CORC.ur, opacity: 0.1 }, smooth: 0.2 }), linha("Vento", ve, CORC.vento, { xAxisIndex: 1, yAxisIndex: 1, smooth: 0.2 })]
        .concat(temRaj ? [linha("Rajada", rj, COR.t2, { xAxisIndex: 1, yAxisIndex: 1, lineStyle: { width: 1.2, type: "dotted", color: COR.t2 }, itemStyle: { color: COR.t2 } })] : []), axisPointer: { link: [{ xAxisIndex: "all" }] } });
    o.tooltip.axisPointer = linhaTempo;
    o.tooltip.formatter = (ps) => { const i = ps[0].dataIndex; return dica(["<b>" + rot(i) + "</b>", bolinha(CORC.ur) + "Umidade: <b>" + F.n(ur[i]) + "%</b>", bolinha(CORC.vento) + "Vento: <b>" + F.n(ve[i], 1) + " km/h</b>", rj[i] != null ? "Rajada: " + F.n(rj[i], 1) + " km/h" : ""]); };
    desenhar("g-p-urv", o);
  }

  const areaItu = () => ({ silent: true, data: [[{ yAxis: K.ituAlerta, itemStyle: { color: CORC.alerta, opacity: 0.14 } }, { yAxis: K.ituPerigo }], [{ yAxis: K.ituPerigo, itemStyle: { color: CORC.perigo, opacity: 0.16 } }, { yAxis: K.ituEmergencia }], [{ yAxis: K.ituEmergencia, itemStyle: { color: CORC.emerg, opacity: 0.2 } }, { yAxis: 120 }]] });
  const riscoY = (v, nome, cor) => ({ yAxis: v, name: nome, lineStyle: { color: cor, type: "dashed", width: 1.4 }, label: { formatter: nome, color: COR.tinta, fontSize: rem() * 0.72, position: "insideEndTop", backgroundColor: "rgba(6,19,12,.6)", padding: [1, 4], borderRadius: 4 } });
  /** ITU hora a hora, com as três faixas de risco ao fundo. */
  function opcaoItuHoras(H) {
    const r = rem(), v = H.map((x) => (x.itu == null ? null : Math.round(x.itu * 10) / 10)), mx = Math.max(K.ituEmergencia + 2, ...v.filter((x) => x != null)) + 1;
    const o = base({ legend: { show: false }, grid: { left: r * 0.4, right: r * 1.2, top: r * 0.9, bottom: r * 0.3, containLabel: true }, xAxis: eixoX(Object.assign(rotHoras(H), { boundaryGap: false })), yAxis: eixoY((x) => F.n(x), { scale: true, max: Math.ceil(mx) }),
      series: [linha("ITU", v, COR.tinta, { lineStyle: { width: 2.2, color: COR.tinta }, itemStyle: { color: COR.tinta }, smooth: 0.2, markArea: areaItu(),
        markLine: { silent: true, symbol: "none", data: [riscoY(K.ituAlerta, "alerta " + K.ituAlerta, CORC.alerta), riscoY(K.ituPerigo, "perigo " + K.ituPerigo, CORC.perigo), riscoY(K.ituEmergencia, "emergência " + K.ituEmergencia, CORC.emerg)] } })] });
    o.tooltip.axisPointer = linhaTempo;
    o.tooltip.formatter = (ps) => { const x = H[ps[0].dataIndex]; return dica(["<b>" + F.ds(x.h.slice(0, 10)) + " " + dataHora(x.h) + "</b>", "ITU: <b>" + F.n(x.itu, 1) + "</b> · " + (C.faixaItu(x.itu) || "–"), "Temperatura " + F.n(x.temp, 1) + " °C · umidade " + F.n(x.ur) + "%"]); };
    return o;
  }
  /** HLI hora a hora: a linha muda de cor ao passar do limite do híbrido e do zebu. */
  function opcaoHliHoras(H) {
    const r = rem(), v = H.map((x) => (x.hli == null ? null : Math.round(x.hli * 10) / 10)), mx = Math.max(LIM_Z + 3, ...v.filter((x) => x != null)) + 1;
    const o = base({ legend: { show: false }, grid: { left: r * 0.4, right: r * 1.2, top: r * 0.9, bottom: r * 0.3, containLabel: true }, xAxis: eixoX(Object.assign(rotHoras(H), { boundaryGap: false })), yAxis: eixoY((x) => F.n(x), { scale: true, max: Math.ceil(mx) }),
      visualMap: { show: false, type: "piecewise", dimension: 1, seriesIndex: 0, pieces: [{ lt: LIM_H, color: CORC.calmo }, { gte: LIM_H, lt: LIM_Z, color: CORC.hibrido }, { gte: LIM_Z, color: CORC.emerg }] },
      series: [linha("HLI", v, CORC.calmo, { lineStyle: { width: 2.4 }, smooth: 0.2,
        markArea: { silent: true, data: [[{ yAxis: LIM_H, itemStyle: { color: CORC.hibrido, opacity: 0.12 } }, { yAxis: LIM_Z }], [{ yAxis: LIM_Z, itemStyle: { color: CORC.emerg, opacity: 0.16 } }, { yAxis: 200 }]] },
        markLine: { silent: true, symbol: "none", data: [riscoY(K.hliInferior, "alívio abaixo de " + K.hliInferior, COR.t3), riscoY(LIM_H, "limite do híbrido " + LIM_H, CORC.hibrido), riscoY(LIM_Z, "limite do zebu " + LIM_Z, CORC.emerg)] } })] });
    o.tooltip.axisPointer = linhaTempo;
    o.tooltip.formatter = (ps) => { const x = H[ps[0].dataIndex]; return dica(["<b>" + F.ds(x.h.slice(0, 10)) + " " + dataHora(x.h) + "</b>", "HLI: <b>" + F.n(x.hli, 1) + "</b>" + (x.hli > LIM_Z ? " · acima do limite do zebu" : x.hli > LIM_H ? " · acima do limite do híbrido" : x.hli < K.hliInferior ? " · o gado dissipa calor" : ""),
      "Carga acumulada: híbrido " + F.n(x.ahlH, 1) + " (" + C.faixaAhl(x.ahlH) + ") · zebu " + F.n(x.ahlZ, 1) + " (" + C.faixaAhl(x.ahlZ) + ")", "Temperatura " + F.n(x.temp, 1) + " °C · umidade " + F.n(x.ur) + "% · vento " + F.n(x.ventoMs == null ? null : x.ventoMs * 3.6, 1) + " km/h · sol " + F.n(x.rad) + " W/m²"]); };
    return o;
  }
  function desenharItu() {
    const g = est.g, r = rem(); if (!est.cdias || !est.cdias.size) { esperando("g-p-itu"); return; }
    if (g === "hora") { txt("sub-p-itu", "ITU hora a hora · faixas: alerta (" + K.ituAlerta + "), perigo (" + K.ituPerigo + ") e emergência (" + K.ituEmergencia + ")"); desenhar("g-p-itu", opcaoItuHoras(est.horas)); return; }
    let it, cats, rot;
    if (g === "dia") { it = est.dias.map((x) => est.cdias.get(x.d) || { d: x.d }); cats = rotDias(est.dias); rot = (x) => F.ds(x.d) + " " + F.dm(x.d); }
    else { it = meses().map((m) => ({ d: m.ym, hAlerta: m.comConforto ? m.hAlerta : null, hPerigo: m.comConforto ? m.hPerigo : null, hEmerg: m.comConforto ? m.hEmerg : null, ituMax: m.ituMax })); cats = rotMeses(it.map((x) => ({ ym: x.d }))); rot = (x) => F.mesAno(x.d); }
    txt("sub-p-itu", "horas " + (g === "dia" ? "por dia" : "por mês") + " em cada faixa do ITU: alerta (" + K.ituAlerta + "–" + (K.ituPerigo - 1) + "), perigo (" + K.ituPerigo + "–" + (K.ituEmergencia - 1) + ") e emergência (" + K.ituEmergencia + " ou mais)");
    const s = (nome, campo, cor, raio) => ({ name: nome, type: "bar", stack: "i", data: it.map((x) => (x[campo] == null ? null : x[campo])), itemStyle: { color: cor, borderRadius: raio }, barMaxWidth: r * (g === "mes" ? 2 : 1.3) });
    const o = base({ xAxis: eixoX(cats), yAxis: eixoY((v) => v + " h", g === "dia" ? { min: 0, max: 24, interval: 6 } : { min: 0 }), series: [s("Alerta", "hAlerta", CORC.alerta, 0), s("Perigo", "hPerigo", CORC.perigo, 0), s("Emergência", "hEmerg", CORC.emerg, [3, 3, 0, 0])] });
    o.tooltip.formatter = (ps) => { const x = it[ps[0].dataIndex]; return x.hAlerta == null ? "<b>" + rot(x) + "</b><br>sem dados hora a hora" : dica(["<b>" + rot(x) + "</b>", "ITU máximo: <b>" + F.n(x.ituMax, 1) + "</b>" + (x.ituH ? " às " + x.ituH : "") + " · " + C.faixaItu(x.ituMax),
      bolinha(CORC.alerta) + "Alerta: " + x.hAlerta + " h", bolinha(CORC.perigo) + "Perigo: " + x.hPerigo + " h", bolinha(CORC.emerg) + "Emergência: " + x.hEmerg + " h"]); };
    desenhar("g-p-itu", o);
  }
  function desenharHli() {
    const g = est.g, r = rem(); if (!est.cdias || !est.cdias.size) { esperando("g-p-hli"); return; }
    const cd = [...est.cdias.values()], hH = cd.reduce((t, c) => t + c.hH, 0), hZ = cd.reduce((t, c) => t + c.hZ, 0);
    if (g === "hora") { txt("sub-p-hli", "HLI hora a hora · acima do limite: híbrido " + hH + " h, zebu " + hZ + " h"); desenhar("g-p-hli", opcaoHliHoras(est.horas)); return; }
    let it, cats, rot;
    if (g === "dia") { it = est.dias.map((x) => est.cdias.get(x.d) || { d: x.d }); cats = rotDias(est.dias); rot = (x) => F.ds(x.d) + " " + F.dm(x.d); }
    else { it = meses().map((m) => ({ d: m.ym, hH: m.comConforto ? m.hH : null, hZ: m.comConforto ? m.hZ : null, hliMax: m.hliMax })); cats = rotMeses(it.map((x) => ({ ym: x.d }))); rot = (x) => F.mesAno(x.d); }
    txt("sub-p-hli", "horas " + (g === "dia" ? "por dia" : "por mês") + " com o HLI acima do limite · no período: híbrido " + hH + " h, zebu " + hZ + " h");
    const s = (nome, campo, cor) => ({ name: nome, type: "bar", data: it.map((x) => (x[campo] == null ? null : x[campo])), itemStyle: { color: cor, borderRadius: [3, 3, 0, 0] }, barMaxWidth: r * (g === "mes" ? 1.6 : 0.9), barGap: "10%" });
    const o = base({ xAxis: eixoX(cats), yAxis: eixoY((v) => v + " h", g === "dia" ? { min: 0, max: (v) => Math.max(6, Math.ceil(v.max / 6) * 6), interval: 6 } : { min: 0 }),
      series: [s("Híbrido ½ zebu (HLI > " + LIM_H + ")", "hH", CORC.hibrido), s("Zebu (HLI > " + LIM_Z + ")", "hZ", CORC.zebu)] });
    o.tooltip.formatter = (ps) => { const x = it[ps[0].dataIndex]; return x.hH == null ? "<b>" + rot(x) + "</b><br>sem dados hora a hora" : dica(["<b>" + rot(x) + "</b>", "HLI máximo: <b>" + F.n(x.hliMax, 1) + "</b>" + (x.hliH ? " às " + x.hliH : ""),
      bolinha(CORC.hibrido) + "Híbrido: <b>" + x.hH + " h</b> acima de " + LIM_H + (x.ahlH != null ? " · carga máx. " + F.n(x.ahlH, 1) + " (" + C.faixaAhl(x.ahlH) + ")" : ""), bolinha(CORC.zebu) + "Zebu: <b>" + x.hZ + " h</b> acima de " + LIM_Z + (x.ahlZ != null ? " · carga máx. " + F.n(x.ahlZ, 1) + " (" + C.faixaAhl(x.ahlZ) + ")" : "")]); };
    desenhar("g-p-hli", o);
  }

  /** Linhas da tabela (e do Excel) na medida do período: hora, dia ou mês. */
  function linhasTabela(g) {
    if (g === "hora") return { cab: ["Hora", "Temp. °C", "UR %", "Chuva mm", "Vento km/h", "Rajada km/h", "Sol W/m²", "ITU", "HLI", "Fonte"],
      linhas: (est.horas || []).map((x) => [F.dm(x.h.slice(0, 10)) + " " + x.h.slice(11, 16), x.temp, x.ur, x.chuva, x.vento, x.rajada == null ? null : x.rajada, x.rad, x.itu, x.hli, NOME_FONTE[x.fonte]]), dec: [0, 1, 0, 1, 1, 1, 0, 0, 0, 0] };
    if (g === "dia") return { cab: ["Dia", "Chuva mm", "Máx. °C", "Mín. °C", "UR %", "Vento km/h", "ITU máx.", "HLI máx.", "h > " + LIM_H, "h > " + LIM_Z, "Fonte"],
      linhas: est.dias.map((x) => { const c = (est.cdias && est.cdias.get(x.d)) || {}; return [F.ds(x.d) + " " + F.dm(x.d) + "/" + x.d.slice(2, 4), x.chuva, x.tmax, x.tmin, diaUr(x), diaVento(x), c.ituMax, c.hliMax, c.hH, c.hZ, x.fonte ? NOME_FONTE[x.fonte] + (x.parcial ? " (em curso)" : "") : "–"]; }), dec: [0, 1, 1, 1, 0, 1, 0, 0, 0, 0, 0] };
    return { cab: ["Mês", "Chuva mm", "Normal mm", "Méd. máx. °C", "Méd. mín. °C", "Máx. °C", "Mín. °C", "UR %", "h > " + LIM_H, "h > " + LIM_Z, "Dias estação"],
      linhas: meses().map((m) => [F.mesAno(m.ym), m.n ? m.chuva : null, m.normal, m.txMed, m.tnMed, m.txAbs, m.tnAbs, m.urMed, m.comConforto ? m.hH : null, m.comConforto ? m.hZ : null, m.est]), dec: [0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 0] };
  }
  /** Na tela a tabela mostra só as colunas principais; a fonte vira um sinal (● estação, ○ API pública). */
  const COLS_TELA = { hora: [0, 1, 2, 3, 4, 7, 8, 9], dia: [0, 1, 2, 3, 4, 6, 7, 8, 9, 10], mes: [0, 1, 2, 3, 4, 8, 9, 10] };
  function tabelaPeriodo() {
    const g = est.g, T0 = linhasTabela(g), cols = COLS_TELA[g], T = { cab: cols.map((j) => T0.cab[j]), dec: cols.map((j) => T0.dec[j]), linhas: T0.linhas.map((l) => cols.map((j) => l[j])) };
    if (g !== "mes") { T.cab[T.cab.length - 1] = ""; T.linhas.forEach((l) => { const f = l[l.length - 1] || ""; l[l.length - 1] = f.indexOf("estação") === 0 ? "●" : f === "–" ? "" : "○"; if (g === "dia") l[0] = l[0].slice(0, -3); }); }
    const linhas = g === "mes" ? T.linhas : T.linhas.slice().reverse(), max = 400;
    txt("tit-p-tab", { hora: "Hora a hora", dia: "Dia a dia", mes: "Mês a mês" }[g]); txt("sub-p-tab", (g === "mes" ? "" : "do mais recente para o mais antigo · ") + "o botão Excel leva tudo");
    if (!linhas.length) { html("t-p-tab", '<p class="vazio">' + (est.carregando ? "Buscando os dados hora a hora…" : "Sem dados para este período.") + "</p>"); return; }
    const cel = (v, j) => (j === 0 || typeof v === "string" ? v : v == null || !isFinite(v) ? "–" : F.n(v, T.dec[j]));
    html("t-p-tab", '<table class="conta clima"><thead><tr>' + T.cab.map((c) => "<th>" + c + "</th>").join("") + "</tr></thead><tbody>" +
      linhas.slice(0, max).map((l) => "<tr>" + l.map((v, j) => (j === 0 ? "<th>" + v + "</th>" : '<td class="' + (j === l.length - 1 && typeof v === "string" ? "fonte " + (v === "●" ? "estacao" : "") : "") + '">' + cel(v, j) + "</td>")).join("") + "</tr>").join("") + "</tbody></table>" +
      (linhas.length > max ? '<p class="nota-quadro">Mostrando ' + max + " de " + linhas.length + " linhas; o Excel traz todas.</p>" : "") +
      '<p class="nota-quadro">' + (g === "mes" ? "" : "● medido pela estação · ○ estimado por modelo para o ponto (a chuva local pode ser bem diferente). ") + "ITU = temperatura × umidade. HLI = carga de calor (temperatura, umidade, vento e sol); limite de " + LIM_H + " para o híbrido ½ zebu e de " + LIM_Z + " para o zebu, sem sombra." + (est.carregando ? " Os índices aparecem quando os dados hora a hora chegarem." : "") + "</p>");
  }
  function carregarXlsx() { return new Promise((ok, erro) => { if (window.XLSX) return ok(); const s = document.createElement("script"); s.src = "https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js"; s.onload = () => ok(); s.onerror = () => erro(new Error("biblioteca do Excel não carregou")); document.head.appendChild(s); }); }
  async function exportarExcel() {
    if (!est) return; const bt = document.getElementById("bt-excel"), antes = bt.textContent; bt.disabled = true; bt.textContent = "Gerando…";
    const arr = (v, d) => (v == null || (typeof v === "number" && !isFinite(v)) ? null : typeof v === "number" ? Math.round(v * Math.pow(10, d || 0)) / Math.pow(10, d || 0) : v);
    const folha = (T) => [T.cab].concat(T.linhas.map((l) => l.map((v, j) => arr(v, T.dec[j]))));
    const resumo = [["Clima do Confinamento Ypoti"], ["Período", est.ini, "a", est.fim], ["Gerado em", new Date().toLocaleString("pt-BR")], []]
      .concat([...document.querySelectorAll("#kpis-periodo .kpi")].map((k) => { const v = k.querySelector(".v"), n = v.querySelector(".num"), u = v.querySelector("small"); return [k.querySelector(".r").textContent, n ? n.textContent.trim() + (u ? " " + u.textContent.trim() : "") : v.textContent.trim(), k.querySelector(".nt").textContent.trim()]; }))
      .concat([[], ["Como ler"], ["Fonte de cada dia: estação Ambient Weather do confinamento quando o dia tem pelo menos " + CFG.estacao.minLeituras + " das 288 leituras; senão, estimativa da API pública (Open-Meteo ou NASA POWER) para o ponto."],
        ["ITU = 0,8·T + UR·(T − 14,4) + 46,4. Faixas: alerta a partir de " + K.ituAlerta + ", perigo a partir de " + K.ituPerigo + ", emergência a partir de " + K.ituEmergencia + "."],
        ["HLI (Gaughan et al. 2008), com globo negro estimado pela temperatura e a radiação solar. Limite sem sombra: " + LIM_H + " para o híbrido ½ zebu e " + LIM_Z + " para o zebu; abaixo de " + K.hliInferior + " o animal dissipa a carga."],
        ["Normal de chuva: GPCC 1991–2020 para o ponto."]]);
    try {
      await carregarXlsx(); const X = window.XLSX, wb = X.utils.book_new(), poe = (nome, dados) => X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet(dados), nome);
      poe("Resumo", resumo); poe("Diário", folha(linhasTabela("dia"))); poe("Mensal", folha(linhasTabela("mes")));
      if (est.horas && est.horas.length) poe("Horário", folha(linhasTabela("hora")));
      X.writeFile(wb, "Clima Ypoti " + est.ini + " a " + est.fim + ".xlsx");
    } catch (e) { // sem a biblioteca: sai um CSV do que está na tabela
      const T = linhasTabela(est.g), csv = [T.cab].concat(T.linhas.map((l) => l.map((v, j) => { const x = arr(v, T.dec[j]); return x == null ? "" : typeof x === "number" ? String(x).replace(".", ",") : '"' + x + '"'; }))).map((l) => l.join(";")).join("\r\n");
      const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" })); a.download = "Clima Ypoti " + est.ini + " a " + est.fim + ".csv"; a.click();
    } finally { bt.disabled = false; bt.textContent = antes; }
  }

  // ================================================================== TELA — FUTURO
  const ENS = ["ifsEns", "aifsEns", "gefs"], DET = ["ifs", "aifs", "gfs"], TODOS = ["ifs", "aifs", "gfs", "ifsEns", "aifsEns", "gefs"];
  const nomeM = (M) => (M.estrela ? "★ " : "") + M.nome;
  const corM = (M) => COR[M.familia];
  function futuroAvancado(D) {
    const Pv = D.prev || {}, hoje = D.hoje, N = D.nmme, tem = (k) => !!Pv[k];
    if (!TODOS.some(tem) && !N) { kpis("kpis-futuro", [{ rotulo: "Previsão", valor: null, nota: "sem resposta dos modelos agora" }]);
      ["g-f-dias", "g-f-prob", "g-f-sem", "g-f-tercis"].forEach((g) => desenhar(g, null, "Sem resposta dos modelos agora.")); html("t-f-dias", ""); html("t-f-meses", ""); return; }
    const melhor = ENS.map((k) => Pv[k]).find(Boolean) || null;   // ★ IFS-ENS; se faltar, o conjunto seguinte
    const d7 = Array.from({ length: 7 }, (_, i) => C.soma(hoje, i)), ks = [];
    if (melhor) {
      const s7 = C.resumo(C.somaMembros(melhor, "chuva", d7) || []), porDia = d7.map((d) => ({ d, r: C.resumo(C.noDia(melhor, "chuva", d) || []), v: C.noDia(melhor, "chuva", d) }));
      const pico = porDia.filter((x) => x.r).reduce((a, x) => (!a || x.r.med > a.r.med ? x : a), null), am = porDia[1];
      const tx = d7.map((d) => ({ d, r: C.resumo(C.noDia(melhor, "tmax", d) || []), v: C.noDia(melhor, "tmax", d) })).filter((x) => x.r), txm = tx.reduce((a, x) => (!a || x.r.med > a.r.med ? x : a), null);
      const d8 = Array.from({ length: 7 }, (_, i) => C.soma(hoje, 7 + i)), s2 = C.resumo(C.somaMembros(melhor, "chuva", d8) || []);
      ks.push({ rotulo: "Chuva em 7 dias · " + nomeM(melhor), valor: s7 && s7.med, dec: 0, un: "mm", destaque: true, nota: (s7 && s7.p10 != null ? "P10–P90: " + faixaTxt(s7) + " mm · " : "") + "normal " + F.n(C.normalChuva(d7)) + " mm" });
      if (pico) ks.push({ rotulo: "Dia mais chuvoso", texto: F.ds(pico.d) + " " + F.dm(pico.d), nota: F.mm(pico.r.med) + " mm" + (pico.r.p10 != null ? " (" + faixaTxt(pico.r) + ")" : "") + " · ≥ 10 mm: " + F.pct(C.fracao(pico.v, (x) => x >= 10)) });
      if (am && am.v) ks.push({ rotulo: "Chance de chuva amanhã", valor: C.fracao(am.v, (x) => x >= 1), pct: true, dec: 0, nota: "de 1 mm ou mais · ≥ 10 mm: " + F.pct(C.fracao(am.v, (x) => x >= 10)) });
      if (txm) ks.push({ rotulo: "Máxima em 7 dias", valor: txm.r.med, dec: 0, un: "°C", nota: F.ds(txm.d) + " " + F.dm(txm.d) + " · ≥ 35 °C: " + F.pct(C.fracao(txm.v, (x) => x >= 35)) });
      if (s2) ks.push({ rotulo: "Semana 2 · " + F.dm(d8[0]) + " a " + F.dm(d8[6]), valor: s2.med, dec: 0, un: "mm", nota: (s2.p10 != null ? faixaTxt(s2) + " mm · " : "") + "normal " + F.n(C.normalChuva(d8)) + " mm" });
    }
    if (N) { const mm = N.chuva.multimodelo, i1 = mm.meses.findIndex((m) => m > hoje.slice(0, 7)), tri = (N.tercis.chuva.tri || []).find((t) => t.alvo > hoje.slice(0, 7)), mt = N.temp.multimodelo;
      if (i1 >= 0 && mm.desvioPct[i1] != null) ks.push({ rotulo: "Chuva em " + F.mesAno(mm.meses[i1]) + " · ★ NMME", valor: mm.desvioPct[i1] / 100, pct: true, dec: 0, sinal: true, nota: "sobre o clima" + (mt && mt.anomC[i1] != null ? " · temp. " + (mt.anomC[i1] > 0 ? "+" : "") + F.n(mt.anomC[i1], 1) + " °C" : "") });
      if (tri) ks.push({ rotulo: "Trimestre " + tri.rotulo + " · ★ NMME", valor: tri.acima / 100, pct: true, dec: 0, nota: "chuva acima do normal · abaixo: " + tri.abaixo + "%" }); }
    kpis("kpis-futuro", ks.length ? ks : [{ rotulo: "Previsão", valor: null, nota: "sem resposta dos modelos agora" }]);
    const refaz = () => { desenharDias(D); tabelaModelos(D); };
    ligarAlterna("alt-f-dias", "chuva", refaz); ligarAlterna("alt-f-prazo", "7", refaz); refaz();
    ligarAlterna("alt-f-prob", "chuva", () => desenharProb(D)); desenharProb(D);
    desenharSemanas(D);
    ligarAlterna("alt-f-meses", "chuva", () => tabelaMeses(D)); tabelaMeses(D);
    ligarAlterna("alt-f-tercis", "chuva", () => desenharTercis(D)); desenharTercis(D);
  }
  const prazo = () => +modo("alt-f-prazo", "7");
  function desenharDias(D) {
    const Pv = D.prev || {}, hoje = D.hoje, n = prazo(), dias = Array.from({ length: n }, (_, i) => C.soma(hoje, i)), m = modo("alt-f-dias", "chuva"), r = rem();
    const cats = dias.map((d) => F.ds(d) + "\n" + F.dm(d)), ens = ENS.filter((k) => Pv[k]), det = DET.filter((k) => Pv[k]);
    if (!ens.length && !det.length) { desenhar("g-f-dias", null, "Sem resposta dos modelos agora."); return; }
    if (m === "chuva") {
      txt("sub-f-dias", "mm por dia · barra: mediana do conjunto · traço: P10 a P90 · ponto: rodada única");
      const cols = ENS.filter((k) => Pv[k] || Pv[DET[ENS.indexOf(k)]]), series = [alvoMudo(n)], res = {};
      cols.forEach((k, pos) => { const E = Pv[k], Dt = Pv[DET[ENS.indexOf(k)]];
        if (E) { res[k] = dias.map((d) => C.resumo(C.noDia(E, "chuva", d) || [])); series.push(barraFaixa(nomeM(E), corM(E), pos, cols.length, res[k])); }
        if (Dt) { res[Dt.k] = dias.map((d) => { const v = C.noDia(Dt, "chuva", d); return v ? v[0] : null; }); const s = pontoModelo(Dt.nome, corM(Dt), pos, cols.length, res[Dt.k]); s.__icone = "circle"; series.push(s); } });
      const o = base({ xAxis: eixoX({ data: cats, axisLabel: { color: COR.t3, fontSize: r * 0.74, interval: 0, lineHeight: r * 1.05 } }), yAxis: eixoY((v) => F.n(v), { min: 0 }), series });
      o.tooltip.formatter = (ps) => { const i = ps[0].dataIndex; return dica(["<b>" + F.ds(dias[i]) + " " + F.dm(dias[i]) + "</b> · chuva em mm"].concat(TODOS.filter((k) => res[k]).map((k) => { const M = Pv[k], x = res[k][i];
        return bolinha(corM(M)) + nomeM(M) + ": " + (x == null ? "–" : typeof x === "number" ? "<b>" + F.mm(x) + "</b>" : "<b>" + F.mm(x.med) + "</b> (" + faixaTxt(x) + ")"); }))); };
      desenhar("g-f-dias", o);
    } else {
      const E = ens.map((k) => Pv[k])[0], series = [];
      txt("sub-f-dias", "°C · linha: mediana · faixa: P10 a P90 do " + (E ? nomeM(E) : "conjunto") + " · tracejado: demais modelos");
      const q = (campo, p) => dias.map((d) => { const v = E && C.noDia(E, campo, d); return v ? Math.round(C.quantil(v, p) * 10) / 10 : null; });
      if (E) { series.push(...faixa("Faixa máx.", q("tmax", 0.1), q("tmax", 0.9), COR.tmax, "mx"), linha("Máxima · " + nomeM(E), q("tmax", 0.5), COR.tmax, { lineStyle: { width: 2.6, color: COR.tmax } }),
        ...faixa("Faixa mín.", q("tmin", 0.1), q("tmin", 0.9), COR.tmin, "mn"), linha("Mínima · " + nomeM(E), q("tmin", 0.5), COR.tmin, { lineStyle: { width: 2.6, color: COR.tmin } })); }
      const outros = TODOS.filter((k) => Pv[k] && Pv[k] !== E);
      outros.forEach((k, i) => { const M = Pv[k], val = (campo) => dias.map((d) => { const v = C.noDia(M, campo, d); return v ? Math.round(C.quantil(v, 0.5) * 10) / 10 : null; }), est = { lineStyle: { width: 1.1, type: "dashed", color: COR.t3 }, itemStyle: { color: COR.t3 }, emphasis: { disabled: true } };
        series.push(linha(i ? "_x" + k : "Demais modelos", val("tmax"), COR.t3, est), linha("_n" + k, val("tmin"), COR.t3, est)); });
      const o = base({ legend: { data: series.filter((s) => s.name[0] !== "_" && !/^Faixa/.test(s.name)).map((s) => s.name) }, xAxis: eixoX({ data: cats, boundaryGap: false, axisLabel: { color: COR.t3, fontSize: r * 0.74, interval: n > 8 ? 1 : 0, lineHeight: r * 1.05 } }), yAxis: eixoY((v) => F.n(v) + "°", { scale: true }), series });
      o.tooltip.axisPointer = { type: "line", lineStyle: { color: COR.eixo } };
      o.tooltip.formatter = (ps) => { const i = ps[0].dataIndex, d = dias[i]; return dica(["<b>" + F.ds(d) + " " + F.dm(d) + "</b> · máxima / mínima em °C"].concat(TODOS.filter((k) => Pv[k]).map((k) => { const M = Pv[k], a = C.resumo(C.noDia(M, "tmax", d) || []), b = C.resumo(C.noDia(M, "tmin", d) || []);
        return a || b ? nomeM(M) + ": <b>" + F.n(a && a.med, 0) + "°</b>" + (a && a.p10 != null ? " (" + faixaTxt(a, (x) => F.n(x, 0)) + ")" : "") + " / <b>" + F.n(b && b.med, 0) + "°</b>" : ""; }))); };
      desenhar("g-f-dias", o);
    }
  }
  /** Fundo de uma célula de chuva (azul mais forte = mais chuva) ou de temperatura. */
  const fundoChuva = (v) => (v == null ? "" : "background:rgba(51,140,237," + Math.min(0.85, v <= 0.2 ? 0 : 0.08 + Math.sqrt(v) / 9).toFixed(2) + ")");
  const fundoTemp = (v, quente) => (v == null ? "" : "background:rgba(" + (quente ? "231,102,36," : "51,140,237,") + Math.max(0, Math.min(0.7, quente ? (v - 28) / 14 : (24 - v) / 14)).toFixed(2) + ")");
  function tabelaModelos(D) {
    const Pv = D.prev || {}, hoje = D.hoje, dias = Array.from({ length: 7 }, (_, i) => C.soma(hoje, i)), m = modo("alt-f-dias", "chuva"), campo = m === "chuva" ? "chuva" : "tmax";
    const ks = TODOS.filter((k) => Pv[k]); if (!ks.length) { html("t-f-dias", '<p class="vazio">Sem resposta dos modelos agora.</p>'); return; }
    txt("tit-f-tab", m === "chuva" ? "Dia a dia, modelo por modelo" : "Máxima e mínima, modelo por modelo"); txt("sub-f-tab", m === "chuva" ? "mm por dia e soma de 7 dias" : "°C");
    const cab = "<thead><tr><th>Modelo</th>" + dias.map((d) => "<th>" + F.ds(d) + "<small>" + F.dm(d) + "</small></th>").join("") + (m === "chuva" ? "<th>soma<small>7 dias</small></th>" : "") + "</tr></thead>";
    const linhaM = (k) => { const M = Pv[k]; let cel;
      if (m === "chuva") { cel = dias.map((d) => { const x = C.resumo(C.noDia(M, "chuva", d) || []); return "<td style=\"" + fundoChuva(x && x.med) + '">' + (x ? "<b>" + F.mm(x.med) + "</b>" + (x.p10 != null ? "<small>" + faixaTxt(x) + "</small>" : "") : "–") + "</td>"; }).join("");
        const s = C.resumo(C.somaMembros(M, "chuva", dias) || []); cel += '<td class="soma">' + (s ? "<b>" + F.n(s.med) + "</b>" + (s.p10 != null ? "<small>" + faixaTxt(s, (x) => F.n(x)) + "</small>" : "") : "–") + "</td>"; }
      else cel = dias.map((d) => { const a = C.resumo(C.noDia(M, "tmax", d) || []), b = C.resumo(C.noDia(M, "tmin", d) || []); return "<td style=\"" + fundoTemp(a && a.med, true) + '">' + (a ? "<b>" + F.n(a.med) + "°</b>" : "–") + "<small>" + (b ? F.n(b.med) + "°" : "") + "</small></td>"; }).join("");
      return "<tr" + (M.estrela ? ' class="estrela"' : "") + "><th>" + bolinha(corM(M)) + nomeM(M) + "<small>" + M.centro + " · " + M.tipo + "</small></th>" + cel + "</tr>"; };
    html("t-f-dias", '<table class="conta clima mapa">' + cab + "<tbody>" + ks.map(linhaM).join("") + "</tbody></table>" +
      '<p class="nota-quadro">' + (m === "chuva" ? "Conjuntos: mediana e, em letra pequena, a faixa do P10 ao P90. Normal de " + MES[+hoje.slice(5, 7) - 1] + ": " + F.n(CFG.normalChuva[+hoje.slice(5, 7) - 1] / C.diasNoMes(hoje.slice(0, 7)), 1) + " mm por dia. " : "Em cima a máxima, embaixo a mínima (mediana nos conjuntos). ") +
      CFG.estudo.dias + (Pv.falhas && Pv.falhas.length ? " Sem resposta agora: " + Pv.falhas.join(", ") + "." : "") + "</p>");
  }
  function desenharProb(D) {
    const Pv = D.prev || {}, hoje = D.hoje, m = modo("alt-f-prob", "chuva"), r = rem(), E = ENS.map((k) => Pv[k]).find(Boolean);
    if (!E) { desenhar("g-f-prob", null, "Sem resposta dos conjuntos agora."); return; }
    const campo = m === "chuva" ? "chuva" : "tmax", lim = m === "chuva" ? [1, 10, 25] : [32, 35, 38], un = m === "chuva" ? " mm" : " °C", rampa = m === "chuva" ? COR.rampaChuva : COR.rampaCalor;
    const dias = E.dias.filter((d) => d >= hoje && C.noDia(E, campo, d)).slice(0, 15), pr = (M, L) => dias.map((d) => { const v = C.noDia(M, campo, d); return v ? Math.round(100 * C.fracao(v, (x) => x >= L)) : null; });
    txt("tit-f-prob", m === "chuva" ? "Probabilidade de chuva por dia" : "Probabilidade de calor por dia"); txt("sub-f-prob", "% dos " + E.chuva.length + " membros do " + nomeM(E) + (m === "chuva" ? " com chuva igual ou acima do limite" : " com máxima igual ou acima do limite"));
    const series = lim.map((L, i) => ({ name: (m === "chuva" ? "" : "máx. ") + "≥ " + L + un, type: "bar", data: pr(E, L), barGap: "-100%", barWidth: (70 - i * 16) + "%", itemStyle: { color: rampa[i], borderRadius: [3, 3, 0, 0] }, z: 2 + i }));
    const outros = ENS.map((k) => Pv[k]).filter((M) => M && M !== E);
    const o = base({ xAxis: eixoX({ data: dias.map((d) => F.ds(d) + "\n" + F.dm(d)), axisLabel: { color: COR.t3, fontSize: r * 0.74, interval: dias.length > 9 ? 1 : 0, lineHeight: r * 1.05 } }), yAxis: eixoY((v) => v + "%", { min: 0, max: 100, interval: 25 }), series });
    o.tooltip.formatter = (ps) => { const i = ps[0].dataIndex; return dica(["<b>" + F.ds(dias[i]) + " " + F.dm(dias[i]) + "</b> · " + nomeM(E)].concat(lim.map((L, j) => bolinha(rampa[j]) + "≥ " + L + un + ": <b>" + F.n(series[j].data[i]) + "%</b>"))
      .concat(outros.map((M) => { const v = C.noDia(M, campo, dias[i]); return v ? M.nome + " (≥ " + lim[1] + un + "): " + Math.round(100 * C.fracao(v, (x) => x >= lim[1])) + "%" : ""; }))); };
    desenhar("g-f-prob", o);
  }
  function desenharSemanas(D) {
    const Pv = D.prev || {}, hoje = D.hoje, r = rem(), ks = ["ifsEns", "aifsEns", "gefs", "ec46"].filter((k) => Pv[k]);
    if (!ks.length) { desenhar("g-f-sem", null, "Sem resposta dos conjuntos agora."); return; }
    const sem = Array.from({ length: 6 }, (_, s) => Array.from({ length: 7 }, (_, i) => C.soma(hoje, 7 * s + i)));
    const res = {}; ks.forEach((k) => { res[k] = sem.map((ds) => C.resumo(C.somaMembros(Pv[k], "chuva", ds) || [])); });
    const ult = Math.max(...ks.map((k) => res[k].reduce((a, x, i) => (x ? i : a), -1))); if (ult < 0) { desenhar("g-f-sem", null, "Sem semanas completas na previsão."); return; }
    const S = sem.slice(0, ult + 1), norm = S.map(C.normalChuva), series = [alvoMudo(S.length)];
    ks.forEach((k, pos) => series.push(barraFaixa(nomeM(Pv[k]), corM(Pv[k]), pos, ks.length, res[k].slice(0, ult + 1))));
    series.push({ name: "Normal (GPCC)", type: "scatter", data: norm.map((v) => Math.round(v)), symbol: "rect", symbolSize: (v, p) => [Math.max(30, (graficos["g-f-sem"] ? graficos["g-f-sem"].getWidth() : 400) / S.length * 0.78), 2], itemStyle: { color: COR.tinta }, z: 7, __icone: "rect" });
    const estreito = document.getElementById("g-f-sem").clientWidth < 460;
    const o = base({ xAxis: eixoX({ data: S.map((ds) => (estreito ? F.dm(ds[0]) : F.dm(ds[0]) + " a " + F.dm(ds[6]))), axisLabel: { color: COR.t3, fontSize: r * 0.74, interval: 0 } }), yAxis: eixoY((v) => F.n(v), { min: 0 }), series });
    o.tooltip.formatter = (ps) => { const i = ps[0].dataIndex; return dica(["<b>" + F.dm(S[i][0]) + " a " + F.dm(S[i][6]) + "</b> · mm na semana"].concat(ks.map((k) => { const x = res[k][i]; return bolinha(corM(Pv[k])) + nomeM(Pv[k]) + ": " + (x ? "<b>" + F.n(x.med) + "</b> (" + faixaTxt(x, (v) => F.n(v)) + ")" : "–"); }))
      .concat(["Normal: " + F.n(norm[i]) + " mm", ks.map((k) => { const v = C.somaMembros(Pv[k], "chuva", S[i]); return v ? Pv[k].nome + ": " + Math.round(100 * C.fracao(v, (x) => x > norm[i])) + "% acima da normal" : ""; }).filter(Boolean).join(" · ")])); };
    desenhar("g-f-sem", o);
  }
  /** Cor divergente: marrom (seco/frio) ↔ verde-água (úmido); para temperatura, azul ↔ vermelho. */
  const fundoDiv = (v, escala, temp) => { if (v == null) return ""; const a = Math.min(0.8, Math.abs(v) / escala * 0.8); return "background:rgba(" + (v < 0 ? (temp ? "51,140,237," : "184,116,42,") : (temp ? "220,60,61," : "0,168,136,")) + a.toFixed(2) + ")"; };
  function tabelaMeses(D) {
    const N = D.nmme, Pv = D.prev || {}, m = modo("alt-f-meses", "chuva"), hoje = D.hoje;
    if (!N) { html("t-f-meses", '<p class="vazio">Sem o arquivo do NMME agora.</p>'); return; }
    const B = m === "chuva" ? N.chuva : N.temp, campo = m === "chuva" ? "desvioPct" : "anomC", meses = B.multimodelo.meses.filter((x) => x >= hoje.slice(0, 7)).slice(0, 7);
    txt("tit-f-meses", m === "chuva" ? "Próximos meses · desvio da chuva" : "Próximos meses · desvio da temperatura"); txt("sub-f-meses", (m === "chuva" ? "% sobre o clima de cada modelo" : "°C sobre o clima de cada modelo") + " · NMME, emissão de " + F.mesAno(N.emissao));
    const val = (x, ym) => { const i = x.meses.indexOf(ym); return i < 0 ? null : x[campo][i]; };
    const cel = (v) => "<td style=\"" + fundoDiv(v, m === "chuva" ? 60 : 2, m !== "chuva") + '">' + (v == null ? "–" : (v > 0 ? "+" : "") + (m === "chuva" ? F.n(v) : F.n(v, 1))) + "</td>";
    let corpo = B.modelos.map((x) => "<tr><th>" + x.nome + (x.centro ? "<small>" + x.centro + "</small>" : "") + "</th>" + meses.map((ym) => cel(val(x, ym))).join("") + "</tr>").join("");
    corpo += '<tr class="estrela"><th>★ Multimodelo NMME<small>média de ' + B.multimodelo.n + " modelos</small></th>" + meses.map((ym) => cel(val(B.multimodelo, ym))).join("") + "</tr>";
    if (m === "chuva") { const S5 = Pv.seas5, mm = (ym) => { if (!S5) return null; const ds = Array.from({ length: C.diasNoMes(ym) }, (_, i) => ym + "-" + String(i + 1).padStart(2, "0")); const v = C.somaMembros(S5, "chuva", ds); return v ? C.resumo(v) : null; };
      corpo += '<tr class="sep"><th>SEAS5, mm<small>ECMWF, bruto (sem correção de viés)</small></th>' + meses.map((ym) => { const x = mm(ym); return "<td>" + (x ? F.n(x.med) + "<small>" + faixaTxt(x, (v) => F.n(v)) + "</small>" : "–") + "</td>"; }).join("") + "</tr>";
      corpo += "<tr><th>Normal, mm<small>GPCC 1991–2020</small></th>" + meses.map((ym) => "<td>" + F.n(CFG.normalChuva[+ym.slice(5) - 1]) + "</td>").join("") + "</tr>"; }
    html("t-f-meses", '<table class="conta clima mapa"><thead><tr><th>Modelo</th>' + meses.map((ym) => "<th>" + MES[+ym.slice(5) - 1] + "<small>" + ym.slice(0, 4) + "</small></th>").join("") + "</tr></thead><tbody>" + corpo + "</tbody></table>" +
      '<p class="nota-quadro">' + CFG.estudo.meses + (m === "chuva" ? " " + MES[+meses[0].slice(5) - 1][0].toUpperCase() + MES[+meses[0].slice(5) - 1].slice(1) + " é o mês inteiro, como previsto no início do mês." : "") + "</p>");
  }
  function desenharTercis(D) {
    const N = D.nmme, m = modo("alt-f-tercis", "chuva"), r = rem(), hoje = D.hoje;
    if (!N || !N.tercis || !N.tercis[m === "chuva" ? "chuva" : "temp"]) { desenhar("g-f-tercis", null, "Sem o arquivo do NMME agora."); return; }
    const T = N.tercis[m === "chuva" ? "chuva" : "temp"], mes = (T.mes || []).filter((x) => x.alvo >= hoje.slice(0, 7)).slice(0, 7), tri = (T.tri || []).filter((x) => x.alvo >= hoje.slice(0, 7)).slice(0, 5);
    const ini = (x) => { const m0 = +x.alvo.slice(5) - 1; return [0, 1, 2].map((k) => "JFMAMJJASOND"[(m0 + k) % 12]).join(""); };
    const it = mes.concat([null], tri.map((x) => Object.assign({}, x, { curto: ini(x) }))), cA = m === "chuva" ? COR.seco : COR.frio, cC = m === "chuva" ? COR.umido : COR.quente;
    txt("tit-f-tercis", m === "chuva" ? "Chance de chuva acima ou abaixo do normal" : "Chance de temperatura acima ou abaixo do normal"); txt("sub-f-tercis", "% por tercil · ★ multimodelo NMME calibrado (NOAA/CPC) · meses e, à direita, trimestres (DJF = dez a fev)");
    const serie = (nome, campo, cor, raio) => ({ name: nome, type: "bar", stack: "t", data: it.map((x) => (x ? x[campo] : null)), itemStyle: { color: cor, borderRadius: raio, borderColor: "#0A2216", borderWidth: 1 }, barMaxWidth: r * 2.4,
      label: { show: true, formatter: (p) => (p.value >= 12 ? p.value : ""), color: COR.tinta, fontSize: r * 0.74, fontWeight: 600 } });
    const o = base({ xAxis: eixoX({ data: it.map((x) => (x ? (x.curto ? (document.getElementById("g-f-tercis").clientWidth < 460 ? x.curto.split("").join("\n") : x.curto) : x.rotulo) : "")), axisLabel: { color: COR.t3, fontSize: r * 0.74, interval: 0, hideOverlap: false, lineHeight: r * 0.95 } }), yAxis: eixoY((v) => v + "%", { min: 0, max: 100, interval: 25 }),
      series: [serie("Abaixo do normal", "abaixo", cA, 0), serie("Perto do normal", "normal", COR.neutro, 0), serie("Acima do normal", "acima", cC, [4, 4, 0, 0])] });
    o.tooltip.formatter = (ps) => { const x = it[ps[0].dataIndex]; if (!x) return ""; return dica(["<b>" + x.rotulo + " · " + x.alvo.slice(0, 4) + "</b>", bolinha(cC) + "Acima do normal: <b>" + x.acima + "%</b>", bolinha("rgba(234,242,236,.5)") + "Perto do normal: " + x.normal + "%", bolinha(cA) + "Abaixo do normal: <b>" + x.abaixo + "%</b>", "Sem informação, cada faixa teria 33%."]); };
    desenhar("g-f-tercis", o);
  }

  // ------------------------------------------------------------------ modo simples: só as datas à frente e o valor central de cada modelo
  const TOM = { ifs: "#9dc8f7", ifsEns: "#338ced", aifs: "#7fd4c3", aifsEns: "#00a888", gfs: "#f3b089", gefs: "#e76624", ec46: "#9887ef" };
  const ORDEM_S = ["ifsEns", "ifs", "aifsEns", "aifs", "gefs", "gfs"];
  let ctxF = null;
  const avancado = () => { let v = null; try { v = localStorage.getItem("cc:futuro"); } catch (e) { /* sem armazenamento */ } return v === "avancado"; };
  const central = (M, campo, dia) => { const v = C.noDia(M, campo, dia); return v ? C.quantil(v, 0.5) : null; };
  function telaFuturo(D) {
    ctxF = D; const av = avancado(), bt = document.getElementById("bt-avancado");
    document.getElementById("fut-simples").hidden = av; document.getElementById("fut-avancado").hidden = !av;
    bt.textContent = av ? "Voltar ao modo simples" : "Modo avançado"; bt.setAttribute("aria-pressed", String(av));
    txt("f-frase", av ? "Modo avançado: conjuntos com mediana e faixa do P10 ao P90, probabilidades e tercis. ★ = melhor sistema para o prazo no estudo de " + CFG.estudo.data + "."
      : "Previsão resumida: o valor central de cada modelo para as datas à frente. ★ = modelo mais confiável para o prazo. Quanto mais longe a data, menor a confiança.");
    if (!bt.__lig) { bt.__lig = true; bt.addEventListener("click", () => { try { localStorage.setItem("cc:futuro", avancado() ? "simples" : "avancado"); } catch (e) { /* idem */ } telaFuturo(ctxF); reanimar("futuro"); contar("futuro"); }); }
    if (av) futuroAvancado(D); else futuroSimples(D);
  }
  function futuroSimples(D) {
    const Pv = D.prev || {}, hoje = D.hoje, N = D.nmme, melhor = ENS.map((k) => Pv[k]).find(Boolean) || DET.map((k) => Pv[k]).find(Boolean) || null;
    const d7 = Array.from({ length: 7 }, (_, i) => C.soma(hoje, i)), ks = [], HF = C.conforto(window.Dados.horasFuturas(D, 7)), cd = [...C.confortoDias(HF).values()];
    if (melhor) {
      const s7 = C.resumo(C.somaMembros(melhor, "chuva", d7) || []), somas = ORDEM_S.filter((k) => Pv[k]).map((k) => { const s = C.resumo(C.somaMembros(Pv[k], "chuva", d7) || []); return s ? s.med : null; }).filter((x) => x != null);
      const porDia = d7.map((d) => ({ d, v: central(melhor, "chuva", d) })).filter((x) => x.v != null), pico = porDia.reduce((a, x) => (!a || x.v > a.v ? x : a), null), am = C.noDia(melhor, "chuva", d7[1]);
      ks.push({ rotulo: "Chuva nos próximos 7 dias", valor: s7 && s7.med, dec: 0, un: "mm", destaque: true, nota: "normal " + F.n(C.normalChuva(d7)) + " mm" + (somas.length > 1 ? " · modelos: " + F.n(Math.min(...somas)) + " a " + F.n(Math.max(...somas)) : "") });
      if (pico) ks.push({ rotulo: "Dia mais chuvoso", texto: F.ds(pico.d) + " " + F.dm(pico.d), nota: "cerca de " + F.mm(pico.v) + " mm" });
      if (am && am.length > 1) ks.push({ rotulo: "Chance de chuva amanhã", valor: C.fracao(am, (x) => x >= 1), pct: true, dec: 0, nota: "de chover 1 mm ou mais" });
      const tx = central(melhor, "tmax", d7[1]), tn = central(melhor, "tmin", d7[1]); if (tx != null) ks.push({ rotulo: "Temperatura amanhã", texto: F.n(tx) + "° / " + F.n(tn) + "°", nota: "máxima / mínima" });
    }
    if (cd.length) { const hH = cd.reduce((t, c) => t + c.hH, 0), hZ = cd.reduce((t, c) => t + c.hZ, 0); ks.push({ rotulo: "Calor para o gado em 7 dias", valor: hH, dec: 0, un: "h", destaque: hH > 0, nota: "acima do limite do híbrido · zebu: " + hZ + " h" }); }
    if (melhor) { const d8 = Array.from({ length: 7 }, (_, i) => C.soma(hoje, 7 + i)), s2 = C.resumo(C.somaMembros(melhor, "chuva", d8) || []); if (s2) ks.push({ rotulo: "Semana seguinte · " + F.dm(d8[0]) + " a " + F.dm(d8[6]), valor: s2.med, dec: 0, un: "mm", nota: "normal " + F.n(C.normalChuva(d8)) + " mm" }); }
    if (N) { const mm = N.chuva.multimodelo, i1 = mm.meses.findIndex((m) => m > hoje.slice(0, 7)); if (i1 >= 0 && mm.desvioPct[i1] != null) { const nm = CFG.normalChuva[+mm.meses[i1].slice(5) - 1];
      ks.push({ rotulo: "Chuva em " + F.mesAno(mm.meses[i1]), valor: mm.desvioPct[i1] / 100, pct: true, dec: 0, sinal: true, nota: "sobre o normal · cerca de " + F.n(nm * (1 + mm.desvioPct[i1] / 100)) + " mm" }); } }
    kpis("kpis-futuro", ks.length ? ks : [{ rotulo: "Previsão", valor: null, nota: "sem resposta dos modelos agora" }]);
    const refaz = () => { simplesChuva(D); simplesTemp(D); };
    ligarAlterna("alt-s-prazo", "7", refaz); refaz();
    simplesConforto(D, HF, cd); simplesSemanas(D); simplesMeses(D); simplesResumo(D, cd);
  }
  const prazoS = () => +modo("alt-s-prazo", "7");
  function simplesChuva(D) {
    const Pv = D.prev || {}, n = prazoS(), dias = Array.from({ length: n }, (_, i) => C.soma(D.hoje, i)), ks = ORDEM_S.filter((k) => Pv[k]), r = rem();
    if (!ks.length) { desenhar("g-s-chuva", null, "Sem resposta dos modelos agora."); return; }
    const val = {}; ks.forEach((k) => { val[k] = dias.map((d) => { const v = central(Pv[k], "chuva", d); return v == null ? null : Math.round(v * 10) / 10; }); });
    const o = base({ xAxis: eixoX({ data: dias.map((d) => F.ds(d) + "\n" + F.dm(d)), axisLabel: { color: COR.t3, fontSize: r * 0.76, interval: n > 9 ? 1 : 0, lineHeight: r * 1.05 } }), yAxis: eixoY((v) => F.n(v), { min: 0 }),
      series: ks.map((k) => ({ name: nomeM(Pv[k]), type: "bar", data: val[k], itemStyle: { color: TOM[k], borderRadius: [3, 3, 0, 0] }, barGap: "8%", barCategoryGap: "22%" })) });
    o.tooltip.formatter = (ps) => { const i = ps[0].dataIndex; return dica(["<b>" + F.ds(dias[i]) + " " + F.dm(dias[i]) + "</b> · chuva prevista"].concat(ks.map((k) => bolinha(TOM[k]) + nomeM(Pv[k]) + ": <b>" + (val[k][i] == null ? "–" : F.mm(val[k][i]) + " mm") + "</b>"))); };
    desenhar("g-s-chuva", o);
  }
  function simplesTemp(D) {
    const Pv = D.prev || {}, n = prazoS(), dias = Array.from({ length: n }, (_, i) => C.soma(D.hoje, i)), ks = ORDEM_S.filter((k) => Pv[k] && Pv[k].tmax && Pv[k].tmax.length), r = rem();
    if (!ks.length) { desenhar("g-s-temp", null, "Sem resposta dos modelos agora."); return; }
    const mx = {}, mn = {}; ks.forEach((k) => { mx[k] = dias.map((d) => { const v = central(Pv[k], "tmax", d); return v == null ? null : Math.round(v * 10) / 10; }); mn[k] = dias.map((d) => { const v = central(Pv[k], "tmin", d); return v == null ? null : Math.round(v * 10) / 10; }); });
    const series = []; ks.forEach((k) => { const forte = !!Pv[k].estrela, est = { lineStyle: { width: forte ? 3 : 1.6, color: TOM[k] }, itemStyle: { color: TOM[k] }, showSymbol: forte, z: forte ? 5 : 2 };
      series.push(linha(nomeM(Pv[k]), mx[k], TOM[k], est), linha("_" + k, mn[k], TOM[k], Object.assign({}, est, { lineStyle: { width: forte ? 3 : 1.6, color: TOM[k], type: "dashed" } }))); });
    const o = base({ legend: { data: ks.map((k) => nomeM(Pv[k])) }, xAxis: eixoX({ data: dias.map((d) => F.ds(d) + "\n" + F.dm(d)), boundaryGap: false, axisLabel: { color: COR.t3, fontSize: r * 0.76, interval: n > 9 ? 1 : 0, lineHeight: r * 1.05 } }), yAxis: eixoY((v) => F.n(v) + "°", { scale: true }), series });
    o.tooltip.axisPointer = linhaTempo;
    o.tooltip.formatter = (ps) => { const i = ps[0].dataIndex; return dica(["<b>" + F.ds(dias[i]) + " " + F.dm(dias[i]) + "</b> · máxima / mínima"].concat(ks.map((k) => bolinha(TOM[k]) + nomeM(Pv[k]) + ": <b>" + F.n(mx[k][i]) + "°</b> / <b>" + F.n(mn[k][i]) + "°</b>"))); };
    desenhar("g-s-temp", o);
  }
  function simplesConforto(D, HF, cd) {
    if (!HF.length) { desenhar("g-s-conforto", null, "Sem a previsão hora a hora agora."); return; }
    const hH = cd.reduce((t, c) => t + c.hH, 0), hZ = cd.reduce((t, c) => t + c.hZ, 0), piores = cd.filter((c) => c.hH > 0).sort((a, b) => b.hH - a.hH).slice(0, 3).map((c) => F.ds(c.d) + " " + F.dm(c.d));
    txt("sub-s-conforto", "índice de carga de calor (HLI) previsto, hora a hora · acima do limite: híbrido " + hH + " h" + (piores.length ? " (" + piores.join(", ") + ")" : "") + ", zebu " + hZ + " h");
    desenhar("g-s-conforto", opcaoHliHoras(HF));
  }
  function simplesSemanas(D) {
    const Pv = D.prev || {}, hoje = D.hoje, r = rem(), ks = ["ifsEns", "aifsEns", "gefs", "ec46"].filter((k) => Pv[k]);
    if (!ks.length) { desenhar("g-s-sem", null, "Sem resposta dos conjuntos agora."); return; }
    const sem = Array.from({ length: 6 }, (_, s) => Array.from({ length: 7 }, (_, i) => C.soma(hoje, 7 * s + i))), val = {};
    ks.forEach((k) => { val[k] = sem.map((ds) => { const s = C.resumo(C.somaMembros(Pv[k], "chuva", ds) || []); return s ? Math.round(s.med) : null; }); });
    const ult = Math.max(...ks.map((k) => val[k].reduce((a, x, i) => (x != null ? i : a), -1))); if (ult < 0) { desenhar("g-s-sem", null, "Sem semanas completas na previsão."); return; }
    const S = sem.slice(0, ult + 1), norm = S.map((ds) => Math.round(C.normalChuva(ds))), estreito = document.getElementById("g-s-sem").clientWidth < 460;
    const o = base({ xAxis: eixoX({ data: S.map((ds) => (estreito ? F.dm(ds[0]) : F.dm(ds[0]) + " a " + F.dm(ds[6]))), axisLabel: { color: COR.t3, fontSize: r * 0.74, interval: 0 } }), yAxis: eixoY((v) => F.n(v), { min: 0 }),
      series: ks.map((k) => ({ name: nomeM(Pv[k]), type: "bar", data: val[k].slice(0, ult + 1), itemStyle: { color: TOM[k], borderRadius: [3, 3, 0, 0] }, barGap: "8%", barCategoryGap: "26%" }))
        .concat([linha("Normal", norm, COR.tinta, { step: "middle", lineStyle: { width: 1.6, type: "dashed", color: COR.tinta }, itemStyle: { color: COR.tinta } })]) });
    o.tooltip.formatter = (ps) => { const i = ps[0].dataIndex; return dica(["<b>" + F.dm(S[i][0]) + " a " + F.dm(S[i][6]) + "</b> · chuva na semana"].concat(ks.map((k) => bolinha(TOM[k]) + nomeM(Pv[k]) + ": <b>" + (val[k][i] == null ? "–" : F.n(val[k][i]) + " mm") + "</b>")).concat(["Normal: " + F.n(norm[i]) + " mm"])); };
    desenhar("g-s-sem", o);
  }
  /** Chuva de cada mês em mm: a normal do mês corrigida pelo desvio que cada modelo do NMME prevê. */
  function simplesMeses(D) {
    const N = D.nmme, hoje = D.hoje, r = rem(); if (!N) { desenhar("g-s-mes", null, "Sem o arquivo do NMME agora."); return; }
    const mm = N.chuva.multimodelo, meses = mm.meses.filter((x) => x >= hoje.slice(0, 7)).slice(0, 7), norm = meses.map((ym) => CFG.normalChuva[+ym.slice(5) - 1]);
    const emMm = (x) => meses.map((ym, i) => { const j = x.meses.indexOf(ym), p = j < 0 ? null : x.desvioPct[j]; return p == null ? null : Math.round(norm[i] * (1 + p / 100)); }), multi = emMm(mm), cada = N.chuva.modelos.map((x) => ({ nome: x.nome, v: emMm(x) }));
    const pontos = []; cada.forEach((x) => x.v.forEach((v, i) => { if (v != null) pontos.push({ value: [i, v], nome: x.nome }); }));
    const o = base({ xAxis: eixoX({ data: meses.map((ym) => MES[+ym.slice(5) - 1] + "\n" + ym.slice(0, 4)), axisLabel: { color: COR.t3, fontSize: r * 0.76, interval: 0, lineHeight: r * 1.05 } }), yAxis: eixoY((v) => F.n(v), { min: 0 }),
      series: [{ name: "★ Multimodelo NMME", type: "bar", data: multi, itemStyle: { color: COR.aifs, borderRadius: [4, 4, 0, 0] }, barMaxWidth: r * 2.6 },
        { name: "Cada modelo", type: "scatter", data: pontos, symbolSize: r * 0.55, itemStyle: { color: COR.tinta, borderColor: "#0A2216", borderWidth: 1.5, opacity: 0.9 }, z: 5 },
        linha("Normal", norm.map((v) => Math.round(v)), COR.tinta, { step: "middle", lineStyle: { width: 1.6, type: "dashed", color: COR.tinta }, itemStyle: { color: COR.tinta }, z: 4 })] });
    o.tooltip.formatter = (ps) => { const i = ps[0].dataIndex; return dica(["<b>" + F.mesAno(meses[i]) + "</b> · chuva estimada no mês", bolinha(COR.aifs) + "★ Multimodelo: <b>" + (multi[i] == null ? "–" : F.n(multi[i]) + " mm") + "</b>"].concat(cada.map((x) => x.nome + ": " + (x.v[i] == null ? "–" : F.n(x.v[i]) + " mm"))).concat(["Normal: " + F.n(norm[i]) + " mm"])); };
    txt("sub-s-mes", "mm por mês = normal do mês × desvio previsto · NMME, emissão de " + F.mesAno(N.emissao));
    desenhar("g-s-mes", o);
  }
  function simplesResumo(D, cd) {
    const Pv = D.prev || {}, hoje = D.hoje, N = D.nmme, M = ENS.map((k) => Pv[k]).find(Boolean) || DET.map((k) => Pv[k]).find(Boolean), it = [];
    const d7 = Array.from({ length: 7 }, (_, i) => C.soma(hoje, i)), d8 = Array.from({ length: 7 }, (_, i) => C.soma(hoje, 7 + i));
    if (M) { const s7 = C.resumo(C.somaMembros(M, "chuva", d7) || []), n7 = C.normalChuva(d7), porDia = d7.map((d) => ({ d, v: central(M, "chuva", d) })).filter((x) => x.v != null), molhados = porDia.filter((x) => x.v >= 5);
      if (s7) it.push(["Chuva em 7 dias", "cerca de <b>" + F.n(s7.med) + " mm</b>, " + (s7.med > n7 * 1.25 ? "acima" : s7.med < n7 * 0.75 ? "abaixo" : "perto") + " do normal para a época (" + F.n(n7) + " mm)."]);
      it.push(["Quando chove", molhados.length ? "os dias com mais chuva são <b>" + molhados.sort((a, b) => b.v - a.v).slice(0, 3).map((x) => F.ds(x.d) + " " + F.dm(x.d) + " (" + F.n(x.v) + " mm)").join(", ") + "</b>." : "nenhum dia com 5 mm ou mais nos próximos 7 dias."]);
      const tx = d7.map((d) => central(M, "tmax", d)).filter((x) => x != null), tn = d7.map((d) => central(M, "tmin", d)).filter((x) => x != null);
      if (tx.length) it.push(["Temperatura", "máximas entre <b>" + F.n(Math.min(...tx)) + " e " + F.n(Math.max(...tx)) + " °C</b>, mínimas entre " + F.n(Math.min(...tn)) + " e " + F.n(Math.max(...tn)) + " °C."]);
      const s2 = C.resumo(C.somaMembros(M, "chuva", d8) || []); if (s2) it.push(["Semana seguinte", "cerca de <b>" + F.n(s2.med) + " mm</b> de " + F.dm(d8[0]) + " a " + F.dm(d8[6]) + " (normal " + F.n(C.normalChuva(d8)) + " mm). Confiança menor."]);
    }
    if (cd && cd.length) { const hH = cd.reduce((t, c) => t + c.hH, 0), hZ = cd.reduce((t, c) => t + c.hZ, 0), dias = cd.filter((c) => c.hH > 0).map((c) => F.ds(c.d) + " " + F.dm(c.d));
      it.splice(Math.min(3, it.length), 0, ["Bem-estar do gado", hH ? "o limite do híbrido deve ser ultrapassado em <b>" + hH + " h</b> nos próximos 7 dias (" + dias.slice(0, 4).join(", ") + (dias.length > 4 ? "…" : "") + "); o do zebu, em " + hZ + " h." : "o calor previsto fica <b>dentro dos limites</b> do híbrido e do zebu nos próximos 7 dias."]); }
    if (N) { const mm = N.chuva.multimodelo, mt = N.temp.multimodelo, i1 = mm.meses.findIndex((m) => m > hoje.slice(0, 7)), tri = (N.tercis.chuva.tri || []).find((t) => t.alvo > hoje.slice(0, 7));
      if (i1 >= 0 && mm.desvioPct[i1] != null) it.push(["Mês que vem", "<b>" + F.mesAno(mm.meses[i1]) + "</b> com chuva " + (mm.desvioPct[i1] > 0 ? "+" : "") + F.n(mm.desvioPct[i1]) + "% sobre o normal" + (mt && mt.anomC[i1] != null ? " e temperatura " + (mt.anomC[i1] > 0 ? "+" : "") + F.n(mt.anomC[i1], 1) + " °C" : "") + "."]);
      if (tri) it.push(["Trimestre " + tri.rotulo, tri.acima + "% de chance de chover acima do normal, " + tri.abaixo + "% de chover abaixo. Sem informação, seria 33% para cada lado."]); }
    it.push(["Quanto confiar", "até 7 dias a previsão é boa; para semanas e meses ela indica só a tendência."]);
    html("t-s-resumo", '<dl class="resumo">' + it.map((x) => "<div><dt>" + x[0] + "</dt><dd>" + x[1] + "</dd></div>").join("") + "</dl>" + (Pv.falhas && Pv.falhas.length ? '<p class="nota-quadro">Sem resposta agora: ' + Pv.falhas.join(", ") + ".</p>" : ""));
  }

  window.Telas = { passado: telaPassado, futuro: telaFuturo, reanimar, redimensionar, contar, F };
})();
