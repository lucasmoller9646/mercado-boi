/* Mercado do Boi — transforma os dados lidos (Dados) + configurações (S) no modelo que as telas desenham. */
(function () {
  "use strict";
  const C = window.Calc;
  const entre = (v, a, b) => v != null && isFinite(v) && v >= a && v <= b;
  const hojeISO = () => { const t = new Date(); return t.getFullYear() + "-" + String(t.getMonth() + 1).padStart(2, "0") + "-" + String(t.getDate()).padStart(2, "0"); };
  const interp = (curva, venc) => { // curva [{venc, preco}] ordenada; interpola por data, pontas repetem
    if (!curva.length) return null;
    if (venc <= curva[0].venc) return curva[0].preco;
    for (let i = 1; i < curva.length; i++) if (venc <= curva[i].venc) {
      const a = curva[i - 1], b = curva[i], f = C.difDias(a.venc, venc) / Math.max(1, C.difDias(a.venc, b.venc));
      return a.preco + f * (b.preco - a.preco);
    }
    return curva[curva.length - 1].preco;
  };

  /** Hora de Assunção agora: {d: "aaaa-mm-dd", min: minutos desde 0h, util: seg a sex}. */
  function agoraAssuncao() {
    const p = {}; new Intl.DateTimeFormat("en-CA", { timeZone: "America/Asuncion", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false, weekday: "short" })
      .formatToParts(new Date()).forEach((x) => (p[x.type] = x.value));
    return { d: p.year + "-" + p.month + "-" + p.day, min: (+p.hour % 24) * 60 + +p.minute, util: ["Sat", "Sun"].indexOf(p.weekday) < 0 };
  }
  /** Pregão da B3 (boi e milho): dias úteis, das 9h às 18h30 de Brasília. */
  function b3Aberta() {
    const p = {}; new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit", hour12: false, weekday: "short" }).formatToParts(new Date()).forEach((x) => (p[x.type] = x.value));
    const min = (+p.hour % 24) * 60 + +p.minute; return ["Sat", "Sun"].indexOf(p.weekday) < 0 && min >= 9 * 60 && min <= 18 * 60 + 30;
  }
  const mercadoAberto = () => { const a = agoraAssuncao(); return a.util && a.min >= 8 * 60 + 25 && a.min <= 13 * 60 + 40; };

  /** Câmbio BCP: velas diárias, médias, IFR, picos e vales, spread por horário. */
  function cambio(linhas, S) {
    if (!linhas || !linhas.length) return null;
    const porDia = new Map();
    for (const l of linhas) { l.medio = (l.compra + l.venda) / 2; l.spread = ((l.venda - l.compra) / l.medio) * 1e4; if (!porDia.has(l.d)) porDia.set(l.d, []); porDia.get(l.d).push(l); }
    const dias = [];
    for (const [d, cs] of porDia) {
      const reais = cs.filter((c) => !c.semNeg); if (!reais.length) continue;
      const m = reais.map((c) => c.medio), u = reais[reais.length - 1];
      dias.push({ d, o: m[0], h: Math.max.apply(null, m), l: Math.min.apply(null, m), c: m[m.length - 1], compra: u.compra, venda: u.venda,
        ref: u.compraAc > 0 && u.vendaAc > 0 ? (u.compraAc + u.vendaAc) / 2 : m[m.length - 1], cortes: cs });
    }
    if (!dias.length) return null;
    const fech = dias.map((x) => x.c), n = fech.length;
    const m10 = C.mms(fech, 10), m50 = C.mms(fech, 50), ifr = C.ifr(fech, 14), pv = C.picosVales(fech, S.limiarPivo || 0.02);
    let sinal = null, desde = null;
    if (m10[n - 1] != null && m50[n - 1] != null) {
      sinal = m10[n - 1] >= m50[n - 1] ? "alta" : "baixa";
      for (let i = n - 1; i >= 0 && m50[i] != null; i--) { if ((m10[i] >= m50[i] ? "alta" : "baixa") !== sinal) break; desde = dias[i].d; }
    }
    const hoje = dias[n - 1], ontem = n > 1 ? dias[n - 2] : null, reaisHoje = hoje.cortes.filter((c) => !c.semNeg), ult = reaisHoje[reaisHoje.length - 1];
    // spread mediano por horário nos últimos 60 pregões
    const janela = dias.slice(-60), horas = {};
    for (const x of janela) for (const c of x.cortes) if (!c.semNeg) (horas[c.h] = horas[c.h] || []).push(c.spread);
    const spreadHora = Object.keys(horas).sort().map((h) => ({ h, med: C.mediana(horas[h]), n: horas[h].length }));
    const melhor = spreadHora.length ? spreadHora.reduce((a, b) => (b.med < a.med ? b : a)) : null;
    const conf = pv.filter((x) => x.confirmado), ultPico = conf.filter((x) => x.tipo === "pico").pop(), ultVale = conf.filter((x) => x.tipo === "vale").pop();
    const ag = agoraAssuncao();
    // o dia típico: compra e venda de cada corte contra o preço médio do próprio dia (bps), mediana de 60 pregões
    const desv = (x) => { const reais = x.cortes.filter((c) => !c.semNeg), mm = C.media(reais.map((c) => c.medio)); return reais.map((c) => ({ h: c.h, co: (c.compra / mm - 1) * 1e4, ve: (c.venda / mm - 1) * 1e4 })); };
    const acc = {}; for (const x of janela) for (const c of desv(x)) { (acc[c.h] = acc[c.h] || { co: [], ve: [] }).co.push(c.co); acc[c.h].ve.push(c.ve); }
    const tipico = Object.keys(acc).sort().map((h) => ({ h, compra: C.mediana(acc[h].co), venda: C.mediana(acc[h].ve), n: acc[h].co.length }));
    tipico.forEach((t) => { t.spread = t.venda - t.compra; });
    const diaHoje = desv(hoje);
    const melhorVenda = tipico.length ? tipico.reduce((a, b) => (b.compra > a.compra ? b : a)) : null;   // quem vende dólar recebe a cotação de compra
    const melhorCompra = tipico.length ? tipico.reduce((a, b) => (b.venda < a.venda ? b : a)) : null;    // quem compra dólar paga a cotação de venda
    // métodos de análise técnica → nota de −2 (forte queda do dólar) a +2 (forte alta); mesma conta do histórico do termômetro (calc.js)
    const T = C.termometro(fech, S.limiarPivo || 0.02), metodos = T.metodos, sintese = T.sintese, sinteseTend = T.sinteseTend, bb = T.bb;
    // projeção: 42 pregões (≈ 60 dias corridos); o 21º pregão ≈ 30 dias
    const proj = C.projetar(fech, 42);
    if (proj) { let d = hoje.d; proj.pontos.forEach((pt) => { do { d = C.somaDias(d, 1); } while ([0, 6].indexOf(new Date(d + "T12:00:00Z").getUTCDay()) >= 0); pt.d = d; }); }
    return { dias, fech, m10, m50, ifr, pv, sinal, desde, hoje, ontem, ult, ref: hoje.ref, varDia: ontem ? ult.medio / ontem.c - 1 : null,
      mom60: n > 60 ? fech[n - 1] / fech[n - 61] - 1 : null, mom20: n > 20 ? fech[n - 1] / fech[n - 21] - 1 : null, spreadHora, melhor,
      spread30: C.mediana([].concat.apply([], dias.slice(-30).map((x) => x.cortes.filter((c) => !c.semNeg).map((c) => c.spread)))),
      resistencia: ultPico ? ultPico.v : null, suporte: ultVale ? ultVale.v : null, max: Math.max.apply(null, dias.map((x) => x.h)), min: Math.min.apply(null, dias.map((x) => x.l)),
      tipico, diaHoje, melhorVenda, melhorCompra, metodos, sintese, sinteseTend, proj, bb,
      aberto: mercadoAberto() && hoje.d === ag.d, chave: hoje.d + " " + ult.h + " " + ult.compra + " " + ult.venda };
  }

  function montar(D, S) {
    const M = { hoje: hojeISO(), S };
    const mesAtual = C.mesDe(M.hoje);
    const inicioJanela = (C.anoDe(M.hoje) - S.anos) + M.hoje.slice(4);

    // ================================================================ câmbio
    const fxMapa = new Map();
    for (const l of D.lotes) if (entre(l.cot, 4000, 9500)) fxMapa.set(l.d, l.cot);
    for (const c of D.yp.compras) if (entre(c.cambio, 4000, 9500)) fxMapa.set(c.d, c.cambio);
    D.fx.histPyg.d.forEach((d, i) => fxMapa.set(d, D.fx.histPyg.v[i]));
    // por cima, a cotização do BCP dia a dia (robô, pública): a série da AwesomeAPI fica uns 4% abaixo do BCP
    const pygBcp = D.anc && D.anc.pyg;
    if (pygBcp && pygBcp.d) pygBcp.d.forEach((d, i) => { if (entre(pygBcp.v[i], 4000, 9500)) fxMapa.set(d, pygBcp.v[i]); });
    // câmbio do BCP (referencial do mercado flutuante): quando existe, é ele que vale no painel inteiro
    M.cambio = cambio(D.yp.cambioBcp, S);
    try { M.ndf = travasNdf(D.yp.ndf, pygBcp, M.cambio, M.hoje); } catch (e) { console.error("[MercadoBoi] NDF:", e); M.ndf = null; }
    M.intra = D.intra || null;   // câmbio intradiário (módulos B e C do modelo v2)
    try { M.conf = desempenho(D.yp.vendas, M.hoje, D.yp.parceiros || C.listaParceiros(S.parceiros)); } catch (e) { console.error("[MercadoBoi] confinamento:", e); M.conf = null; }
    try { M.sen = senacsa(D.sen); } catch (e) { console.error("[MercadoBoi] SENACSA:", e); M.sen = null; }
    // índice 100: guarani (BCP referencial + o BCP de hoje), real (PTAX + o comercial de agora) e DXY
    {
      const P = D.anc && D.anc.pyg, Mo = (D.anc && D.anc.moedas) || {}, hoje = new Date(Date.now() - 3 * 36e5).toISOString().slice(0, 10);
      const comHoje = (s, v) => (!s ? null : v && s.d[s.d.length - 1] < hoje ? { d: s.d.concat(hoje), v: s.v.concat(v), vivo: true } : s);
      M.moedas = {
        pyg: comHoje(P, M.cambio && M.cambio.ref), brl: comHoje(Mo.brl, D.fx && D.fx.brl > 3 && D.fx.brl < 10 ? D.fx.brl : null), dxy: Mo.dxy || null,
      };
    }
    // modelo v2 do câmbio (tendência de 7 a 90 dias, velocímetro, faixas): vem pronto do robô do repositório
    if (M.cambio) M.cambio.v2 = D.v2 || null;
    if (M.cambio) M.cambio.dias.forEach((x) => fxMapa.set(x.d, x.ref));
    const fxD = [...fxMapa.keys()].sort(), fxV = fxD.map((d) => fxMapa.get(d));
    // dólar de hoje: o BCP pela ponte; sem a chave, o último corte público do BCP (robô intradiário) ou o último dia do BCP;
    // a cotação de mercado (AwesomeAPI) só em último caso
    const corteBcp = D.intra && D.intra.base && entre(D.intra.base.media, 4000, 9500) ? D.intra.base.media : null;
    const pygHoje = (M.cambio && M.cambio.ref) || corteBcp || (pygBcp && pygBcp.v && pygBcp.v.length ? pygBcp.v[pygBcp.v.length - 1] : null) || D.fx.pyg || (fxV.length ? fxV[fxV.length - 1] : null);
    const pygEm = fxD.length ? C.ultimoAte(fxD, fxV) : () => pygHoje;
    const brlHoje = D.fx.brl || (D.b3.dol[0] && D.b3.dol[0].preco) || null;
    const brlEm = (venc) => (D.b3.dol.length ? interp(D.b3.dol, venc) : brlHoje);
    M.fx = { pyg: pygHoje, brl: brlHoje, pygEm, fontePyg: M.cambio || corteBcp || pygBcp ? "BCP" : "mercado" };

    // ================================================================ boi gordo
    const anc = D.anc.boi, va = D.gordo;
    // Brasil: série âncora (US$/kg carcaça) + Indicador do Boi DATAGRO dia a dia (série de 2026 e primitiva) + o de hoje (R$/@ ÷ 15 ÷ dólar).
    // Dia do DATAGRO com o próprio dólar (PTAX) vale mais que a âncora: os últimos dias da âncora (29/04 a 05/05/2026) estavam 3–5 % acima.
    const ancFim = anc.d[anc.d.length - 1] || "";
    const brMapa = new Map(); anc.d.forEach((d, i) => brMapa.set(d, anc.br[i]));
    const ptsBr = ((D.br && D.br.pontos) || []).slice();
    const brHoje = D.br && D.br.hoje;
    if (brHoje && !ptsBr.some((x) => x.d === brHoje.d)) ptsBr.push({ d: brHoje.d, rs: brHoje.rs, brl: null });
    const fxBr = (x) => x.brl > 3 ? x.brl : (D.fx.brl || null);
    ptsBr.forEach((x) => { const f = fxBr(x); if (f && (x.brl > 3 || x.d > ancFim)) brMapa.set(x.d, x.rs / 15 / f); });
    const brD = [...brMapa.keys()].sort(), brV = brD.map((d) => brMapa.get(d));
    const pyD = [], pyV = [];
    const corteVA = va.length ? va[0].d : "9999";
    anc.d.forEach((d, i) => { if (d < corteVA) { pyD.push(d); pyV.push(anc.py[i]); } });
    va.forEach((l) => { pyD.push(l.d); pyV.push(l.nov); });
    const pyEm = C.ultimoAte(pyD, pyV);
    // depois do fim da âncora, o basis diário sai do Valor Agro contra o DATAGRO do mesmo dia
    const basisNovo = brD.filter((d) => d > ancFim && va.length && d >= va[0].d).map((d) => ({ d, b: pyEm(d) / brMapa.get(d) - 1 }));
    const ult = va.length ? va[va.length - 1] : null;
    const pyHoje = ult ? ult.nov : pyV[pyV.length - 1];
    let pySemana = null;
    if (va.length) { const alvo = C.somaDias(ult.d, -7); pySemana = C.ultimoAte(va.map((l) => l.d), va.map((l) => l.nov))(alvo); }

    // nossas vendas (confinamento): preço médio mensal ponderado por cabeças
    const vendasToro = D.yp.vendas.filter((v) => /TORO|NOVILLO|MACHO/.test(v.cat) || !v.cat);
    const vendasPreco = vendasToro.filter((v) => entre(v.preco, 1.5, 12) && (S.lotesPreco === "todos" || v.rural));
    const vendaMes = C.porMes(vendasPreco.map((v) => ({ d: v.d, v: v.preco, w: v.cab })));
    const corte45 = C.somaDias(M.hoje, -45);
    const rec = vendasPreco.filter((v) => v.d >= corte45);
    let vendaHoje = rec.length ? C.mediaPond(rec.map((v) => v.preco), rec.map((v) => v.cab)) : null, vendaRef = rec.length ? "45 dias" : null;
    if (vendaHoje == null && vendaMes.size) { const k = [...vendaMes.keys()].sort().pop(); vendaHoje = vendaMes.get(k); vendaRef = "média de " + k; }
    const cabRec = rec.reduce((s, v) => s + v.cab, 0);
    const porPreco = {}; rec.forEach((v) => { const k = v.preco.toFixed(2); porPreco[k] = (porPreco[k] || 0) + v.cab; });
    const ultVenda = rec.length ? rec[rec.length - 1] : null;
    const vendaDet = rec.length ? { min: Math.min.apply(null, rec.map((v) => v.preco)), max: Math.max.apply(null, rec.map((v) => v.preco)), ultPreco: ultVenda.preco, ultData: ultVenda.d,
      porPreco: Object.keys(porPreco).sort().map((k) => ({ preco: +k, cab: porPreco[k] })) } : null;

    // basis Paraguai × Brasil (% sobre o Brasil), sazonal
    const basisBoi = anc.d.map((d, i) => ({ d, b: anc.py[i] / brMapa.get(d) - 1 })).concat(basisNovo);
    const sazBoi = C.basisSazonal(basisBoi, S.qmin, S.qmax, S.basisAnosBoi, M.hoje);
    const anoCorr = String(C.anoDe(M.hoje));
    const basisAno = C.porMes(basisBoi.filter((l) => l.d.slice(0, 4) === anoCorr).map((l) => ({ d: l.d, v: l.b })));

    // curva BGI em US$/kg carcaça e equivalente Paraguai
    const curvaBoi = D.b3.bgi.filter((c) => c.venc >= M.hoje.slice(0, 8) + "01").slice(0, 12).map((c) => {
      const fx = brlEm(c.venc), usd = fx ? c.preco / 15 / fx : null, s = sazBoi[+c.venc.slice(5, 7) - 1];
      return { cod: c.cod, venc: c.venc, reais: c.preco, fx, usd, aberto: c.aberto, liquido: c.ultimo != null,
        pyMin: usd && s.qmin != null ? usd * (1 + s.qmin) : null, pyMed: usd && s.med != null ? usd * (1 + s.med) : null, pyMax: usd && s.qmax != null ? usd * (1 + s.qmax) : null,
        bMin: s.qmin, bMed: s.med, bMax: s.qmax };
    });
    const frenteBoi = curvaBoi[0] || null;
    const basisHoje = frenteBoi && frenteBoi.usd && pyHoje ? pyHoje / frenteBoi.usd - 1 : null;
    if (basisHoje != null) basisAno.set(mesAtual, basisHoje);
    const brUlt = brD.length ? { d: brD[brD.length - 1], usd: brV[brV.length - 1] } : null;
    M.boi = { pyD, pyV, brD, brV, brUlt, brHoje, ancFim: anc.d[anc.d.length - 1], pyHoje, pySemana, ue: ult ? ult.ue : null, vaca: ult ? ult.vaca : null, dataVA: ult ? ult.d : null,
      vendaMes, vendaHoje, vendaRef, cabRec, vendaDet, premio: vendaHoje != null && pyHoje ? vendaHoje - pyHoje : null,
      saz: sazBoi, basisAno, basisHoje, curva: curvaBoi, frente: frenteBoi, inicioJanela };

    // ---- limites teóricos: o "preço ao produtor" da planilha é o novillo do Valor Agro da segunda-feira (bate semana a semana).
    // Depois da última semana digitada, o painel continua a série sozinho com o Valor Agro, e a última semana fica com o dado mais recente.
    if (M.sen && M.sen.limites && pyD.length) try { limitesAteHoje(M.sen.limites, pyD, pyV, C.ultimoAte(pyD, pyV), pyD[pyD.length - 1]); } catch (e) { console.error("[MercadoBoi] limites:", e); }

    // ================================================================ milho
    // milho interno do Paraguai e CCM à vista: relatório da StoneX (nível produtor), até onde ele vai; o basis segue além
    // (cauda digitalizada dos gráficos de spread da StoneX)
    const am0 = D.anc.milho, am = Object.assign({}, am0, { estimado: am0.d.map(() => false) });
    const DISP = S.milhoDisponivel != null ? +S.milhoDisponivel : 17;   // produtor → disponível, US$/t
    const basisMilho = am0.d.map((d, i) => ({ d, b: am0.basis[i] })).concat(am0.cauda_d.map((d, i) => ({ d, b: am0.cauda_basis[i] })));
    const sazMilho = C.basisSazonal(basisMilho, S.qmin, S.qmax, S.basisAnosMilho, M.hoje);
    const basisMilhoAno = C.porMes(basisMilho.filter((l) => l.d.slice(0, 4) === anoCorr).map((l) => ({ d: l.d, v: l.b })));
    const curvaMilho = D.b3.ccm.filter((c) => c.venc >= M.hoje.slice(0, 8) + "01").slice(0, 10).map((c) => {
      const fx = brlEm(c.venc), usd = fx ? (c.preco / 60 * 1000) / fx : null, s = sazMilho[+c.venc.slice(5, 7) - 1];
      return { cod: c.cod, venc: c.venc, reais: c.preco, fx, usd, liquido: c.ultimo != null,
        pyMin: usd != null && s.qmin != null ? usd + s.qmin : null, pyMed: usd != null && s.med != null ? usd + s.med : null, pyMax: usd != null && s.qmax != null ? usd + s.qmax : null,
        bMin: s.qmin, bMed: s.med, bMax: s.qmax };
    });
    const milhoMes = C.porMes(D.yp.milho.map((x) => ({ d: x.d, v: x.usd, w: x.t })));
    const corte60 = C.somaDias(M.hoje, -60);
    const mRec = D.yp.milho.filter((x) => x.d >= corte60);
    let milhoHoje = mRec.length ? C.mediaPond(mRec.map((x) => x.usd), mRec.map((x) => x.t)) : null, milhoRef = mRec.length ? "compras de 60 dias" : null;
    if (milhoHoje == null && milhoMes.size) { const k = [...milhoMes.keys()].sort().pop(); milhoHoje = milhoMes.get(k); milhoRef = "compras de " + window.Telas.F.mesAno(k + "-01"); }
    const frenteMilho = curvaMilho[0] || null;
    // Chicago: centavos de dólar por bushel → US$/t (1 t de milho = 39,368 bushels)
    const cme = (D.cme ? D.cme.contratos : []).filter((c) => c.venc >= M.hoje.slice(0, 8) + "01").slice(0, 8).map((c) => ({ cod: c.cod, venc: c.venc, cents: c.preco, usd: c.preco / 100 * 39.368,
      var: c.anterior > 0 ? c.preco / c.anterior - 1 : null }));
    M.milho = { d: am.d, py: am.py, b3: am.b3, saz: sazMilho, basisAno: basisMilhoAno, curva: curvaMilho, frente: frenteMilho, milhoMes, milhoHoje, milhoRef,
      tMes: mRec.reduce((s, x) => s + x.t, 0), contratos: D.yp.contratosMilho, cme, cmeAtualizado: D.cme ? D.cme.atualizado : null, basisNosso: milhoHoje != null && frenteMilho && frenteMilho.usd ? milhoHoje - DISP - frenteMilho.usd : null, disp: DISP, estimado: am.estimado, fimStoneX: am0.d[am0.d.length - 1],
      ultimoBasis: basisMilho.length ? basisMilho[basisMilho.length - 1] : null, inicioJanela };

    // ================================================================ relação de troca boi ÷ milho no Paraguai
    // kg de milho que 1 kg de carcaça de novillo compra = (US$/kg carcaça) ÷ (US$/t de milho ÷ 1.000)
    const troca = (bo, mi) => (bo > 0 && mi > 0 ? 1000 * bo / mi : null);
    // o confinamento paga o milho disponível: preço ao produtor (nível da StoneX) + DISP
    const trocaHist = am.d.map((d, i) => { const bo = pyEm(d), mi = am.py[i] + DISP; return bo && am.py[i] ? { d, boi: bo, milho: mi, r: troca(bo, mi), est: am.estimado[i] } : null; }).filter(Boolean);
    const rsOrd = trocaHist.map((x) => x.r).sort((x, y) => x - y);
    const boiMes = C.porMes(pyD.map((d, i) => ({ d, v: pyV[i] })));
    const trocaNosso = [...milhoMes.entries()].filter(([k, v]) => v > 0 && boiMes.get(k)).map(([k, v]) => ({ d: k + "-15", boi: boiMes.get(k), milho: v, r: troca(boiMes.get(k), v) })).sort((x, y) => (x.d < y.d ? -1 : 1));
    const ccmMes = new Map(curvaMilho.filter((c) => c.pyMed > 0).map((c) => [c.venc.slice(0, 7), c]));
    const trocaCurva = curvaBoi.filter((c) => c.pyMed > 0 && ccmMes.has(c.venc.slice(0, 7))).map((c) => { const k = ccmMes.get(c.venc.slice(0, 7));
      return { venc: c.venc, bgi: c.cod, ccm: k.cod, boi: c.pyMed, milho: k.pyMed + DISP, r: troca(c.pyMed, k.pyMed + DISP) }; });
    M.troca = { hist: trocaHist, nosso: trocaNosso, curva: trocaCurva, ancFim: am0.d[am0.d.length - 1],
      p10: C.quantil(rsOrd, 0.1), med: C.quantil(rsOrd, 0.5), p90: C.quantil(rsOrd, 0.9), desde: am.d[0],
      hoje: (() => { if (!frenteMilho || !(frenteMilho.usd > 0) || !pyHoje) return null;
        const ub = basisMilho.length ? basisMilho[basisMilho.length - 1] : null, recente = ub && C.difDias(ub.d, M.hoje) <= 21;
        const mi = frenteMilho.usd + (recente ? ub.b : frenteMilho.bMed) + DISP;
        return { boi: pyHoje, milho: mi, r: troca(pyHoje, mi), cod: frenteMilho.cod, basis: recente ? ub.b : frenteMilho.bMed, basisDe: recente ? ub.d : "mediana do mês" }; })(), disp: DISP,
      ypoti: M.boi.vendaHoje != null && milhoHoje != null ? { boi: M.boi.vendaHoje, milho: milhoHoje, r: troca(M.boi.vendaHoje, milhoHoje) } : null };

    // ================================================================ relação de troca com os futuros (diesel, milho B3, soja, ureia)
    try { M.trocaF = trocaFuturos(D.anc && D.anc.tf, pyD, pyV, M.boi.pyHoje, M.boi.dataVA, D.b3 && D.b3.ccm, brlHoje, M.hoje, D.anc && D.anc.pg, D.anc && D.anc.milho, DISP); } catch (e) { console.error("[MercadoBoi] troca com futuros:", e); M.trocaF = null; }

    // ================================================================ reposição
    const ind = D.ind, u = ind.length ? ind[ind.length - 1] : null;
    const ant = ind.length > 1 ? ind[ind.length - 2] : null;
    const agio = ind.map((r) => {
      const fx = pygEm(r.d), nov = pyEm(r.d), vivo = nov * S.rcVivo;
      return { d: r.d, a180: fx && vivo ? r.m180 / fx / vivo - 1 : null, a360: fx && vivo ? r.m360 / fx / vivo - 1 : null };
    });
    const indD = ind.map((r) => r.d), indEm = ind.length ? C.ultimoAte(indD, ind) : () => null;
    // base da comparação (ajustável): "vendedor" = preço por cabeça ÷ peso sem desbaste; "balanca" = ÷ peso de balança na chegada;
    // "posto" = custo total (animal + frete + comissão) ÷ peso de balança. IVA tirado do nosso preço e comissão somada ao leilão, se informados.
    const baseC = S.baseCompra || "vendedor", fIva = 1 + (+S.ivaCompras || 0), fCom = 1 + (+S.comissaoLeilao || 0);
    const compras = D.yp.compras.filter((c) => entre(c.peso, 60, 450) && entre(c.pkg, 4000, 45000) && (!c.dono || /RURAL/i.test(c.dono))).map((c) => {
      const temBal = entre(c.pesoFaz, 60, 450);
      const peso = baseC !== "vendedor" && temBal ? c.pesoFaz : c.peso;
      const pcab = (baseC === "posto" && c.custoFaz > 0 ? c.custoFaz : c.pcab) / fIva, pkg = pcab / peso;
      const r = indEm(c.d), cc = r ? (c.sexo === "Fêmea" ? r.cF : r.cM) : null;
      const fx = entre(c.cambio, 4000, 9500) ? c.cambio : pygEm(c.d), nov = pyEm(c.d);
      const ref = r ? C.precoKg(r.beta, cc, peso) * fCom : null;
      return Object.assign({}, c, { peso, pcab, pkg, pesoVend: c.peso, desvio: r && c.d >= indD[0] && ref ? Math.log(pkg / ref) : null, ref,
        agio: fx && nov ? pkg / fx / (nov * S.rcVivo) - 1 : null });
    }).filter((c) => entre(c.pkg, 4000, 45000));
    const corteCompras = C.somaDias(M.hoje, -S.diasCompras);
    const cRec = compras.filter((c) => c.d >= corteCompras && c.desvio != null);
    const desvioMes = C.porMes(compras.filter((c) => c.desvio != null).map((c) => ({ d: c.d, v: c.desvio, w: c.cab })));
    const cabMes = new Map(); compras.forEach((c) => cabMes.set(C.mesDe(c.d), (cabMes.get(C.mesDe(c.d)) || 0) + c.cab));
    const corteNuvem = C.somaDias(M.hoje, -7 * S.semanasNuvem);
    const c12 = compras.filter((c) => c.d >= C.somaDias(M.hoje, -365) && c.desvio != null && c.sexo === "Macho");
    const porFaixa = [["até 200 kg", (c) => c.peso < 200], ["200 a 260 kg", (c) => c.peso >= 200 && c.peso < 260], ["260 kg ou mais", (c) => c.peso >= 260]].map(([nome, f]) => {
      const a = c12.filter(f); return { nome, n: a.length, cab: a.reduce((t, c) => t + c.cab, 0), desvio: a.length ? C.mediaPond(a.map((c) => c.desvio), a.map((c) => c.cab)) : null }; });
    const nuvemM = D.lotes.filter((l) => l.d >= corteNuvem && entre(l.peso, 60, 450) && entre(l.pkg, 4000, 45000) && l.sexo === "Macho");
    const ajustePond = C.mqoPond(nuvemM.map((l) => l.peso), nuvemM.map((l) => l.pkg * l.peso), nuvemM.map((l) => (l.cab > 0 ? l.cab : 1)));
    // régua de 2º grau (forma alternativa) e o valor marginal do kg em 180 e 360 kg
    const regua2 = C.reguaQuad(D.lotes, ind, { desde: C.somaDias(inicioJanela, -7) });
    const quad = ind.filter((r) => regua2.has(r.d) && r.beta > 0).map((r) => { const g = regua2.get(r.d), q180 = C.pontoQuad(r.beta, g, 180), q360 = C.pontoQuad(r.beta, g, 360);
      return { d: r.d, g, b180: q180.b, b360: q360.b, p180: q180.p, p360: q360.p, rQ180: q180.razao, rQ360: q360.razao,
        rL180: r.cM > 0 ? 180 / (180 + r.cM) : null, rL360: r.cM > 0 ? 360 / (360 + r.cM) : null }; });
    // painel de bordo da reposição: α e β em US$ (câmbio do BCP de cada semana) e os oito números
    const parBordo = { g: +S.bordoGmd, c: +S.bordoDiaria, wLeve: +S.bordoLeve, wPesado: +S.bordoPesado, i: +S.bordoJuro,
      gA: +S.bordoGA, cA: +S.bordoCA, gB: +S.bordoGB, cB: +S.bordoCB, t: +S.bordoDesmama };
    const abUS = ind.map((r) => { const fx = pygEm(r.d); return fx && r.aM > 0 && r.beta > 0 ? { d: r.d, a: r.aM / fx, b: r.beta / fx } : null; }).filter(Boolean);
    let bordo = null;
    if (abUS.length) {
      const fxHoje = M.fx && M.fx.pyg ? M.fx.pyg : null, ult = abUS[abUS.length - 1];
      const aH = u && fxHoje ? u.aM / fxHoje : ult.a, bH = u && fxHoje ? u.beta / fxHoje : ult.b;
      const desde = abUS.filter((x) => x.d >= "2019-01-01"), pctl = (arr, v) => arr.filter((q) => q <= v).length / arr.length;
      const h4 = abUS.length > 4 ? abUS[abUS.length - 5] : null;
      bordo = Object.assign(C.oitoNumeros(aH, bH, parBordo), { par: parBordo, d: u ? u.d : ult.d, fx: fxHoje,
        pA: pctl(desde.map((x) => x.a), aH), pB: pctl(desde.map((x) => x.b), bH), medA: C.mediana(desde.map((x) => x.a)), medB: C.mediana(desde.map((x) => x.b)),
        vA4: h4 ? aH / h4.a - 1 : null, vB4: h4 ? bH / h4.b - 1 : null, serie: abUS });
    }
    M.repo = { bordo, ind, u, ant, agio, compras, quad, quadHoje: quad.length ? quad[quad.length - 1] : null, comprasRec: compras.filter((c) => c.d >= corteCompras),
      desvioRec: cRec.length ? C.mediaPond(cRec.map((c) => c.desvio), cRec.map((c) => c.cab)) : null, cabRec: cRec.reduce((s, c) => s + c.cab, 0), nRec: cRec.length,
      desvioMes, cabMes, nuvem: D.lotes.filter((l) => l.d >= corteNuvem && entre(l.peso, 60, 450) && entre(l.pkg, 4000, 45000) && (l.sexo === "Macho" || l.sexo === "Fêmea")),
      agioHoje: agio.length ? agio[agio.length - 1] : null, inicioJanela, porFaixa, ajustePond, baseCompra: baseC,
      negocios: D.lotes.filter((l) => l.d >= inicioJanela && l.sexo === "Macho" && entre(l.peso, 60, 450) && entre(l.pkg, 4000, 45000)) };

    // ================================================================ lucratividade (método da conta manual "Rentabilidade Histórica")
    // recria (com a RIP) a custo fixo por cabeça; confinamento com pesos, dias, diária, RC e preço reais do mês; transferência ao preço do toretón.
    const PY = C.mesclar(C.PADRAO_YPOTI, { custoRecria: +S.custoRecria > 0 ? +S.custoRecria : C.PADRAO_YPOTI.custoRecria, diasRecria: +S.diasRecria > 0 ? +S.diasRecria : C.PADRAO_YPOTI.diasRecria });
    const lotesInd = vendasToro.filter((v) => (S.lotesPreco === "todos" || v.rural) && entre(v.pesoIni, 200, 520) && entre(v.pesoFim, 300, 750));
    const mesesLotes = [...new Set(lotesInd.map((v) => C.mesDe(v.d)))].sort();
    const primeiro = mesesLotes.length ? mesesLotes[Math.max(0, mesesLotes.length - 72)] : (ind.length ? C.mesDe(ind[0].d) : mesAtual);
    const meses = C.mesesEntre(primeiro, mesAtual);
    const serieL = (campo, a, b) => C.preencher(meses, C.porMes(lotesInd.filter((v) => entre(v[campo], a, b)).map((v) => ({ d: v.d, v: v[campo], w: v.cab }))));
    const Z = { pe: serieL("pesoIni", 200, 520), ps: serieL("pesoFim", 300, 750), rc: serieL("rcFin", 0.48, 0.63), dias: serieL("dias", 40, 220), diaria: serieL("diaria", 1, 6) };
    // o que a operação do confinamento realmente custou e rendeu no mês (planilha de resultados), sem preencher meses vazios
    const real = (campo) => C.porMes(lotesInd.filter((v) => v[campo] > 0).map((v) => ({ d: v.d, v: v[campo], w: v.cab })));
    const realEnt = real("entrada"), realConf = real("custoConf"), realRec = real("receita");
    // preço da reposição: o que a Ypoti pagou (machos; desmamante < 200 kg, senão 200–250; toretón > 300 kg, senão 250–300) ou o indicador dos leilões
    const comprasM = D.yp.compras.filter((c) => c.sexo === "Macho" && (!c.dono || /RURAL/i.test(c.dono)) && entre(c.pkg, 4000, 45000) && entre(c.peso, 60, 450));
    const classe = (f) => C.porMes(comprasM.filter(f).map((c) => ({ d: c.d, v: c.pkg, w: c.cab })));
    const junta = (a, b) => { const m = new Map(b); a.forEach((v, k) => m.set(k, v)); return m; };
    const ypDesm = junta(classe((c) => c.peso < 200), classe((c) => c.peso >= 200 && c.peso < 250));
    const ypTor = junta(classe((c) => c.peso > 300), classe((c) => c.peso >= 250 && c.peso <= 300));
    const ffill = (mapa) => { let ult = null; const pri = [...mapa.keys()].sort()[0]; return meses.map((m) => { if (mapa.has(m)) ult = mapa.get(m); return ult != null ? ult : (pri ? mapa.get(pri) : null); }); };
    const usaYpoti = S.precoReposicao !== "leilao" && ypDesm.size > 0 && ypTor.size > 0;
    const desmM = usaYpoti ? ffill(ypDesm) : C.preencher(meses, C.porMes(ind.map((r) => ({ d: r.d, v: r.m180 })))).v;
    const torM = usaYpoti ? ffill(ypTor) : C.preencher(meses, C.porMes(ind.map((r) => ({ d: r.d, v: r.m360 })))).v;
    const fxM = C.preencher(meses, C.porMes(fxD.map((d, i) => ({ d, v: fxV[i] }))));
    const pyM = C.preencher(meses, C.porMes(pyD.map((d, i) => ({ d, v: pyV[i] }))));
    const vendaM = C.preencher(meses, vendaMes);
    const temVenda = vendaMes.size > 0;
    const serie = meses.map((m, i) => {
      const venda = temVenda && vendaM.v[i] != null ? vendaM.v[i] : (pyM.v[i] != null ? pyM.v[i] + S.premioSemDados : PY.venda);
      const p = C.mesclar(PY, { desmamante: desmM[i], toreton: torM[i], cambio: fxM.v[i], venda, pesoEntrada: Z.pe.v[i], pesoSaida: Z.ps.v[i], rc: Z.rc.v[i], dias: Z.dias.v[i], diaria: Z.diaria.v[i] });
      const r = C.lucroYpoti(p);
      return { mes: m, r, mercado: pyM.v[i], vendaEstimada: !temVenda || vendaM.est[i], zootEstimada: Z.pe.est[i],
        oper: { compra: realEnt.has(m) ? realEnt.get(m) : null, compraMercado: r.conf.compra, engorda: realConf.has(m) ? realConf.get(m) : null, receita: realRec.has(m) ? realRec.get(m) : null } };
    });
    // "hoje": preços mais recentes; zootecnia = média dos 3 últimos meses fechados com abate
    const fechados = mesesLotes.filter((m) => m < mesAtual).slice(-3);
    const l3 = lotesInd.filter((v) => fechados.indexOf(C.mesDe(v.d)) >= 0);
    const m3 = (campo, a, b) => { const x = l3.filter((v) => entre(v[campo], a, b)); return x.length ? C.mediaPond(x.map((v) => v[campo]), x.map((v) => v.cab)) : null; };
    const recentes = (f, dias) => { const x = comprasM.filter((c) => f(c) && c.d >= C.somaDias(M.hoje, -dias)); return x.length ? C.mediaPond(x.map((c) => c.pkg), x.map((c) => c.cab)) : null; };
    const desmHoje = usaYpoti ? (recentes((c) => c.peso < 200, 60) || recentes((c) => c.peso < 250, 60) || desmM[desmM.length - 1]) : (u ? u.m180 : null);
    const torHoje = usaYpoti ? (recentes((c) => c.peso > 300, 60) || recentes((c) => c.peso >= 250, 60) || torM[torM.length - 1]) : (u ? u.m360 : null);
    const vendaAtual = +S.vendaManual > 0 ? +S.vendaManual : vendaHoje != null ? vendaHoje : (pyHoje != null ? pyHoje + S.premioSemDados : PY.venda);
    const pHoje = C.mesclar(PY, { desmamante: desmHoje, toreton: torHoje, cambio: pygHoje, venda: vendaAtual,
      pesoEntrada: m3("pesoIni", 200, 520), pesoSaida: m3("pesoFim", 300, 750), rc: m3("rcFin", 0.48, 0.63), dias: m3("dias", 40, 220), diaria: m3("diaria", 1, 6) });
    const atual = C.lucroYpoti(pHoje);
    // sensibilidade: lucro do ciclo × preço do gordo × preço do desmamante
    const dv = [-0.6, -0.4, -0.2, 0, 0.2, 0.4, 0.6], db = [-0.15, -0.10, -0.05, 0, 0.05, 0.10, 0.15];
    const sens = { dv, db, z: db.map((b) => dv.map((v) => C.lucroYpoti(C.mesclar(pHoje, { venda: pHoje.venda + v, desmamante: pHoje.desmamante * (1 + b) })).global.lucro)) };
    M.lucro = { serie: serie.slice(-60), atual, pHoje, PY, fechados, sens, temVenda, usaYpoti, nLotes: l3.reduce((t, v) => t + v.cab, 0),
      vendaRef: +S.vendaManual > 0 ? "informado nas configurações" : vendaHoje != null ? (rec.length ? "média ponderada das vendas dos últimos 45 dias" : vendaRef) : (pyHoje != null ? "Valor Agro (sem venda nossa)" : "padrão") };
    M.noticias = D.noticias ? D.noticias.itens : [];
    // ================================================================ cotações do topo (verde ou vermelho pelo acumulado do dia)
    const liq = (cs) => { const a = cs.filter((c) => c.ultimo != null); return a.length ? a.reduce((x, y) => ((y.aberto || 0) > (x.aberto || 0) ? y : x)) : (cs[0] || null); };
    const fb = liq(D.b3.bgi.filter((c) => c.venc >= M.hoje)), fm = liq(D.b3.ccm.filter((c) => c.venc >= M.hoje));
    const vaAnt = va.length > 1 ? (() => { for (let i = va.length - 2; i >= 0; i--) if (va[i].d < ult.d) return va[i].nov; return null; })() : null;
    M.tk = [
      { id: "boi", rot: "Boi PY", val: pyHoje, dec: 2, var: vaAnt ? pyHoje / vaAnt - 1 : null, dica: "Novillo Valor Agro, US$/kg carcaça; variação contra o dia anterior" },
      brHoje ? { id: "boisp", rot: "Boi SP", val: brHoje.rs, dec: 2, var: brHoje.var, dica: "Indicador do Boi DATAGRO SP, R$/@ à vista, " + brHoje.d.slice(8, 10) + "/" + brHoje.d.slice(5, 7) + "; variação contra o dia anterior", opc: true } : null,
      { id: "bez", rot: "Bezerro", val: u ? u.m180 : null, dec: 0, var: u && ant ? u.m180 / ant.m180 - 1 : null, dica: "Macho de 180 kg, Gs/kg vivo; variação contra a semana anterior", opc: true },
      { id: "bgi", rot: fb ? fb.cod : "BGI", val: fb ? fb.preco : null, dec: 2, var: fb && fb.ultimo && fb.ajuste ? fb.ultimo / fb.ajuste - 1 : null, vivo: b3Aberta() && fb && fb.ultimo != null, dica: "Boi gordo futuro na B3, R$/@; variação contra o ajuste de ontem" },
      { id: "ccm", rot: fm ? fm.cod : "CCM", val: fm ? fm.preco : null, dec: 2, var: fm && fm.ultimo && fm.ajuste ? fm.ultimo / fm.ajuste - 1 : null, vivo: b3Aberta() && fm && fm.ultimo != null, dica: "Milho futuro na B3, R$/saca; variação contra o ajuste de ontem" },
      M.milho.cme.length ? { id: "cme", rot: "CME " + M.milho.cme[0].cod.slice(2), val: M.milho.cme[0].cents, dec: 0, var: M.milho.cme[0].var, dica: "Milho em Chicago, centavos de dólar por bushel", opc: true } : null,
      M.cambio ? { id: "pyg", rot: "Gs/US$", val: M.cambio.ult.compra, val2: M.cambio.ult.venda, dec: 0, var: M.cambio.varDia, vivo: M.cambio.aberto, piscando: M.cambio.aberto, dica: "Câmbio BCP: compra · venda no corte das " + M.cambio.ult.h }
        : (pygHoje ? { id: "pyg", rot: "Gs/US$", val: pygHoje, dec: 0, var: null, dica: "Câmbio de mercado" } : null),
    ].filter((x) => x && x.val != null);
    return M;
  }


  // ------------------------------------------------------------------ travas de câmbio (NDF: venda de dólar a termo)
  /** Junta cada contrato com o dólar do BCP: spot e IFR no dia da contratação, câmbio no vencimento, resultado e marcação a mercado.
   *  Resultado = (taxa travada − câmbio da liquidação) × volume: positivo quando o dólar terminou abaixo da taxa travada. */
  function travasNdf(ops, hist, X, hoje) {
    if (!ops || !ops.length) return null;
    // dólar de cada dia: a cotização diária do BCP (bate com as liquidações da tesouraria a menos de 2 Gs); os dias que ela ainda não tem vêm dos cortes da ponte
    const m = new Map(); if (X) X.dias.forEach((x) => m.set(x.d, x.ref || x.c));
    if (hist && hist.d) hist.d.forEach((d, i) => { if (hist.v[i] > 0) m.set(d, hist.v[i]); });
    const ds = [...m.keys()].sort(), vs = ds.map((d) => m.get(d)), em = ds.length ? C.ultimoAte(ds, vs) : () => null;
    // IFR 14 numa série só: o BCP diário antes das velas e, daí em diante, o fechamento de cada vela (o mesmo número do gráfico de força relativa)
    const fd = [], fv = [], x0 = X ? X.dias[0].d : "9999";
    if (hist && hist.d) hist.d.forEach((d, i) => { if (d < x0 && hist.v[i] > 0) { fd.push(d); fv.push(hist.v[i]); } });
    if (X) X.dias.forEach((x) => { fd.push(x.d); fv.push(x.c); });
    const ifrL = C.ifr(fv, 14), ifrEm = (d) => { let lo = 0, hi = fd.length - 1, r = -1; while (lo <= hi) { const k = (lo + hi) >> 1; if (fd[k] <= d) { r = k; lo = k + 1; } else hi = k - 1; } return r >= 0 ? ifrL[r] : null; };
    const iAte = (d) => { let lo = 0, hi = ds.length - 1, r = -1; while (lo <= hi) { const k = (lo + hi) >> 1; if (ds[k] <= d) { r = k; lo = k + 1; } else hi = k - 1; } return r; };
    const spot = X ? X.ult.medio : vs[vs.length - 1], dif = (a, b) => Math.round((Date.parse(b + "T12:00Z") - Date.parse(a + "T12:00Z")) / 864e5);
    const L = ops.slice().sort((a, b) => (a.venc < b.venc ? -1 : a.venc > b.venc ? 1 : (a.n || 0) - (b.n || 0))).map((o) => {
      const vencido = o.venc < hoje || (o.venc === hoje && /liquid/.test(o.sit)), liqEst = vencido && o.liq == null, liq = o.liq != null ? o.liq : vencido ? em(o.venc) : null;
      const s0Est = o.dc != null && o.spot0 == null, s0 = o.spot0 != null ? o.spot0 : o.dc ? em(o.dc) : null, i0 = o.dc ? iAte(o.dc) : -1;
      let pos = null;   // onde o dólar estava na faixa dos 250 pregões anteriores (0 = mínima, 1 = máxima)
      if (i0 >= 20 && s0 != null) { const j = vs.slice(Math.max(0, i0 - 250), i0 + 1), lo = Math.min(...j), hi = Math.max(...j); pos = hi > lo ? Math.min(1, Math.max(0, (s0 - lo) / (hi - lo))) : null; }
      return Object.assign({}, o, { vencido, liq, liqEst, s0, s0Est, res: liq != null ? (o.taxa - liq) * o.vol : null, mtm: !vencido && spot ? (o.taxa - spot) * o.vol : null,
        premio: s0 ? o.taxa / s0 - 1 : null, prazo: o.dc ? dif(o.dc, o.venc) : null, faltam: !vencido ? dif(hoje, o.venc) : null, ifr0: o.dc ? ifrEm(o.dc) : null, pos0: pos });
    });
    const soma = (a, f) => a.reduce((t, x) => t + (f(x) || 0), 0), media = (a) => (soma(a, (x) => x.vol) ? soma(a, (x) => x.taxa * x.vol) / soma(a, (x) => x.vol) : null);
    const venc = L.filter((x) => x.vencido), ab = L.filter((x) => !x.vencido), com0 = L.filter((x) => x.dc && x.s0 != null);
    // contratações agrupadas por dia (várias travas no mesmo dia viram um ponto de origem)
    const porDia = new Map(); com0.forEach((x) => { if (!porDia.has(x.dc)) porDia.set(x.dc, []); porDia.get(x.dc).push(x); });
    const origens = [...porDia.entries()].sort().map(([d, xs]) => ({ d, s0: xs[0].s0, est: xs[0].s0Est, ops: xs, vol: soma(xs, (x) => x.vol), ifr: xs[0].ifr0, pos: xs[0].pos0 }));
    return { ops: L, origens, spot, serie: { d: ds, v: vs }, ifr: { d: fd, v: ifrL }, vol: soma(L, (x) => x.vol), taxa: media(L), abertos: { n: ab.length, vol: soma(ab, (x) => x.vol), taxa: media(ab), mtm: soma(ab, (x) => x.mtm) },
      vencidos: { n: venc.length, vol: soma(venc, (x) => x.vol), taxa: media(venc), res: soma(venc.filter((x) => !x.liqEst), (x) => x.res), resEst: soma(venc.filter((x) => x.liqEst), (x) => x.res),
        nEst: venc.filter((x) => x.liqEst).length, ganhos: venc.filter((x) => x.res > 0).length },
      semData: L.filter((x) => !x.dc).length };
  }

  // ------------------------------------------------------------------ SENACSA: abate, exportação, preço ao produtor e limites teóricos
  const chavePais = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/\s+/g, " ").trim();
  const ym = (a, m) => a + "-" + String(m).padStart(2, "0");
  /** Completa as semanas do preço ao produtor com o Valor Agro e resume a posição de hoje dentro da faixa teórica. */
  function limitesAteHoje(L, pyD, pyV, vaEm, vaFim) {
    const S = L.semanas, iso = (t) => new Date(t).toISOString().slice(0, 10);
    const ultPlan = S.length ? S[S.length - 1].d : null;
    const ultExp = S.filter((q) => q.exp != null && !q.est).pop();
    const mais = (d, p) => { const e = ultExp ? ultExp.exp : null;
      S.push((L.comNT || ((q) => q))({ d, prod: p, exp: e, inf: e == null ? null : e * L.fInf, sup: e == null ? null : e * L.fSup, agio: e == null ? null : e / p - 1, est: true, va: true })); };
    if (ultPlan) {
      // segundas-feiras depois da última semana da planilha, até a semana do último Valor Agro
      for (let t = Date.parse(ultPlan + "T12:00Z") + 7 * 864e5; iso(t) <= vaFim; t += 7 * 864e5) { const v = vaEm(iso(t)); if (v > 0) mais(iso(t), v); }
      const u = S[S.length - 1];
      if (vaFim > u.d) { const v = vaEm(vaFim); if (v > 0) mais(vaFim, v); }   // o dado mais recente, se não caiu numa segunda
    }
    L.ultPlanilha = ultPlan; L.mesExp = ultExp ? ultExp.d.slice(0, 7) : null;
    const h = S.filter((q) => q.inf != null).pop();
    if (h) L.hoje = Object.assign({}, h, { pos: (h.prod - h.inf) / (h.sup - h.inf), folgaTeto: h.sup - h.prod, folgaPiso: h.prod - h.inf,
      posNT: h.ntInf != null ? (h.prod - h.ntInf) / (h.ntSup - h.ntInf) : null });
    // quantas semanas ficaram dentro de cada faixa (só as semanas com as duas faixas publicadas)
    const comp = S.filter((q) => q.inf != null && q.ntInf != null && !q.est && !q.ntEst);
    if (comp.length) L.cobertura = { n: comp.length, senacsa: comp.filter((q) => q.prod >= q.inf && q.prod <= q.sup).length, nt: comp.filter((q) => q.prod >= q.ntInf && q.prod <= q.ntSup).length,
      largS: comp.reduce((a, q) => a + q.sup - q.inf, 0) / comp.length, largN: comp.reduce((a, q) => a + q.ntSup - q.ntInf, 0) / comp.length, desde: comp[0].d };
    const ntPub = S.filter((q) => q.ntKg != null && !q.ntEst).pop(); L.mesNT = ntPub ? ntPub.d.slice(0, 7) : null;
    // posição na faixa ao longo do tempo (0 = piso, 1 = teto), para a leitura histórica
    const ps = S.filter((q) => q.inf != null && !q.va).map((q) => (q.prod - q.inf) / (q.sup - q.inf)).sort((a, b) => a - b);
    if (ps.length) L.posMed = ps[Math.floor(ps.length / 2)];
    return L;
  }

  /** Relação de troca do boi do Paraguai (US$/kg de carcaça) com insumos e grãos.
   *  Diesel em litros por kg de carcaça; os demais em kg por kg de carcaça. Semanal (último dado de cada semana) desde 2015
   *  (ou desde o começo da série), e a faixa histórica (P25–P75) marca o que é bom (o boi compra mais) e o que é ruim.
   *  Milho Paraguai = preço ao produtor da StoneX + disponível até jan/2026, depois o milho de Canindeyú do PROGRAIN.
   *  Milho B3 = CCM spot da StoneX até jan/2026, depois a B3 do PROGRAIN e a leitura diária do robô.
   *  Soja Paraguai = CBOT do contrato de referência + prêmio de Asunción (PROGRAIN). */
  function trocaFuturos(tf, pyD, pyV, pyHoje, dataVA, ccm, brlHoje, hoje, pg, ancM, DISP) {
    const ser = Object.assign({}, (tf && tf.series) || {});
    if (!pyD.length) return null;
    const vaEm = C.ultimoAte(pyD, pyV), ini = pyD[0];
    // ---- milho do Paraguai, disponível
    if (ancM && ancM.d && ancM.py) {
      const d = [], v = [], o = [], fimSx = ancM.d[ancM.d.length - 1];
      ancM.d.forEach((x, i) => { if (ancM.py[i] > 0) { d.push(x); v.push(ancM.py[i] + DISP); o.push("stonex"); } });
      if (pg && pg.milho_py) pg.milho_py.d.forEach((x, i) => { if (x > fimSx) { d.push(x); v.push(pg.milho_py.v[i]); o.push("prograin:" + (pg.milho_py.como[i] || "")); } });
      ser.milhoPy = { d, v, origem: o, fonte: "StoneX (preço ao produtor + " + DISP + " US$/t) até " + fimSx + "; depois PROGRAIN, Canindeyú" };
    }
    // ---- milho da B3: preenche com o PROGRAIN o que a StoneX e o robô não cobrem
    if (ser.milho && pg && pg.b3) {
      const m = new Map(ser.milho.d.map((x, i) => [x, [ser.milho.v[i], (ser.milho.origem || [])[i] || "stonex"]])), fimSx = ancM && ancM.d ? ancM.d[ancM.d.length - 1] : "";
      pg.b3.d.forEach((x, i) => { if (x > fimSx && !m.has(x)) m.set(x, [pg.b3.v[i], "prograin:" + pg.b3.contrato[i]]); });
      const ds = [...m.keys()].sort();
      ser.milho = Object.assign({}, ser.milho, { d: ds, v: ds.map((x) => m.get(x)[0]), origem: ds.map((x) => m.get(x)[1]) });
    }
    if (pg && pg.soja_py) ser.sojaPy = { d: pg.soja_py.d, v: pg.soja_py.v, origem: pg.soja_py.contrato.map((c, i) => "prêmio " + pg.soja_py.premio[i] + " sobre " + c) };
    const DEF = {
      diesel: { nome: "Diesel", k: 1, un: "L/kg", unLonga: "litros de diesel por kg de carcaça", dec: 2, mercado: "NYMEX ULSD, 1ª posição", preco: "US$/L", decP: 3 },
      milhoPy: { nome: "Milho PY", k: 1000, un: "kg/kg", unLonga: "kg de milho disponível no Paraguai por kg de carcaça", dec: 1, mercado: "Canindeyú (PROGRAIN)", preco: "US$/t", decP: 0 },
      milho: { nome: "Milho B3", k: 1000, un: "kg/kg", unLonga: "kg de milho por kg de carcaça", dec: 1, mercado: "B3 CCM, 1ª posição", preco: "US$/t", decP: 0 },
      farelo: { nome: "Farelo de soja", k: 1000, un: "kg/kg", unLonga: "kg de farelo de soja por kg de carcaça", dec: 2, mercado: "CBOT, 1ª posição", preco: "US$/t", decP: 0 },
      soja: { nome: "Soja", k: 1000, un: "kg/kg", unLonga: "kg de soja por kg de carcaça", dec: 1, mercado: "CBOT, 1ª posição", preco: "US$/t", decP: 0 },
      sojaPy: { nome: "Soja PY", k: 1000, un: "kg/kg", unLonga: "kg de soja em Asunción por kg de carcaça", dec: 1, mercado: "Asunción (PROGRAIN)", preco: "US$/t", decP: 0 },
      ureia: { nome: "Ureia", k: 1000, un: "kg/kg", unLonga: "kg de ureia por kg de carcaça", dec: 1, mercado: "CME ureia FOB Golfo, 1ª posição", preco: "US$/t", decP: 0 },
    };
    const semana = (d) => { const t = Date.parse(d + "T12:00Z"), w = new Date(t - ((new Date(t).getUTCDay() + 6) % 7) * 864e5); return w.toISOString().slice(0, 10); };
    const out = {};
    Object.keys(DEF).forEach((k) => {
      const s = ser[k]; if (!s || !s.d || !s.d.length) return;
      const def = DEF[k], porSem = new Map();
      s.d.forEach((d, i) => { if (d >= ini && s.v[i] > 0) porSem.set(semana(d), { d, p: s.v[i], o: s.origem ? s.origem[i] : null }); });   // fica o último dia de cada semana
      const pts = [...porSem.values()].map((x) => { const b = vaEm(x.d); return b > 0 ? { d: x.d, boi: b, p: x.p, r: def.k * b / x.p, o: x.o } : null; }).filter(Boolean);
      if (pts.length < 20) return;
      const ord = pts.map((x) => x.r).sort((a, b) => a - b), q = (f) => C.quantil(ord, f);
      // hoje: o último preço (para o milho da B3, o primeiro vencimento agora, pelo dólar do momento) contra o último boi
      let pHoje = s.v[s.v.length - 1], dP = s.d[s.d.length - 1], cod = s.contrato || s.cod || null;
      if (k === "milho") {
        const f = (ccm || []).filter((c) => c.venc >= hoje && c.preco > 0).sort((a, b) => (a.venc < b.venc ? -1 : 1))[0];
        if (f && brlHoje > 0) { pHoje = f.preco / 60 * 1000 / brlHoje; dP = hoje; cod = f.cod; }
        else if (s.ultimo) cod = s.ultimo.cod;
      }
      if (k === "milhoPy" || k === "sojaPy") cod = null;
      const rH = pyHoje > 0 && pHoje > 0 ? def.k * pyHoje / pHoje : null;
      const pos = rH == null ? null : ord.filter((v) => v <= rH).length / ord.length;
      const umAno = pts.filter((x) => x.d <= C.somaDias(dP, -365)).pop();
      const z = rH == null ? null : rH >= q(0.75) ? "bom" : rH <= q(0.25) ? "ruim" : "normal";
      out[k] = Object.assign({}, def, { pts, p10: q(0.1), p25: q(0.25), p50: q(0.5), p75: q(0.75), p90: q(0.9), min: ord[0], max: ord[ord.length - 1],
        hoje: rH, pos, zona: z, pHoje, dP, cod, boi: pyHoje, dBoi: dataVA, umAno: umAno ? umAno.r : null, desde: pts[0].d, fonte: s.fonte });
    });
    // comparações desenhadas no mesmo cartão: a B3 no cartão do milho do Paraguai, Asunción no cartão da soja
    if (out.milhoPy && out.milho) out.milhoPy.comp = out.milho;
    if (out.soja && out.sojaPy) out.soja.comp = out.sojaPy;
    out.atualizado = tf && tf.atualizado; out.prograinAte = pg && pg.ate;
    return Object.keys(out).length > 2 ? out : null;
  }

  function senacsa(S0) {
    if (!S0) return null;
    const z = (v) => (v == null || !isFinite(v) ? 0 : v), R = { fonte: S0.fonte, falhas: S0.falhas || [] };
    // ---- abate mensal por categoria (novillos, toros, vacas, vaquillas)
    const ab = (S0.abate || []).map((r) => { const [a, m, nov, novKg, tor, torKg, vac, vacKg, vaq, vaqKg] = r, mac = z(nov) + z(tor), hem = z(vac) + z(vaq), tot = mac + hem;
      return { a, m, d: ym(a, m), tot, mac, hem, fem: tot ? hem / tot : null, pesoTor: tor > 0 && torKg > 0 ? torKg / tor : null, pesoNov: nov > 0 && novKg > 0 ? novKg / nov : null,
        kg: z(novKg) + z(torKg) + z(vacKg) + z(vaqKg) }; }).filter((x) => x.tot > 0).sort((a, b) => (a.d < b.d ? -1 : 1));
    if (ab.length) {
      const u = ab[ab.length - 1], A = u.a, mapa = new Map(ab.map((x) => [x.d, x]));
      const anosFaixa = []; for (let y = A - 11; y <= A - 2; y++) anosFaixa.push(y);
      const serie = (campo, ano) => Array.from({ length: 12 }, (_, i) => { const x = mapa.get(ym(ano, i + 1)); return x && x[campo] != null ? x[campo] : null; });
      const faixa = (campo) => { const min = [], max = [], med = [];
        for (let i = 0; i < 12; i++) { const vs = anosFaixa.map((y) => { const x = mapa.get(ym(y, i + 1)); return x ? x[campo] : null; }).filter((v) => v != null && isFinite(v)).sort((a, b) => a - b);
          min.push(vs.length ? vs[0] : null); max.push(vs.length ? vs[vs.length - 1] : null); med.push(vs.length ? (vs.length % 2 ? vs[(vs.length - 1) / 2] : (vs[vs.length / 2 - 1] + vs[vs.length / 2]) / 2) : null); }
        return { min, max, med }; };
      const soma = (ano, ate, campo) => ab.filter((x) => x.a === ano && x.m <= ate).reduce((t, x) => t + x[campo], 0);
      const ant = mapa.get(ym(A - 1, u.m));
      R.abate = { ult: u, ano: A, anosFaixa: [anosFaixa[0], anosFaixa[anosFaixa.length - 1]], ant,
        campos: Object.fromEntries(["tot", "fem", "pesoTor"].map((c) => [c, { atual: serie(c, A), anterior: serie(c, A - 1), faixa: faixa(c) }])),
        ytd: { atual: soma(A, u.m, "tot"), anterior: soma(A - 1, u.m, "tot"), femAtual: soma(A, u.m, "hem") / Math.max(1, soma(A, u.m, "tot")), femAnterior: soma(A - 1, u.m, "hem") / Math.max(1, soma(A - 1, u.m, "tot")) } };
      // anual: 1990–2005 pela aba anual; de 2006 em diante, a soma dos meses (o ano corrente vai até o último mês publicado)
      const anual = new Map();
      for (const r of S0.anual || []) if (r[0] < 2006) anual.set(r[0], { a: r[0], mac: z(r[1]), hem: z(r[2]), meses: 12 });
      for (const x of ab) { if (x.a < 2006) continue; const q = anual.get(x.a) || { a: x.a, mac: 0, hem: 0, meses: 0 }; q.mac += x.mac; q.hem += x.hem; q.meses++; anual.set(x.a, q); }
      R.abate.anual = [...anual.values()].sort((a, b) => a.a - b.a).map((q) => Object.assign(q, { tot: q.mac + q.hem, fem: (q.hem) / Math.max(1, q.mac + q.hem) }));
    }
    // ---- exportação: o SENACSA publica acumulado no ano; o mês sai pela diferença com o mês anterior do mesmo ano
    const P = S0.par || {}, destinos = (P.destinos && P.destinos.length ? P.destinos : ["CHILE", "ESTADOS UNIDOS DE AMERICA", "ISRAEL", "TAIWAN", "CANADA", "BRASIL", "RUSIA", "KUWAIT"]).map(chavePais);
    const nomeBonito = { "ESTADOS UNIDOS DE AMERICA": "EUA", TAIWAN: "Taiwan", CANADA: "Canadá", BRASIL: "Brasil", RUSIA: "Rússia", KUWAIT: "Kuwait", CHILE: "Chile", ISRAEL: "Israel" };
    const bonito = (k) => nomeBonito[k] || k.charAt(0) + k.slice(1).toLowerCase();
    const cum = new Map();
    for (const [d, pais, vol, rec] of S0.exp || []) { if (!cum.has(d)) cum.set(d, new Map()); const k = chavePais(pais), q = cum.get(d).get(k) || [0, 0]; q[0] += z(vol); q[1] += z(rec); cum.get(d).set(k, q); }
    const meses = [...cum.keys()].sort(), mens = [];
    for (const d of meses) {
      const a = +d.slice(0, 4), m = +d.slice(5, 7), prev = m > 1 ? cum.get(ym(a, m - 1)) : new Map();
      if (!prev) continue;                         // primeiro mês da série no ano (ex.: maio de 2023): sem o mês anterior não há valor mensal
      const porPais = new Map();
      for (const [k, q] of cum.get(d)) { const p = prev.get(k) || [0, 0]; porPais.set(k, [q[0] - p[0], q[1] - p[1]]); }
      for (const [k, p] of prev) if (!cum.get(d).has(k)) porPais.set(k, [-p[0], -p[1]]);   // país que sumiu da lista: revisão para baixo
      let vol = 0, rec = 0; for (const q of porPais.values()) { vol += q[0]; rec += q[1]; }
      mens.push({ d, a, m, porPais, vol, rec, preco: vol > 0 ? rec / vol : null, cumTot: [...cum.get(d).values()].reduce((t, q) => [t[0] + q[0], t[1] + q[1]], [0, 0]) });
    }
    // Acumulado que encolhe de um mês para o outro (set/2023 na base do SENACSA veio incompleto): o mês e o seguinte
    // dariam preços sem sentido. Os dois passam a valer a média do bimestre, medida contra o último acumulado bom.
    for (let i = 0; i + 1 < mens.length; i++) {
      const x = mens[i], y = mens[i + 1];
      if (!(x.vol <= 0) || x.m === 1 || y.a !== x.a || y.m !== x.m + 1) continue;
      const base = cum.get(ym(x.a, x.m - 1)) || new Map(), porPais = new Map();
      for (const [k, q] of cum.get(y.d)) { const b0 = base.get(k) || [0, 0]; porPais.set(k, [(q[0] - b0[0]) / 2, (q[1] - b0[1]) / 2]); }
      let vol = 0, rec = 0; for (const q of porPais.values()) { vol += q[0]; rec += q[1]; }
      for (const w of [x, y]) Object.assign(w, { porPais, vol, rec, preco: vol > 0 ? rec / vol : null, emenda: true });
    }
    if (mens.length) {
      const mm = new Map(mens.map((x) => [x.d, x])), u = mens[mens.length - 1];
      const pega = (d, k) => { const x = mm.get(d); if (!x) return null; if (!k) return [x.vol, x.rec]; return x.porPais.get(k) || [0, 0]; };
      const cumPais = (d, k) => { const c = cum.get(d); if (!c) return null; if (!k) return [...c.values()].reduce((t, q) => [t[0] + q[0], t[1] + q[1]], [0, 0]); return c.get(k) || [0, 0]; };
      const dAnt = u.m > 1 ? ym(u.a, u.m - 1) : ym(u.a - 1, 12), dAno = ym(u.a - 1, u.m);
      const vr = (a, b) => (a != null && b != null && b > 0 ? a / b - 1 : null), pr = (q) => (q && q[0] > 0 ? q[1] / q[0] : null);
      const linha = (k, nome) => { const h = pega(u.d, k), a = pega(dAnt, k), y = pega(dAno, k), ca = cumPais(u.d, k), cy = cumPais(dAno, k);
        return { k, nome, vol: h[0], rec: h[1], preco: pr(h), vMoM: vr(h[0], a && a[0]), vYoY: vr(h[0], y && y[0]), vYTD: vr(ca && ca[0], cy && cy[0]),
          pMoM: vr(pr(h), pr(a)), pYoY: vr(pr(h), pr(y)), pYTD: vr(pr(ca), pr(cy)), part: u.vol > 0 ? h[0] / u.vol : null }; };
      R.exp = { meses: mens, ult: u, destinos: destinos.map((k) => ({ k, nome: bonito(k) })),
        tabela: destinos.map((k) => linha(k, bonito(k))).concat([linha(null, "Total")]) };
    }
    // ---- preço ao produtor × preço exportado (média ponderada de todos os destinos) e limites teóricos
    const fI = P.fInf || 0.5988, fS = P.fSup || 0.7519, precoMes = new Map((R.exp ? R.exp.meses : []).map((x) => [x.d, x.preco]));
    const ultExp = R.exp ? R.exp.ult : null;
    // ---- Novillo Tipo da APPEC: receita do frigorífico por kg de carcaça e a razão produtor ÷ novilho (custo de compra ÷ valor)
    const KG = P.ntKg || 259.2, pI = P.ntPInf != null ? P.ntPInf : 0.05, pS = P.ntPSup != null ? P.ntPSup : 0.95, desde = String(P.ntDesde || 2010);
    const ntM = (S0.nt || []).filter((r) => r[1] > 0 && r[2] > 0).map(([d, nt, cp, iva]) => ({ d, nt, compra: cp, iva, kg: nt / KG, prod: cp / KG, rho: cp / nt, mbi: nt - (cp - iva), mbiPct: (nt - (cp - iva)) / nt }))
      .sort((a, b) => (a.d < b.d ? -1 : 1));
    if (ntM.length) {
      const ord = ntM.filter((x) => x.d >= desde).map((x) => x.rho).sort((a, b) => a - b);
      R.nt = { meses: ntM, kg: KG, pInf: pI, pSup: pS, desde, fInf: C.quantil(ord, pI), fSup: C.quantil(ord, pS), p50: C.quantil(ord, 0.5), ult: ntM[ntM.length - 1], n: ord.length };
    }
    const ntMes = new Map(ntM.map((x) => [x.d, x.kg])), ultNT = ntM.length ? ntM[ntM.length - 1] : null;
    const comNT = (q) => { if (!R.nt) return q; let k = ntMes.get(q.d.slice(0, 7)), e = false;
      if (k == null && ultNT && q.d.slice(0, 7) > ultNT.d) { k = ultNT.kg; e = true; }
      return Object.assign(q, { ntKg: k == null ? null : k, ntInf: k == null ? null : k * R.nt.fInf, ntSup: k == null ? null : k * R.nt.fSup, ntEst: e }); };
    R.limites = { fInf: fI, fSup: fS, nt: R.nt || null, comNT, semanas: (S0.prod || []).map(([d, p]) => { let e = precoMes.get(d.slice(0, 7)), est = false;
      if (e == null && ultExp && d.slice(0, 7) > ultExp.d) { e = ultExp.preco; est = true; }
      return comNT({ d, prod: p, exp: e == null ? null : e, inf: e == null ? null : e * fI, sup: e == null ? null : e * fS, agio: e == null ? null : e / p - 1, est }); }) };
    // ---- Argentina (APEA, US$/t) × Paraguai (SENACSA, US$/kg) por destino
    const pares = [["Chile", 2, "CHILE"], ["Israel", 3, "ISRAEL"], ["EUA", 4, "ESTADOS UNIDOS DE AMERICA"], ["China (AR) × Taiwan (PY)", 5, "TAIWAN"]];
    R.nowcast = pares.map(([nome, i, k]) => ({ nome, ar: (S0.apea || []).map((r) => [r[0], r[i] > 0 ? r[i] / 1000 : null]).filter((q) => q[1] != null),
      py: (R.exp ? R.exp.meses : []).map((x) => { const q = x.porPais.get(k); return [x.d + "-15", q && q[0] > 0 ? q[1] / q[0] : null]; }).filter((q) => q[1] != null) }));
    R.europa = (S0.apea || []).filter((r) => r[1] > 0).map((r) => [r[0], r[1] / 1000]);
    return R;
  }

  /** Desempenho do confinamento (planilha de resultados, um registro por lote abatido): grupo de cada lote (próprio, boitel ou
   *  parceria, pela lista de parceiros da configuração) e médias ponderadas por cabeças, como o painel do Power BI. */
  function desempenho(vendas, hoje, lista) {
    if (!vendas || !vendas.length) return null;
    const parc = (lista || []).map(([nome, txt]) => [nome, new RegExp(String(txt).trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s*").replace(/[oO]/g, "[oOöÖ]"), "i")]);
    const L = vendas.filter((v) => v.cab > 0).map((v) => {
      let grupo = "boitel", parceiro = null;
      if (v.rural) grupo = "proprio";
      else for (const [nome, re] of parc) if (re.test(v.dono)) { grupo = "parceria"; parceiro = nome; break; }
      const conv = v.conv > 0 ? v.conv : v.cms > 0 && v.gmd > 0 ? v.cms / v.gmd : null;   // sem a coluna na ponte: CMS ÷ GMD (difere 0,3% da planilha)
      return Object.assign({}, v, { grupo, parceiro, convC: conv, zebu: /CEBU|ZEBU|NELOR/.test(v.raca) });
    });
    const CAMPOS = { gmd: "gmd", gmc: "gmc", conv: "convC", rc: "rcFin", cmsPv: "cmsPv", cms: "cms", pe: "pesoIni", ps: "pesoFim", pc: "carc", kgc: "kgCarc", dias: "dias" };
    const faixa = { gmd: [0.3, 3], gmc: [0.2, 2], conv: [3, 15], rc: [0.45, 0.65], cmsPv: [1, 4], cms: [4, 20], pe: [150, 600], ps: [250, 800], pc: [150, 450], kgc: [20, 300], dias: [20, 400] };
    function agregar(lista) {
      const o = { cab: 0, lotes: lista.length, ini: null, fim: null };
      for (const k in CAMPOS) o[k] = { s: 0, w: 0 };
      for (const v of lista) {
        o.cab += v.cab; if (!o.ini || v.d < o.ini) o.ini = v.d; if (!o.fim || v.d > o.fim) o.fim = v.d;
        for (const k in CAMPOS) { const x = v[CAMPOS[k]]; if (x != null && isFinite(x) && x >= faixa[k][0] && x <= faixa[k][1]) { o[k].s += x * v.cab; o[k].w += v.cab; } }
      }
      for (const k in CAMPOS) o[k] = o[k].w ? o[k].s / o[k].w : null;
      return o;
    }
    const menos = (n) => { const t = new Date(hoje + "T12:00:00Z"); t.setUTCDate(t.getUTCDate() - n); return t.toISOString().slice(0, 10); };
    const JANELAS = [["30d", "30 dias", 30], ["3m", "3 meses", 91], ["6m", "6 meses", 182], ["12m", "12 meses", 365], ["24m", "24 meses", 730], ["total", "Desde 2017", null]]
      .map(([k, nome, n]) => ({ k, nome, desde: n ? menos(n) : null }));
    return { L, JANELAS, agregar, ultimo: L.reduce((a, v) => (v.d > a ? v.d : a), ""), parceiros: parc.map((p) => p[0]), semLista: !parc.length };
  }

  window.Modelo = { montar, mercadoAberto, agoraAssuncao, b3Aberta };
})();
