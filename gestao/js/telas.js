/* Gestão do Gado — contas e desenho das oito telas. As contas que dependem do período e da fazenda são feitas aqui;
   as conciliações (o que saiu × o que chegou) já vêm prontas do servidor para 30, 60 e 90 dias. */
(function () {
  "use strict";
  const COR = { ent: "#338ced", sai: "#e76624", evitable: "#ef5b4c", inevitable: "#e6a23c", desconocida: "#9aa8a0", sigor: "#338ced", cp: "#e76624", manejo: "#2FA866", verde: "#2FA866",
    compra: "#338ced", interno: "#00a888", abate: "#e76624", tinta: "#EAF2EC", t2: "rgba(234,242,236,.74)", t3: "rgba(234,242,236,.5)", grade: "rgba(255,255,255,.07)", eixo: "rgba(255,255,255,.2)",
    rampa: ["#274a38", "#2f7a4d", "#8fbf5a", "#e6c34e", "#e78b36", "#d9432f"] };
  const CFAZ = { "Ypoti": "#e76624", "Lusipar": "#338ced", "Bella Vista": "#00a888", "Ybypora": "#e6a23c", "La Esperanza": "#9887ef", "Santa Clara": "#e24d8b", "Cerro Memby": "#8fbf5a", "Oro Verde": "#9dc8f7", "Santa Maria": "#9aa8a0" };
  const CLASSE = { evitable: "Evitável (sanitária)", inevitable: "Inevitável", desconocida: "Desconhecida" };
  const META = [1.1, 1.3], MES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
  const NOME = { "Ybypora": "Yby Porã", "Santa Maria": "Santa María" }, nm = (f) => NOME[f] || f;
  const nf = (d) => new Intl.NumberFormat("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });
  const n = (v, d) => (v == null || !isFinite(v) ? "–" : nf(d || 0).format(v)), sn = (v, d) => (v > 0 ? "+" : "") + n(v, d);
  const esc = (t) => String(t == null ? "" : t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const titulo = (t) => String(t || "").toLowerCase().replace(/(^|[\s.])\S/g, (c) => c.toUpperCase());
  const dm = (iso) => (iso ? iso.slice(8, 10) + "/" + iso.slice(5, 7) : "–"), ma = (iso) => MES[+iso.slice(5, 7) - 1] + "/" + iso.slice(2, 4);
  const DIA = 864e5, dt = (iso) => Date.parse(iso + "T12:00:00Z"), iso = (t) => new Date(t).toISOString().slice(0, 10), somaDia = (i, k) => iso(dt(i) + k * DIA);
  const $ = (id) => document.getElementById(id), rem = () => parseFloat(getComputedStyle(document.documentElement).fontSize) || 14;
  const soma = (l, f) => l.reduce((t, x) => t + (f ? f(x) : x), 0);
  const conta = (l, k, v) => { const m = new Map(); l.forEach((x) => m.set(k(x), (m.get(k(x)) || 0) + (v ? v(x) : 1))); return m; };
  const ordem = (m) => [...m].sort((a, b) => b[1] - a[1]);
  const graficos = {}, opcoes = {}, mapas = {};
  let J = null, E = { dias: 30, faz: "", mov: "sem", log: "tudo", conf: "compras" };

  // ------------------------------------------------------------------ base dos gráficos (a mesma dos outros painéis)
  function base(extra) {
    const r = rem();
    return Object.assign({ backgroundColor: "transparent", textStyle: { color: COR.t2, fontFamily: getComputedStyle(document.body).fontFamily, fontSize: r * 0.82 }, animationDuration: 900, animationEasing: "cubicOut",
      grid: { left: r * 0.4, right: r * 1.2, top: r * 2.4, bottom: r * 0.3, containLabel: true },
      legend: { top: 0, left: 0, itemWidth: r * 1.1, itemHeight: r * 0.5, itemGap: r * 0.9, icon: "roundRect", textStyle: { color: COR.t2, fontSize: r * 0.8 }, inactiveColor: COR.t3 },
      tooltip: { trigger: "axis", confine: true, backgroundColor: "rgba(10,28,19,.96)", borderColor: "rgba(255,255,255,.18)", borderWidth: 1, textStyle: { color: COR.tinta, fontSize: r * 0.82 }, axisPointer: { type: "shadow", shadowStyle: { color: "rgba(255,255,255,.05)" } }, extraCssText: "border-radius:12px;box-shadow:0 12px 32px rgba(0,0,0,.4)" } }, extra || {});
  }
  const eixoC = (data, x) => Object.assign({ type: "category", data, axisLine: { lineStyle: { color: COR.eixo } }, axisTick: { show: false }, axisLabel: { color: COR.t3, fontSize: rem() * 0.76, hideOverlap: true } }, x || {});
  const eixoV = (x) => Object.assign({ type: "value", axisLine: { show: false }, axisTick: { show: false }, splitNumber: 4, axisLabel: { color: COR.t3, fontSize: rem() * 0.76, formatter: (v) => n(Math.abs(v), Math.abs(v) % 1 ? 1 : 0) }, splitLine: { lineStyle: { color: COR.grade } } }, x || {});
  const nomesY = (d) => eixoC(d, { inverse: true, axisLine: { show: false }, axisLabel: { color: COR.t2, fontSize: rem() * 0.8, hideOverlap: false, interval: 0 } });
  const barra = (name, data, cor, x) => Object.assign({ name, type: "bar", data, itemStyle: { color: cor, borderRadius: 3 }, barMaxWidth: rem() * 1.5, barGap: "12%" }, x || {});
  const linha = (name, data, cor, x) => Object.assign({ name, type: "line", data, showSymbol: false, symbol: "circle", symbolSize: 7, lineStyle: { width: 2, color: cor }, itemStyle: { color: cor }, connectNulls: false, emphasis: { focus: "series" } }, x || {});
  const rot = (fmt, x) => Object.assign({ show: true, position: "right", color: COR.t2, fontSize: rem() * 0.76, formatter: fmt }, x || {});
  function desenhar(id, o, vazio) {
    const el = $("g-" + id); if (!el) return; const av = el.parentElement.querySelector(".vazio");
    if (!o) { if (graficos[id]) { graficos[id].dispose(); delete graficos[id]; delete opcoes[id]; } el.hidden = true; av.hidden = false; av.textContent = vazio || "Nada no período."; return; }
    el.hidden = false; av.hidden = true; if (!graficos[id]) graficos[id] = echarts.init(el, null, { renderer: "canvas" });
    ajustarLegenda(el, o); opcoes[id] = o; graficos[id].resize(); graficos[id].setOption(o, true);
  }
  function ajustarLegenda(el, o) {
    if (!o.legend || o.legend.show === false || !o.grid || typeof o.grid.top !== "number") return;
    const r = rem(), larg = o.series.reduce((t, s) => t + s.name.length * r * 0.47 + r * 2.6, 0); o.grid.top += (Math.max(1, Math.ceil(larg / Math.max(120, el.clientWidth - r))) - 1) * r * 1.5;
  }
  const sub = (id, t) => { const e = $("s-" + id); if (e) e.textContent = t; };
  function kpis(tela, l) {
    $("k-" + tela).innerHTML = l.map((k) => '<div class="kpi vidro' + (k.ruim ? " ruim" : k.destaque ? " destaque" : "") + '"><span class="r">' + k.r + '</span><b class="v' + (k.texto ? " texto" : "") + '">' + k.v + (k.un ? "<small>" + k.un + "</small>" : "") + '</b><span class="nt" title="' + esc(String(k.n || "").replace(/<[^>]+>/g, "")) + '">' + (k.n || "") + "</span></div>").join("");
  }
  const tabela = (id, cab, linhas, nota) => { $(id).innerHTML = linhas.length ? '<table class="conta g"><thead><tr>' + cab.map((c) => "<th" + (c[0] === "<" ? ' class="esq">' + c.slice(1) : ">" + c) + "</th>").join("") + "</tr></thead><tbody>" + linhas.join("") + "</tbody></table>" + (nota ? '<p class="nota-tab">' + nota + "</p>" : "") : '<p class="vazio" style="position:static;padding:2rem">Nada no período.</p>'; };
  const luz = (s) => '<i class="luz-s s-' + s + '"></i>';

  // ------------------------------------------------------------------ recortes
  const ini = () => somaDia(J.hoje, 1 - E.dias), noPer = (d) => d >= ini() && d <= J.hoje, naFaz = (f) => !E.faz || f === E.faz;
  const ATIVAS = () => J.fazendas.filter((f) => f !== "Cafetalera" && f !== "Santa Maria" && f !== "Oro Verde");
  const lista = () => (E.faz ? [E.faz] : ATIVAS());
  const onde = () => (E.faz ? nm(E.faz) : "todas as fazendas");
  const jan = () => J.jan[E.dias];
  const fimMes = (d) => somaDia(d, 1).slice(8) === "01";
  /* últimos k meses com dado do pacote (o mês corrente entra quando o pacote já passou do dia 5) */
  const meses = (k) => { const b = J.pacote || J.hoje, l = []; let [a, m] = [+b.slice(0, 4), +b.slice(5, 7) - (+b.slice(8, 10) > 5 ? 0 : 1)]; for (let i = 0; i < k; i++) { if (m < 1) { m += 12; a--; } l.unshift(a + "-" + String(m).padStart(2, "0")); m--; } return l; };
  /* observações sobre as fontes: vêm no pacote privado, nunca escritas aqui */
  const nota = (k) => ((J.cfg && J.cfg.notas) || {})[k] || "";
  /* rebanho médio do período: último fechamento conhecido de cada dia (ControlPasto + confinamento próprio) */
  function rebanho(f, d0, d1) {
    const s = J.cp[f] ? J.pt.map((d, i) => [d, J.cp[f][i]]).filter((x) => x[1] != null) : (J.lot[f] || []).map((x) => [x[0], x[1]]); if (!s.length) return 0;
    let t = 0, k = 0; for (let d = dt(d0); d <= dt(d1); d += DIA) { const i = iso(d); let v = s[0][1]; for (const x of s) if (x[0] <= i) v = x[1]; t += v; k++; } return t / Math.max(k, 1);
  }
  /* animais medicados a cada mil cabeças por mês; "alto" = mais que o dobro da fazenda do meio */
  function medicados() {
    Object.keys(J.jan).forEach((k) => { const l = J.jan[k].morbidade, dias = +k, d0 = somaDia(J.hoje, 1 - dias);
      l.forEach((x) => { x.dias = dias; x.rebanho = rebanho(x.fazenda, d0, J.hoje); x.taxa = x.rebanho ? x.tratados / x.rebanho * 1000 * 30 / dias : 0; });
      const t = l.map((x) => x.taxa).filter((v) => v > 0).sort((a, b) => a - b), ref = t.length ? t[Math.floor(t.length / 2)] : 0;
      l.forEach((x) => { x.st = !x.tratados ? "zero" : x.taxa > 2 * ref ? "alto" : "normal"; }); });
  }
  const mortes = (f) => J.mortes.filter((m) => (!f || m[1] === f) && m[3] !== "no_muerte" && noPer(m[0]));
  /* % ao ano = mortes ÷ rebanho médio × 365 ÷ dias; antes do primeiro lançamento da fazenda o app não media nada */
  function taxa(f) {
    const d0 = J.prim[f] && J.prim[f] > ini() ? J.prim[f] : ini(), dias = (dt(J.hoje) - dt(d0)) / DIA + 1, reb = rebanho(f, d0, J.hoje), m = soma(mortes(f), (x) => x[6]);
    const sis = soma(J.msis.filter((x) => x[1] === f && x[0] >= d0 && x[0] <= J.hoje), (x) => x[2]);
    return { f, dias, reb, m, sis, pct: reb ? m / reb * 36500 / dias : null, esp: META.map((v) => reb * v / 100 * dias / 365) };
  }
  const geral = (l) => { const t = l.map(taxa).filter((x) => x.reb > 0), cd = soma(t, (x) => x.reb * x.dias); return cd ? soma(t, (x) => x.m) / cd * 36500 : null; };
  const estTaxa = (x) => (x.pct == null ? "nada" : x.m > x.esp[1] + 2 * Math.sqrt(x.esp[1]) ? "ruim" : x.pct > META[1] ? "olha" : "ok");
  function semanas() { const b = []; let f = J.hoje; while (f >= ini()) { const a = somaDia(f, -6); b.unshift([a < ini() ? ini() : a, f]); f = somaDia(a, -1); } return b; }
  const rotSem = (s) => s.map((x) => dm(x[0]));
  const nosDias = (l, a, b, d) => l.filter((x) => x[d || 0] >= a && x[d || 0] <= b);
  const fechado = { ok: "ok", quase: "ok", rascunho: "olha", caminho: "nada", dif: "ruim", faltou: "ruim", semsaida: "olha" };
  const ST = { ok: "bateu", quase: "bateu (±2)", rascunho: "em rascunho", caminho: "a caminho", dif: "não bate", faltou: "sem chegada", semsaida: "sem saída" };
  const selo = (s, t) => '<span class="selo ' + fechado[s] + '">' + (t || ST[s]) + "</span>";
  const confere = { compras: (x) => !E.faz || x.destino === E.faz || x.onde.includes(E.faz), saidas: (x) => !E.faz || x.origem.includes(E.faz) || x.destino.includes(E.faz) };
  const pend = (l) => l.filter((x) => x.st === "faltou" || x.st === "dif" || x.st === "semsaida");
  const dif = (f) => { const s = J.sigor[f], c = J.cp[f]; return s && c ? c[c.length - 1] - s[s.length - 1] : null; };
  const ultimo = (a) => a[a.length - 1];

  // ------------------------------------------------------------------ 1. resumo
  function resumo() {
    const fs = lista(), T = fs.map(taxa), cs = E.faz ? fs : Object.keys(J.cp), tot = soma(cs, (f) => (J.cp[f] ? ultimo(J.cp[f]) : rebanho(f, J.hoje, J.hoje))), D = cs.map(dif).filter((v) => v != null), m = mortes(E.faz), g = geral(fs);
    const mv = J.mov.filter((x) => noPer(x[0]) && naFaz(x[1])), ent = soma(mv.filter((x) => x[2] === "E"), (x) => x[4]), sai = soma(mv.filter((x) => x[2] === "S"), (x) => x[4]);
    const pc = pend(jan().compras.filter(confere.compras)), ps = pend(jan().saidas.filter(confere.saidas));
    kpis("resumo", [{ r: "Cabeças · controle interno", v: n(tot), n: E.faz && !J.cp[E.faz] ? "ControlPasto" : (E.faz ? "pasto e confinamento próprio · " + dm(ultimo(J.pt)) : "em " + dm(ultimo(J.pt)) + " · sem Cerro Memby (" + n(rebanho("Cerro Memby", J.hoje, J.hoje)) + ")"), destaque: 1 }, { r: "Diferença para o SIGOR", v: D.length ? sn(soma(D)) : "–", n: D.length ? "controle interno − SENACSA" : "sem relatório SIGOR" },
      { r: "Mortes no período", v: n(soma(m, (x) => x[6])), n: n(m.filter((x) => x[3] === "evitable").length) + " evitáveis · " + n(m.filter((x) => x[3] === "desconocida").length) + " sem causa" },
      { r: "Mortandade ao ano", v: n(g, 1) + "%", n: "meta 1,1 a 1,3%", ruim: g > META[1] }, { r: "Entraram", v: n(ent), un: "cab.", n: "compras e chegadas de outra fazenda" }, { r: "Saíram", v: n(sai), un: "cab.", n: "abate e envios entre fazendas" },
      { r: "Não bate", v: n(pc.length + ps.length), n: pc.length + " compras · " + ps.length + " envios entre fazendas", ruim: pc.length + ps.length > 0 }]);
    const mb = new Map(jan().morbidade.map((x) => [x.fazenda, x])), fz = new Map(jan().fazendas.map((x) => [x.fazenda, x]));
    tabela("tb-sem", ["Fazenda", "Cabeças", "× SIGOR", "Mortes", "% ao ano", "Tratados", "Último lançamento", "Não bate"], fs.map((f, i) => {
      const t = T[i], d = dif(f), s = J.sigor[f] && ultimo(J.sigor[f]), pd = d == null ? null : Math.abs(d) / Math.max(s, 1), z = fz.get(f) || {}, q = pend(jan().compras.filter((x) => x.onde.includes(f) || (!x.onde && x.destino === f))).length + pend(jan().saidas.filter((x) => x.origem.includes(f) || x.destino.includes(f))).length, b = mb.get(f) || {};
      return '<tr data-faz="' + f + '"><th>' + nm(f) + "</th><td>" + n(J.cp[f] ? ultimo(J.cp[f]) : t.reb) + "</td><td>" + luz(d == null ? "nada" : pd <= 0.01 ? "ok" : pd <= 0.05 ? "olha" : "ruim") + (d == null ? "–" : sn(d)) + "</td><td>" + n(t.m) + "</td><td>" + luz(estTaxa(t)) + (t.pct == null ? "–" : n(t.pct, 1) + "%") + "</td><td>" + luz(!b.tratados ? (t.m ? "ruim" : "olha") : b.st === "alto" ? "olha" : "ok") + n(b.tratados || 0) + "</td><td>" + luz(z.sem == null ? "nada" : z.sem >= 8 ? "ruim" : z.sem >= 4 ? "olha" : "ok") + (z.sem == null ? "nunca" : z.sem <= 0 ? "hoje" : z.sem === 1 ? "ontem" : "há " + z.sem + " dias") + "</td><td>" + luz(q ? (q > 3 ? "ruim" : "olha") : "ok") + n(q) + "</td></tr>";
    }), "Toque numa fazenda para ver só ela em todas as telas. <b>Tratados</b> em vermelho: teve morte e nenhum animal medicado foi lançado.");
    // o que olhar primeiro
    const L = [];
    T.filter((t) => estTaxa(t) === "ruim").sort((a, b) => b.pct - a.pct).forEach((t) => L.push(["ruim", "mort", nm(t.f) + ": mortandade em " + n(t.pct, 1) + "% ao ano", n(t.m) + " mortes em " + t.dias + " dias; o esperado era até " + n(t.esp[1], 0)]));
    const semPar = ps.filter((x) => x.st === "faltou"); if (semPar.length) { const o = ordem(conta(semPar, (x) => nm(x.origem) + " → " + nm(x.destino), (x) => x.saiu))[0]; L.push(["ruim", "log", n(soma(semPar, (x) => x.saiu)) + " cabeças saíram e não têm chegada lançada", "a maior parte: " + o[0] + ", " + n(o[1]) + " cabeças"]); }
    const cF = pc.filter((x) => x.st === "faltou"); if (cF.length) L.push(["ruim", "log", cF.length + (cF.length > 1 ? " compras" : " compra") + " sem chegada no app", n(soma(cF, (x) => x.comprado)) + " cabeças; a mais antiga é de " + dm(cF.reduce((a, x) => (x.data < a ? x.data : a), "9999"))]);
    fs.forEach((f) => { const z = fz.get(f); if (z && z.sem >= 8) L.push(["ruim", "uso", nm(f) + ": " + z.sem + " dias sem lançar nada", "último lançamento em " + dm(z.ultimo)]); });
    T.filter((t) => t.sis > t.m * 1.2 && t.sis - t.m >= 5).forEach((t) => L.push(["olha", "mort", nm(t.f) + ": mortes fora do app", "os outros sistemas têm " + n(t.sis) + " mortes e o app " + n(t.m)]));
    fs.forEach((f) => { const d = dif(f), s = J.sigor[f] && ultimo(J.sigor[f]); if (d != null && Math.abs(d) >= 200) L.push(["olha", "estoque", nm(f) + ": " + sn(d) + " cabeças × SIGOR", n(ultimo(J.cp[f])) + " no controle interno e " + n(s) + " no SENACSA"]); });
    fs.forEach((f) => { const b = mb.get(f), t = T.find((x) => x.f === f); if (b && !b.tratados && t.m >= 3) L.push(["olha", "san", nm(f) + ": nenhum medicamento lançado", "apesar de " + n(t.m) + " mortes no período"]); });
    const pr = new Map((J.pessoas || []).map((p) => [p.nome, p])), rv = [...pr.values()].filter((p) => p.rasc_velhos >= 10 && (!E.faz || (p.estancias || "").includes(E.faz))).sort((a, b) => b.rasc_velhos - a.rasc_velhos)[0];
    if (rv) L.push(["olha", "uso", titulo(rv.nome) + ": " + rv.rasc_velhos + " rascunhos parados", "registros começados há mais de 2 dias e nunca enviados"]);
    $("tb-olha").innerHTML = L.length ? '<ul class="lista">' + L.map((x) => '<li data-ir="' + x[1] + '">' + luz(x[0]) + "<div><b>" + esc(x[2]) + '</b><br><span class="d">' + esc(x[3]) + "</span></div></li>").join("") + "</ul>" : '<p class="vazio" style="position:static;padding:2rem">Nada fora do esperado neste recorte.</p>';
    serieEstoque("rest", 1);
    mortesSemana("rmort"); movSerie("rmov", "sem", 1);
  }
  function serieEstoque(id, curto) {
    const fs = E.faz ? [E.faz] : Object.keys(J.sigor), pts = J.pt.map((d, i) => i).filter((i) => i === J.pt.length - 1 || fimMes(J.pt[i]));
    if (E.faz && !J.sigor[E.faz]) return desenhar(id, null, "Cerro Memby não tem relatório SIGOR da Rural.");
    const val = (o, i) => { let t = 0, k = 0; for (const f of fs) { const a = J.sigor[f][i], b = J.cp[f][i]; if (a == null || b == null) continue; t += o[f][i]; k++; } return k ? t : null; };
    const um = (i) => (i === J.pt.length - 1 ? dm(J.pt[i]) : ma(J.pt[i]));
    desenhar(id, base({ xAxis: eixoC(pts.map(um), { boundaryGap: false }), yAxis: eixoV({ scale: true }), tooltip: Object.assign(base().tooltip, { formatter: (p) => "<b>" + p[0].name + "</b><br>" + p.map((x) => x.marker + x.seriesName + ": " + n(x.value)).join("<br>") + (p.length > 1 && p[0].value != null ? "<br>Diferença: " + sn(p[1].value - p[0].value) : "") }),
      series: [linha("SIGOR (SENACSA)", pts.map((i) => val(J.sigor, i)), COR.sigor, { showSymbol: !curto }), linha("Controle interno", pts.map((i) => val(J.cp, i)), COR.cp, { showSymbol: !curto })] }));
  }
  function mortesSemana(id) {
    const s = semanas(), m = mortes(E.faz); if (!m.length) return desenhar(id, null, "Nenhuma morte lançada no período.");
    desenhar(id, base({ xAxis: eixoC(rotSem(s)), yAxis: eixoV({ minInterval: 1 }), series: Object.keys(CLASSE).map((c) => barra(CLASSE[c], s.map((x) => soma(nosDias(m, x[0], x[1]).filter((y) => y[3] === c), (y) => y[6])), COR[c], { stack: "m", itemStyle: { color: COR[c], borderRadius: 0, borderColor: "#10261a", borderWidth: 1 } })) }));
  }

  // ------------------------------------------------------------------ 2. mortandade
  function mort() {
    const fs = lista(), T = fs.map(taxa), m = mortes(E.faz), tot = soma(m, (x) => x[6]), q = (c) => soma(m.filter((x) => x[3] === c), (x) => x[6]), g = geral(fs), pc = (v) => (tot ? n(v / tot * 100) + "% das mortes" : "");
    const pior = T.slice().filter((x) => x.pct != null).sort((a, b) => b.pct - a.pct)[0], fora = J.mortes.filter((x) => x[3] === "no_muerte" && noPer(x[0]) && naFaz(x[1])).length;
    kpis("mort", [{ r: "Mortes em " + E.dias + " dias", v: n(tot), n: n(m.filter((x) => x[7]).length) + " ainda em rascunho", destaque: 1 }, { r: "Ao ano, sobre o rebanho", v: n(g, 1) + "%", n: "meta 1,1 a 1,3%", ruim: g > META[1] }, { r: "Evitáveis (sanitárias)", v: n(q("evitable")), n: pc(q("evitable")) }, { r: "Inevitáveis", v: n(q("inevitable")), n: pc(q("inevitable")) },
      { r: "Sem causa conhecida", v: n(q("desconocida")), n: pc(q("desconocida")) }, E.faz ? { r: "Esperado no período", v: n(T[0].esp[0], 0) + " a " + n(T[0].esp[1], 0), n: "pela meta, com " + n(T[0].reb) + " cabeças" } : { r: "Fazenda mais alta", v: pior ? nm(pior.f) : "–", texto: 1, n: pior ? n(pior.pct, 1) + "% ao ano · " + n(pior.m) + " mortes" : "" }, { r: "Fora da conta", v: n(fora), n: "faena interna e abigeo" }]);
    const TT = ATIVAS().map(taxa), o = TT.filter((x) => x.pct != null).sort((a, b) => b.pct - a.pct);
    sub("taxa", "mortes ÷ rebanho médio, projetado para um ano · faixa clara: meta de 1,1 a 1,3%");
    desenhar("taxa", base({ legend: { show: false }, grid: { left: rem() * 0.4, right: rem() * 5.5, top: rem() * 0.4, bottom: rem() * 0.3, containLabel: true }, xAxis: eixoV({ axisLabel: { color: COR.t3, fontSize: rem() * 0.76, formatter: (v) => n(v, v % 1 ? 1 : 0) + "%" } }), yAxis: nomesY(o.map((x) => nm(x.f))),
      tooltip: Object.assign(base().tooltip, { formatter: (p) => { const x = o[p[0].dataIndex]; return "<b>" + nm(x.f) + "</b><br>" + n(x.m) + " mortes em " + x.dias + " dias<br>rebanho médio " + n(x.reb) + "<br>esperado " + n(x.esp[0], 1) + " a " + n(x.esp[1], 1) + "<br>outros sistemas: " + n(x.sis) + " mortes"; } }),
      series: [barra("Taxa", o.map((x) => ({ value: x.pct, itemStyle: { color: { ruim: COR.evitable, olha: COR.inevitable, ok: COR.verde, nada: COR.desconocida }[estTaxa(x)], opacity: !E.faz || E.faz === x.f ? 1 : 0.3 } })), COR.verde, { label: rot((p) => n(p.value, 1) + "%  (" + n(o[p.dataIndex].m) + ")"), markArea: { silent: true, itemStyle: { color: "rgba(234,242,236,.2)" }, data: [[{ xAxis: META[0] }, { xAxis: META[1] }]] } })] }));
    const c = ordem(conta(m.filter((x) => x[2]), (x) => x[2] + "|" + x[3], (x) => x[6])).slice(0, 9), sem = soma(m.filter((x) => !x[2]), (x) => x[6]);
    sub("causas", sem ? n(sem) + " registros ainda sem causa preenchida" : "pela causa informada no app");
    desenhar("causas", c.length ? base({ legend: { show: false }, grid: { left: rem() * 0.4, right: rem() * 2.4, top: rem() * 0.2, bottom: 0, containLabel: true }, xAxis: eixoV({ show: false }), yAxis: nomesY(c.map((x) => x[0].split("|")[0])), series: [barra("Mortes", c.map((x) => ({ value: x[1], itemStyle: { color: COR[x[0].split("|")[1]] } })), COR.verde, { label: rot((p) => n(p.value)) })] }) : null);
    sub("mserie", onde()); mortesSemana("mserie");
    tabela("tb-mort", ["Fazenda", "App", "Esperado", "Outros sist."], TT.map((t) => '<tr data-faz="' + t.f + '"><th>' + luz(estTaxa(t)) + nm(t.f) + "</th><td><b>" + n(t.m) + "</b></td><td>" + n(t.esp[0], 0) + "–" + n(t.esp[1], 0) + "</td><td>" + n(t.sis) + "</td></tr>"), "Outros sistemas: ControlPasto e, na Ypoti, Bovino.OS do gado próprio. " + nota("mort"));
    const pts = m.filter((x) => x[4] != null), g3 = { evitable: 1, inevitable: 1, desconocida: 1 };
    sub("mapam", pts.length + " de " + m.length + " registros têm localização · um ponto por registro");
    $("lg-mort").innerHTML = Object.keys(g3).map((k) => '<span><i style="background:' + COR[k] + '"></i>' + CLASSE[k] + "</span>").join("");
    mapa("mp-mort", (L, cam) => { contornos(L, cam, E.faz ? [E.faz] : ATIVAS()); pts.forEach((x) => L.circleMarker([x[4], x[5]], { radius: E.faz ? 6 : 4.5, color: "#0b1f15", weight: 1.2, fillColor: COR[x[3]], fillOpacity: 0.95 }).bindTooltip("<b>" + esc(x[2] || "Sem causa") + "</b><br>" + nm(x[1]) + (x[8] ? " · pasto " + esc(x[8]) : "") + "<br>" + dm(x[0]) + (x[7] ? " · rascunho" : "")).addTo(cam)); }, E.faz ? limites([E.faz]) : limites(ATIVAS()));
  }

  // ------------------------------------------------------------------ 3. estoque
  function estoque() {
    const fs = E.faz ? [E.faz] : J.fazendas.filter((f) => J.sigor[f] || f === "Cerro Memby"), cs = fs.filter((f) => J.sigor[f]), S = soma(cs, (f) => ultimo(J.sigor[f])), C = soma(cs, (f) => ultimo(J.cp[f])), M = soma(fs, (f) => J.manejo[f] || 0);
    const iA = J.pt.findLastIndex((d, i) => i < J.pt.length - 1 && fimMes(d)), ANT = J.pt[iA];
    const cf = (k) => soma(J.conf.filter((x) => x.k === k), (x) => x.cab), cn = soma(cs, (f) => J.cp[f][iA]), sn2 = soma(cs, (f) => J.sigor[f][iA]);
    kpis("estoque", [{ r: "SIGOR (SENACSA)", v: cs.length ? n(S) : "–", n: cs.length ? sn(S - sn2) + " desde " + dm(ANT) : "sem relatório", destaque: 1 }, { r: "Controle interno", v: cs.length ? n(C) : n(rebanho(E.faz, J.hoje, J.hoje)), n: cs.length ? sn(C - cn) + " desde " + dm(ANT) : "ControlPasto", destaque: 1 }, { r: "Diferença", v: cs.length ? sn(C - S) : "–", n: cs.length ? sn((C - S) / S * 100, 1) + "% do SIGOR" : "" },
      { r: "Identificados no manejo", v: n(M), n: "animais com botão já lido" }, { r: "Cobertura do manejo", v: n(M / Math.max(C || rebanho(E.faz, J.hoje, J.hoje), 1) * 100) + "%", n: "do controle interno" }, { r: "Confinamento próprio", v: n(cf("Próprio")), n: "cabeças tratadas em " + dm(nota("conf_em") || J.pacote) }, { r: "Boitel e parceria", v: n(cf("Boitel") + cf("Parceria")), n: "não entra no estoque próprio" }]);
    sub("fontes", "SIGOR e controle interno em " + dm(ultimo(J.pt)) + " · manejo em " + dm(J.pacote) + " · SIGOR é o sistema do SENACSA, por isso os dois são a mesma coluna");
    const L = fs.map((f) => { const s = J.sigor[f] ? ultimo(J.sigor[f]) : null, c = J.cp[f] ? ultimo(J.cp[f]) : Math.round(rebanho(f, J.hoje, J.hoje)), p = ultimo(J.lot[f] || [[0, 0]])[1], d = s == null ? null : c - s, mm = J.manejo[f] || 0;
      return '<tr data-faz="' + f + '"><th>' + nm(f) + "</th><td>" + n(s) + "</td><td>" + n(c) + "</td><td>" + (d == null ? luz("nada") + "–" : luz(Math.abs(d) <= s * 0.01 || Math.abs(d) < 40 ? "ok" : Math.abs(d) <= s * 0.05 ? "olha" : "ruim") + sn(d)) + "</td><td>" + (d == null || !s ? "–" : sn(d / s * 100, 1) + "%") + "</td><td>" + n(mm) + "</td><td>" + (c ? n(mm / c * 100) + "%" : "–") + "</td></tr>"; });
    if (!E.faz) L.push('<tr class="total"><th>Total com SIGOR</th><td>' + n(S) + "</td><td>" + n(C) + "</td><td>" + sn(C - S) + "</td><td>" + sn((C - S) / S * 100, 1) + "%</td><td>" + n(soma(cs, (f) => J.manejo[f] || 0)) + "</td><td>" + n(soma(cs, (f) => J.manejo[f] || 0) / C * 100) + "%</td></tr>");
    tabela("tb-est", ["Fazenda", "SIGOR<small>SENACSA</small>", "Controle interno<small>ControlPasto + Bovino.OS</small>", "Diferença", "%", "Manejo<small>animais com botão lido</small>", "Cobertura"], L,
      "O <b>controle interno</b> soma o pasto do ControlPasto e, na Ypoti, o confinamento próprio do Bovino.OS. " + nota("estoque"));
    sub("eserie", onde() + " · fechamento de cada mês" + (E.faz ? "" : ", só fazendas com os dois dados")); serieEstoque("eserie");
    const pts = J.pt.map((d, i) => i).slice(6);
    sub("edesv", "cabeças · negativo = o SIGOR tem mais");
    desenhar("edesv", cs.length ? base({ legend: { show: false }, grid: { left: rem() * 0.4, right: rem() * 0.8, top: rem() * 0.8, bottom: rem() * 0.3, containLabel: true }, xAxis: eixoC(pts.map((i) => (i > 15 && i !== 17 && i !== 19 ? dm(J.pt[i]) : ma(J.pt[i])))), yAxis: eixoV({ axisLabel: { color: COR.t3, fontSize: rem() * 0.76, formatter: (v) => n(v) } }),
      series: [barra("Diferença", pts.map((i) => { const v = soma(cs.filter((f) => J.cp[f][i] != null && J.sigor[f][i] != null), (f) => J.cp[f][i] - J.sigor[f][i]); return { value: v, itemStyle: { color: v < 0 ? COR.sigor : COR.cp } }; }))] }) : null, "Sem relatório SIGOR.");
    sub("econf", "cabeças com trato em " + dm(nota("conf_em") || J.pacote) + " · Bovino.OS"); const pz = J.conf.map((x, i) => [x.k, x.cab, [COR.cp, COR.sigor, "#9887ef", COR.verde][i]]);
    desenhar("econf", !E.faz || E.faz === "Ypoti" ? base({ legend: { show: false }, tooltip: Object.assign(base().tooltip, { trigger: "item", formatter: (p) => p.marker + p.name + ": " + n(p.value) + " cab." }), grid: { left: rem() * 0.4, right: rem() * 0.6, top: rem() * 1.6, bottom: rem() * 0.3, containLabel: true }, xAxis: eixoC(pz.map((x) => x[0]), { axisLabel: { color: COR.t2, fontSize: rem() * 0.74, interval: 0 } }), yAxis: eixoV({ show: false }), series: [barra("Cabeças", pz.map((x) => ({ value: x[1], name: x[0], itemStyle: { color: x[2] } })), COR.cp, { barMaxWidth: rem() * 3, label: rot((p) => n(p.value), { position: "top" }) })] }) : null, "Só a Ypoti tem confinamento.");
  }

  // ------------------------------------------------------------------ 4. pastos
  const faixaUA = (v) => (v == null ? -1 : v < 0.5 ? 0 : v < 1 ? 1 : v < 2 ? 2 : v < 4 ? 3 : v < 8 ? 4 : 5), FX = ["até 0,5", "0,5–1", "1–2", "2–4", "4–8", "mais de 8"];
  function porPasto(f) { const o = new Map(); (J.pas[f] || []).forEach((p) => { if (p[6] == null) return; const k = p[6], x = o.get(k) || { i: k, cab: 0, ua: 0, lotes: [] }; x.cab += p[3]; x.ua += p[5]; if (p[1]) x.lotes.push(p[1]); o.set(k, x); }); return [...o.values()].map((x) => { const g = J.pol[f][x.i]; return Object.assign(x, { f, n: g.n || "s/n", ha: g.a, uaha: g.a ? x.ua / g.a : null }); }); }
  const loteAtual = (f) => { const s = J.lot[f]; return s && s.length ? ultimo(s) : null; };
  function pastos() {
    const fs = (E.faz ? [E.faz] : ATIVAS()).filter((f) => J.pas[f]), P = fs.flatMap(porPasto), cab = soma(fs, (f) => soma(J.pas[f], (p) => p[3])), ua = soma(fs, (f) => (loteAtual(f) || [0, 0, 0])[2]), ha = soma(fs, (f) => J.ha[f] || 0), fora = soma(fs, (f) => soma(J.pas[f].filter((p) => p[6] == null), (p) => p[3])), al = P.filter((p) => p.uaha >= 8);
    kpis("pastos", [{ r: "Lotação média", v: n(ua / Math.max(ha, 1), 2), un: "UA/ha", n: onde(), destaque: 1 }, { r: "Unidades animais", v: n(ua), n: "1 UA = 450 kg de peso vivo" }, { r: "Área de pasto no mapa", v: n(ha), un: "ha", n: "soma dos piquetes desenhados" }, { r: "Pastos ocupados", v: n(P.length), n: "de " + n(soma(fs, (f) => J.pol[f].filter((p) => p.t === "pasto").length)) + " no mapa" },
      { r: "Peso médio", v: n(ua * 450 / Math.max(soma(fs, (f) => (loteAtual(f) || [0, 0])[1]), 1)), un: "kg", n: "pelo ControlPasto" }, { r: "Muito carregados", v: n(al.length), n: "pastos acima de 8 UA/ha", ruim: al.length > 0 }, { r: "Sem pasto definido", v: n(fora), un: "cab.", n: n(fora / Math.max(cab, 1) * 100) + "% · lote sem potreiro no ControlPasto" }]);
    sub("mapap", "UA por hectare em cada piquete ocupado" + (E.faz ? "" : " · escolha uma fazenda para aproximar"));
    $("lg-pasto").innerHTML = FX.map((t, i) => '<span><i class="q" style="background:' + COR.rampa[i] + '"></i>' + t + "</span>").join("");
    mapa("mp-pasto", (L, cam) => { fs.forEach((f) => { const o = new Map(porPasto(f).map((x) => [x.i, x])); J.pol[f].forEach((p, i) => { const x = o.get(i), q = x ? faixaUA(x.uaha) : -1;
      const g = L.polygon(p.g, { color: p.t === "limite" ? "#fff" : "rgba(255,255,255,.55)", weight: p.t === "limite" ? 1.6 : 0.7, fillColor: q >= 0 ? COR.rampa[q] : "#fff", fillOpacity: q >= 0 ? 0.82 : p.t === "limite" ? 0 : 0.04, interactive: p.t !== "limite" });
      if (p.t !== "limite") g.bindTooltip("<b>" + nm(f) + " · " + esc(p.n || "s/n") + "</b> (" + n(p.a) + " ha)<br>" + (x ? n(x.cab) + " cab. · " + n(x.ua) + " UA · <b>" + n(x.uaha, 1) + " UA/ha</b>" + (x.lotes.length ? "<br>" + esc([...new Set(x.lotes)].slice(0, 3).join(", ")) : "") : "sem gado no ControlPasto"), { sticky: true }); g.addTo(cam); if (E.faz && p.t !== "limite" && p.n) L.marker(centro(p.g[0]), { icon: L.divIcon({ className: "", iconSize: [0, 0] }), interactive: false }).bindTooltip(esc(p.n), { permanent: true, direction: "center", className: "rot" }).addTo(cam); });
      if (!E.faz) rotulo(L, cam, f); }); }, limites(fs));
    const o = ATIVAS().filter((f) => J.ha[f] && loteAtual(f)).map((f) => ({ f, v: loteAtual(f)[2] / J.ha[f] })).sort((a, b) => b.v - a.v);
    desenhar("plot", base({ legend: { show: false }, grid: { left: rem() * 0.4, right: rem() * 3, top: rem() * 0.3, bottom: 0, containLabel: true }, xAxis: eixoV({ show: false }), yAxis: nomesY(o.map((x) => nm(x.f))), tooltip: Object.assign(base().tooltip, { formatter: (p) => { const x = o[p[0].dataIndex], l = loteAtual(x.f); return "<b>" + nm(x.f) + "</b><br>" + n(l[1]) + " cabeças · " + n(l[2]) + " UA<br>" + n(J.ha[x.f]) + " ha de pasto"; } }), series: [barra("UA/ha", o.map((x) => ({ value: +x.v.toFixed(2), itemStyle: { color: CFAZ[x.f], opacity: !E.faz || E.faz === x.f ? 1 : 0.3 } })), COR.verde, { label: rot((p) => n(p.value, 2)) })] }));
    const ms = [...new Set(Object.values(J.lot).flatMap((s) => s.map((x) => x[0])).filter((d) => d.endsWith("-01") && d >= "2025-08"))].sort();
    sub("phist", "UA por hectare no início de cada mês" + (nota("phist") ? " · " + nota("phist") : ""));
    desenhar("phist", base({ xAxis: eixoC(ms.map(ma), { boundaryGap: false }), yAxis: eixoV(), tooltip: Object.assign(base().tooltip, { valueFormatter: (v) => n(v, 2) }), series: fs.filter((f) => J.ha[f]).map((f) => linha(nm(f), ms.map((d) => { const x = (J.lot[f] || []).find((y) => y[0] === d); return x ? +(x[2] / J.ha[f]).toFixed(2) : null; }), CFAZ[f], { showSymbol: fs.length === 1 })) }));
    sub("ptab", "do mais carregado para o mais leve");
    tabela("tb-pasto", ["Pasto", "Cab.", "ha", "UA/ha"], P.sort((a, b) => b.uaha - a.uaha).slice(0, 80).map((p) => "<tr><th>" + esc(p.n) + (E.faz ? "" : "<small>" + nm(p.f) + "</small>") + "</th><td>" + n(p.cab) + "</td><td>" + n(p.ha) + '</td><td><i class="luz-s" style="--c:' + COR.rampa[faixaUA(p.uaha)] + '"></i>' + n(p.uaha, 1) + "</td></tr>"), "O gado roda entre piquetes: um pasto muito carregado por poucos dias é normal. Vale olhar o que fica carregado por semanas.");
  }

  // ------------------------------------------------------------------ 5. entradas e saídas
  const TIPOS = { E: [["Compra", "#338ced"], ["Interno", "#00a888"]], S: [["Frigorífico", "#e76624"], ["Interno", "#e6a23c"]] }, ROT = { ECompra: "Compra", EInterno: "Chegou de outra fazenda", SFrigorífico: "Abate", SInterno: "Foi para outra fazenda" };
  function movSerie(id, gran, curto) {
    const mv = J.mov.filter((x) => noPer(x[0]) && naFaz(x[1])); if (!mv.length) return desenhar(id, null, "Nenhuma entrada ou saída lançada no período.");
    const s = gran === "dia" ? Array.from({ length: E.dias }, (_, k) => { const d = somaDia(ini(), k); return [d, d]; }) : semanas();
    const ser = []; for (const t of ["E", "S"]) for (const [k, cor] of TIPOS[t]) { const v = s.map((x) => soma(nosDias(mv, x[0], x[1]).filter((y) => y[2] === t && y[3] === k), (y) => y[4]) * (t === "S" ? -1 : 1)); if (v.some((y) => y)) ser.push(barra(ROT[t + k], v, cor, { stack: "x", itemStyle: { color: cor, borderRadius: 0, borderColor: "#10261a", borderWidth: 1 } })); }
    if (!curto) { let ac = 0; ser.push(linha("Saldo acumulado", s.map((x) => (ac += soma(nosDias(mv, x[0], x[1]), (y) => (y[2] === "E" ? 1 : -1) * y[4]))), COR.tinta, { lineStyle: { width: 2, color: COR.tinta }, z: 5 })); }
    desenhar(id, base({ xAxis: eixoC(rotSem(s), { axisLine: { onZero: false, lineStyle: { color: COR.eixo } } }), yAxis: eixoV(), tooltip: Object.assign(base().tooltip, { formatter: (p) => "<b>" + (s[p[0].dataIndex][0] === s[p[0].dataIndex][1] ? dm(s[p[0].dataIndex][0]) : dm(s[p[0].dataIndex][0]) + " a " + dm(s[p[0].dataIndex][1])) + "</b><br>" + p.filter((x) => x.value).map((x) => x.marker + x.seriesName + ": " + n(x.seriesName === "Saldo acumulado" ? x.value : Math.abs(x.value))).join("<br>") }), series: ser }));
  }
  function mov() {
    const mv = J.mov.filter((x) => noPer(x[0]) && naFaz(x[1])), q = (t, k) => soma(mv.filter((x) => x[2] === t && (!k || x[3] === k)), (x) => x[4]), r = mv.filter((x) => x[5]);
    kpis("mov", [{ r: "Entraram", v: n(q("E")), un: "cab.", n: mv.filter((x) => x[2] === "E").length + " formulários", destaque: 1 }, { r: "Saíram", v: n(q("S")), un: "cab.", n: mv.filter((x) => x[2] === "S").length + " formulários", destaque: 1 }, { r: "Saldo", v: sn(q("E") - q("S")), n: "entradas − saídas, sem mortes" }, { r: "Compras", v: n(q("E", "Compra")), n: "chegadas de fornecedor" }, { r: "Abate", v: n(q("S", "Frigorífico")), n: "próprio e boitel, pela Ypoti" }, { r: "Entre fazendas", v: n(q("S", "Interno")) + " → " + n(q("E", "Interno")), n: "saiu → chegou", ruim: !E.faz && Math.abs(q("S", "Interno") - q("E", "Interno")) > 50 }, { r: "Em rascunho", v: n(soma(r, (x) => x[4])), un: "cab.", n: r.length + " formulários não enviados" }]);
    sub("vserie", "cabeças lançadas no app de manejo · para cima entra, para baixo sai · " + onde()); movSerie("vserie", E.mov);
    const fs = lista(), g = (f, t) => soma(J.mov.filter((x) => noPer(x[0]) && x[1] === f && x[2] === t), (x) => x[4]);
    desenhar("vfaz", base({ xAxis: eixoV({ show: false }), yAxis: nomesY(fs.map(nm)), grid: { left: rem() * 0.4, right: rem() * 2.6, top: rem() * 2, bottom: 0, containLabel: true }, tooltip: Object.assign(base().tooltip, { valueFormatter: (v) => n(Math.abs(v)) }), series: [barra("Saíram", fs.map((f) => -g(f, "S")), COR.sai, { stack: "x", label: rot((p) => (p.value ? n(-p.value) : ""), { position: "left" }) }), barra("Entraram", fs.map((f) => g(f, "E")), COR.ent, { stack: "x", label: rot((p) => (p.value ? n(p.value) : "")) })] }));
    const m6 = meses(4), a = (src, t, mm) => soma(src.filter((x) => x[0].startsWith(mm) && naFaz(x[1]) && x[2] === t && (src !== J.cpm || t !== "E" || x[3] === "Compra")), (x) => x[4]);
    sub("vcomp", "entradas por mês em cada sistema" + (nota("vcomp") ? " · " + nota("vcomp") : ""));
    desenhar("vcomp", base({ xAxis: eixoC(m6.map((x) => ma(x + "-01"))), yAxis: eixoV(), series: [barra("App de manejo", m6.map((x) => a(J.mov, "E", x)), COR.manejo), barra("ControlPasto", m6.map((x) => a(J.cpm, "E", x)), COR.cp)] }));
    sub("vtab", "últimos " + E.dias + " dias");
    tabela("tb-mov", ["Fazenda", "Compras", "De outra fazenda", "Abate", "Para outra fazenda", "Mortes", "Saldo"], fs.map((f) => { const z = (t, k) => soma(J.mov.filter((x) => noPer(x[0]) && x[1] === f && x[2] === t && x[3] === k), (x) => x[4]), mm = soma(mortes(f), (x) => x[6]), s = z("E", "Compra") + z("E", "Interno") - z("S", "Frigorífico") - z("S", "Interno") - mm; return '<tr data-faz="' + f + '"><th>' + nm(f) + "</th><td>" + n(z("E", "Compra")) + "</td><td>" + n(z("E", "Interno")) + "</td><td>" + n(z("S", "Frigorífico")) + "</td><td>" + n(z("S", "Interno")) + "</td><td>" + n(mm) + "</td><td><b>" + sn(s) + "</b></td></tr>"; }), "O abate inclui o gado de boitel, que não sai do estoque próprio.");
  }

  // ------------------------------------------------------------------ 6. sanidade e suplemento
  function san() {
    const md = J.med.filter((x) => noPer(x[0]) && naFaz(x[1])), casos = new Map(); md.filter((x) => !x[5]).forEach((x) => casos.set(x[1] + x[0] + x[4], x));
    const c = [...casos.values()], fae = new Set(md.filter((x) => x[5]).map((x) => x[1] + x[0] + x[4])).size, mb = jan().morbidade.filter((x) => naFaz(x.fazenda)), fs = lista(), td = ordem(conta(c, (x) => x[2])), tm = ordem(conta(md.filter((x) => x[3]), (x) => x[3]));
    const sup = J.sup.filter((x) => noPer(x[0]) && naFaz(x[1]) && x[2] !== "Cavalo"), kg = soma(sup, (x) => x[3]), reb = soma(fs, (f) => rebanho(f, ini(), J.hoje) - (f === "Ypoti" ? J.conf[0].cab : 0)), trt = J.trt.filter((x) => noPer(x[0]) && naFaz(x[1])), zero = mb.filter((x) => x.rebanho > 500 && !x.tratados && !["Oro Verde", "Santa Maria"].includes(x.fazenda));
    kpis("san", [{ r: "Animais medicados", v: n(c.length), n: "casos lançados no período", destaque: 1 }, { r: "Principal motivo", v: td.length ? esc(td[0][0]) : "–", texto: 1, n: td.length ? n(td[0][1]) + " animais" : "" }, { r: "Mais usado", v: tm.length ? esc(tm[0][0]) : "–", texto: 1, n: tm.length ? n(tm[0][1]) + " aplicações" : "" }, { r: "Casco visto no embarque", v: n(fae), n: "achado na saída para abate" }, { r: "Ração e suplemento", v: n(kg / 1000), un: "t", n: "enviadas pela fábrica" }, { r: "Por cabeça, por dia", v: n(kg * 1000 / Math.max(reb, 1) / E.dias), un: "g", n: "sobre o gado a pasto" }, { r: "Sem medicação lançada", v: n(zero.length), n: zero.length ? zero.map((x) => nm(x.fazenda)).join(", ") : "todas lançaram", ruim: zero.length > 0 }]);
    const H = (l, cor) => base({ legend: { show: false }, grid: { left: rem() * 0.4, right: rem() * 2.4, top: rem() * 0.2, bottom: 0, containLabel: true }, xAxis: eixoV({ show: false }), yAxis: nomesY(l.map((x) => x[0])), series: [barra("Casos", l.map((x) => x[1]), cor, { label: rot((p) => n(p.value)) })] });
    sub("doe", "animais, pelo motivo informado no app · " + onde()); desenhar("doe", td.length ? H(td.slice(0, 9), COR.sigor) : null, "Nenhum medicamento lançado no período.");
    sub("med", "aplicações · nomes parecidos foram somados"); desenhar("med", tm.length ? H(tm.slice(0, 9), COR.manejo) : null, "Nenhum medicamento lançado no período.");
    const tx = mb.filter((x) => fs.includes(x.fazenda)).map((x) => [nm(x.fazenda), x.tratados, x.rebanho ? x.tratados / x.rebanho * 1000 * 30 / x.dias : 0]).sort((a, b) => b[2] - a[2]);
    sub("mtaxa", "a cada mil cabeças por mês · entre parênteses, os animais"); desenhar("mtaxa", base({ legend: { show: false }, grid: { left: rem() * 0.4, right: rem() * 4.6, top: rem() * 0.2, bottom: 0, containLabel: true }, xAxis: eixoV({ show: false }), yAxis: nomesY(tx.map((x) => x[0])), series: [barra("Por mil cabeças", tx.map((x) => +x[2].toFixed(2)), COR.inevitable, { label: rot((p) => n(p.value, 1) + "  (" + n(tx[p.dataIndex][1]) + ")") })] }));
    const mm = meses(6), K = [["Energético", "#338ced"], ["Terneiro", "#00a888"], ["Engorda", "#e6a23c"]];
    sub("sup", "toneladas por mês, pela folha de saída da fábrica" + (J.remF.length ? " · último mês incompleto: faltam as remissões " + J.remF[0] + " a " + ultimo(J.remF) : "")); desenhar("sup", base({ xAxis: eixoC(mm.map((x) => ma(x + "-01"))), yAxis: eixoV(), tooltip: Object.assign(base().tooltip, { valueFormatter: (v) => n(v, 1) + " t" }), series: K.map(([k, cor]) => barra(k, mm.map((x) => +(soma(J.sup.filter((y) => y[0].startsWith(x) && y[2] === k && naFaz(y[1])), (y) => y[3]) / 1000).toFixed(1)), cor, { stack: "s", itemStyle: { color: cor, borderRadius: 0, borderColor: "#10261a", borderWidth: 1 } })) }));
    const sf = fs.map((f) => { const r = rebanho(f, ini(), J.hoje) - (f === "Ypoti" ? J.conf[0].cab : 0); return [nm(f), r > 0 ? soma(J.sup.filter((x) => noPer(x[0]) && x[1] === f && x[2] !== "Cavalo"), (x) => x[3]) * 1000 / r / E.dias : 0]; }).sort((a, b) => b[1] - a[1]);
    sub("supf", "gramas enviadas por cabeça a pasto, por dia · zero = nada na folha da fábrica no período"); desenhar("supf", base({ legend: { show: false }, grid: { left: rem() * 0.4, right: rem() * 2.8, top: rem() * 0.2, bottom: 0, containLabel: true }, xAxis: eixoV({ show: false }), yAxis: nomesY(sf.map((x) => x[0])), series: [barra("g/cab/dia", sf.map((x) => Math.round(x[1])), COR.verde, { label: rot((p) => n(p.value)) })] }));
    sub("trt", "suplemento colocado no cocho, pelo formulário de trato");
    const gt = fs.map((f) => { const l = trt.filter((x) => x[1] === f), e = soma(J.sup.filter((x) => noPer(x[0]) && x[1] === f && x[2] !== "Cavalo"), (x) => x[3]); return { f, l, e, kg: soma(l, (x) => x[3]), lot: new Set(l.map((x) => x[5])).size, u: l.reduce((a, x) => (x[0] > a ? x[0] : a), "") }; });
    tabela("tb-trt", ["Fazenda", "Tratos", "Lotes", "kg no cocho", "kg enviados", "Último"], gt.map((x) => "<tr><th>" + luz(x.l.length ? "ok" : x.e ? "ruim" : "nada") + nm(x.f) + "</th><td>" + n(x.l.length) + "</td><td>" + n(x.lot) + "</td><td>" + n(x.kg) + "</td><td>" + n(x.e) + "</td><td>" + dm(x.u) + "</td></tr>"), "Vermelho: recebeu ração da fábrica e não lançou nenhum trato no app.");
  }

  // ------------------------------------------------------------------ 7. logística
  function log() {
    const o = J.ord.filter((x) => noPer(x[0]) && x[10] !== "borrador" && naFaz(x[2])), cc = jan().compras.filter(confere.compras), ss = jan().saidas.filter(confere.saidas), ab = E.faz && E.faz !== "Ypoti" ? [] : jan().abates, cF = pend(cc), sF = pend(ss), fut = J.emb.filter((x) => x[0] >= J.hoje && x[0] <= somaDia(J.hoje, 14)), km = o.filter((x) => x[12]), okc = cc.filter((x) => ["ok", "quase", "rascunho"].includes(x.st)).length;
    kpis("log", [{ r: "Compradas", v: n(soma(o, (x) => x[3])), un: "cab.", n: o.length + " ordens no período", destaque: 1 }, { r: "Distância média", v: n(soma(km, (x) => x[12] * x[3]) / Math.max(soma(km, (x) => x[3]), 1)), un: "km", n: "ponderada pelas cabeças" }, { r: "Compras que bateram", v: n(okc) + " de " + n(cc.length), n: "ordem × chegada na fazenda" }, { r: "Compras sem chegada", v: n(cF.filter((x) => x.st === "faltou").length), n: n(soma(cF.filter((x) => x.st === "faltou"), (x) => x.comprado)) + " cabeças", ruim: cF.length > 0 },
      { r: "Envios sem chegada", v: n(sF.filter((x) => x.st === "faltou").length), n: n(soma(sF.filter((x) => x.st === "faltou"), (x) => x.saiu)) + " cabeças entre fazendas", ruim: sF.length > 0 }, { r: "Embarque em 15 dias", v: n(soma(fut, (x) => x[2])), un: "cab.", n: fut.length + " dias · " + n(soma(fut, (x) => x[3])) + " caminhões" }, { r: "Autorizações pedidas", v: n(J.sol.filter((x) => noPer(x[0]) && (naFaz(x[1]) || naFaz(x[2]))).length), n: n(soma(J.sol.filter((x) => noPer(x[0]) && x[4] === "aprobada" && (naFaz(x[1]) || naFaz(x[2]))), (x) => x[3])) + " cabeças aprovadas" }]);
    const ver = (k) => E.log === "tudo" || E.log === k, leg = [];
    mapa("mp-log", (L, cam) => {
      const usados = new Set(), larg = (q) => Math.max(1.4, Math.min(9, Math.sqrt(q) / 3.2)), pts = [];
      if (ver("compra")) o.filter((x) => x[4] && J.cen[x[2]]).forEach((x) => { arco(L, cam, [x[4], x[5]], J.cen[x[2]], COR.compra, larg(x[3]), "<b>" + esc(titulo(x[1])) + "</b> → " + nm(x[2]) + "<br>" + n(x[3]) + " " + esc(x[7].toLowerCase()) + " · " + n(x[8]) + " kg<br>" + dm(x[0]) + (x[12] ? " · " + n(x[12]) + " km" : "") + (x[9] ? " · US$ " + n(x[9], 2) + "/kg" : "")); L.circleMarker([x[4], x[5]], { radius: 3.5, color: "#0b1f15", weight: 1, fillColor: COR.compra, fillOpacity: 1, interactive: false }).addTo(cam); usados.add(x[2]); pts.push([x[4], x[5]]); });
      if (ver("interno")) { const g = new Map(); ss.forEach((x) => { const a = x.origem.split(", ")[0], b = x.destino.split(", ")[0]; if (!J.cen[a] || !J.cen[b] || a === b) return; const k = a + "|" + b, z = g.get(k) || { s: 0, c: 0, n: 0 }; z.s += x.saiu; z.c += x.chegou; z.n++; g.set(k, z); }); g.forEach((z, k) => { const [a, b] = k.split("|"); arco(L, cam, J.cen[a], J.cen[b], COR.interno, larg(Math.max(z.s, z.c)), "<b>" + nm(a) + " → " + nm(b) + "</b><br>saíram " + n(z.s) + " · chegaram " + n(z.c)); usados.add(a); usados.add(b); }); }
      if (ver("abate") && ab.length && J.frig) { const t = soma(ab, (x) => x.saiu); arco(L, cam, J.cen.Ypoti, J.frig, COR.abate, larg(t), "<b>Ypoti → Minerva Belén</b><br>saíram " + n(t) + " · abatidas " + n(soma(ab, (x) => x.abate))); L.circleMarker(J.frig, { radius: 6, color: "#fff", weight: 1.5, fillColor: COR.abate, fillOpacity: 1 }).bindTooltip("Frigorífico Minerva Belén").addTo(cam); usados.add("Ypoti"); pts.push(J.frig); }
      (usados.size ? [...usados] : ATIVAS()).forEach((f) => { L.circleMarker(J.cen[f], { radius: 7, color: "#fff", weight: 2, fillColor: "#04522B", fillOpacity: 1 }).addTo(cam); rotulo(L, cam, f); pts.push(J.cen[f]); });
      return pts;
    });
    sub("mapal", "azul: compras · verde: entre fazendas · laranja: abate · mais grosso = mais cabeças");
    const C = { compras: () => tabela("tb-conf", ["<Compra", "<Destino", "Comprou", "Chegou", "Dif.", "<Situação"], cc.sort(pior).map((x) => '<tr><th class="esq">' + esc(titulo(x.prov)).slice(0, 34) + "<small>" + dm(x.data) + "</small></th><td class='esq'>" + nm(x.destino) + (x.outra ? "<small>chegou em " + nm(x.onde) + "</small>" : "") + "</td><td>" + n(x.comprado) + "</td><td>" + (x.forms ? n(x.chegou) : "–") + "</td><td>" + (x.forms ? sn(x.dif) : "–") + "</td><td class='esq'>" + selo(x.st, x.st === "faltou" ? "sem chegada há " + x.dias + " d" : "") + "</td></tr>"), "Ordem de compra × entrada lançada na fazenda, ligadas por COTA, guia ou pela chegada que o app já vinculou."),
      saidas: () => tabela("tb-conf", ["<De → para", "Saiu", "Chegou", "Dif.", "Formulários", "<Situação"], ss.sort(pior).map((x) => '<tr><th class="esq">' + nm(x.origem) + " → " + nm(x.destino) + "<small>" + dm(x.data) + " · " + esc(titulo(x.quem)).slice(0, 34) + "</small></th><td>" + (x.f_sai ? n(x.saiu) : "–") + "</td><td>" + (x.f_ent ? n(x.chegou) : "–") + "</td><td>" + (x.f_sai && x.f_ent ? sn(x.dif) : "–") + "</td><td>" + x.f_sai + " → " + x.f_ent + "</td><td class='esq'>" + selo(x.st, x.st === "faltou" ? "sem chegada há " + x.dias + " d" : "") + "</td></tr>"), "Vários formulários de saída recebidos num só de chegada contam como um envio só."),
      abates: () => tabela("tb-conf", ["<Dias", "Saiu da Ypoti", "Abatido", "Dif.", "<Situação"], ab.map((x) => '<tr><th class="esq">' + dm(x.d0) + (x.d1 !== x.d0 ? " a " + dm(x.d1) : "") + "</th><td>" + n(x.saiu) + "</td><td>" + n(x.abate) + "</td><td>" + sn(x.dif) + "</td><td class='esq'>" + selo(x.st) + "</td></tr>"), "Saída lançada no app × venda no Bovino.OS. Dias seguidos são somados, porque o caminhão sai num dia e abate no outro.") };
    sub("conf", { compras: "o que foi comprado × o que a fazenda recebeu", saidas: "o que uma fazenda mandou × o que a outra recebeu", abates: "o que embarcou × o que foi abatido" }[E.conf]); C[E.conf]();
    const pr = J.emb.filter((x) => x[0] >= somaDia(J.hoje, -32)), CS = { cumprido: COR.manejo, programado: COR.cp, previsao: "rgba(234,242,236,.35)" };
    desenhar("prog", base({ xAxis: eixoC(pr.map((x) => dm(x[0]))), yAxis: eixoV(), tooltip: Object.assign(base().tooltip, { formatter: (p) => { const x = pr[p[0].dataIndex]; return "<b>" + dm(x[0]) + "</b> · " + x[1] + "<br>" + n(x[2]) + " cabeças em " + x[3] + " caminhões"; } }), series: Object.keys(CS).map((k) => barra({ cumprido: "Cumprido", programado: "Programado", previsao: "Previsão" }[k], pr.map((x) => (x[1] === k ? x[2] : null)), CS[k], { stack: "p" })) }));
    const qb = J.qb.filter((x) => noPer(x[0]) && naFaz(x[1]) && x[5] != null);
    sub("queb", "cada ponto é uma compra pesada na chegada · acima da linha perdeu mais que o esperado");
    desenhar("queb", qb.filter((x) => x[6] != null).length ? base({ legend: { show: false }, grid: { left: rem() * 1.6, right: rem(), top: rem() * 0.8, bottom: rem() * 1.6, containLabel: true }, xAxis: eixoV({ name: "esperada %", nameLocation: "middle", nameGap: rem() * 1.5, nameTextStyle: { color: COR.t3, fontSize: rem() * 0.72 }, axisLabel: { color: COR.t3, fontSize: rem() * 0.72 } }), yAxis: eixoV({ name: "real %", nameLocation: "middle", nameGap: rem() * 1.9, nameTextStyle: { color: COR.t3, fontSize: rem() * 0.72 }, axisLabel: { color: COR.t3, fontSize: rem() * 0.72 } }), tooltip: Object.assign(base().tooltip, { trigger: "item", formatter: (p) => (p.data.x ? "<b>" + esc(titulo(p.data.x[2])) + "</b><br>" + nm(p.data.x[1]) + " · " + dm(p.data.x[0]) + "<br>perdeu " + n(p.data.x[5], 1) + "% · esperado " + n(p.data.x[6], 1) + "%" : "") }),
      series: [{ type: "scatter", symbolSize: 10, data: qb.filter((x) => x[6] != null).map((x) => ({ value: [x[6], x[5]], x, itemStyle: { color: x[5] > x[6] + 4 ? COR.evitable : COR.sigor, borderColor: "#10261a", borderWidth: 1 } })), markLine: { silent: true, symbol: "none", lineStyle: { color: COR.t3, type: "dashed" }, label: { show: false }, data: [[{ coord: [0, 0] }, { coord: [12, 12] }]] } }] }) : null, "Nenhuma compra com peso de chegada no período.");
  }
  const PESO = { faltou: 0, dif: 1, semsaida: 2, rascunho: 3, caminho: 4, quase: 5, ok: 6 }, pior = (a, b) => PESO[a.st] - PESO[b.st] || (a.data < b.data ? 1 : -1);

  // ------------------------------------------------------------------ 8. uso
  const MODN = { entrada: "Entrada", salida: "Saída", mortalidad: "Morte", medicamento: "Medic.", pesaje: "Pesagem", nacimiento: "Nasc.", trato: "Trato", lluvia: "Chuva", transferencia: "Autoriz.", boton: "Botão", diesel: "Diesel" };
  function uso() {
    const U = J.uso.filter((x) => noPer(x[0]) && naFaz(x[1])), P = J.pessoas.filter((p) => !E.faz || (p.estancias || "").includes(E.faz) || /TODAS/i.test(p.estancias || "")), at = P.filter((p) => p.completos + soma(p.dias, (d) => d[2]) > 0), fz = jan().fazendas.filter((x) => lista().includes(x.fazenda)), par = fz.filter((x) => x.sem == null || x.sem >= 8), rv = soma(P, (p) => p.rasc_velhos), at2 = U.filter((x) => x[5] != null && x[5] >= 0), atr = at2.map((x) => x[5]).sort((a, b) => a - b), noDia = at2.filter((x) => x[5] <= 1).length, comp = U.filter((x) => !x[4]).length;
    kpis("uso", [{ r: "Pessoas lançando", v: n(at.length) + " de " + n(P.length), n: "nos últimos 30 dias", destaque: 1 }, { r: "Lançamentos", v: n(U.length), n: n(U.length / E.dias, 1) + " por dia" }, { r: "Completos", v: n(comp / Math.max(U.length, 1) * 100) + "%", n: n(U.length - comp) + " ficaram em rascunho" }, { r: "Rascunhos parados", v: n(rv), n: "há mais de 2 dias", ruim: rv > 50 }, { r: "Lançado até o dia seguinte", v: n(noDia / Math.max(at2.length, 1) * 100) + "%", n: (atr[atr.length >> 1] || 0) < 1 ? "a maioria, no mesmo dia" : "metade leva até " + n(atr[atr.length >> 1]) + " dias" }, { r: "Fazendas paradas", v: n(par.length), n: par.length ? par.map((x) => nm(x.fazenda)).join(", ") : "todas lançaram na última semana", ruim: par.length > 0 }, { r: "Movimentos com guia", v: n(jan().guias.movs_com_guia / Math.max(jan().guias.movs, 1) * 100) + "%", n: "todas as fazendas" }]);
    const ds = P.length ? P[0].dias.map((d) => d[0]) : [];
    $("tb-mat").innerHTML = '<table class="matriz"><thead><tr><th>Pessoa</th>' + ds.map((d, i) => "<th>" + (i % 3 === 0 || i === ds.length - 1 ? +d.slice(8) : "") + "</th>").join("") + "<th>Total</th><th>Rasc.</th></tr></thead><tbody>" + P.map((p) => "<tr><th>" + esc(titulo(p.nome)) + "<small>" + esc(p.estancias) + "</small></th>" + p.dias.map((d) => { const c = d[1], r = d[2]; return '<td title="' + dm(d[0]) + ": " + c + " completos, " + r + ' rascunhos"><i class="b ' + (c > 3 ? "c2" : c ? "c1" : r ? "r" : d[3] || d[4] ? "a" : "") + '"></i></td>'; }).join("") + '<td class="n"><b>' + n(p.completos) + '</b></td><td class="n">' + (p.rasc_velhos ? '<span style="color:#f7c873">' + n(p.rascunhos) + "</span>" : n(p.rascunhos)) + "</td></tr>").join("") + '</tbody></table><p class="nota-tab"><i class="b c1"></i> lançou &nbsp; <i class="b c2"></i> mais de 3 no dia &nbsp; <i class="b r"></i> só rascunho &nbsp; <i class="b a"></i> último acesso &nbsp; <i class="b"></i> nada</p>';
    sub("mod", "lançamentos em " + E.dias + " dias e há quanto tempo foi o último · vermelho: nunca usou");
    const usados = Object.keys(MODN).filter((m) => m !== "diesel" && m !== "boton");
    tabela("tb-mod", ["Fazenda"].concat(usados.map((m) => MODN[m])), fz.map((x) => "<tr><th>" + nm(x.fazenda) + "</th>" + usados.map((m) => { const k = x.modulos[m]; if (!k.ultimo) return "<td>" + luz("ruim") + "–</td>"; const d = Math.round((dt(J.hoje) - dt(k.ultimo)) / DIA); return "<td>" + luz(k.n ? "ok" : "olha") + n(k.n) + "<small>" + (d <= 0 ? "hoje" : d + " d") + "</small></td>"; }).join("") + "</tr>"), "Nem toda fazenda precisa de tudo: nascimento e trato dependem do que cada uma faz.");
    const s = []; let f = J.hoje; for (let k = 0; k < 13; k++) { const a = somaDia(f, -6); s.unshift([a, f]); f = somaDia(a, -1); } const V = J.uso.filter((x) => naFaz(x[1]));
    sub("userie", "por semana, nos últimos 3 meses · " + onde());
    desenhar("userie", base({ xAxis: eixoC(rotSem(s)), yAxis: eixoV(), series: [barra("Completos", s.map((x) => nosDias(V, x[0], x[1]).filter((y) => !y[4]).length), COR.manejo, { stack: "u" }), barra("Rascunhos", s.map((x) => nosDias(V, x[0], x[1]).filter((y) => y[4]).length), COR.inevitable, { stack: "u" })] }));
    const uf = lista().map((x) => [nm(x), U.filter((y) => y[1] === x).length]).sort((a, b) => b[1] - a[1]);
    desenhar("ufaz", base({ legend: { show: false }, grid: { left: rem() * 0.4, right: rem() * 2.4, top: rem() * 0.2, bottom: 0, containLabel: true }, xAxis: eixoV({ show: false }), yAxis: nomesY(uf.map((x) => x[0])), series: [barra("Lançamentos", uf.map((x) => x[1]), COR.manejo, { label: rot((p) => n(p.value)) })] }));
  }

  // ------------------------------------------------------------------ mapas
  const centro = (g) => { const b = g.reduce((a, c) => [Math.min(a[0], c[0]), Math.min(a[1], c[1]), Math.max(a[2], c[0]), Math.max(a[3], c[1])], [90, 180, -90, -180]); return [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]; };
  const limites = (fs) => fs.flatMap((f) => (J.pol[f] || []).flatMap((p) => p.g.flatMap((g) => g.filter((_, i) => i % 6 === 0))));
  function contornos(L, cam, fs) { fs.forEach((f) => { (J.pol[f] || []).forEach((p) => L.polygon(p.g, { color: p.t === "limite" ? "#fff" : "rgba(255,255,255,.6)", weight: p.t === "limite" ? 1.6 : 0.6, fillColor: "#8FE3B0", fillOpacity: 0.07, interactive: false }).addTo(cam)); if (!E.faz) rotulo(L, cam, f); }); }
  const LADO = { "Santa Clara": "right", "Lusipar": "bottom", "Ybypora": "right" };
  function rotulo(L, cam, f) { if (J.cen[f]) L.marker(J.cen[f], { icon: L.divIcon({ className: "", iconSize: [0, 0] }), interactive: false }).bindTooltip(nm(f), { permanent: true, direction: LADO[f] || "top", offset: LADO[f] === "right" ? [9, 0] : LADO[f] === "bottom" ? [0, 9] : [0, -8], className: "faz" }).addTo(cam); }
  function arco(L, cam, a, b, cor, w, dica) {
    const p = [], mx = (a[0] + b[0]) / 2 - (b[1] - a[1]) * 0.16, my = (a[1] + b[1]) / 2 + (b[0] - a[0]) * 0.16;
    for (let t = 0; t <= 1.0001; t += 0.05) p.push([(1 - t) * (1 - t) * a[0] + 2 * (1 - t) * t * mx + t * t * b[0], (1 - t) * (1 - t) * a[1] + 2 * (1 - t) * t * my + t * t * b[1]]);
    L.polyline(p, { color: cor, weight: w, opacity: 0.72 }).bindTooltip(dica, { sticky: true }).addTo(cam);
  }
  function mapa(id, desenha, pts) {
    const el = $(id); if (!window.L || !el.offsetParent) return;
    let m = mapas[id];
    if (!m) { const mp = L.map(el, { preferCanvas: true, zoomControl: true, attributionControl: true, zoomSnap: 0.25 }); mp.attributionControl.setPrefix(false); mp.setView([-23.2, -56.5], 8);
      L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", { maxZoom: 17, attribution: "Imagem: Esri" }).addTo(mp); m = mapas[id] = { mp, cam: L.layerGroup().addTo(mp) }; }
    m.mp.invalidateSize(); m.cam.clearLayers(); const extra = desenha(L, m.cam), q = pts && pts.length ? pts : extra;
    const k = id + E.faz + E.log; if (q && q.length && m.k !== k) { m.k = k; m.mp.fitBounds(L.latLngBounds(q), { padding: [18, 18], animate: false }); }
  }

  // ------------------------------------------------------------------ Excel: uma aba por assunto, com o recorte da tela
  function excel() {
    const mb = jan(), a = { "Mortandade": [["Fazenda", "Dias", "Rebanho médio", "Mortes", "% ao ano", "Esperado mín.", "Esperado máx.", "Outros sistemas"]].concat(lista().map(taxa).map((t) => [nm(t.f), t.dias, Math.round(t.reb), t.m, t.pct == null ? "" : +t.pct.toFixed(2), +t.esp[0].toFixed(1), +t.esp[1].toFixed(1), t.sis])),
      "Mortes": [["Data", "Fazenda", "Causa", "Classe", "Latitude", "Longitude", "Cabeças", "Rascunho", "Pasto"]].concat(J.mortes.filter((x) => noPer(x[0]) && naFaz(x[1])).map((x) => [x[0], nm(x[1]), x[2], CLASSE[x[3]] || "Fora da conta", x[4], x[5], x[6], x[7] ? "sim" : "", x[8]])),
      "Estoque": [["Fazenda", "Data", "SIGOR", "Controle interno"]].concat(Object.keys(J.sigor).filter(naFaz).flatMap((f) => J.pt.map((d, i) => [nm(f), d, J.sigor[f][i], J.cp[f][i]]))),
      "Pastos": [["Fazenda", "Pasto", "Lote", "Categoria", "Cabeças", "Peso médio", "UA"]].concat(Object.keys(J.pas).filter(naFaz).flatMap((f) => J.pas[f].map((p) => [nm(f)].concat(p.slice(0, 6))))),
      "Entradas e saídas": [["Data", "Fazenda", "Sentido", "Tipo", "Cabeças", "Rascunho"]].concat(J.mov.filter((x) => noPer(x[0]) && naFaz(x[1])).map((x) => [x[0], nm(x[1]), x[2] === "E" ? "Entrada" : "Saída", x[3], x[4], x[5] ? "sim" : ""])),
      "Medicação": [["Data", "Fazenda", "Motivo", "Medicamento", "Animal", "Na saída p/ abate", "Dose", "Unidade"]].concat(J.med.filter((x) => noPer(x[0]) && naFaz(x[1])).map((x) => [x[0], nm(x[1]), x[2], x[3], x[4], x[5] ? "sim" : "", x[6], x[7]])),
      "Suplemento": [["Data", "Fazenda", "Tipo", "kg"]].concat(J.sup.filter((x) => noPer(x[0]) && naFaz(x[1])).map((x) => [x[0], nm(x[1]), x[2], x[3]])),
      "Compras x chegadas": [["Data", "Fornecedor", "Destino", "Chegou em", "Comprou", "Chegou", "Diferença", "Situação"]].concat(mb.compras.filter(confere.compras).map((x) => [x.data, x.prov, nm(x.destino), x.onde, x.comprado, x.chegou, x.dif, ST[x.st]])),
      "Envios x chegadas": [["Data", "De", "Para", "Saiu", "Chegou", "Diferença", "Situação", "Quem"]].concat(mb.saidas.filter(confere.saidas).map((x) => [x.data, nm(x.origem), nm(x.destino), x.saiu, x.chegou, x.dif, ST[x.st], x.quem])),
      "Uso": [["Pessoa", "Fazendas", "Completos (30 dias)", "Rascunhos", "Rascunhos parados", "Último lançamento", "Último acesso"]].concat(J.pessoas.map((p) => [titulo(p.nome), p.estancias, p.completos, p.rascunhos, p.rasc_velhos, p.ultimo, p.acesso])) };
    const wb = XLSX.utils.book_new(); for (const k in a) { const ws = XLSX.utils.aoa_to_sheet(a[k]); ws["!cols"] = a[k][0].map((_, i) => ({ wch: Math.min(40, Math.max(10, ...a[k].slice(0, 200).map((r) => String(r[i] == null ? "" : r[i]).length + 2))) })); XLSX.utils.book_append_sheet(wb, ws, k); }
    XLSX.writeFile(wb, "gestao_gado_" + J.hoje + "_" + E.dias + "dias" + (E.faz ? "_" + E.faz.replace(/ /g, "_") : "") + ".xlsx");
  }

  const T = { resumo, mort, estoque, pastos, mov, san, log, uso };
  window.Telas = { ids: Object.keys(T), estado: E, nome: nm, dados(d) { J = d; medicados(); }, desenhar(t) { T[t](); }, excel, lista: () => J.fazendas.filter((f) => f !== "Cafetalera" && f !== "Santa Maria" && f !== "Oro Verde"),
    redimensionar() { for (const k in graficos) graficos[k].resize(); for (const k in mapas) mapas[k].mp.invalidateSize(); },
    agora() { const m = geral(ATIVAS()); return [["Rebanho", n(soma(Object.keys(J.cp), (f) => ultimo(J.cp[f])))], ["SIGOR", n(soma(Object.keys(J.sigor), (f) => ultimo(J.sigor[f])))], ["Mortandade", n(m, 1) + "%"]]; } };
})();
