/* Clima do Confinamento — contas (sem tela): quantis dos conjuntos, semanas, meses, probabilidades e a série observada. */
(function () {
  "use strict";
  const CFG = window.CC_CONFIG;
  const soma = (iso, n) => { const d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const diasNoMes = (ym) => new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7), 0)).getUTCDate();
  function quantil(v, p) {
    const a = v.filter((x) => x != null && isFinite(x)).sort((x, y) => x - y); if (!a.length) return null;
    const i = (a.length - 1) * p, lo = Math.floor(i), hi = Math.ceil(i); return a[lo] + (a[hi] - a[lo]) * (i - lo);
  }
  const fracao = (v, f) => { const a = v.filter((x) => x != null); return a.length ? a.filter(f).length / a.length : null; };
  /** Resumo de uma lista de valores (um por membro): mediana, P10, P90 e número de membros. Rodada única: só o valor. */
  function resumo(v) {
    const a = v.filter((x) => x != null && isFinite(x)); if (!a.length) return null;
    if (a.length === 1) return { med: a[0], n: 1 };
    return { med: quantil(a, 0.5), p10: quantil(a, 0.1), p90: quantil(a, 0.9), n: a.length };
  }
  /** Valores dos membros num dia; null se o modelo não chega lá. */
  function noDia(M, campo, dia) { if (!M || !M[campo]) return null; const i = M.dias.indexOf(dia); if (i < 0) return null; const v = M[campo].map((m) => m[i]).filter((x) => x != null); return v.length ? v : null; }
  /** Soma por membro num intervalo de dias; null se faltar algum dia. */
  function somaMembros(M, campo, dias) {
    if (!M || !M[campo]) return null; const idx = dias.map((d) => M.dias.indexOf(d)); if (idx.some((i) => i < 0)) return null;
    const out = M[campo].map((m) => { let s = 0; for (const i of idx) { if (m[i] == null) return null; s += m[i]; } return s; }).filter((x) => x != null);
    return out.length ? out : null;
  }
  const mediaMembros = (M, campo, dias) => { const s = somaMembros(M, campo, dias); return s ? s.map((x) => x / dias.length) : null; };
  /** Chuva normal (GPCC) de um intervalo de dias, rateando a normal de cada mês pelos dias. */
  function normalChuva(dias) { return dias.reduce((t, d) => t + CFG.normalChuva[+d.slice(5, 7) - 1] / diasNoMes(d.slice(0, 7)), 0); }

  /** Série observada dia a dia: estação quando o dia tem leituras suficientes; senão a API pública. */
  function observado(D) {
    // Mesma regra do "Clima por período" do servidor: o dia é da estação com pelo menos 20 horas medidas (hora = 6 leituras)
    // ou 200 das 288 leituras; os índices de conforto hora a hora só contam nos dias com as 20 horas. Senão, Open-Meteo.
    const mapa = new Map(D.obs.dias), E = D.est || {}, min = CFG.estacao.minLeituras, minH = CFG.estacao.minHorasDia;
    (E.diario || []).forEach((x) => {
      const horas = x.horas == null ? 0 : x.horas, cheio = x.d >= CFG.estacao.desde && (horas >= minH || x.n >= min);
      if (!cheio) return;
      mapa.set(x.d, { d: x.d, chuva: x.chuva, tmax: x.tmax, tmin: x.tmin, ur: x.ur, vento: x.vento, rajada: x.rajada, tmaxH: x.tmaxH, tminH: x.tminH, fonte: "estacao", conforto: horas >= minH, n: x.n, horas });
    });
    const dias = [...mapa.keys()].sort(); if (!dias.length) return { serie: [], mapa };
    const serie = []; for (let d = dias[0]; d <= D.hoje; d = soma(d, 1)) serie.push(mapa.get(d) || { d, chuva: null, tmax: null, tmin: null, fonte: null });
    return { serie, mapa };
  }
  const somaChuva = (serie, ini, fim) => { let s = 0, n = 0, falta = 0; for (const x of serie) { if (x.d < ini || x.d > fim) continue; if (x.chuva == null) falta++; else { s += x.chuva; n++; } } return { mm: n ? s : null, n, falta }; };


  // ------------------------------------------------------------------ conforto térmico do gado
  const K = CFG.conforto;
  const log03 = (x) => Math.log(x) / Math.log(0.3);
  /** CCI (Mader, Johnson e Gaughan 2010, eqs. 1 a 3): temperatura aparente do gado em °C = ar + ajustes de umidade, vento e sol.
      T em °C, UR em %, vento em m/s, radiação em W/m². Conferência do artigo: 30 °C, 50%, 1 m/s e 500 W/m² dão +1,8, +0,6, +5,5 = 37,9. */
  function cciPartes(t, ur, ventoMs, rad) {
    if ([t, ur, ventoMs, rad].some((x) => x == null || !isFinite(x))) return null;
    const ws = Math.max(0, ventoMs), sol = Math.max(0, rad);
    const umidade = Math.exp(0.00182 * ur + 1.8e-5 * t * ur) * (0.000054 * t * t + 0.00192 * t - 0.0246) * (ur - 30);
    const e = Math.pow(1 / (2.26 * ws + 0.23), 0.45) * (2.9 + 1.14e-6 * Math.pow(ws, 2.5) - log03(Math.pow(2.26 * ws + 0.33, -2)));
    const vento = -6.56 / Math.exp(e) - 0.00566 * ws * ws + 3.33;
    const radiacao = 0.0076 * sol - 0.00002 * sol * t + 0.00005 * t * t * Math.sqrt(sol) + 0.1 * t - 2;
    return { umidade, vento, radiacao, cci: t + umidade + vento + radiacao };
  }
  const cci = (t, ur, ventoMs, rad) => { const p = cciPartes(t, ur, ventoMs, rad); return p && p.cci; };
  /** Posição da categoria de calor (0 = leve … 4 = perigo extremo), −1 sem estresse, −2 frio. Como na tabela: 25 a 30 é leve, acima de 30 é moderado. */
  function nivelCci(v) { if (v == null) return null; if (v < K.frio) return -2; if (v < K.faixas[0].de) return -1; let n = 0; K.faixas.forEach((f, i) => { if (i && v > f.de) n = i; }); return n; }
  const faixaCci = (v) => { const n = nivelCci(v); return n == null ? null : n === -2 ? "estresse por frio" : n === -1 ? "sem estresse" : K.faixas[n].nome; };
  /** Acrescenta o CCI às horas. */
  const conforto = (horas) => horas.map((x) => Object.assign({}, x, { cci: cci(x.temp, x.ur, x.ventoMs, x.rad) }));
  /** Resumo por dia das horas já com o índice: máximo, mínimo e horas em cada categoria. */
  function confortoDias(horas) {
    const m = new Map();
    horas.forEach((x) => { const d = x.h.slice(0, 10); let o = m.get(d); if (!o) m.set(d, (o = { d, n: 0, nCci: 0, cciMax: null, cciMin: null, hf: K.faixas.map(() => 0), hSev: 0, hFrio: 0, sUr: 0, nUr: 0, sVe: 0, nVe: 0, rajada: null, est: 0 }));
      o.n++; if (x.fonte === "estacao") o.est++;
      if (x.cci != null) { const k = nivelCci(x.cci); o.nCci++;
        if (o.cciMax == null || x.cci > o.cciMax) { o.cciMax = x.cci; o.cciH = x.h.slice(11, 16); } if (o.cciMin == null || x.cci < o.cciMin) o.cciMin = x.cci;
        if (k >= 0) o.hf[k]++; else if (k === -2) o.hFrio++; if (x.cci > K.severo) o.hSev++; }
      if (x.ur != null) { o.sUr += x.ur; o.nUr++; } if (x.vento != null) { o.sVe += x.vento; o.nVe++; } if (x.rajada != null && (o.rajada == null || x.rajada > o.rajada)) o.rajada = x.rajada; });
    m.forEach((o) => { o.ur = o.nUr ? o.sUr / o.nUr : null; o.vento = o.nVe ? o.sVe / o.nVe : null; });
    return m;
  }

  window.Calc = { soma, diasNoMes, quantil, fracao, resumo, noDia, somaMembros, mediaMembros, normalChuva, observado, somaChuva, cci, cciPartes, nivelCci, faixaCci, conforto, confortoDias };
})();
