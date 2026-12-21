/* Clima do Confinamento — laço do painel: abas, atualização periódica, rotação de telas, relógio e a faixa "agora". */
(function () {
  "use strict";
  const CFG = window.CC_CONFIG, T = window.Telas, F = T.F, $ = (id) => document.getElementById(id);
  const TELAS = ["passado", "futuro", "radar"], DESENHO = { passado: T.passado, futuro: T.futuro, radar: (D) => window.Radar.tela(D) };
  const q = new URLSearchParams(location.search);
  let D = null, atual = Math.max(0, TELAS.indexOf(q.get("tela") || "")), carregando = false, ultimaCarga = 0, tAtualiza = null;
  const ler = (k, p) => { try { const v = localStorage.getItem(k); return v == null ? p : v; } catch (e) { return p; } };
  const gravar = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* sem armazenamento */ } };
  let rotacao = 0, troca = null;   // segundos entre as telas (0 = não troca sozinho); quem liga é o botão "Troca automática" (js/troca.js)

  function cards() {
    const nomes = { estacao: "Estação", publico: "API pública", modelos: "Modelos", nmme: "NMME" };
    $("cards").innerHTML = Object.keys(nomes).map((k) => { const e = window.Dados.estado[k] || { estado: "atualizando", nota: "" };
      return '<span class="card" data-estado="' + e.estado + '" title="' + String(e.nota).replace(/"/g, "&quot;") + '"><i class="luz"></i><b>' + nomes[k] + "</b>" + (e.nota ? "<span>" + e.nota + "</span>" : "") + "</span>"; }).join("");
  }
  /** Faixa do topo: o que a estação mede agora (ou o aviso de que ela ainda não está ligada). */
  function agora() {
    const E = D && D.est, el = $("cotacoes");
    if (!E || !E.conectada || !E.agora) { el.innerHTML = '<span class="tk agora" title="As chaves da estação ainda não foram cadastradas nos segredos do repositório"><em>Estação</em><b>aguardando conexão</b></span>'; return; }
    const a = E.agora, velho = E.atrasoMin > CFG.estacao.atrasoMaxMin * 4, tk = (rot, val, un) => '<span class="tk agora"><em>' + rot + "</em><b>" + val + (un ? "<small>" + un + "</small>" : "") + "</b></span>";
    const rumo = ["N", "NE", "L", "SE", "S", "SO", "O", "NO"][Math.round(((a.dir || 0) % 360) / 45) % 8];
    el.innerHTML = (velho ? tk("Estação", "sem leitura desde " + a.t.slice(11), "") : "") + tk("Temp.", F.n(a.temp, 1), "°C") + tk("UR", F.n(a.ur), "%") + tk("Vento", F.n(a.vento) + (a.dir != null ? " " + rumo : ""), "km/h") + tk("Rajada", F.n(a.rajada), "km/h") +
      tk("Chuva hoje", F.n(a.chuvaHoje, 1), "mm") + (a.rad != null ? tk("Radiação", F.n(a.rad), "W/m²") : "") + tk("Leitura", a.t.slice(11), "");
  }

  let inicioCarga = 0;
  async function carregar() {
    // uma carga presa (rede que caiu no meio) não pode travar as próximas: depois de 3 min libera
    if (carregando && Date.now() - inicioCarga < 180000) return;
    carregando = true; inicioCarga = Date.now(); cards();
    try {
      const novo = await Promise.race([window.Dados.tudo(), new Promise((_, n) => setTimeout(() => n(new Error("as fontes demoraram mais de 2,5 min")), 150000))]);
      // se uma fonte falhar numa atualização, fica o que já estava na tela
      if (D) { if (!novo.obs.dias.size) novo.obs = D.obs; if (!novo.nmme) novo.nmme = D.nmme; Object.keys(CFG.modelos).forEach((k) => { if (!novo.prev[k] && D.prev[k]) novo.prev[k] = D.prev[k]; }); if (!novo.est.conectada && D.est.conectada) novo.est = D.est; }
      D = novo; agora(); desenharAtual(false); ultimaCarga = Date.now();
      $("versao").textContent = "atualizado " + new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) + " · v" + CFG.versao;
    } catch (e) { console.error("[Clima] carga:", e); $("versao").textContent = "falha ao carregar: " + (e.message || e); }
    finally { carregando = false; cards(); }
    clearTimeout(tAtualiza); tAtualiza = setTimeout(carregar, Math.max(5, CFG.atualizarMin) * 60000);
  }
  function desenharAtual(animar) {
    if (!D) return; const t = TELAS[atual];
    try { DESENHO[t](D); if (animar) { T.reanimar(t); T.contar(t); } } catch (e) { console.error("[Clima] tela " + t + ":", e); }
  }
  function ativar(i) {
    atual = (i + TELAS.length) % TELAS.length;
    TELAS.forEach((t, j) => $("tela-" + t).classList.toggle("ativa", j === atual));
    if (TELAS[atual] !== "radar" && window.Radar) window.Radar.parar();
    document.querySelectorAll(".segmentado button").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.tela === TELAS[atual])));
    requestAnimationFrame(() => desenharAtual(true)); agendarRotacao();
  }
  let tRot = null;
  function agendarRotacao() {
    clearTimeout(tRot); const p = $("progresso"); p.style.transition = "none"; p.style.width = "0";
    $("rotacao-txt").textContent = rotacao > 0 ? "troca de tela a cada " + rotacao + " s" : "";
    if (!(rotacao > 0)) return;
    requestAnimationFrame(() => requestAnimationFrame(() => { p.style.transition = "width " + rotacao + "s linear"; p.style.width = "100%"; }));
    tRot = setTimeout(() => ativar(atual + 1), rotacao * 1000);
  }
  function relogio() { const a = new Date(); $("relogio").textContent = a.toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "short" }).replace(/\./g, "") + " · " + a.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }); }

  document.querySelectorAll(".segmentado button").forEach((b) => b.addEventListener("click", () => ativar(TELAS.indexOf(b.dataset.tela))));
  const telaCheia = () => { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(() => {}); };
  $("bt-cheia").addEventListener("click", telaCheia);
  $("bt-atualizar").addEventListener("click", () => { try { Object.keys(localStorage).filter((k) => k.startsWith("cc1:") && !k.startsWith("cc1:nome:")).forEach((k) => localStorage.removeItem(k)); } catch (e) { /* idem */ } carregar(); });
  document.addEventListener("fullscreenchange", () => setTimeout(() => { T.redimensionar(); desenharAtual(false); }, 150));
  document.addEventListener("keydown", (e) => { const k = e.key.toLowerCase();
    if (k === "1" || k === "2" || k === "3") ativar(+k - 1); else if (k === "arrowright") ativar(atual + 1); else if (k === "arrowleft") ativar(atual - 1);
    else if (k === "f") telaCheia(); else if (k === "r") $("bt-atualizar").click();
    else if (k === "t") { if (troca) troca.alternar(); } });
  let tParado = null;
  const mexeu = () => { document.body.classList.remove("parado"); clearTimeout(tParado); tParado = setTimeout(() => document.body.classList.add("parado"), 4000); };
  ["mousemove", "touchstart", "keydown"].forEach((ev) => document.addEventListener(ev, mexeu, { passive: true }));
  let tRes = null;
  window.addEventListener("resize", () => { clearTimeout(tRes); tRes = setTimeout(() => { T.redimensionar(); desenharAtual(false); }, 200); });
  async function acesa() { try { if (navigator.wakeLock && document.visibilityState === "visible") await navigator.wakeLock.request("screen"); } catch (e) { /* sem permissão: segue */ } }
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") { acesa(); if (D && Date.now() - ultimaCarga > 10 * 60000) carregar(); } });

  window.ClimaConfinamento = { get dados() { return D; }, carregar };
  relogio(); setInterval(() => { relogio(); if (D) agora(); }, 20000); acesa(); mexeu();
  // computador que dormiu, internet que voltou ou versão nova publicada: atualiza na hora (../js/vigia.js)
  window.Vigia.iniciar({ versao: CFG.versao, config: "js/config.js", aoAcordar: () => { if (D) carregar(); } });
  $("versao").textContent = "v" + CFG.versao;
  // nada aparece nem carrega antes do login do Ypoti Campo (../js/acesso.js)
  $("bt-sair").addEventListener("click", () => window.Acesso.sair());
  window.Acesso.garantir({ nome: "Clima do Confinamento", raiz: "../" }).then(() => {
    $("bt-sair").title = "Sair (" + (window.Acesso.usuario || "Ypoti Campo") + ")";
    ativar(atual);
    // ?rot=N no endereço liga a troca com N segundos; sem ele vale o que ficou guardado (padrão 30 s quando ligada)
    let ini = q.has("rot") ? +q.get("rot") : null;
    if (ini == null && +ler("cc:rot", 0) > 0) { try { if (!localStorage.getItem("ypoti:troca:clima")) ini = +ler("cc:rot", 0); } catch (e) { /* idem */ } }
    troca = window.TrocaAuto.montar({ antesDe: $("bt-atualizar"), chave: "clima", tecla: "T", inicial: ini, aoMudar: (seg) => { rotacao = seg; agendarRotacao(); } });
    carregar();
  });
})();
