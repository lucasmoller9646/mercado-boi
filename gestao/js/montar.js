/* Gestão do Gado — monta os dados das telas a partir das linhas dos apps de manejo e de compras (cópia no Supabase).
   Entra: base (pacote gravado: mapas, SIGOR, ControlPasto, Bovino.OS, ração, embarques) e vivo (linhas cruas dos dois apps).
   Sai: o mesmo formato que as telas já usam. Roda igual no navegador e no Node (tools/teste_gestao.js). */
(function (raiz) {
  "use strict";
  const DIA = 864e5, UTC = -3;
  const num = (v) => { if (v == null || v === "") return null; if (typeof v === "number") return isFinite(v) ? v : null; const s = String(v).trim().replace(",", "."), x = /^-?\d+(\.\d+)?$/.test(s) ? +s : NaN; return isFinite(x) ? x : null; };
  const txt = (v) => (v == null ? "" : String(v).trim());
  const sem = (t) => txt(t).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const r1 = (v, c) => (v == null ? null : Math.round(v * Math.pow(10, c)) / Math.pow(10, c));
  const somaDia = (i, k) => new Date(Date.parse(i + "T12:00:00Z") + k * DIA).toISOString().slice(0, 10);
  const entre = (a, b) => Math.round((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / DIA);
  const unicos = (l) => [...new Set(l)];
  const grupo = (l, k) => { const m = new Map(); l.forEach((x) => { const c = k(x); if (!m.has(c)) m.set(c, []); m.get(c).push(x); }); return m; };

  /* Datas com barra podem vir em dia/mês ou mês/dia, conforme a cópia: a coluna inteira decide. */
  function leitorDatas(valores) {
    let dm = 0, md = 0; valores.forEach((v) => { const m = /^(\d{1,2})\/(\d{1,2})\/\d{4}/.exec(txt(v)); if (m) { if (+m[1] > 12) dm++; else if (+m[2] > 12) md++; } });
    const mesPrimeiro = md > dm;
    return (v) => { const s = txt(v); if (!s) return null; let m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(s);
      if (m) { const [d, mes] = mesPrimeiro ? [m[2], m[1]] : [m[1], m[2]]; return m[3] + "-" + mes.padStart(2, "0") + "-" + d.padStart(2, "0"); }
      if (/T.*(Z|[+-]\d\d:?\d\d)$/.test(s)) { const t = Date.parse(s); return isNaN(t) ? null : new Date(t + UTC * 36e5).toISOString().slice(0, 10); }
      m = /^\d{4}-\d{2}-\d{2}/.exec(s); return m ? m[0] : null; };
  }
  const dia = (v) => { const m = /^\d{4}-\d{2}-\d{2}/.exec(txt(v)); return /T.*Z$/.test(txt(v)) ? leitorDatas([])(v) : m ? m[0] : null; };

  // ------------------------------------------------------------------ nomes
  const CAUSA = { desconocido: ["Desconhecida", "desconocida"], "no identificado": ["Desconhecida", "desconocida"], otros: ["Outra", "desconocida"], "": ["", "desconocida"], flaco: ["Magreza", "evitable"], enfermedad: ["Doença", "evitable"], tristeza: ["Tristeza parasitária", "evitable"], "tristeza parasitaria": ["Tristeza parasitária", "evitable"],
    anemia: ["Anemia", "evitable"], carbunco: ["Carbúnculo", "evitable"], debilitado: ["Debilitado", "evitable"], fraqueza: ["Fraqueza", "evitable"], intoxicacion: ["Intoxicação", "evitable"], toxico: ["Intoxicação", "evitable"], neumonia: ["Pneumonia", "evitable"], requema: ["Requeima", "evitable"], poleo: ["Poleo", "evitable"],
    abigeo: ["Abigeato", "no_muerte"], "faena interna": ["Abate interno", "no_muerte"], accidente: ["Acidente", "inevitable"], afogamento: ["Afogamento", "inevitable"], atolado: ["Atolado", "inevitable"], "atolado/trancado erosion": ["Atolado", "inevitable"], "enpantanado o atascado": ["Atolado", "inevitable"], "atrapado por el alambrado": ["Preso na cerca", "inevitable"],
    "cayo en la baleta": ["Caiu na baleta", "inevitable"], cobra: ["Cobra", "inevitable"], vibora: ["Cobra", "inevitable"], enroscado: ["Preso na cerca", "inevitable"], fractura: ["Lesão", "inevitable"], lesion: ["Lesão", "inevitable"], machucado: ["Lesão", "inevitable"], trauma: ["Lesão", "inevitable"], "machucadura no chifre": ["Lesão", "inevitable"],
    rayo: ["Raio", "inevitable"], hipotermia: ["Hipotermia", "inevitable"], parto: ["Parto", "inevitable"], "ataque de animal": ["Ataque de animal", "inevitable"], "jaguarete/leon": ["Ataque de animal", "inevitable"] };
  const causa = (c) => CAUSA[sem(c)] || [txt(c), "desconocida"];
  const MOTIVO = [[/casco|friera/, "Casco"], [/diarr/, "Diarreia"], [/polio/, "Poliencefalomalácia"], [/intoxic/, "Intoxicação"], [/requem/, "Requeima"], [/triste/, "Tristeza parasitária"], [/timpan/, "Timpanismo"], [/neumon/, "Pneumonia"], [/hojo|ojo|olho/, "Olho"], [/biquera|ombligo|umbig/, "Umbigo"], [/vacuna|vacina|eceso/, "Abscesso de vacina"],
    [/gorpe|golpe|lesi|corto|fratur|fractur|quebr|qebr|alambr|alanbr|machuc/, "Golpe / lesão"], [/anemi|flaqu|flac|fraq|debil/, "Anemia / fraqueza"]];
  const motivo = (e) => { const s = sem(e); if (!s) return "Sem causa"; const m = MOTIVO.find((x) => x[0].test(s)); return m ? m[1] : txt(e); };
  const REMEDIO = [[/^azi/, "Azium"], [/^macro[sc]/, "Macrosyn"], [/^ter+amic/, "Terramicina"], [/^ter+acot/, "Terracotril"], [/^agrovet/, "Agrovet"], [/^mer?cep/, "Mercepton"], [/^monovin/, "Monovin B1"], [/^bio ?bac/, "Bio Bac"], [/^(catos|castos|catof)/, "Catosal B12"], [/^pro bez/, "Pro Bezerro"], [/^dimi/, "Dimidocarbo"]];
  const remedio = (m) => { const s = sem(m); if (!s) return ""; const x = REMEDIO.find((y) => y[0].test(s)); if (x) return x[1];
    return s.replace(/\s+\d+([.,]\d+)?\s*(ml|g|kg|l)\b.*$/, "").replace(/(^|[\s-])\S/g, (c) => c.toUpperCase()).replace(/\s+\d+$/, "").trim(); };
  const MODULO = { entrada: "entrada", descarga_camion: "entrada", entrada_rip: "entrada", entrada_confinamiento: "entrada", aparte_corral: "entrada", salida: "salida", salida_faena: "salida", mortalidad: "mortalidad", medicamento: "medicamento", pesaje: "pesaje", pesaje_simple: "pesaje", nacimiento: "nacimiento", trato: "trato", lluvia: "lluvia", solicitud_transferencia: "transferencia", perdida_boton: "boton", diesel: "diesel" };
  const MODULOS = ["entrada", "salida", "mortalidad", "medicamento", "pesaje", "nacimiento", "trato", "lluvia", "transferencia", "boton", "diesel"];

  // ------------------------------------------------------------------ registros
  const CONTEUDO = ["causa_probable", "nro_boton", "sexo", "cantidad_animales", "cota_nro", "chapa_camion", "medicamentos", "observaciones", "guia_archivo", "nombre_archivo_balanza", "enfermedad", "madre", "nro_boton_cria", "lluvia_mm", "propietario", "raza"];
  const rascunho = (r) => r.estado_registro === "BORRADOR";
  const vazio = (r) => rascunho(r) && !CONTEUDO.some((k) => txt(r[k])) && !num(r.cantidad_fotos) && !num(r.cantidad_ids);
  const pessoa = (r) => txt(r.respondente || r.creado_por).toUpperCase();
  /* cabeças de um movimento: as contadas; sem contagem, as declaradas nas COTAs; sem COTA, os botões lidos.
     Numa entrada com mais botões lidos que animais contados e COTAs que cobrem os botões, valem as COTAs (a pessoa contou só um caminhão). */
  const cabecas = (r) => { const a = num(r.cantidad_animales) || 0, d = num(r.total_declarado_cotas) || 0, i = num(r.cantidad_ids) || 0; return /^(entrada|descarga)/.test(r.tipo_evento) && a && i > a && d >= i ? d : a || d || i; };
  const tokens = (...v) => unicos(v.flatMap((x) => txt(x).split(/[^0-9]+/)).map((x) => x.replace(/^0+/, "")).filter((x) => x.length >= 6));

  /* junta itens que dividem algum número de COTA ou guia (ou um vínculo já feito pelo app) */
  function ligar(itens) {
    const pai = itens.map((_, i) => i), raizDe = (i) => { while (pai[i] !== i) i = pai[i] = pai[pai[i]]; return i; }, dono = new Map();
    itens.forEach((x, i) => x.chaves.forEach((c) => { if (dono.has(c)) pai[raizDe(i)] = raizDe(dono.get(c)); else dono.set(c, i); }));
    return [...grupo(itens.map((x, i) => [raizDe(i), x]), (p) => p[0]).values()].map((l) => l.map((p) => p[1]));
  }
  /* formulários repetidos do mesmo caminhão: completos primeiro; repete quem só traz documentos já contados ou é
     um rascunho com os botões quase todos em formulários já contados */
  function semRepetir(forms, comuns) {
    const vistos = new Set(), bons = []; let rep = 0;
    const jaContado = (f) => { const ids = num(f.r.cantidad_ids) || 0; return ids >= 5 && f.rasc && bons.reduce((t, b) => t + (comuns(f.r.id, b.r.id) || 0), 0) >= ids * 0.8; };
    forms.slice().sort((a, b) => a.rasc - b.rasc || (a.docs.length ? 0 : 1) - (b.docs.length ? 0 : 1) || a.docs.length - b.docs.length || a.ordem - b.ordem).forEach((f) => {
      if ((f.docs.length && f.docs.every((d) => vistos.has(d))) || jaContado(f)) { rep++; return; } f.docs.forEach((d) => vistos.add(d)); bons.push(f); });
    return { bons, rep };
  }
  const situacao = (forms, dif) => (Math.abs(dif) <= 2 ? (forms.every((f) => f.rasc) ? "rascunho" : dif === 0 ? "ok" : "quase") : "dif");

  function montar(base, vivo) {
    const J = Object.assign({}, base, { pacote: base.hoje }), V = vivo || {}, cfg = base.cfg || {}, FAZ = base.fazendas, agora = vivo && vivo.agora ? Date.parse(vivo.agora) : Date.now();
    if (!V.registros || !V.registros.length) return J;
    const hoje = (J.hoje = new Date(agora + UTC * 36e5).toISOString().slice(0, 10)), testes = new Set((cfg.testes || []).map((x) => x.toUpperCase())), CODIGO = cfg.codigos || {};
    const receb = leitorDatas(V.registros.map((r) => r.recibido_en));
    const comFilhos = new Set((V.medicamentos || []).concat(V.tratos || []).map((m) => m.registro_id));
    const R = V.registros.filter((r) => r.id && !testes.has(pessoa(r)) && (!vazio(r) || comFilhos.has(r.id))).map((r) => Object.assign({}, r, { dEv: dia(r.fecha_evento), dRec: receb(r.recibido_en), rasc: rascunho(r) ? 1 : 0, quem: pessoa(r) }));
    const ok = new Set(R.map((r) => r.id)), fora = new Set(V.registros.map((r) => r.id).filter((i) => !ok.has(i))), cotas = grupo(V.cotas || [], (c) => c.registro_id);
    const limite = somaDia(hoje, -92), hora = (iso) => { const t = new Date(Date.parse(iso) + UTC * 36e5).toISOString(); return t.slice(8, 10) + "/" + t.slice(5, 7) + " · " + t.slice(11, 13) + "h" + t.slice(14, 16); };
    // rodapé: as fontes vivas mostram a hora da cópia; as do pacote ficam amarelas quando ele passa de 2 dias
    const copias = V.copias || {}, VIVAS = { "Manejo (app)": "manejo", "Compras (app)": "compras" };
    J.fontes = (base.fontes || []).map((f) => { const k = VIVAS[f[0]]; if (k) return copias[k] ? [f[0], hora(copias[k]), agora - Date.parse(copias[k]) < 36 * 36e5 ? "ok" : "aviso"] : f; return [f[0], f[1], f[2] === "ok" && entre(base.hoje, hoje) > 2 ? "aviso" : f[2]]; });

    // ---------- mortes: o mesmo botão na mesma fazenda conta uma vez; vale o registro mais completo e, entre iguais, o mais antigo
    const botao = (b) => { const d = txt(b).replace(/\D/g, ""); return d.length < 7 || /^(\d)\1+$/.test(d) || /0{9}$/.test(d) ? "" : d; };
    const mt = R.filter((r) => r.tipo_evento === "mortalidad" && r.dEv), vistos = new Set();
    J.mortes = mt.slice().sort((a, b) => a.rasc - b.rasc || (txt(b.causa_probable) ? 1 : 0) - (txt(a.causa_probable) ? 1 : 0) || (a.dEv < b.dEv ? -1 : a.dEv > b.dEv ? 1 : 0))
      .filter((r) => { const b = botao(r.nro_boton); if (!b) return true; const k = r.estancia + "|" + b; if (vistos.has(k)) return false; vistos.add(k); return true; })
      .map((r) => { const c = causa(r.causa_probable), ok = num(r.ubic_lat) > -28 && num(r.ubic_lat) < -19 && num(r.ubic_lon) > -63 && num(r.ubic_lon) < -54, la = ok && num(r.ubic_lat), lo = ok && num(r.ubic_lon); return [r.dEv, r.estancia, c[0], c[1], la ? r1(la, 5) : null, lo ? r1(lo, 5) : null, 1, r.rasc, txt(r.piquete || r.lugar_muerte)]; })
      .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : 1));
    J.prim = {}; R.forEach((r) => { const d = r.tipo_evento === "mortalidad" && r.dEv; if (d && (!J.prim[r.estancia] || d < J.prim[r.estancia])) J.prim[r.estancia] = d; });
    Object.keys(base.prim || {}).forEach((f) => { if (!J.prim[f] || base.prim[f] < J.prim[f]) J.prim[f] = base.prim[f]; });

    // ---------- movimentos
    const TM = { entrada: "E", descarga_camion: "E", salida: "S", salida_faena: "S" };
    const par = new Map(); (V.pares || []).forEach((p) => { par.set(p[0] + p[1], p[2]); par.set(p[1] + p[0], p[2]); }); const comuns = (a, b) => par.get(a + b) || 0;
    const M = R.filter((r) => TM[r.tipo_evento] && r.dEv).map((r, i) => {
      const cs = cotas.get(r.id) || [], destino = cs.map((c) => CODIGO[txt(c.establecimiento_destino).replace(/^0+/, "")]).find(Boolean) || null, origem = cs.map((c) => CODIGO[txt(c.establecimiento_origen).replace(/^0+/, "")]).find(Boolean) || null;
      const e = TM[r.tipo_evento], interno = e === "S" ? !(r.tipo_evento === "salida_faena" || (r.estancia === "Ypoti" && r.proveniencia !== "empresa")) : r.proveniencia === "empresa" || /traslado/i.test(r.proveniencia_tipo || "") || !!(origem && origem !== r.estancia);
      return { r, e, tipo: interno ? "Interno" : e === "S" ? "Frigorífico" : "Compra", cab: cabecas(r), rasc: r.rasc, ordem: i, destino, origem, cota: tokens(r.cota_nro, ...cs.map((c) => c.cota_nro)).some((d) => !CODIGO[d]), docs: tokens(r.cota_nro, ...cs.flatMap((c) => [c.cota_nro, c.nro_guia])).filter((d) => !CODIGO[d]) }; }).filter((x) => x.cab > 0);
    J.mov = M.filter((x) => x.r.dEv >= limite).map((x) => [x.r.dEv, x.r.estancia, x.e, x.tipo, x.cab, x.rasc]).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));

    // ---------- medicação e trato
    J.med = (V.medicamentos || []).filter((m) => !fora.has(m.registro_id) && dia(m.fecha_evento)).map((m) => [dia(m.fecha_evento), m.estancia, motivo(m.enfermedad), remedio(m.medicamento), txt(m.brinco), /faena/i.test(m.modo || "") || m.tipo_evento === "salida_faena" ? 1 : 0, num(m.dosis) || 0, txt(m.unidad)]);
    J.trt = (V.tratos || []).filter((t) => !fora.has(t.registro_id) && dia(t.fecha_evento)).map((t) => [dia(t.fecha_evento), t.estancia, txt(t.producto), num(t.kg_colocados) || 0, txt(t.piquete), txt(t.lote), dia(t.proximo), num(t.cabezas)]);

    // ---------- uso do app: vale o dia em que o registro chegou ao servidor
    const US = R.filter((r) => r.dRec);
    J.uso = US.filter((r) => r.dRec >= limite && r.tipo_evento !== "lluvia").map((r) => [r.dRec, r.estancia, r.quem, r.tipo_evento, r.rasc, r.dEv ? entre(r.dEv, r.dRec) : null]);
    const d30 = somaDia(hoje, -29), dias30 = Array.from({ length: 30 }, (_, i) => somaDia(d30, i));
    if (V.usuarios && V.usuarios.length) {
      const acc = leitorDatas(V.usuarios.flatMap((u) => [u.ultimo_acceso, u.creado_en])), porQ = grupo(US, (r) => r.quem), rasQ = grupo(V.registros.filter(rascunho).map((r) => ({ quem: pessoa(r), dRec: receb(r.recibido_en) })).filter((r) => r.dRec), (r) => r.quem);
      J.pessoas = V.usuarios.filter((u) => txt(u.estado) === "aprobado" && txt(u.nombre) && !testes.has(txt(u.nombre).toUpperCase())).map((u) => {
        const nome = txt(u.nombre).toUpperCase(), l = (porQ.get(nome) || []).sort((a, b) => (a.dRec < b.dRec ? -1 : 1)), l30 = l.filter((r) => r.dRec >= d30), comp = l30.filter((r) => !r.rasc), ras = rasQ.get(nome) || [], ult = l.reduce((a, r) => (r.dEv && r.dEv > (a || "") ? r.dEv : a), null), acesso = acc(u.ultimo_acceso);
        const tipos = [...grupo(l30, (r) => r.tipo_evento)].map((x) => [x[0], x[1].length]).sort((a, b) => b[1] - a[1]).slice(0, 3);
        return { nome, estancias: txt(u.estancias), rol: txt(u.rol), acesso, ultimo: ult, dias: dias30.map((d) => [d, comp.filter((r) => r.dRec === d).length, ras.filter((r) => r.dRec === d).length, false, acesso === d]), completos: comp.length, rascunhos: ras.length, rasc_velhos: ras.filter((r) => entre(r.dRec, hoje) > 2).length, tipos, sem_acesso: acesso ? entre(acesso, hoje) : null, sem_lancar: ult ? entre(ult, hoje) : null }; })
        .sort((a, b) => b.completos + b.dias.reduce((t, d) => t + d[2], 0) - a.completos - a.dias.reduce((t, d) => t + d[2], 0));
    }

    // ---------- pedidos de autorização de transferência
    if (V.solicitudes) { const ds = leitorDatas(V.solicitudes.map((s) => s.fecha));
      J.sol = V.solicitudes.filter((s) => txt(s.total_animales) && !testes.has(txt(s.solicitante).toUpperCase()) && !/test/i.test(txt(s.observaciones) + txt(s.comentario))).map((s) => [ds(s.fecha) || dia(s.creado_en), s.estancia_origen, s.estancia_destino, num(s.total_animales), txt(s.estado), txt(s.categoria), txt(s.aprobador)]).sort((a, b) => (a[0] < b[0] ? -1 : 1)); }

    // ---------- compras: ordem × chegada
    const NF = (f) => (sem(f).replace(/\s/g, "") === "ybypora" ? "Ybypora" : txt(f)), titulo = (t) => txt(t).toLowerCase().replace(/(^|[\s.])\S/g, (c) => c.toUpperCase());
    const dO = leitorDatas((V.ordenes || []).map((o) => o.fecha)), todas = (V.ordenes || []).filter((o) => o.id && !/test/i.test(o.proveedor || "") && num(o.cabezas)).map((o) => Object.assign({}, o, { d: dO(o.fecha), dest: NF(o.destino) })).filter((o) => o.d);
    if (todas.length) J.ord = todas.map((o) => [o.d, txt(o.proveedor), o.dest, num(o.cabezas), num(o.lat), num(o.lon), txt(o.localidad), txt(o.categoria), r1(num(o.peso_promedio_kg), 1), num(o.usd_kg) >= 1 ? r1(num(o.usd_kg), 2) : null, txt(o.estado_orden), dia(o.embarque_previsto), num(o.km), titulo(o.comisionista), !!txt(o.lista_negra) && !/^(no|false|0)$/i.test(txt(o.lista_negra))]);
    const vinc = grupo((V.vinculos || []).filter((v) => txt(v.orden_id)), (v) => v.registro_id), ord = todas.filter((o) => o.estado_orden !== "borrador");
    const chega = M.filter((x) => x.e === "E" && x.tipo === "Compra").map((x) => { const vs = vinc.get(x.r.id) || []; return Object.assign({}, x, { chaves: x.docs.concat(vs.map((v) => "o:" + v.orden_id)), prov: vs.length > 0 && vs.every((v) => /probable/i.test(v.vinculo || "")) }); });
    const nosO = ord.map((o) => { const docs = tokens(o.guias_nro, o.cotas_nro); return { o, docs, chaves: docs.concat("o:" + o.id) }; });
    const comprasT = ligar(nosO.concat(chega)).filter((g) => g.some((x) => x.o)).map((g) => {
      const os = g.filter((x) => x.o), fs = g.filter((x) => !x.o), { bons, rep } = semRepetir(fs, comuns), comprado = os.reduce((t, x) => t + num(x.o.cabezas), 0), chegou = bons.reduce((t, x) => t + x.cab, 0), datas = os.map((x) => x.o.d).sort(), dif = chegou - comprado, dias = entre(datas[datas.length - 1], hoje), onde = unicos(fs.map((x) => x.r.estancia)), destino = os[0].o.dest;
      return { st: fs.length ? situacao(bons, dif) : dias <= 3 ? "caminho" : "faltou", data: datas[0], prov: unicos(os.map((x) => txt(x.o.proveedor))).join(" + "), destino, onde: onde.join(", "), outra: onde.length > 0 && !onde.includes(destino), comprado, chegou, dif, ordens: os.length, forms: fs.length, rep, quem: unicos(fs.map((x) => x.r.quem)).join(", "), docs: unicos(os.flatMap((x) => x.docs)).sort(), chegada: fs.length ? fs.map((x) => x.r.dEv).sort()[0] : null, dias, provavel: fs.length > 0 && fs.every((x) => x.prov), rasc: fs.filter((x) => x.rasc).length }; })
      .sort((a, b) => (a.data < b.data ? 1 : a.data > b.data ? -1 : 0));

    // ---------- quebra de peso na viagem
    if (V.llegadas && V.llegadas.length) { const dl = leitorDatas(V.llegadas.map((l) => l.fecha_llegada)); J.qb = V.llegadas.map((l) => [dl(l.fecha_llegada), NF(l.estancia), txt(l.proveedor), num(l.cabezas_compradas), num(l.cabezas_llegadas), num(l.quiebre_pct), num(l.quiebre_esperado_pct), num(l.km)]).filter((x) => x[0]); }

    // ---------- envios entre fazendas: saída × chegada
    const inter = M.filter((x) => x.tipo === "Interno").map((x) => Object.assign({}, x, { chaves: x.docs.concat("r:" + x.r.id) })), porId = new Map(inter.map((x) => [x.r.id, x]));
    // liga também pelos botões: metade ou mais dos animais de um dos dois formulários
    (V.pares || []).forEach((p) => { const a = porId.get(p[0]), b = porId.get(p[1]); if (!a || !b || Math.abs(entre(a.r.dEv, b.r.dEv)) > 20) return; const m = Math.min(num(a.r.cantidad_ids) || 0, num(b.r.cantidad_ids) || 0); if (m && p[2] >= m * 0.5) { const k = "b:" + p[0] + p[1]; a.chaves.push(k); b.chaves.push(k); } });
    const saidasT = ligar(inter).map((g) => {
      const nS = g.filter((x) => x.e === "S"), nE = g.filter((x) => x.e === "E"), S = semRepetir(nS, comuns), C = semRepetir(nE, comuns), saiu = S.bons.reduce((t, x) => t + x.cab, 0), vistosNa = (e) => S.bons.reduce((t, x) => t + comuns(x.r.id, e.r.id), 0);
      const chegou = C.bons.reduce((t, x) => t + Math.max(x.cab, Math.min(vistosNa(x), num(x.r.cantidad_ids) || 0)), 0), datas = (nS.length ? nS : nE).map((x) => x.r.dEv).sort(), dias = entre(datas[datas.length - 1], hoje), dif = chegou - saiu;
      const origem = unicos(nS.length ? nS.map((x) => x.r.estancia) : nE.map((x) => x.origem).filter(Boolean)).join(", ") || "?", destino = unicos(nE.length ? nE.map((x) => x.r.estancia) : nS.map((x) => x.destino).filter(Boolean)).join(", ") || "?";
      return { st: !nS.length ? "semsaida" : !nE.length ? (dias <= 3 ? "caminho" : "faltou") : situacao(S.bons.concat(C.bons), dif), data: datas[0], origem, destino, saiu, chegou, dif, f_sai: nS.length, f_ent: nE.length, rep: S.rep + C.rep, rasc: g.filter((x) => x.rasc).length, quem: unicos(nS.concat(nE).map((x) => x.r.quem)).join(", "), docs: unicos(g.flatMap((x) => x.docs)).sort(), dias, provavel: false }; })
      .sort((a, b) => (a.data < b.data ? 1 : a.data > b.data ? -1 : 0));

    // ---------- abate: saída da Ypoti × abatido no Bovino.OS, em blocos de dias seguidos
    const ab = new Map(), pôr = (d, k, v) => { if (!ab.has(d)) ab.set(d, { s: [], a: 0 }); if (k === "s") ab.get(d).s.push(v); else ab.get(d).a += v; };
    M.filter((x) => x.tipo === "Frigorífico" && x.r.estancia === "Ypoti").forEach((x) => pôr(x.r.dEv, "s", x)); (base.abd || []).forEach((x) => pôr(x[0], "a", x[1]));
    const fimAb = (base.abd || []).reduce((a, x) => (x[0] > a ? x[0] : a), ""), blocos = []; [...ab.keys()].sort().forEach((d) => { const u = blocos[blocos.length - 1]; if (u && entre(u[u.length - 1], d) <= 1) u.push(d); else blocos.push([d]); });
    const abatesT = blocos.map((ds) => { const todos = ds.flatMap((d) => ab.get(d).s), { bons: todosBons, rep } = semRepetir(todos, comuns), abate = ds.reduce((t, d) => t + ab.get(d).a, 0); let saiu = todosBons.reduce((t, x) => t + x.cab, 0), bons = todosBons;
      // rascunho sem COTA só conta se fizer falta para chegar ao abatido
      todosBons.filter((x) => x.rasc && !x.cota).forEach((x) => { if (abate && saiu - x.cab >= abate - 2) { saiu -= x.cab; bons = bons.filter((y) => y !== x); } });
      const dif = saiu - abate; return { st: !todos.length ? "semsaida" : !abate && ds[0] > fimAb ? "caminho" : dif === 0 ? "ok" : Math.abs(dif) <= 2 ? "quase" : "dif", d0: ds[0], d1: ds[ds.length - 1], saiu, forms: bons.length, abate, dif, rasc: todos.filter((x) => x.rasc).length, rep }; }).reverse();

    // ---------- janelas de 30, 60 e 90 dias
    const comData = R.filter((r) => r.dEv && r.dEv <= hoje);
    J.jan = {}; [30, 60, 90].forEach((n) => {
      const d0 = somaDia(hoje, 1 - n), noP = (d) => d >= d0 && d <= hoje, medP = R.filter((r) => r.tipo_evento === "medicamento" && r.dEv && noP(r.dEv));
      const animais = (f) => { const s = new Set(); medP.filter((r) => r.estancia === f).forEach((r) => { const b = (V.medicamentos || []).filter((m) => m.registro_id === r.id && txt(m.brinco)).map((m) => txt(m.brinco)); (b.length ? b : ["r:" + r.id]).forEach((x) => s.add(x)); }); return s.size; };
      const mg = M.filter((x) => !x.rasc && noP(x.r.dEv));
      J.jan[n] = { compras: comprasT.filter((x) => noP(x.data)), saidas: saidasT.filter((x) => noP(x.data)), abates: abatesT.filter((x) => noP(x.d1)),
        morbidade: FAZ.filter((f) => f !== "Cafetalera").map((f) => { const t = animais(f); return { fazenda: f, tratados: t, rasc: medP.filter((r) => r.estancia === f && r.rasc).length, st: t ? "normal" : "zero" }; }),
        fazendas: FAZ.map((f) => { const l = comData.filter((r) => r.estancia === f), ult = l.reduce((a, r) => (r.dEv > (a || "") ? r.dEv : a), null), modulos = {};
          MODULOS.forEach((m) => { const k = l.filter((r) => MODULO[r.tipo_evento] === m); modulos[m] = { n: k.filter((r) => noP(r.dEv)).length, ultimo: k.reduce((a, r) => (r.dEv > (a || "") ? r.dEv : a), null) }; });
          return { fazenda: f, ultimo: ult, sem: ult ? entre(ult, hoje) : null, modulos }; }),
        guias: { movs: mg.length, movs_com_guia: mg.filter((x) => x.docs.length).length } };
    });
    return J;
  }
  const api = { montar, causa, motivo, remedio, leitorDatas, ligar };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else raiz.Montar = api;
})(typeof window !== "undefined" ? window : globalThis);
