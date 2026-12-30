/* Clima do Confinamento — leitura das fontes.
   - Arquivos do robô (data/*.json): estação Ambient Weather, NMME, histórico público de reserva.
   - Open-Meteo, consultada direto do navegador (sem chave): observado recente, modelos, conjuntos e ECMWF estendido/sazonal. */
(function () {
  "use strict";
  const CFG = window.CC_CONFIG, P = CFG.ponto;
  const OM = { prev: "https://api.open-meteo.com/v1/forecast", ens: "https://ensemble-api.open-meteo.com/v1/ensemble",
    saz: "https://seasonal-api.open-meteo.com/v1/seasonal", arq: "https://archive-api.open-meteo.com/v1/archive" };
  const VARS = ["precipitation_sum", "temperature_2m_max", "temperature_2m_min"];
  const HV = "temperature_2m,precipitation,relative_humidity_2m,wind_speed_10m,shortwave_radiation";
  const estado = {}; // fonte → { estado: ok | atualizando | desatualizado | erro | desligado, nota }
  const marca = (k, e, nota) => { estado[k] = { estado: e, nota: nota || "" }; };

  /** Data de hoje no fuso do confinamento (UTC−3 fixo). */
  const hojeIso = () => new Date(Date.now() + P.utc * 3600e3).toISOString().slice(0, 10);
  const somaDias = (iso, n) => { const d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const horaLocal = (ms) => new Date(ms + P.utc * 3600e3).toISOString().slice(11, 16);

  // ------------------------------------------------------------------ guarda local das respostas
  const PREF = "cc1:";
  function guarda(chave, minutos) {
    try { const s = localStorage.getItem(PREF + chave); if (!s) return null; const o = JSON.parse(s); return { d: o.d, t: o.t, fresco: Date.now() - o.t < minutos * 60e3 }; } catch (e) { return null; }
  }
  function guardar(chave, d) {
    const txt = JSON.stringify({ t: Date.now(), d });
    try { localStorage.setItem(PREF + chave, txt); }
    catch (e) { // cota cheia: apaga as respostas guardadas e tenta de novo
      try { Object.keys(localStorage).filter((k) => k.startsWith(PREF)).forEach((k) => localStorage.removeItem(k)); localStorage.setItem(PREF + chave, txt); } catch (e2) { /* segue sem guardar */ }
    }
  }

  async function json(url, seg) {
    const c = new AbortController(), t = setTimeout(() => c.abort(), (seg || 30) * 1000);
    try {
      const r = await fetch(url, { signal: c.signal, cache: "no-store" });
      if (!r.ok) { let motivo = ""; try { motivo = (await r.json()).reason || ""; } catch (e) { /* sem corpo */ }
        const erro = new Error(motivo || "HTTP " + r.status); erro.status = r.status; erro.invalido = r.status === 400; erro.limite = r.status === 429; throw erro; }
      return await r.json();
    } finally { clearTimeout(t); }
  }
  const local = (nome) => json("data/" + nome + ".json?h=" + Math.floor(Date.now() / 6e5), 20);
  const consulta = (base, par) => base + "?" + Object.keys(par).map((k) => k + "=" + encodeURIComponent(par[k])).join("&").replace(/%2C/g, ",");
  const ponto = () => ({ latitude: P.lat, longitude: P.lon, timezone: P.fuso });

  /** Consulta a Open-Meteo guardando a resposta já resumida por `resumir`. Se a rede falhar, devolve a última guardada (marcada como velha). */
  async function om(chave, url, minutos, resumir) {
    const g = guarda(chave, minutos);
    if (g && g.fresco) return Object.assign({ lido: g.t }, g.d);
    try { const d = resumir(await json(url, 40)); guardar(chave, d); return Object.assign({ lido: Date.now() }, d); }
    catch (e) { if (g && !e.invalido) return Object.assign({ lido: g.t, velho: true, erro: e.message }, g.d); throw e; }
  }
  /** Tenta os nomes aceitos de um modelo, na ordem; o que funcionar fica lembrado. */
  async function comNomes(chave, nomes, fazUrl, minutos, resumir) {
    let lembrado = null; try { lembrado = localStorage.getItem(PREF + "nome:" + chave); } catch (e) { /* sem armazenamento */ }
    const ordem = lembrado && nomes.includes(lembrado) ? [lembrado].concat(nomes.filter((n) => n !== lembrado)) : nomes;
    let ultimo = null;
    for (const n of ordem) {
      try { const d = await om(chave + ":" + n, fazUrl(n), minutos, resumir); try { localStorage.setItem(PREF + "nome:" + chave, n); } catch (e) { /* idem */ } d.idOM = n; return d; }
      catch (e) { ultimo = e; if (!e.invalido) throw e; }
    }
    throw ultimo || new Error("modelo sem nome aceito");
  }

  /** Séries diárias de uma resposta: para cada variável, a lista de membros (um só nas rodadas únicas). */
  function diario(j) {
    const d = j && j.daily; if (!d || !d.time || !d.time.length) throw new Error("resposta sem dias");
    const out = { dias: d.time };
    const um = (x) => (x == null || !isFinite(x) ? null : Math.round(x * 10) / 10);
    VARS.forEach((v) => {
      const ks = Object.keys(d).filter((k) => k === v || (k.startsWith(v + "_") && /^(_member\d+)?(_[a-z0-9_]+)?$/.test(k.slice(v.length)) && !VARS.some((o) => o !== v && o.length > v.length && k.startsWith(o))));
      out[v] = ks.map((k) => d[k].map(um)).filter((s) => s.some((x) => x != null));
    });
    if (!out.precipitation_sum.length) throw new Error("resposta sem chuva");
    return { dias: out.dias, chuva: out.precipitation_sum, tmax: out.temperature_2m_max, tmin: out.temperature_2m_min };
  }

  // ------------------------------------------------------------------ previsões
  async function modelo(k) {
    const m = CFG.modelos[k], dias = m.dias, v = VARS.join(",");
    const base = { ifs: OM.prev, aifs: OM.prev, gfs: OM.prev, ifsEns: OM.ens, aifsEns: OM.ens, gefs: OM.ens, ec46: OM.saz, seas5: OM.saz }[k];
    // o ECMWF estendido e o sazonal já vêm com o horizonte inteiro; os demais pedem o número de dias
    const url = (n) => consulta(base, Object.assign(ponto(), { daily: v, models: n }, base === OM.saz ? {} : { forecast_days: dias }));
    const d = await comNomes(k, m.nomes, url, CFG.validadePrevisaoMin, diario);
    return Object.assign({ k, nome: m.nome, centro: m.centro, tipo: m.tipo, familia: m.familia, estrela: !!m.estrela }, d);
  }
  async function previsoes() {
    const ks = Object.keys(CFG.modelos), out = {}, falhas = [];
    marca("modelos", "atualizando", "consultando");
    const r = await Promise.allSettled(ks.map(modelo));
    let lido = 0, velho = false, limite = false;
    r.forEach((x, i) => { if (x.status === "fulfilled") { out[ks[i]] = x.value; lido = Math.max(lido, x.value.lido); velho = velho || !!x.value.velho; }
      else { falhas.push(CFG.modelos[ks[i]].nome); limite = limite || !!(x.reason && x.reason.limite); console.warn("[Clima] " + ks[i] + ": " + (x.reason && x.reason.message)); } });
    const n = ks.length - falhas.length;
    if (!n) marca("modelos", "erro", limite ? "limite diário da Open-Meteo" : "sem resposta");
    else marca("modelos", falhas.length || velho ? "desatualizado" : "ok", n + " de " + ks.length + " · " + horaLocal(lido) + (falhas.length ? " · faltam " + falhas.join(", ") : ""));
    out.falhas = falhas; out.lido = lido;
    return out;
  }

  // ------------------------------------------------------------------ observado (API pública)
  async function observado() {
    marca("publico", "atualizando", "consultando");
    const hoje = hojeIso(), dias = new Map(); let horas = null, fonte = [];
    // 1) reserva gravada pelo robô (NASA POWER): só vale onde a Open-Meteo não responder
    let hist = null;
    try { hist = await local("historico"); (hist.diario || []).forEach((x) => dias.set(x[0], { d: x[0], chuva: x[1], tmax: x[2], tmin: x[3], ur: x[4], vento: x[5], fonte: "power" })); fonte.push("NASA POWER"); } catch (e) { /* segue */ }
    // 2) Open-Meteo exatamente como o servidor (fechamento/clima.py): mesmo ponto e variáveis; arquivo histórico até hoje − 6
    //    e, depois disso, a previsão com past_days. Umidade média e vento máximo do dia completam a tabela dos dias sem a estação.
    const VD = "temperature_2m_max,temperature_2m_min,precipitation_sum,relative_humidity_2m_mean,wind_speed_10m_max";
    const lista = (j) => { const d = j && j.daily; if (!d || !d.time) throw new Error("resposta sem dias");
      const v = (k, i) => (d[k] && d[k][i] != null && isFinite(d[k][i]) ? +d[k][i] : null);
      return { lista: d.time.map((t, i) => ({ d: t, tmax: v("temperature_2m_max", i), tmin: v("temperature_2m_min", i), chuva: v("precipitation_sum", i), ur: v("relative_humidity_2m_mean", i), vento: v("wind_speed_10m_max", i) })) }; };
    const poe = (r, de, ate) => r.lista.forEach((x) => { if (x.d < de || x.d > ate || (x.tmax == null && x.chuva == null)) return; dias.set(x.d, Object.assign({ fonte: "om" }, x)); });
    const tenta = async (f) => { try { await f(); return true; } catch (e) { console.warn("[Clima] observado: " + e.message); return false; } };
    const limArq = somaDias(hoje, -6), iniPrev = somaDias(hoje, -5);
    const okArq = await tenta(async () => poe(await om("obsArq:" + hoje, consulta(OM.arq, Object.assign(ponto(), { daily: VD, start_date: somaDias(hoje, -760), end_date: limArq })), 12 * 60, lista), "0000", limArq));
    const okRec = await tenta(async () => poe(await om("obsRec", consulta(OM.prev, Object.assign(ponto(), { daily: VD, past_days: 6, forecast_days: 1 })), 55, lista), iniPrev, hoje));
    // hora a hora: 7 dias para trás (gráficos e conforto do gado) e 7 para a frente (conforto previsto)
    await tenta(async () => { horas = await om("horas2", consulta(OM.prev, Object.assign(ponto(), { hourly: HV, past_days: 7, forecast_days: 8 })), 55, (j) => {
      const h = j.hourly; if (!h || !h.time) throw new Error("resposta sem horas");
      return { h: h.time, temp: h.temperature_2m, chuva: h.precipitation, ur: h.relative_humidity_2m, vento: h.wind_speed_10m, rad: h.shortwave_radiation }; }); });
    if (okArq || okRec) fonte.unshift("Open-Meteo");
    if (!dias.size) marca("publico", "erro", "sem resposta"); else marca("publico", okRec ? "ok" : "desatualizado", fonte.join(" + ") + (okRec ? "" : " (Open-Meteo sem resposta)"));
    return { dias, horas, normalTemp: hist && hist.normal ? hist.normal : null };
  }

  // ------------------------------------------------------------------ estação e NMME (arquivos do robô)
  async function estacao() {
    marca("estacao", "atualizando", "lendo");
    try {
      let e = null;
      try { e = await json(CFG.estacao.url + "estacao.json?h=" + Math.floor(Date.now() / 3e5), 15); } catch (err) { /* ramo ainda não existe: cai no arquivo local */ }
      if (!e) e = await local("estacao");
      if (!e || !e.conectada) { marca("estacao", "desligado", "aguardando as chaves"); return e || { conectada: false, diario: [], horas: [] }; }
      // atraso calculado na hora de ler (getter): uma tela deixada aberta percebe sozinha que a leitura envelheceu
      Object.defineProperty(e, "atrasoMin", { configurable: true, enumerable: true,
        get: () => (e.agora && e.agora.t ? (Date.now() + P.utc * 3600e3 - Date.parse(e.agora.t + ":00Z")) / 60e3 : Infinity) });
      const min = e.atrasoMin;
      marca("estacao", min <= 90 ? "ok" : "desatualizado", e.agora && e.agora.t ? "leitura das " + e.agora.t.slice(11) + (min > 90 ? " de " + e.agora.t.slice(8, 10) + "/" + e.agora.t.slice(5, 7) : "") : "sem leitura");
      return e;
    } catch (err) { marca("estacao", "erro", "arquivo não lido"); return { conectada: false, diario: [], horas: [] }; }
  }
  async function nmme() {
    marca("nmme", "atualizando", "lendo");
    try { const n = await local("nmme"); marca("nmme", "ok", "emissão de " + n.emissao.slice(5) + "/" + n.emissao.slice(0, 4)); return n; }
    catch (e) { marca("nmme", "erro", "arquivo não lido"); return null; }
  }

  // ------------------------------------------------------------------ hora a hora de um período (estação onde houver; senão a API pública)
  const memo = new Map();
  async function horasEstacaoMes(ym) { try { return (await json(CFG.estacao.url + "horas-" + ym + ".json?h=" + Math.floor(Date.now() / 6e5), 20)).horas || []; } catch (e) { return []; } }
  const horaAgora = () => new Date(Date.now() + P.utc * 3600e3).toISOString().slice(0, 13) + ":00";
  /** Uma hora da API pública no formato do painel. O vento da API é a 10 m; o índice de conforto usa o vento na altura da estação e do animal. */
  function horaPublica(h, temp, chuva, ur, vento, rad) { const f = CFG.conforto.vento10mPara2m; return { h, temp, chuva, ur, vento, ventoMs: vento == null ? null : vento * f / 3.6, rad, fonte: "om" }; }
  async function horas(ini, fim, D) {
    const hoje = hojeIso(), agora = horaAgora(), E = D.est || {}, chave = ini + "|" + fim + "|" + agora + "|" + (E.gerado || "");
    if (memo.has(chave)) return memo.get(chave);
    const m = new Map(), h0 = ini + "T00:00", h1 = fim + "T23:00", dentro = (h) => h >= h0 && h <= h1 && h <= agora;
    if (ini < somaDias(hoje, -6)) {
      try { const fimArq = fim < somaDias(hoje, -2) ? fim : somaDias(hoje, -2), a = (await json(consulta(OM.arq, Object.assign(ponto(), { hourly: HV, start_date: ini, end_date: fimArq })), 90)).hourly;
        a.time.forEach((t, i) => { if (dentro(t) && a.temperature_2m[i] != null) m.set(t, horaPublica(t, a.temperature_2m[i], a.precipitation[i], a.relative_humidity_2m[i], a.wind_speed_10m[i], a.shortwave_radiation ? a.shortwave_radiation[i] : null)); }); }
      catch (e) { console.warn("[Clima] horas do arquivo: " + e.message); }
    }
    const R = D.obs && D.obs.horas;
    if (R) R.h.forEach((t, i) => { if (dentro(t) && R.temp[i] != null) m.set(t, horaPublica(t, R.temp[i], R.chuva[i], R.ur[i], R.vento[i], R.rad ? R.rad[i] : null)); });
    if (E.conectada) {
      const rec = E.horas || [], meses = new Set(); for (let d = ini; d <= fim; d = somaDias(d, 1)) meses.add(d.slice(0, 7));
      const antigas = !rec.length || h0 < rec[0].h ? (await Promise.all([...meses].map(horasEstacaoMes))).flat() : [];
      antigas.concat(rec).forEach((x) => { if (!dentro(x.h) || x.n < CFG.estacao.minLeiturasHora || x.tmed == null || x.h.slice(0, 10) < CFG.estacao.desde) return;
        m.set(x.h, { h: x.h, temp: x.tmed, tmax: x.tmax, tmin: x.tmin, chuva: x.chuva, ur: x.ur, vento: x.vento, ventoMs: x.vento == null ? null : x.vento / 3.6, rajada: x.rajada, rad: x.rad, fonte: "estacao" }); });
    }
    const out = [...m.keys()].sort().map((k) => m.get(k));
    memo.set(chave, out); if (memo.size > 6) memo.delete(memo.keys().next().value);
    return out;
  }
  /** Horas à frente (previsão da API pública), para o conforto previsto. */
  function horasFuturas(D, dias) {
    const R = D.obs && D.obs.horas, agora = horaAgora(), fim = somaDias(hojeIso(), dias || 7) + "T23:00"; if (!R) return [];
    const out = []; R.h.forEach((t, i) => { if (t > agora && t <= fim && R.temp[i] != null) out.push(horaPublica(t, R.temp[i], R.chuva[i], R.ur[i], R.vento[i], R.rad ? R.rad[i] : null)); });
    return out;
  }

  async function tudo() {
    const [est, obs, prev, nm] = await Promise.all([estacao(), observado(), previsoes(), nmme()]);
    return { hoje: hojeIso(), est, obs, prev, nmme: nm };
  }
  window.Dados = { tudo, estado, hojeIso, somaDias, horas, horasFuturas, horaAgora };
})();
