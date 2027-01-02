/* Gestão do Gado — liga os dados às telas: abas, filtros, atualização, rotação e teclado. */
(function () {
  "use strict";
  const CFG = window.GG_CONFIG, T = window.Telas, E = T.estado, $ = (id) => document.getElementById(id);
  let D = null, atual = 0, troca = null, rotacao = 0, relogio = 0, carregando = false;
  const guardar = () => { try { localStorage.setItem("gg:filtros", JSON.stringify({ dias: E.dias, faz: E.faz })); } catch (e) { /* sem armazenamento */ } };
  try { const g = JSON.parse(localStorage.getItem("gg:filtros") || "null"); if (g && [30, 60, 90].includes(g.dias)) { E.dias = g.dias; E.faz = g.faz || ""; } } catch (e) { /* idem */ }

  function filtros() {
    $("f-dias").innerHTML = [30, 60, 90].map((d) => '<button data-d="' + d + '" aria-pressed="' + (E.dias === d) + '">' + d + " dias</button>").join("");
    $("f-faz").innerHTML = [["", "Todas"]].concat(T.lista().map((f) => [f, T.nome(f)])).map((x) => '<button data-f="' + x[0] + '" aria-pressed="' + (E.faz === x[0]) + '">' + x[1] + "</button>").join("");
    const a = new Date(Date.parse(D.hoje + "T12:00:00Z") - (E.dias - 1) * 864e5).toISOString().slice(0, 10), f = (i) => i.slice(8, 10) + "/" + i.slice(5, 7); $("f-nota").textContent = f(a) + " a " + f(D.hoje);
  }
  const aviso = (tit, txt) => { $("sem-modulo").hidden = !tit; $("sm-tit").textContent = tit || ""; $("sm-txt").textContent = txt || ""; $("sm-pacote").hidden = !tit || !window.Dados.admin; };
  const redesenhar = () => { filtros(); guardar(); T.desenhar(T.ids[atual]); };
  function fazenda(f) { E.faz = E.faz === f ? "" : f; redesenhar(); }
  function ativar(i) {
    atual = (i + T.ids.length) % T.ids.length; const t = T.ids[atual];
    document.querySelectorAll(".tela").forEach((e) => e.classList.toggle("ativa", e.id === "tela-" + t));
    document.querySelectorAll(".segmentado button").forEach((b) => { const s = b.dataset.tela === t; b.setAttribute("aria-selected", s); if (s) b.scrollIntoView({ block: "nearest", inline: "center" }); });
    if (D) T.desenhar(t); if (matchMedia("(max-width:1100px)").matches) scrollTo(0, 0); try { history.replaceState(null, "", "#" + t); } catch (e) { /* idem */ } agendar();
  }
  function agendar() { clearTimeout(relogio); if (!D) return; const b = $("barra-prog"); b.style.transition = "none"; b.style.width = "0"; if (!rotacao || document.hidden) return; b.offsetWidth; b.style.transition = "width " + rotacao + "s linear"; b.style.width = "100%"; relogio = setTimeout(() => ativar(atual + 1), rotacao * 1000); }
  function rodape() {
    const EST = { ok: "ok", aviso: "desatualizado", erro: "erro" };
    $("cards").innerHTML = D.fontes.map((f) => '<div class="card" data-estado="' + EST[f[2]] + '" title="' + f[0] + ": " + f[1] + '"><i class="luz"></i><b>' + f[0] + "</b><span>" + f[1] + "</span></div>").join("");
    $("cotacoes").innerHTML = T.agora().map((x) => '<span class="tk"><em>' + x[0] + "</em><b>" + x[1] + "</b></span>").join(""); $("versao").textContent = "v" + CFG.versao;
  }
  async function carregar() {
    if (carregando) return; carregando = true;
    try { D = await window.Dados.carregar(); $("bt-pacote").hidden = !window.Dados.admin; aviso(null); T.dados(D); if (E.faz && !T.lista().includes(E.faz)) E.faz = ""; filtros(); rodape(); T.desenhar(T.ids[atual]); }
    catch (e) { console.warn(e); $("bt-pacote").hidden = !window.Dados.admin; if (!D || e.semPermissao) aviso(e.semPermissao ? "Painel não habilitado para este usuário" : e.semPacote ? "Falta carregar os dados" : "Os dados não chegaram", String(e.message || e)); $("cards").innerHTML = '<div class="card" data-estado="erro"><i class="luz"></i><b>Dados</b><span>' + String(e.message || e).replace(/</g, "&lt;") + "</span></div>"; }
    finally { carregando = false; }
  }
  const alterna = (id, k) => $(id).addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; E[k] = b.dataset.modo; $(id).querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", x === b)); T.desenhar(T.ids[atual]); });
  document.querySelector(".segmentado").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) ativar(T.ids.indexOf(b.dataset.tela)); });
  $("f-dias").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) { E.dias = +b.dataset.d; redesenhar(); } });
  $("f-faz").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) { E.faz = b.dataset.f; redesenhar(); } });
  document.querySelector(".palco").addEventListener("click", (e) => { const l = e.target.closest("[data-ir]"), t = e.target.closest("tr[data-faz]"); if (l) ativar(T.ids.indexOf(l.dataset.ir)); else if (t && T.lista().includes(t.dataset.faz)) fazenda(t.dataset.faz); });
  alterna("alt-mov", "mov"); alterna("alt-log", "log"); alterna("alt-conf", "conf");
  $("bt-atualizar").addEventListener("click", carregar); $("bt-sair").addEventListener("click", () => window.Acesso.sair());
  const cheia = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen && document.documentElement.requestFullscreen()); $("bt-cheia").addEventListener("click", cheia);
  $("bt-excel").addEventListener("click", () => { if (!D) return; const ir = () => T.excel(); if (window.XLSX) return ir(); const b = $("bt-excel"); b.disabled = true; const s = document.createElement("script"); s.src = "https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js"; s.onload = () => { b.disabled = false; ir(); }; s.onerror = () => { b.disabled = false; b.textContent = "Sem conexão"; }; document.head.appendChild(s); });
  addEventListener("keydown", (e) => { if (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName) || e.ctrlKey || e.metaKey || e.altKey) return; const k = e.key.toLowerCase(); if (k >= "1" && k <= String(T.ids.length)) ativar(+k - 1); else if (k === "arrowright") ativar(atual + 1); else if (k === "arrowleft") ativar(atual - 1); else if (k === "f") cheia(); else if (k === "r") carregar(); else if (k === "t" && troca) troca.alternar(); });
  let rz = 0; addEventListener("resize", () => { clearTimeout(rz); rz = setTimeout(() => { T.redimensionar(); if (D) T.desenhar(T.ids[atual]); }, 180); });
  document.addEventListener("visibilitychange", agendar); let pm = 0; const mexeu = () => { document.body.classList.remove("parado"); clearTimeout(pm); pm = setTimeout(() => document.body.classList.add("parado"), 6000); }; ["mousemove", "touchstart", "keydown"].forEach((x) => addEventListener(x, mexeu, { passive: true })); mexeu();
  const hora = () => { $("relogio").textContent = new Intl.DateTimeFormat("pt-BR", { weekday: "short", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "America/Asuncion" }).format(new Date()); }; hora(); setInterval(hora, 20000);

  async function iniciar() {
    $("bt-sair").title = "Sair (" + (window.Acesso.usuario || "Ypoti Campo") + ")";
    const h = T.ids.indexOf(location.hash.slice(1)); ativar(h < 0 ? 0 : h); await carregar();
    const q = new URLSearchParams(location.search);
    troca = window.TrocaAuto.montar({ antesDe: $("bt-atualizar"), chave: "gestao", tecla: "T", inicial: q.has("rot") ? +q.get("rot") : null, aoMudar: (s) => { rotacao = s; agendar(); } });
    agendar(); setInterval(carregar, CFG.atualizarMin * 60000);
    window.Vigia.iniciar({ versao: CFG.versao, config: "js/config.js", aoAcordar: carregar });
  }
  // administrador: troca o pacote gravado (mapas, SIGOR, ControlPasto, Bovino.OS, ração, embarques)
  ["arq-pacote", "arq-pacote2"].forEach((id) => $(id).addEventListener("change", async (e) => { const f = e.target.files[0]; e.target.value = ""; if (!f) return;
    try { await window.Dados.gravarPacote(JSON.parse(await f.text())); aviso(null); await carregar(); } catch (x) { aviso("O pacote não foi gravado", String(x.message || x)); } }));
  $("sm-sair").addEventListener("click", () => window.Acesso.sair());
  window.Acesso.garantir({ nome: "Gestão do Gado", raiz: "../" }).then(iniciar);
})();
