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
  /** ITU clássico (temperatura × umidade): 0,8·T + UR·(T − 14,4) + 46,4, com T em °C e UR em fração. */
  /** ITU (NRC 1971), a mesma conta do servidor: (1,8·T + 32) − (0,55 − 0,0055·UR)·(1,8·T − 26). */
  const itu = (t, ur) => (t == null || ur == null ? null : 1.8 * t + 32 - (0.55 - 0.0055 * ur) * (1.8 * t - 26));
  /** Temperatura de globo negro estimada pela temperatura do ar e a radiação solar (MLA B.FLT.0387). */
  const globo = (t, rad) => 1.33 * t - 2.65 * Math.sqrt(Math.max(0, t)) + 3.21 * Math.log10((rad || 0) + 1) + 3.5;
  /** HLI (Gaughan et al. 2008): equação "quente" acima de 25 °C de globo negro e "amena" abaixo (troca seca, como o servidor). Vento em m/s, UR em %. */
  function hli(t, ur, ventoMs, rad) {
    if (t == null || ur == null) return null;
    const bg = globo(t, rad), ws = Math.max(0, ventoMs == null ? 2 : ventoMs);
    return bg > 25 ? 8.62 + 0.38 * ur + 1.55 * bg - 0.5 * ws + Math.exp(2.4 - ws) : 10.66 + 0.28 * ur + 1.3 * bg - ws;
  }
  /** Acrescenta ITU, HLI e a carga acumulada (AHL) de cada genótipo às horas, em ordem de tempo. */
  function conforto(horas) {
    const limH = K.hliHibrido + K.ajusteSombra, limZ = K.hliZebu + K.ajusteSombra; let aH = 0, aZ = 0, ant = null;
    return horas.map((x) => {
      const i = itu(x.temp, x.ur), h = hli(x.temp, x.ur, x.ventoMs, x.rad);
      if (ant && Date.parse(x.h + ":00Z") - Date.parse(ant + ":00Z") > 6 * 3600e3) { aH = 0; aZ = 0; }   // buraco longo nos dados: a carga recomeça
      if (h != null) { const passo = (a, lim) => Math.max(0, h > lim ? a + (h - lim) : h < K.hliInferior ? a + (h - K.hliInferior) / 2 : a); aH = passo(aH, limH); aZ = passo(aZ, limZ); ant = x.h; }
      return Object.assign({}, x, { itu: i, hli: h, ahlH: h == null ? null : aH, ahlZ: h == null ? null : aZ });
    });
  }
  /** Resumo por dia das horas já com os índices. */
  function confortoDias(horas) {
    const m = new Map(), limH = K.hliHibrido + K.ajusteSombra, limZ = K.hliZebu + K.ajusteSombra;
    horas.forEach((x) => { const d = x.h.slice(0, 10); let o = m.get(d); if (!o) m.set(d, (o = { d, n: 0, ituMax: null, hliMax: null, hH: 0, hZ: 0, hAlerta: 0, hPerigo: 0, hEmerg: 0, ahlH: 0, ahlZ: 0, sUr: 0, nUr: 0, sVe: 0, nVe: 0, rajada: null, est: 0 }));
      o.n++; if (x.fonte === "estacao") o.est++;
      if (x.itu != null) { if (o.ituMax == null || x.itu > o.ituMax) { o.ituMax = x.itu; o.ituH = x.h.slice(11, 16); } if (x.itu >= K.ituEmergencia) o.hEmerg++; else if (x.itu >= K.ituPerigo) o.hPerigo++; else if (x.itu >= K.ituAlerta) o.hAlerta++; }
      if (x.hli != null) { if (o.hliMax == null || x.hli > o.hliMax) { o.hliMax = x.hli; o.hliH = x.h.slice(11, 16); } if (x.hli > limH) o.hH++; if (x.hli > limZ) o.hZ++; o.ahlH = Math.max(o.ahlH, x.ahlH || 0); o.ahlZ = Math.max(o.ahlZ, x.ahlZ || 0); }
      if (x.ur != null) { o.sUr += x.ur; o.nUr++; } if (x.vento != null) { o.sVe += x.vento; o.nVe++; } if (x.rajada != null && (o.rajada == null || x.rajada > o.rajada)) o.rajada = x.rajada; });
    m.forEach((o) => { o.ur = o.nUr ? o.sUr / o.nUr : null; o.vento = o.nVe ? o.sVe / o.nVe : null; });
    return m;
  }
  const faixaItu = (v) => (v == null ? null : v >= K.ituEmergencia ? "emergência" : v >= K.ituPerigo ? "perigo" : v >= K.ituAlerta ? "alerta" : "normal");
  const faixaAhl = (v) => (v == null ? "–" : v < 1 ? "equilíbrio" : v < 10 ? "leve" : v < 20 ? "moderada" : v < 50 ? "alta" : "muito alta");

  window.Calc = { soma, diasNoMes, quantil, fracao, resumo, noDia, somaMembros, mediaMembros, normalChuva, observado, somaChuva, itu, globo, hli, conforto, confortoDias, faixaItu, faixaAhl };
})();
