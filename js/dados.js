/* Mercado do Boi — leitura das fontes. Cada função devolve dados já limpos; erros ficam em Dados.estado. */
(function () {
  "use strict";
  const C = window.Calc, CFG = window.MB_CONFIG;
  const estado = {}; // fonte → {estado: ok|atualizando|erro|desligado, quando, nota}
  const marca = (fonte, est, nota) => { estado[fonte] = { estado: est, quando: new Date(), nota: nota || "" }; };

  async function pegar(url, tipo, ms) {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms || 45000);
    try {
      const r = await fetch(url, { signal: ctl.signal, cache: "no-store" });
      if (!r.ok) throw new Error("HTTP " + r.status);
      return tipo === "json" ? await r.json() : await r.text();
    } finally { clearTimeout(t); }
  }

  /** Planilha compartilhada por link, via gviz: devolve {rotulos, linhas} com valores tipados. */
  async function gviz(id, aba, opc) {
    opc = opc || {};
    let url = "https://docs.google.com/spreadsheets/d/" + id + "/gviz/tq?tqx=out:json&sheet=" + encodeURIComponent(aba);
    if (opc.cabecalhos) url += "&headers=" + opc.cabecalhos;
    if (opc.consulta) url += "&tq=" + encodeURIComponent(opc.consulta);
    const txt = await pegar(url, "texto");
    const j = JSON.parse(txt.slice(txt.indexOf("{"), txt.lastIndexOf("}") + 1));
    if (j.status !== "ok") throw new Error((j.errors && j.errors[0] && j.errors[0].detailed_message) || "consulta recusada");
    return { rotulos: j.table.cols.map((c) => c.label || ""), linhas: j.table.rows.map((r) => r.c.map((c) => (c ? c.v : null))) };
  }

  // ------------------------------------------------------------ séries embutidas (âncoras)
  async function ancoras() {
    const [boi, milho, pyg, moedas, tf, pg] = await Promise.all([pegar("data/boi_ancora.json", "json"), pegar("data/milho_ancora.json?t=" + Math.floor(Date.now() / 36e5), "json"),
      // dólar do BCP dia a dia desde 2010 (cotização referencial, gravada pelo robô): histórico do termômetro técnico
      pegar("data/pyg_historico.json?t=" + Math.floor(Date.now() / 36e5), "json", 20000).then((j) => (j && j.d && j.d.length > 300 ? j : null)).catch(() => null),
      // real (PTAX) e DXY dia a dia desde 2010, para o gráfico de índice 100
      pegar("data/moedas_historico.json?t=" + Math.floor(Date.now() / 36e5), "json", 20000).catch(() => null),
      trocaFuturos(), prograin()]);
    return { boi, milho, pyg, moedas, tf, pg };
  }

  /** Preços físicos do PROGRAIN (milho de Canindeyú, B3, soja de Asunción), convertidos de PROGRAIN.xlsx por tools/prograin.py. */
  function prograin() {
    return pegar("data/prograin.json?t=" + Math.floor(Date.now() / 36e5), "json", 20000).then((j) => (j && j.milho_py ? j : null)).catch(() => null);
  }

  /** Futuros da relação de troca (diesel NYMEX, soja CBOT, milho B3, ureia CME), gravados pelo robô de 3 em 3 horas. */
  function trocaFuturos() {
    return pegar("data/troca_futuros.json?t=" + Math.floor(Date.now() / 9e5), "json", 20000).then((j) => (j && j.series ? j : null)).catch(() => null);
  }

  // ------------------------------------------------------------ boi gordo (Valor Agro)
  async function gordo() {
    marca("gordo", "atualizando");
    try {
      const g = await gviz(CFG.planilhas.gordo.id, CFG.planilhas.gordo.aba, { cabecalhos: 1 });
      const col = (nome) => g.rotulos.indexOf(nome);
      const iD = col("date"), iN = col("ganado_a_frigorifico__novillo__semana_actual"), iNa = col("ganado_a_frigorifico__novillo__semana_anterior"),
        iU = col("ganado_a_frigorifico__novillo_ue__semana_actual"), iV = col("ganado_a_frigorifico__vaquilla__semana_actual"), iVa = col("ganado_a_frigorifico__vacas__semana_actual");
      if (iD < 0 || iN < 0) throw new Error("colunas da planilha Valor Agro mudaram");
      const porDia = new Map();
      for (const l of g.linhas) {
        const d = C.data(l[iD]), nov = C.num(l[iN]);
        if (!d || !(nov > 0)) continue;
        porDia.set(d, { d, nov, novAnt: C.num(l[iNa]), ue: iU >= 0 ? C.num(l[iU]) : null, vaq: iV >= 0 ? C.num(l[iV]) : null, vaca: iVa >= 0 ? C.num(l[iVa]) : null });
      }
      const linhas = [...porDia.values()].sort((a, b) => (a.d < b.d ? -1 : 1));
      marca("gordo", "ok", linhas.length ? "até " + linhas[linhas.length - 1].d : "vazia");
      return linhas;
    } catch (e) { marca("gordo", "erro", String(e.message || e)); return []; }
  }

  // ------------------------------------------------------------ reposição (indicador semanal + lotes de leilão)
  async function indicador() {
    marca("reposicao", "atualizando");
    try {
      const g = await gviz(CFG.planilhas.reposicao.id, CFG.planilhas.reposicao.indicador, { cabecalhos: 2 });
      const linhas = [];
      for (const l of g.linhas) {
        const d = C.data(l[0]);
        if (!d || !(l[1] > 0)) continue;
        linhas.push({ d, m180: l[1], m230: l[2], m300: l[3], m360: l[4], f180: l[5], f230: l[6], f300: l[7], f360: l[8], lotes: l[9] || 0,
          origem: l[12], beta: l[13], aM: l[14], aF: l[15], cM: l[16], cF: l[17], fT: l[18], fI: l[19], r2: l[22], sit: l[24] });
      }
      linhas.sort((a, b) => (a.d < b.d ? -1 : 1));
      marca("reposicao", "ok", linhas.length ? "semana de " + linhas[linhas.length - 1].d : "vazia");
      return linhas;
    } catch (e) { marca("reposicao", "erro", String(e.message || e)); return []; }
  }

  async function lotes() {
    try {
      const g = await gviz(CFG.planilhas.reposicao.id, CFG.planilhas.reposicao.base, { cabecalhos: 1,
        consulta: "select B,D,J,K,N,O,R,S,Y,G,H,I,AA,AB,AC,AD,AF,C where L='SIM' and Z='SIM' and O is not null and S is not null" });
      const out = [], tx = (v) => (v == null ? "" : String(v).trim());
      for (const l of g.linhas) {
        const d = C.data(l[1]), peso = C.num(l[5]), pkg = C.num(l[7]);
        if (!d || !(peso > 0) || !(pkg > 0)) continue;
        out.push({ fonte: l[0], d, cat: l[2], sexo: l[3], cab: C.num(l[4]) || 0, peso, pcab: C.num(l[6]) || pkg * peso, pkg, cot: C.num(l[8]),
          feria: tx(l[9]), lote: tx(l[10]), catOrig: tx(l[11]), depto: tx(l[12]), vendedor: tx(l[13]), carimbo: tx(l[14]), obs: tx(l[15]), url: tx(l[16]), tipo: tx(l[17]) });
      }
      out.sort((a, b) => (a.d < b.d ? -1 : 1));
      return out;
    } catch (e) { marca("reposicao", "erro", "lotes: " + String(e.message || e)); return []; }
  }

  // ------------------------------------------------------------ boi no Brasil: Indicador do Boi DATAGRO SP
  // primitiva pública (último dia, preço em R$/@ e variação do dia) + a série que o robô do repositório guarda dia a dia
  async function boiBr() {
    const [prim, arq] = await Promise.all([
      pegar(CFG.datagro, "json", 20000).then((j) => { const p = Array.isArray(j) ? j[0] : j; return p && p.ult > 0 && p.dia ? { d: String(p.dia).slice(0, 10), rs: +p.ult, var: p.var != null ? +p.var / 100 : null } : null; }).catch(() => null),
      pegar("data/boi_br_diario.json?t=" + Math.floor(Date.now() / 300000), "json", 15000).then((j) => (j.pontos || []).filter((x) => x.rs > 0 && x.d)).catch(() => []),
    ]);
    marca("datagro", prim ? "ok" : "erro", prim ? "R$ " + C.num(prim.rs).toFixed(2).replace(".", ",") + "/@ · " + prim.d.slice(8, 10) + "/" + prim.d.slice(5, 7) : "primitiva não respondeu");
    return { hoje: prim, pontos: arq };
  }

  // ------------------------------------------------------------ notícias que mexem com o câmbio (robô do repositório, a cada 20 min)
  async function noticias() {
    try {
      const j = await pegar(CFG.dadosRapidos + "noticias.json?t=" + Math.floor(Date.now() / 600000), "json", 15000);
      const itens = (j.itens || []).filter((x) => x.t && x.quando);
      marca("noticias", itens.length ? "ok" : "desatualizado", itens.length + " manchetes");
      return { atualizado: j.atualizado, itens };
    } catch (e) { marca("noticias", "erro", "sem notícias agora"); return null; }
  }

  // ------------------------------------------------------------ modelo v2 do câmbio (robô do repositório, depois do fechamento do BCP)
  async function previsaoV2() {
    try {
      const j = await pegar("data/previsao_v2.json?t=" + Math.floor(Date.now() / 600000), "json", 15000);
      if (!j || !j.tendencia || !j.tendencia.length) throw new Error("vazio");
      marca("previsao", "ok", "origem " + j.origem.slice(8, 10) + "/" + j.origem.slice(5, 7));
      return j;
    } catch (e) { marca("previsao", "erro", "sem a previsão v2"); return null; }
  }

  // ------------------------------------------------------------ câmbio intradiário: módulos B e C do modelo v2 (robô de hora em hora no pregão)
  async function intradia() {
    try {
      const j = await pegar(CFG.dadosIntradia + "intradia.json?t=" + Math.floor(Date.now() / 300000), "json", 15000);
      if (!j || !j.projecoes || !j.cortes) throw new Error("vazio");
      marca("intradia", "ok", "corte " + j.origem.slice(11) + " de " + j.origem.slice(8, 10) + "/" + j.origem.slice(5, 7));
      return j;
    } catch (e) { marca("intradia", "erro", "sem a projeção intradiária"); return null; }
  }

  // ------------------------------------------------------------ SENACSA (abate e exportação), preço ao produtor e Argentina (APEA)
  // Planilha de atualização manual (os números saem num canal de WhatsApp). Cada aba que não abrir cai no retrato data/senacsa.json.
  async function senacsa() {
    const P = CFG.planilhas.senacsa, n = (v) => (v == null || v === "" ? null : C.num(v));
    const abas = ["Abate mensal", "Exportação", "Preço ao produtor", "Argentina APEA", "Parâmetros", "Abate anual 1990-2005", "Novillo Tipo (APPEC)"];
    const [ab, ex, pr, ar, pa, an, nt] = await Promise.all(abas.map((a) => gviz(P.id, a, { cabecalhos: 1 }).catch(() => null)));
    let arq = null;
    const doArquivo = async () => { if (!arq) arq = await pegar("data/senacsa.json?t=" + Math.floor(Date.now() / 36e5), "json", 20000).catch(() => ({})); return arq; };
    const out = { fonte: "planilha", falhas: abas.filter((_, i) => ![ab, ex, pr, ar, pa, an, nt][i]) };
    out.abate = ab ? ab.linhas.map((l) => l.slice(0, 10).map(n)).filter((l) => l[0] > 1900 && l[1] >= 1 && l[1] <= 12) : (await doArquivo()).abate || [];
    out.exp = ex ? ex.linhas.map((l) => [C.data(l[0]), String(l[1] == null ? "" : l[1]).trim(), n(l[2]), n(l[3])]).filter((l) => l[0] && l[1] && !/^total/i.test(l[1]) && l[2] != null).map((l) => [l[0].slice(0, 7), l[1], l[2], l[3]])
      : (await doArquivo()).exp || [];
    out.prod = pr ? pr.linhas.map((l) => [C.data(l[0]), n(l[1])]).filter((l) => l[0] && l[1] > 0) : (await doArquivo()).prod || [];
    out.apea = ar ? ar.linhas.map((l) => [C.data(l[0])].concat(l.slice(1, 6).map(n))).filter((l) => l[0]) : (await doArquivo()).apea || [];
    // Novillo Tipo da APPEC (mensal, USD/cab): valor do novilho, custo de compra do gado e recupero de IVA
    out.nt = nt ? nt.linhas.map((l) => [C.data(l[0]), n(l[1]), n(l[2]), n(l[3])]).filter((l) => l[0] && l[1] > 0 && l[2] > 0).map((l) => [l[0].slice(0, 7), l[1], l[2], l[3] || 0])
      : (await doArquivo()).nt || [];
    out.anual = an ? an.linhas.map((l) => l.slice(0, 3).map(n)).filter((l) => l[0] > 1900) : (await doArquivo()).anual || [];
    if (pa) {
      const v = (pre) => { const l = pa.linhas.find((q) => String(q[0] || "").toLowerCase().startsWith(pre)); return l ? n(l[1]) : null; };
      out.par = { fInf: v("fator do limite inferior"), fSup: v("fator do limite superior"), ntKg: v("novillo tipo: kg"), ntPInf: v("novillo tipo: percentil do piso"), ntPSup: v("novillo tipo: percentil do teto"), ntDesde: v("novillo tipo: ano inicial"), destinos: pa.linhas.filter((q) => /^destino/i.test(String(q[0] || "")) && q[1]).map((q) => String(q[1]).trim()) };
    } else out.par = (await doArquivo()).par || {};
    if (!out.abate.length && !out.exp.length) { marca("senacsa", "erro", "sem abate e exportação"); return null; }
    if (!ab || !ex) out.fonte = "arquivo";
    marca("senacsa", out.fonte === "planilha" && !out.falhas.length ? "ok" : "desatualizado", (out.fonte === "planilha" ? "" : "retrato de " + ((arq && arq.data) || "30/11") + " · ") + (out.abate.length ? "abate até " + String(out.abate[out.abate.length - 1][1]).padStart(2, "0") + "/" + out.abate[out.abate.length - 1][0] : ""));
    return out;
  }

  // ------------------------------------------------------------ milho em Chicago (arquivo atualizado pelo robô do repositório)
  async function cme() {
    try {
      const j = await pegar("data/cme_milho.json?t=" + Math.floor(Date.now() / 300000), "json", 15000);
      const cs = (j.contratos || []).filter((c) => c.preco > 0 && c.venc).sort((a, b) => (a.venc < b.venc ? -1 : 1));
      return { contratos: cs, atualizado: j.atualizado || null };
    } catch (e) { return { contratos: [], atualizado: null }; }
  }

  // ------------------------------------------------------------ bolsa (B3): BGI, CCM e DOL
  async function b3() {
    marca("b3", "atualizando");
    const um = async (ativo) => {
      const j = await pegar(CFG.b3 + ativo, "json", 30000);
      const re = new RegExp("^" + ativo + "[FGHJKMNQUVXZ]\\d\\d$");
      const out = [];
      for (const s of j.Scty || []) {
        if (!re.test(s.symb) || !s.SctyQtn) continue;
        const q = s.SctyQtn, venc = s.asset && s.asset.AsstSummry && s.asset.AsstSummry.mtrtyCode;
        const ultimo = q.curPrc > 0 ? q.curPrc : null, ajuste = q.prvsDayAdjstmntPric > 0 ? q.prvsDayAdjstmntPric : null;
        if (!venc || !(ultimo || ajuste)) continue;
        out.push({ cod: s.symb, venc, preco: ultimo || ajuste, ultimo, ajuste, aberto: (s.asset.AsstSummry.opnCtrcts) || 0 });
      }
      out.sort((a, b) => (a.venc < b.venc ? -1 : 1));
      return { contratos: out, hora: j.Msg && j.Msg.dtTm };
    };
    try {
      const [bgi, ccm, dol] = await Promise.all([um("BGI"), um("CCM"), um("DOL")]);
      marca("b3", bgi.contratos.length ? "ok" : "erro", bgi.hora ? "cotação de " + bgi.hora : "");
      return { bgi: bgi.contratos, ccm: ccm.contratos, dol: dol.contratos.map((c) => Object.assign(c, { preco: c.preco / 1000 })), hora: bgi.hora };
    } catch (e) { marca("b3", "erro", String(e.message || e)); return { bgi: [], ccm: [], dol: [], hora: null }; }
  }

  // ------------------------------------------------------------ câmbio (à vista + histórico diário do guarani)
  async function cambio() {
    marca("cambio", "atualizando");
    const out = { brl: null, pyg: null, histPyg: { d: [], v: [] }, histBrl: { d: [], v: [] } };
    try {
      const j = await pegar(CFG.cambio + "last/USD-BRL,USD-PYG", "json", 20000);
      out.brl = C.num(j.USDBRL && j.USDBRL.bid); out.pyg = C.num(j.USDPYG && j.USDPYG.bid);
      const hist = async (par, n) => {
        const a = await pegar(CFG.cambio + "daily/" + par + "/" + n, "json", 30000);
        const m = new Map();
        for (const x of a) { const d = new Date(+x.timestamp * 1000).toISOString().slice(0, 10), v = C.num(x.bid); if (v > 0) m.set(d, v); }
        const d = [...m.keys()].sort();
        return { d, v: d.map((k) => m.get(k)) };
      };
      const [hp, hb] = await Promise.allSettled([hist("USD-PYG", 3000), hist("USD-BRL", 400)]);
      if (hp.status === "fulfilled") out.histPyg = hp.value;
      if (hb.status === "fulfilled") out.histBrl = hb.value;
      marca("cambio", out.brl ? "ok" : "erro", out.brl ? "R$ " + out.brl.toFixed(3).replace(".", ",") : "");
    } catch (e) { marca("cambio", "erro", String(e.message || e)); }
    return out;
  }

  // ------------------------------------------------------------ Ypoti (ponte Apps Script): compras, vendas e milho
  function tabela(f) {
    if (!f || f.erro || !f.cab) return null;
    const pos = {}; f.cab.forEach((c, i) => (pos[c] = i));
    return { linhas: f.linhas, c: (nome) => pos[nome] };
  }

  /** Câmbio BCP (cortes de 30 min): devolve [{d, h, compra, venda, compraAc, vendaAc, semNeg}] em ordem. */
  function lerCambio(f) {
    const t = tabela(f); if (!t) return [];
    const hora = (v) => { if (v == null) return null; if (typeof v === "number") { const m = Math.round(v * 1440); return String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0"); }
      const m = /(\d{1,2}):(\d{2})/.exec(String(v)); return m ? m[1].padStart(2, "0") + ":" + m[2] : null; };
    const out = [];
    for (const l of t.linhas) {
      const d = C.data(l[t.c("data")]), h = hora(l[t.c("hora_corte")]), compra = C.num(l[t.c("compra_corte")], "es"), venda = C.num(l[t.c("venda_corte")], "es");
      if (!d || !h || !(compra > 1000) || !(venda > 1000)) continue;
      out.push({ d, h, compra, venda, compraAc: C.num(l[t.c("compra_acumulado")], "es"), vendaAc: C.num(l[t.c("venda_acumulado")], "es"), semNeg: /^S/i.test(String(l[t.c("corte_sem_negocios")] || "")) });
    }
    out.sort((x, y) => (x.d + x.h < y.d + y.h ? -1 : 1));
    return out;
  }
  /** Só o câmbio (leve): usado na atualização rápida enquanto o mercado está aberto. */
  async function cambioBcp(url, chave) {
    if (!url) return null;
    try {
      const j = await pegar(url + (url.indexOf("?") < 0 ? "?" : "&") + "fonte=cambio_bcp&k=" + encodeURIComponent(chave || ""), "json", 45000);
      if (!j.ok) return null;
      const linhas = lerCambio(j.fontes.cambio_bcp);
      if (linhas.length) marca("bcp", "ok", "corte de " + linhas[linhas.length - 1].h + " · " + linhas[linhas.length - 1].d.slice(8) + "/" + linhas[linhas.length - 1].d.slice(5, 7));
      return linhas.length ? linhas : null;
    } catch (e) { return null; }
  }

  async function ypoti(url, chave) {
    const vazio = { compras: [], vendas: [], milho: [], contratosMilho: [], cambioBcp: [], ndf: [], ligado: false };
    if (!url) { marca("ypoti", "desligado", "ponte não configurada"); marca("bcp", "desligado", "ponte não configurada"); return vazio; }
    // a chave fica no navegador; dentro do portal ypoti.com/apps o navegador guarda à parte, então é preciso colar a chave lá também
    if (!chave) { const msg = "entre com o usuário do Ypoti Campo (engrenagem)"; marca("ypoti", "erro", msg); marca("bcp", "erro", msg); return vazio; }
    marca("ypoti", "atualizando");
    try {
      const j = await pegar(url + (url.indexOf("?") < 0 ? "?" : "&") + "k=" + encodeURIComponent(chave || ""), "json", 90000);
      if (!j.ok) throw new Error(j.erro === "chave" ? "chave de acesso incorreta" : (j.mensagem || "erro na ponte"));
      const out = { compras: [], vendas: [], milho: [], contratosMilho: [], cambioBcp: [], ndf: [], ligado: true, parceiros: Array.isArray(j.parceiros) ? j.parceiros : null };
      const avisos = [];

      // ---- compras de reposição (planilha em formato es: 1.234.567,89 quando vier como texto)
      let t = tabela(j.fontes.compras);
      if (t) {
        const n = (l, nome) => C.num(l[t.c(nome)], "es");
        for (const l of t.linhas) {
          const d = C.data(l[t.c("FECHA")]), cab = n(l, "CANTIDAD TOTAL"), peso = n(l, "PESO PROMEDIO POR CABEZA SIN DESBASTE"), pcab = n(l, "COSTO POR ANIMAL");
          if (!d || !(cab > 0) || !(peso > 30) || !(pcab > 0)) continue;
          const cat = String(l[t.c("@antes:CANTIDAD TOTAL")] || "").toUpperCase();
          out.compras.push({ d, cab, peso, pcab, pkg: pcab / peso, cat, sexo: /HEMBRA|VAQUILL|TERNERA/.test(cat) ? "Fêmea" : "Macho",
            pesoFaz: n(l, "PESO PROMEDIO POR CABEZA  BASCULA"), custoFaz: n(l, "COSTOS TOTAL POR CABEZA (PYG)"), cambio: n(l, "CAMBIO DEL DIA"),
            unidade: String(l[t.c("CATEGORIA")] || "").trim().toUpperCase(), frete: n(l, "COSTO FLETE POR ANIMAL"), comissao: n(l, "COSTO COMISIÓN POR ANIMAL"),
            destino: l[t.c("ESTABLECIMENTO DE DESTINO")] || "", dono: l[t.c("PROPRIETARIO")] || "", depto: l[t.c("DEPARTAMENTO")] || "", raca: l[t.c("RAZA")] || "" });
        }
        out.compras.sort((a, b) => (a.d < b.d ? -1 : 1));
      } else avisos.push("compras");

      // ---- resultados do confinamento (formato us: $1,136.10)
      t = tabela(j.fontes.resultados);
      if (t) {
        const n = (l, nome) => C.num(l[t.c(nome)], "us");
        for (const l of t.linhas) {
          const d = C.data(l[t.c("DATA FINAL")]), cab = n(l, "Quantidade Abatida");
          if (!d || !(cab > 0)) continue;
          const cms = n(l, "CMS Médio Kg/cab/dia"), diaAlim = n(l, "U$/dia Alimento"), diaria = n(l, "U$/diaria (dieta +  operacional)");
          let rcF = n(l, "Rend. Final"), rcI = n(l, "Rend. Inicial");
          if (rcF > 1.5) rcF /= 100; if (rcI > 1.5) rcI /= 100;
          const dono = String(l[t.c("ESTABLECIMENTO")] || "").toUpperCase();
          out.vendas.push({ d, cab, lote: l[t.c("LOTE")] || "", cat: String(l[t.c("CATEGORIA")] || "").toUpperCase(), dono, rural: /RURAL\s*BIOENERG/.test(dono),
            preco: n(l, "Preço Venda U$/@"), gmd: n(l, "GMD"), dias: n(l, "Dias de cocho"), pesoIni: n(l, "PESO"), pesoFim: n(l, "PESO SAÍDA"), carc: n(l, "PESO CARCAZA"),
            rcIni: rcI, rcFin: rcF, cms, custoNutr: cms > 0 && diaAlim > 0 ? diaAlim / cms : null, gastosOp: diaria > 0 && diaAlim > 0 ? diaria - diaAlim : null,
            custoKg: n(l, "Custo/Kg Prod."), lucro: n(l, "Lucro/cab Conf."), frig: l[t.c("Frigorifico")] || "",
            diaria: diaria > 0 ? diaria : null, entrada: n(l, "U$/Cab. Entrada"), custoConf: n(l, "Custo Conf."), receita: n(l, "Receita total"),
            // desempenho do confinamento (tela Confinamento): ganho de carcaça, consumo em % do peso vivo, carcaça produzida, conversão
            gmc: n(l, "Ganho em Carcaça"), cmsPv: n(l, "CMS % P.V."), kgCarc: n(l, "Kg de carcaça produzidos"), raca: String(l[t.c("RAZA")] || "").toUpperCase(),
            boitel: /BOITEL/i.test(String(l[t.c("Boitel")] || "")), conv: t.c("Conversão Kg MS/Kg P.V.") != null ? n(l, "Conversão Kg MS/Kg P.V.") : null });
        }
        out.vendas.sort((a, b) => (a.d < b.d ? -1 : 1));
      } else avisos.push("resultados");

      // ---- milho: entregas e contratos
      t = tabela(j.fontes.milho_entregas);
      if (t) {
        const n = (l, nome) => C.num(l[t.c(nome)], "es");
        for (const l of t.linhas) {
          const d = C.data(l[t.c("FECHA DE REMISION")]) || C.data(l[t.c("FECHA RECIBIDA EN YPOTI")]), prod = String(l[t.c("PRODUCTO")] || "").toUpperCase();
          const usd = n(l, "CONTRATO USD/TON"), kg = n(l, "CANTIDAD S/ REMISION EN KG");
          if (!d || !(usd > 20) || !(usd < 1000) || !(kg > 0) || /HUMED|SILA|ENSIL/.test(prod)) continue;
          out.milho.push({ d, usd, t: kg / 1000, posto: n(l, "COSTO TON + FLETE USD + DESCARGA (FEED MANAGER)"), prod });
        }
        out.milho.sort((a, b) => (a.d < b.d ? -1 : 1));
      } else avisos.push("milho");
      // contratos: a aba geral (2024) e as abas por safra ("Contracto Maiz Seco 2025 - 2026" em diante)
      const vistos = new Set();
      for (const nome of ["milho_contratos", "milho_contratos_safra"]) {
        t = tabela(j.fontes[nome]); if (!t) continue;
        const n = (l, c) => (t.c(c) == null ? null : C.num(l[t.c(c)], "es"));
        for (const l of t.linhas) {
          const d = C.data(l[t.c("FECHA")]), prod = String(l[t.c("PRODUCTO")] || "MAIZ SECO").toUpperCase();
          let usd = n(l, "PRECIO USD/TON"); const gs = n(l, "PRECIO Gs/TON"), cb = n(l, "CAMBIO          Gs/$");
          if (!(usd > 0) && gs > 0 && cb > 1000) usd = gs / cb;
          const ton = n(l, "CANTIDAD") || 0, id = d + "|" + usd + "|" + ton;
          if (!d || !(usd > 20) || !(usd < 1000) || /HUMED|SILA|ENSIL/.test(prod) || vistos.has(id)) continue;
          vistos.add(id);
          out.contratosMilho.push({ d, usd, t: ton, prod, frete: l[t.c("FLETE A CARGO DE")] || "" });
        }
      }
      out.contratosMilho.sort((a, b) => (a.d < b.d ? -1 : 1));
      // a planilha de entregas só traz preço até jan/2025; daí em diante o "nosso milho" são os contratos fechados (pela data do contrato)
      const ultEntrega = out.milho.length ? out.milho[out.milho.length - 1].d : "0000";
      for (const c of out.contratosMilho) if (c.d > ultEntrega && c.t > 0) out.milho.push({ d: c.d, usd: c.usd, t: c.t, posto: null, prod: c.prod, contrato: true });
      out.milho.sort((a, b) => (a.d < b.d ? -1 : 1));
      // ---- travas de câmbio (NDF): só chegam pela ponte (dado da empresa); a fonte existe a partir da ponte 2026-12-16a
      t = tabela(j.fontes.ndf);
      if (t) for (const l of t.linhas) {
        const venc = C.data(l[t.c("Vencimento")]), taxa = C.num(l[t.c("Taxa travada")]), vol = C.num(l[t.c("Volume USD")]); if (!venc || !(taxa > 0) || !(vol > 0)) continue;
        const nn = (k) => { const v = l[t.c(k)]; return v == null || v === "" ? null : C.num(v); };
        out.ndf.push({ n: nn("N"), dc: C.data(l[t.c("Data da contratação")]) || null, spot0: nn("Spot na contratação"), taxa, venc, vol, sit: String(l[t.c("Situação")] || "").trim().toLowerCase(), liq: nn("Câmbio da liquidação") });
      }
      out.cambioBcp = lerCambio(j.fontes.cambio_bcp);
      const uc = out.cambioBcp[out.cambioBcp.length - 1];
      marca("bcp", uc ? "ok" : "erro", uc ? "corte de " + uc.h + " · " + uc.d.slice(8) + "/" + uc.d.slice(5, 7) : "planilha do câmbio não respondeu");
      marca("ypoti", avisos.length ? "desatualizado" : "ok", avisos.length ? "sem: " + avisos.join(", ") :
        out.vendas.length + " lotes · " + out.compras.length + " compras");
      return out;
    } catch (e) { const msg = String(e.message || e); marca("ypoti", "erro", msg); marca("bcp", "erro", /chave/.test(msg) ? msg : "ponte fora do ar"); return vazio; }
  }

  window.Dados = { trocaFuturos, prograin, estado, ancoras, gordo, indicador, lotes, b3, cambio, ypoti, cambioBcp, cme, boiBr, noticias, previsaoV2, intradia, senacsa };
})();
