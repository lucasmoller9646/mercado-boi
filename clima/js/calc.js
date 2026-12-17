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
    const mapa = new Map(D.obs.dias), E = D.est || {}, min = CFG.estacao.minLeituras;
    (E.diario || []).forEach((x) => {
      const cheio = x.n >= min && x.d >= CFG.estacao.desde, hoje = x.d === D.hoje;
      if (!cheio && !hoje) return;
      if (hoje && !cheio && x.n < 12) return;
      mapa.set(x.d, { d: x.d, chuva: x.chuva, tmax: x.tmax, tmin: x.tmin, ur: x.ur, vento: x.vento, rajada: x.rajada, tmaxH: x.tmaxH, tminH: x.tminH, fonte: "estacao", parcial: hoje && !cheio, n: x.n });
    });
    const dias = [...mapa.keys()].sort(); if (!dias.length) return { serie: [], mapa };
    const serie = []; for (let d = dias[0]; d <= D.hoje; d = soma(d, 1)) serie.push(mapa.get(d) || { d, chuva: null, tmax: null, tmin: null, fonte: null });
    return { serie, mapa };
  }
  const somaChuva = (serie, ini, fim) => { let s = 0, n = 0, falta = 0; for (const x of serie) { if (x.d < ini || x.d > fim) continue; if (x.chuva == null) falta++; else { s += x.chuva; n++; } } return { mm: n ? s : null, n, falta }; };

  window.Calc = { soma, diasNoMes, quantil, fracao, resumo, noDia, somaMembros, mediaMembros, normalChuva, observado, somaChuva };
})();
