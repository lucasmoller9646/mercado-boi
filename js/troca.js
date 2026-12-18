/* Troca automática de telas, igual nos painéis da Ypoti: um botão no cabeçalho abre um quadrinho com
   "Trocar de tela sozinho" e o intervalo em segundos (padrão 30). A escolha fica neste navegador.
   Uso: TrocaAuto.montar({ antesDe: elemento, chave: "mb", inicial: segundosDaUrlOuNull, aoMudar: (seg) => {...} })
   aoMudar recebe os segundos (0 = desligado). Devolve { alternar(), get seg() }. */
(function () {
  "use strict";
  const PADRAO = 30, MIN = 5, MAX = 600;
  const ler = (k) => { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch (e) { return null; } };
  const gravar = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* sem armazenamento: vale até fechar */ } };
  const limita = (s) => Math.min(MAX, Math.max(MIN, Math.round(+s || PADRAO)));
  const ICONE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12a8 8 0 0 1 13.7-5.6L20 8.7"/><path d="M20 4v4.7h-4.7"/><path d="M20 12a8 8 0 0 1-13.7 5.6L4 15.3"/><path d="M4 20v-4.7h4.7"/></svg>';

  function montar(o) {
    const chave = "ypoti:troca:" + o.chave;
    let est = Object.assign({ ligada: false, seg: PADRAO }, ler(chave) || {});
    if (o.inicial != null && isFinite(o.inicial)) est = o.inicial > 0 ? { ligada: true, seg: limita(o.inicial) } : Object.assign(est, { ligada: false });
    est.seg = limita(est.seg);

    const caixa = document.createElement("div"); caixa.className = "troca";
    caixa.innerHTML =
      '<button type="button" class="troca-bt vidro discreto" aria-haspopup="true" aria-expanded="false" title="Troca automática de telas">' + ICONE + '<span class="troca-txt"></span></button>' +
      '<div class="troca-pop vidro" role="dialog" aria-label="Troca automática de telas" hidden>' +
      '<label class="troca-liga"><input type="checkbox"> Trocar de tela sozinho</label>' +
      '<label class="troca-seg">A cada <input type="number" min="' + MIN + '" max="' + MAX + '" step="5" inputmode="numeric"> segundos</label>' +
      '<div class="troca-rapido">' + [15, 30, 45, 60, 120].map((s) => '<button type="button" data-s="' + s + '">' + (s < 60 ? s + " s" : s / 60 + " min") + "</button>").join("") + "</div>" +
      '<p>Fica guardado neste navegador. Atalho: tecla <kbd>' + (o.tecla || "R") + "</kbd>.</p></div>";
    o.antesDe.parentNode.insertBefore(caixa, o.antesDe);
    const bt = caixa.querySelector(".troca-bt"), pop = caixa.querySelector(".troca-pop"), liga = pop.querySelector("input[type=checkbox]"), num = pop.querySelector("input[type=number]");

    function pintar() {
      bt.classList.toggle("ativo", est.ligada);
      caixa.querySelector(".troca-txt").textContent = est.ligada ? "a cada " + est.seg + " s" : "Troca automática";
      bt.setAttribute("aria-label", est.ligada ? "Troca automática ligada, a cada " + est.seg + " segundos" : "Troca automática desligada");
      liga.checked = est.ligada; if (document.activeElement !== num) num.value = est.seg;
      pop.querySelectorAll(".troca-rapido button").forEach((b) => b.setAttribute("aria-pressed", String(+b.dataset.s === est.seg)));
    }
    function aplicar() { gravar(chave, est); pintar(); o.aoMudar(est.ligada ? est.seg : 0); }
    const abrir = (sim) => { pop.hidden = !sim; bt.setAttribute("aria-expanded", String(sim)); };

    bt.addEventListener("click", (e) => { e.stopPropagation(); abrir(pop.hidden); });
    pop.addEventListener("click", (e) => e.stopPropagation());
    document.addEventListener("click", () => abrir(false));
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") abrir(false); });
    liga.addEventListener("change", () => { est.ligada = liga.checked; aplicar(); });
    num.addEventListener("change", () => { est.seg = limita(num.value); est.ligada = true; aplicar(); });
    pop.querySelectorAll(".troca-rapido button").forEach((b) => b.addEventListener("click", () => { est.seg = +b.dataset.s; est.ligada = true; aplicar(); }));
    pintar();
    o.aoMudar(est.ligada ? est.seg : 0);
    return { alternar() { est.ligada = !est.ligada; aplicar(); }, get seg() { return est.ligada ? est.seg : 0; } };
  }

  const css = document.createElement("style");
  css.textContent =
    ".troca{position:relative}" +
    ".troca-bt{display:flex;align-items:center;gap:.4rem;height:2.3rem;padding:0 .8rem 0 .65rem;border-radius:999px;border:1px solid var(--vidro-borda);font-size:.8rem;color:var(--tinta-2);white-space:nowrap}" +
    ".troca-bt svg{width:1.1rem;height:1.1rem}" +
    ".troca-bt.ativo{color:var(--tinta);background:rgba(231,102,36,.22);border-color:rgba(231,102,36,.7)}" +
    ".troca-bt.ativo svg{animation:troca-gira 6s linear infinite}" +
    "@keyframes troca-gira{to{transform:rotate(360deg)}}" +
    "@media (prefers-reduced-motion: reduce){.troca-bt.ativo svg{animation:none}}" +
    ".troca-pop{position:absolute;right:0;top:calc(100% + .45rem);z-index:60;width:16.5rem;padding:.85rem .9rem;border-radius:var(--raio-p,.8rem);display:flex;flex-direction:column;gap:.6rem;font-size:.82rem}" +
    ".troca-pop[hidden]{display:none}" +
    ".troca-liga{display:flex;align-items:center;gap:.5rem;font-weight:600;color:var(--tinta)}" +
    ".troca-liga input{width:1.05rem;height:1.05rem;accent-color:#e76624}" +
    ".troca-seg{display:flex;align-items:center;gap:.4rem;color:var(--tinta-2)}" +
    ".troca-seg input{width:4.2rem;font:inherit;font-variant-numeric:tabular-nums;color:var(--tinta);background:rgba(0,0,0,.28);border:1px solid var(--vidro-borda);border-radius:.5rem;padding:.3rem .45rem;text-align:right}" +
    ".troca-rapido{display:flex;flex-wrap:wrap;gap:.3rem}" +
    ".troca-rapido button{font-size:.74rem;padding:.2rem .55rem;border-radius:999px;border:1px solid var(--vidro-borda);background:transparent;color:var(--tinta-2)}" +
    ".troca-rapido button[aria-pressed=true]{background:rgba(255,255,255,.16);color:var(--tinta)}" +
    ".troca-pop p{margin:0;font-size:.72rem;color:var(--tinta-3)}" +
    ".troca-pop kbd{font:inherit;padding:0 .3rem;border:1px solid var(--vidro-borda);border-radius:.3rem}" +
    ".troca-bt:focus-visible,.troca-pop input:focus-visible,.troca-rapido button:focus-visible{outline:2px solid var(--verde-claro);outline-offset:2px}" +
    "@media (max-width:700px){.troca-txt{display:none}.troca-bt{padding:0;width:2.3rem;justify-content:center}}";
  document.head.appendChild(css);
  window.TrocaAuto = { montar };
})();
