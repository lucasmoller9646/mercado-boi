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
  function telaPassado(D) {
    const O = C.observado(D), S = O.serie, hoje = D.hoje, E = D.est || {}, ontem = C.soma(hoje, -1);
    if (!S.length) { kpis("kpis-passado", [{ rotulo: "Clima observado", valor: null, nota: "sem resposta da estação nem da API pública" }]);
      ["g-p-chuva", "g-p-acum", "g-p-temp", "g-p-horas", "g-p-meses"].forEach((g) => desenhar(g, null, "Sem dados agora.")); html("t-p-dias", ""); return; }
    const dia = (d) => O.mapa.get(d);
    const s7 = C.somaChuva(S, C.soma(hoje, -6), hoje), ym = hoje.slice(0, 7), sMes = C.somaChuva(S, ym + "-01", hoje);
    const normMesTodo = CFG.normalChuva[+ym.slice(5) - 1], normAteHoje = normMesTodo * (+hoje.slice(8)) / C.diasNoMes(ym);
    const s12 = C.somaChuva(S, C.soma(hoje, -364), hoje), norm12 = CFG.normalChuva.reduce((a, b) => a + b, 0);
    let seco = 0, ultima = null; for (let i = S.length - 1; i >= 0; i--) { const x = S[i]; if (x.chuva == null) { if (x.d === hoje) continue; break; } if (x.chuva >= 1) { ultima = x; break; } seco++; }
    const jan7 = S.filter((x) => x.d >= C.soma(hoje, -6) && x.tmax != null), mx = jan7.reduce((a, x) => (!a || x.tmax > a.tmax ? x : a), null), mn = jan7.filter((x) => x.tmin != null).reduce((a, x) => (!a || x.tmin < a.tmin ? x : a), null);
    const ag = E.conectada && E.agora && E.atrasoMin <= CFG.estacao.atrasoMaxMin * 4 ? E.agora : null;
    let agora;
    if (ag) agora = { rotulo: "Agora na estação", valor: ag.temp, dec: 1, un: "°C", destaque: true, nota: "UR " + F.n(ag.ur) + "% · vento " + F.n(ag.vento) + " km/h · " + ag.t.slice(11) };
    else { const H = D.obs.horas, h = hoje + "T" + new Date(Date.now() + CFG.ponto.utc * 3600e3).toISOString().slice(11, 13) + ":00", i = H ? H.h.indexOf(h) : -1;
      agora = i >= 0 ? { rotulo: "Agora (modelo, sem a estação)", valor: H.temp[i], dec: 1, un: "°C", nota: "UR " + F.n(H.ur[i]) + "% · vento " + F.n(H.vento[i]) + " km/h" } : { rotulo: "Agora", valor: null, nota: "estação sem leitura recente" }; }
    const dh = dia(hoje), dOnt = dia(ontem);
    kpis("kpis-passado", [agora,
      { rotulo: "Chuva hoje", valor: dh && dh.chuva, dec: 1, un: "mm", nota: (dh ? NOME_FONTE[dh.fonte] + (dh.parcial ? ", dia em curso" : "") : "sem dado") + " · ontem " + F.mm(dOnt && dOnt.chuva) + " mm" },
      { rotulo: "Chuva em 7 dias", valor: s7.mm, dec: 0, un: "mm", nota: "normal do período " + F.n(C.normalChuva(S.filter((x) => x.d >= C.soma(hoje, -6)).map((x) => x.d))) + " mm" },
      { rotulo: "Chuva em " + MES[+ym.slice(5) - 1] + " até hoje", valor: sMes.mm, dec: 0, un: "mm", delta: sMes.mm != null ? sMes.mm / normAteHoje - 1 : null, deltaTxt: F.pct(sMes.mm / normAteHoje - 1, 0, true),
        nota: "· normal até hoje " + F.n(normAteHoje) + " mm" },
      { rotulo: "Chuva em 12 meses", valor: s12.mm, dec: 0, un: "mm", delta: s12.mm != null ? s12.mm / norm12 - 1 : null, deltaTxt: F.pct(s12.mm / norm12 - 1, 0, true), nota: "· normal " + F.n(norm12) + " mm" },
      { rotulo: "Dias sem chuva", valor: seco, dec: 0, un: seco === 1 ? "dia" : "dias", nota: ultima ? "última de 1 mm ou mais: " + F.dm(ultima.d) + ", " + F.mm(ultima.chuva) + " mm" : "sem chuva na série" },
      { rotulo: "Máxima e mínima em 7 dias", texto: (mx ? F.n(mx.tmax, 1) : "–") + "° / " + (mn ? F.n(mn.tmin, 1) : "–") + "°", nota: (mx ? "máx. " + F.dm(mx.d) : "") + (mn ? " · mín. " + F.dm(mn.d) : "") },
    ]);
    desenharChuvaPassado(D, S); ligarAlterna("alt-p-chuva", "dia", () => desenharChuvaPassado(D, S));
    desenharAcumulado(D, S); desenharTempPassado(D, S); desenharHoras(D); desenharMeses(D, S); tabelaDias(D, S);
  }
  const porFonte = (lista, campo) => ["estacao", "publico"].map((f) => lista.map((x) => (x[campo] != null && (f === "estacao") === (x.fonte === "estacao") ? x[campo] : null)));
  function desenharChuvaPassado(D, S) {
    const m = modo("alt-p-chuva", "dia"), r = rem(), hoje = D.hoje; let cats, itens, normal = null;
    if (m === "dia") { itens = S.filter((x) => x.d >= C.soma(hoje, -59)); cats = itens.map((x) => F.dm(x.d)); txt("sub-p-chuva", "mm por dia, últimos 60 dias"); }
    else { // semanas de 7 dias terminando hoje
      itens = []; for (let k = 25; k >= 0; k--) { const fim = C.soma(hoje, -7 * k), ini = C.soma(fim, -6), ds = S.filter((x) => x.d >= ini && x.d <= fim), com = ds.filter((x) => x.chuva != null);
        if (!com.length) continue; const est = com.filter((x) => x.fonte === "estacao").length; itens.push({ d: fim, ini, chuva: com.reduce((t, x) => t + x.chuva, 0), fonte: est >= 4 ? "estacao" : "om", normal: C.normalChuva(ds.map((x) => x.d)), n: com.length, est }); }
      cats = itens.map((x) => F.dm(x.ini)); normal = itens.map((x) => x.normal); txt("sub-p-chuva", "mm por semana, últimas 26 semanas (rótulo: início da semana)"); }
    const [est, pub] = porFonte(itens, "chuva");
    const o = base({ xAxis: eixoX({ data: cats, axisLabel: { color: COR.t3, fontSize: r * 0.76, interval: m === "dia" ? 6 : 3 } }), yAxis: eixoY((v) => F.n(v), { min: 0 }),
      series: [{ name: "Estação", type: "bar", stack: "c", data: est, itemStyle: { color: COR.estacao, borderRadius: [3, 3, 0, 0] }, barMaxWidth: r * 1.2 },
        { name: "API pública", type: "bar", stack: "c", data: pub, itemStyle: { color: COR.publico, opacity: 0.75, borderRadius: [3, 3, 0, 0] }, barMaxWidth: r * 1.2 }]
        .concat(normal ? [linha("Normal (GPCC)", normal, COR.tinta, { lineStyle: { width: 1.5, type: "dashed", color: COR.t2 }, itemStyle: { color: COR.t2 }, step: "middle" })] : []) });
    o.tooltip.formatter = (ps) => { const x = itens[ps[0].dataIndex]; if (!x) return "";
      return m === "dia" ? dica(["<b>" + F.ds(x.d) + " " + F.dm(x.d) + "</b>", x.chuva == null ? "sem dado" : "Chuva: <b>" + F.mm(x.chuva) + " mm</b>", "Fonte: " + (NOME_FONTE[x.fonte] || "–") + (x.parcial ? " (dia em curso)" : "")])
        : dica(["<b>" + F.dm(x.ini) + " a " + F.dm(x.d) + "</b>", "Chuva: <b>" + F.mm(x.chuva) + " mm</b>", "Normal: " + F.mm(x.normal) + " mm", x.est + " de " + x.n + " dias medidos pela estação"]); };
    desenhar("g-p-chuva", o);
  }
  function desenharAcumulado(D, S) {
    const hoje = D.hoje, ano = hoje.slice(0, 4), r = rem(), dias = []; for (let d = ano + "-01-01"; d <= ano + "-12-31"; d = C.soma(d, 1)) dias.push(d);
    const mapa = new Map(S.map((x) => [x.d, x])); let a = 0, n = 0, b = 0; const atual = [], norm = [], ant = []; let faltas = 0, temAnt = true;
    dias.forEach((d) => { n += CFG.normalChuva[+d.slice(5, 7) - 1] / C.diasNoMes(d.slice(0, 7)); norm.push(Math.round(n));
      if (d <= hoje) { const x = mapa.get(d); if (x && x.chuva != null) a += x.chuva; else faltas++; atual.push(Math.round(a)); } else atual.push(null);
      const da = (+ano - 1) + d.slice(4), y = mapa.get(da); if (y && y.chuva != null) b += y.chuva; else if (da >= S[0].d) { /* falha pontual */ } else temAnt = false; ant.push(Math.round(b)); });
    const o = base({ xAxis: eixoX({ data: dias.map(F.dm), axisLabel: { color: COR.t3, fontSize: r * 0.76, interval: (i) => dias[i].slice(8) === "01", formatter: (v) => MES[+v.slice(3) - 1] } }),
      yAxis: eixoY((v) => F.n(v), { min: 0 }),
      series: [linha("Normal (GPCC 1991–2020)", norm, COR.t2, { lineStyle: { width: 1.5, type: "dashed", color: COR.t2 } }), linha(ano, atual, COR.estacao, { lineStyle: { width: 2.6, color: COR.estacao }, areaStyle: { color: COR.estacao, opacity: 0.12 } })]
        .concat(temAnt ? [linha(String(+ano - 1), ant, COR.gfs, { lineStyle: { width: 1.6, color: COR.gfs } })] : []) });
    o.tooltip.axisPointer = { type: "line", lineStyle: { color: COR.eixo } };
    o.tooltip.formatter = (ps) => { const i = ps[0].dataIndex; return dica(["<b>" + F.dm(dias[i]) + "</b>", atual[i] != null ? bolinha(COR.estacao) + ano + ": <b>" + F.n(atual[i]) + " mm</b>" : "", "Normal: " + F.n(norm[i]) + " mm", temAnt ? bolinha(COR.gfs) + (+ano - 1) + ": " + F.n(ant[i]) + " mm" : "",
      atual[i] != null ? "Diferença para a normal: " + (atual[i] - norm[i] > 0 ? "+" : "") + F.n(atual[i] - norm[i]) + " mm" : ""]); };
    const iH = dias.indexOf(hoje); txt("sub-p-acum", "mm desde 1º de janeiro · hoje " + F.n(atual[iH]) + " contra " + F.n(norm[iH]) + " da normal" + (faltas > 3 ? " · " + faltas + " dias sem dado" : ""));
    desenhar("g-p-acum", o);
  }
  function desenharTempPassado(D, S) {
    const hoje = D.hoje, r = rem(), it = S.filter((x) => x.d >= C.soma(hoje, -89)), N = D.obs.normalTemp;
    const nx = N ? it.map((x) => N.tmaxMes[+x.d.slice(5, 7) - 1]) : null, nn = N ? it.map((x) => N.tminMes[+x.d.slice(5, 7) - 1]) : null;
    const o = base({ xAxis: eixoX({ data: it.map((x) => F.dm(x.d)), axisLabel: { color: COR.t3, fontSize: r * 0.76, interval: 13 } }), yAxis: eixoY((v) => F.n(v) + "°", { scale: true }),
      series: [linha("Máxima", it.map((x) => x.tmax), COR.tmax), linha("Mínima", it.map((x) => x.tmin), COR.tmin)]
        .concat(N ? [linha("Normal do mês (máx. e mín.)", nx, COR.t2, { lineStyle: { width: 1.2, type: "dashed", color: COR.t3 }, itemStyle: { color: COR.t3 }, step: "middle" }), linha("_nmin", nn, COR.t2, { lineStyle: { width: 1.2, type: "dashed", color: COR.t3 }, step: "middle", tooltip: { show: false } })] : []) });
    o.tooltip.axisPointer = { type: "line", lineStyle: { color: COR.eixo } };
    o.tooltip.formatter = (ps) => { const x = it[ps[0].dataIndex]; return dica(["<b>" + F.ds(x.d) + " " + F.dm(x.d) + "</b>", bolinha(COR.tmax) + "Máxima: <b>" + F.n(x.tmax, 1) + " °C</b>" + (x.tmaxH ? " às " + x.tmaxH : ""), bolinha(COR.tmin) + "Mínima: <b>" + F.n(x.tmin, 1) + " °C</b>" + (x.tminH ? " às " + x.tminH : ""),
      N ? "Normal do mês: " + F.n(nx[ps[0].dataIndex], 1) + "° / " + F.n(nn[ps[0].dataIndex], 1) + "°" : "", "Fonte: " + (NOME_FONTE[x.fonte] || "–")]); };
    desenhar("g-p-temp", o);
  }
  function desenharHoras(D) {
    const E = D.est || {}, r = rem(); let H = null, fonte = "";
    if (E.conectada && E.horas && E.horas.length >= 12) { const hs = E.horas.slice(-72); H = { h: hs.map((x) => x.h), temp: hs.map((x) => x.tmed), chuva: hs.map((x) => x.chuva), ur: hs.map((x) => x.ur) }; fonte = "estação"; }
    else if (D.obs.horas) { const O = D.obs.horas, agora = D.hoje + "T" + new Date(Date.now() + CFG.ponto.utc * 3600e3).toISOString().slice(11, 13) + ":00", fim = Math.max(0, O.h.indexOf(agora)), ini = Math.max(0, fim - 71);
      H = { h: O.h.slice(ini, fim + 1), temp: O.temp.slice(ini, fim + 1), chuva: O.chuva.slice(ini, fim + 1), ur: O.ur.slice(ini, fim + 1) }; fonte = "Open-Meteo, até a estação entrar"; }
    if (!H) { desenhar("g-p-horas", null, "Sem dados hora a hora agora."); return; }
    txt("sub-p-horas", "temperatura (°C) e chuva (mm por hora) · " + fonte);
    const rot = H.h.map((h) => h.slice(11, 13) + "h"), o = base({ legend: { show: false },
      grid: [{ left: r * 0.4, right: r * 1.2, top: r * 0.8, height: "52%", containLabel: true }, { left: r * 0.4, right: r * 1.2, top: "66%", bottom: r * 0.3, containLabel: true }],
      xAxis: [eixoX({ data: rot, gridIndex: 0, axisLabel: { show: false } }), eixoX({ data: rot, gridIndex: 1, axisLabel: { color: COR.t3, fontSize: r * 0.76, interval: (i) => H.h[i].slice(11, 13) === "00" || H.h[i].slice(11, 13) === "12", formatter: (v, i) => (H.h[i].slice(11, 13) === "00" ? F.dm(H.h[i].slice(0, 10)) : "12h") } })],
      yAxis: [eixoY((v) => F.n(v) + "°", { gridIndex: 0, scale: true }), eixoY((v) => F.n(v), { gridIndex: 1, min: 0, splitNumber: 2 })],
      series: [linha("Temperatura", H.temp, COR.tmax, { xAxisIndex: 0, yAxisIndex: 0, areaStyle: { color: COR.tmax, opacity: 0.1 } }), { name: "Chuva", type: "bar", data: H.chuva, xAxisIndex: 1, yAxisIndex: 1, itemStyle: { color: COR.estacao, borderRadius: [2, 2, 0, 0] } }],
      axisPointer: { link: [{ xAxisIndex: "all" }] } });
    o.tooltip.formatter = (ps) => { const i = ps[0].dataIndex; return dica(["<b>" + F.dm(H.h[i].slice(0, 10)) + " " + H.h[i].slice(11, 16) + "</b>", bolinha(COR.tmax) + "Temperatura: <b>" + F.n(H.temp[i], 1) + " °C</b>", "Umidade: " + F.n(H.ur[i]) + "%", bolinha(COR.estacao) + "Chuva: <b>" + F.n(H.chuva[i], 1) + " mm</b>"]); };
    desenhar("g-p-horas", o);
  }
  function desenharMeses(D, S) {
    const hoje = D.hoje, r = rem(), mapa = new Map(); S.forEach((x) => { const k = x.d.slice(0, 7), m = mapa.get(k) || { ym: k, mm: 0, n: 0, est: 0 }; if (x.chuva != null) { m.mm += x.chuva; m.n++; if (x.fonte === "estacao") m.est++; } mapa.set(k, m); });
    const ms = [...mapa.values()].filter((m) => m.n >= Math.min(25, C.diasNoMes(m.ym) - 3) || m.ym === hoje.slice(0, 7)).slice(-24);
    const norm = ms.map((m) => CFG.normalChuva[+m.ym.slice(5) - 1]), cur = hoje.slice(0, 7);
    const o = base({ xAxis: eixoX({ data: ms.map((m) => F.mesAno(m.ym)), axisLabel: { color: COR.t3, fontSize: r * 0.74, interval: 2 } }), yAxis: eixoY((v) => F.n(v), { min: 0 }),
      series: [{ name: "Chuva do mês", type: "bar", data: ms.map((m) => ({ value: Math.round(m.mm), itemStyle: { color: m.est >= 15 ? COR.estacao : COR.publico, opacity: m.ym === cur ? 0.55 : m.est >= 15 ? 1 : 0.8 } })), itemStyle: { color: COR.publico, borderRadius: [4, 4, 0, 0] }, barMaxWidth: r * 1.6 },
        { name: "Normal (GPCC)", type: "scatter", data: norm, symbol: "rect", symbolSize: [r * 1.5, 3], itemStyle: { color: COR.tinta }, z: 5 }] });
    o.tooltip.formatter = (ps) => { const m = ms[ps[0].dataIndex], nm = norm[ps[0].dataIndex]; return dica(["<b>" + F.mesAno(m.ym) + (m.ym === cur ? " (em curso)" : "") + "</b>", "Chuva: <b>" + F.n(m.mm) + " mm</b>", "Normal: " + F.n(nm) + " mm (" + F.pct(m.mm / nm - 1, 0, true) + ")", m.est ? m.est + " dias medidos pela estação" : "API pública"]); };
    desenhar("g-p-meses", o);
  }
  function tabelaDias(D, S) {
    const it = S.slice(-14).reverse();
    html("t-p-dias", '<table class="conta clima"><thead><tr><th>Dia</th><th>Chuva<small>mm</small></th><th>Máx.<small>°C</small></th><th>Mín.<small>°C</small></th><th>UR<small>%</small></th><th>Fonte</th></tr></thead><tbody>' +
      it.map((x) => "<tr><th>" + F.ds(x.d) + " " + F.dm(x.d) + (x.parcial ? " <small>em curso</small>" : "") + "</th><td" + (x.chuva >= 1 ? ' class="forte"' : "") + ">" + (x.chuva == null ? "–" : F.n(x.chuva, 1)) + "</td><td>" + F.n(x.tmax, 1) + "</td><td>" + F.n(x.tmin, 1) + "</td><td>" + F.n(x.ur) +
        '</td><td class="fonte ' + (x.fonte || "") + '">' + (x.fonte === "estacao" ? "● estação" : x.fonte ? "○ " + NOME_FONTE[x.fonte] : "–") + "</td></tr>").join("") + "</tbody></table>" +
      '<p class="nota-quadro">● medido pela estação Ambient Weather do confinamento (dia com pelo menos ' + CFG.estacao.minLeituras + " das 288 leituras). ○ estimado para o ponto pela API pública, nos dias sem a estação.</p>");
  }

  // ================================================================== TELA — FUTURO
  const ENS = ["ifsEns", "aifsEns", "gefs"], DET = ["ifs", "aifs", "gfs"], TODOS = ["ifs", "aifs", "gfs", "ifsEns", "aifsEns", "gefs"];
  const nomeM = (M) => (M.estrela ? "★ " : "") + M.nome;
  const corM = (M) => COR[M.familia];
  function telaFuturo(D) {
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

  window.Telas = { passado: telaPassado, futuro: telaFuturo, reanimar, redimensionar, contar, F };
})();
