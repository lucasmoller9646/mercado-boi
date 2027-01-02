/* Porta de entrada dos painéis da Ypoti (Mercado do Boi, Clima do Confinamento e Gestão do Gado).
   Nada do painel aparece nem carrega antes do login com o usuário do Ypoti Campo (Supabase Auth).
   Depois do primeiro login, a sessão (refresh token do Supabase, nunca a senha) fica neste navegador
   se a pessoa marcar "Lembrar"; a cada abertura e a cada 6 horas o painel renova a sessão no servidor,
   então um usuário suspenso ou sem o módulo perde o acesso na próxima verificação.
   Os dois painéis estão no mesmo endereço (github.io), então um login vale para os dois. */
(function () {
  "use strict";
  const SB = { url: "https://qrzziubrtdvlblukdtff.supabase.co", publica: "sb_publishable_yDiUWnCQEVYmBfjIH-xQjQ_GNDwVV37", dominio: "campo.ypoti.com" };
  const CHAVE = "ypoti:acesso";
  const TOLERANCIA_SEM_REDE = 3 * 864e5;   // sem internet, segue aberto por até 3 dias desde a última verificação
  const REVALIDAR = 6 * 3600e3;

  document.documentElement.classList.add("porta-fechada");

  const ler = () => { for (const s of [localStorage, sessionStorage]) { try { const v = JSON.parse(s.getItem(CHAVE) || "null"); if (v && v.refresh) return Object.assign(v, { _s: s }); } catch (e) { /* armazenamento bloqueado */ } } return null; };
  const gravar = (v, lembrar) => {
    const alvo = lembrar ? localStorage : sessionStorage, outro = lembrar ? sessionStorage : localStorage;
    try { outro.removeItem(CHAVE); } catch (e) { /* idem */ }
    try { alvo.setItem(CHAVE, JSON.stringify({ usuario: v.usuario, refresh: v.refresh, verificado: v.verificado, lembrar: !!lembrar })); } catch (e) { /* sem armazenamento: vale só nesta aba */ }
  };
  const apagar = () => { for (const s of [localStorage, sessionStorage]) { try { s.removeItem(CHAVE); } catch (e) { /* idem */ } } };
  const cab = (tok) => Object.assign({ apikey: SB.publica, "Content-Type": "application/json" }, tok ? { Authorization: "Bearer " + tok } : {});
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  class SemRede extends Error {}
  async function token(tipo, corpo) {
    let r;
    try { r = await fetch(SB.url + "/auth/v1/token?grant_type=" + tipo, { method: "POST", headers: cab(), body: JSON.stringify(corpo) }); }
    catch (e) { throw new SemRede("Sem conexão com o servidor do Ypoti Campo."); }
    const j = await r.json().catch(() => ({}));
    if (r.status >= 500) throw new SemRede("O servidor do Ypoti Campo não respondeu (" + r.status + ").");
    if (!r.ok) throw new Error(/banned/i.test(JSON.stringify(j)) ? "O seu acesso está suspenso." : tipo === "password" ? "Usuário ou senha incorretos." : "A sessão expirou. Entre de novo.");
    return j;
  }
  // módulo do Ypoti Campo exigido pelo painel (Mercado do Boi: "mercado"). Devolve a chave da ponte, ou erro se o usuário não tem o módulo.
  async function modulo(acesso, mod) {
    let c;
    try { c = await fetch(SB.url + "/rest/v1/rpc/clave_web", { method: "POST", headers: cab(acesso), body: JSON.stringify({ p_modulo: mod }) }); }
    catch (e) { throw new SemRede("Sem conexão com o servidor do Ypoti Campo."); }
    if (c.status >= 500) throw new SemRede("O servidor do Ypoti Campo não respondeu (" + c.status + ").");
    const k = await c.json().catch(() => null);
    if (!c.ok) throw new Error("O servidor do Ypoti Campo recusou a verificação (" + c.status + ").");
    if (typeof k !== "string" || k.length < 8) throw new Error("O seu usuário não tem o módulo deste painel habilitado no Ypoti Campo. Fale com o administrador.");
    return k;
  }

  let opcoes = null, atual = null, liberado = null;

  async function verificar(sessao) {
    const t = await token("refresh_token", { refresh_token: sessao.refresh });
    const chave = opcoes.modulo ? await modulo(t.access_token, opcoes.modulo) : null;
    atual = { usuario: sessao.usuario, refresh: t.refresh_token, verificado: Date.now(), chave, acesso: t.access_token, vence: Date.now() + (t.expires_in || 3600) * 1000 };
    gravar(atual, sessao.lembrar !== false);
    return atual;
  }

  function porta(msg, erro) {
    let el = document.getElementById("porta");
    if (!el) { el = document.createElement("div"); el.id = "porta"; document.body.appendChild(el); }
    const r = opcoes.raiz || "";
    el.innerHTML =
      '<div class="porta-foto" style="background-image:url(\'' + r + 'assets/fundo.jpg\')"></div>' +
      '<form class="porta-cartao vidro" id="porta-form" autocomplete="on">' +
      '<div class="porta-marca"><img src="' + r + 'assets/logo-branco.png" alt="Ypoti"><span class="marca-sep"></span><span class="marca-nome">' + esc(opcoes.nome) + "</span></div>" +
      "<h1>Entrar com o usuário do Ypoti Campo</h1>" +
      "<p>O mesmo usuário e a mesma senha do app." + (opcoes.modulo ? " É preciso ter o módulo " + esc(opcoes.nomeModulo || opcoes.nome) + " habilitado." : "") + "</p>" +
      '<label>Usuário<input name="usuario" autocomplete="username" autocapitalize="none" spellcheck="false" required></label>' +
      '<label>Senha<input name="senha" type="password" autocomplete="current-password" required></label>' +
      '<label class="porta-lembrar"><input name="lembrar" type="checkbox" checked> Lembrar neste navegador</label>' +
      '<button type="submit" class="porta-botao">Entrar</button>' +
      '<p class="porta-msg' + (erro ? " erro" : "") + '" role="status">' + (msg ? esc(msg) : "") + "</p>" +
      '<p class="porta-rodape">A senha não fica guardada: o navegador guarda só a sessão, que o servidor confere a cada abertura.</p>' +
      "</form>";
    el.hidden = false;
    document.documentElement.classList.add("porta-fechada");
    const f = document.getElementById("porta-form");
    setTimeout(() => { try { f.usuario.focus(); } catch (e) { /* idem */ } }, 50);
    f.addEventListener("submit", async (e) => {
      e.preventDefault();
      const bt = f.querySelector("button"), u = f.usuario.value.trim().toLowerCase(), email = u.includes("@") ? u : u + "@" + SB.dominio;
      bt.disabled = true; bt.textContent = "Entrando…";
      try {
        const t = await token("password", { email, password: f.senha.value });
        let chave = null;
        try { if (opcoes.modulo) chave = await modulo(t.access_token, opcoes.modulo); }
        catch (err) { fetch(SB.url + "/auth/v1/logout?scope=local", { method: "POST", headers: cab(t.access_token) }).catch(() => {}); throw err; }
        atual = { usuario: f.usuario.value.trim(), refresh: t.refresh_token, verificado: Date.now(), chave, acesso: t.access_token, vence: Date.now() + (t.expires_in || 3600) * 1000 };
        gravar(atual, f.lembrar.checked);
        abrir();
      } catch (err) { porta(err.message, true); }
    });
  }

  function abrir() {
    const el = document.getElementById("porta"); if (el) { el.hidden = true; el.innerHTML = ""; }
    document.documentElement.classList.remove("porta-fechada");
    if (liberado) { const l = liberado; liberado = null; l(atual); }
  }

  async function revalidar() {
    const s = ler(); if (!s) { porta("Saiu deste navegador. Entre de novo."); return; }
    try { await verificar(s); if (opcoes.aoRenovar) opcoes.aoRenovar(atual); }
    catch (e) { if (!(e instanceof SemRede)) { apagar(); atual = null; porta(e.message, true); } }
  }

  window.Acesso = {
    /* Mostra a porta se preciso e só resolve depois do login. opcoes: {nome, modulo?, nomeModulo?, raiz?, aoRenovar?} */
    garantir(o) {
      opcoes = o;
      const pronto = new Promise((res) => { liberado = res; });
      const s = ler();
      if (!s) porta();
      else verificar(s).then(abrir).catch((e) => {
        if (e instanceof SemRede && Date.now() - (s.verificado || 0) < TOLERANCIA_SEM_REDE) { atual = { usuario: s.usuario, refresh: s.refresh, verificado: s.verificado, chave: null }; abrir(); }
        else { if (!(e instanceof SemRede)) apagar(); porta(e.message, true); }
      });
      setInterval(revalidar, REVALIDAR);
      return pronto;
    },
    get usuario() { return atual && atual.usuario; },
    /* Chama uma função do banco (rpc) com a sessão da pessoa; renova o token quando falta menos de 1 minuto. */
    async rpc(nome, corpo) {
      const novo = async () => { const s = ler(); if (!s) throw new Error("A sessão terminou. Entre de novo."); return verificar(s); };
      if (!atual || !atual.acesso || atual.vence - Date.now() < 60e3) await novo();
      const pede = () => fetch(SB.url + "/rest/v1/rpc/" + nome, { method: "POST", headers: cab(atual.acesso), body: JSON.stringify(corpo || {}) }).catch(() => { throw new SemRede("Sem conexão com o servidor do Ypoti Campo."); });
      let r = await pede(); if (r.status === 401) { await novo(); r = await pede(); }
      const j = await r.json().catch(() => null);
      if (!r.ok) throw Object.assign(new Error((j && j.message) || "O servidor respondeu com erro " + r.status + "."), { status: r.status, codigo: j && j.code });
      return j;
    },
    sair() {
      const s = ler(); apagar(); atual = null;
      if (s) token("refresh_token", { refresh_token: s.refresh }).then((t) => fetch(SB.url + "/auth/v1/logout?scope=local", { method: "POST", headers: cab(t.access_token) })).catch(() => {});
      location.reload();
    }
  };

  const css = document.createElement("style");
  css.textContent =
    "html.porta-fechada body > :not(#porta):not(script):not(style){visibility:hidden!important}" +
    "#porta{position:fixed;inset:0;z-index:9999;display:grid;place-items:center;padding:1rem;background:var(--fundo-1,#06130C);overflow:auto}" +
    "#porta[hidden]{display:none}" +
    ".porta-foto{position:absolute;inset:0;background:center 45%/cover no-repeat}" +
    ".porta-foto::after{content:'';position:absolute;inset:0;background:linear-gradient(180deg,rgba(4,18,11,.78) 0%,rgba(4,18,11,.45) 40%,rgba(4,18,11,.7) 100%)}" +
    ".porta-cartao{position:relative;width:min(26rem,100%);border-radius:var(--raio,1.25rem);padding:1.6rem 1.6rem 1.2rem;display:flex;flex-direction:column;gap:.75rem}" +
    ".porta-marca{display:flex;align-items:center;gap:.7rem;margin-bottom:.3rem}.porta-marca img{height:2.2rem;width:auto}" +
    ".porta-marca .marca-sep{width:1px;height:1.6rem;background:var(--vidro-borda,rgba(255,255,255,.14))}" +
    ".porta-marca .marca-nome{font:500 1.35rem/1 'Marca Ypoti',var(--fonte-disp,system-ui);letter-spacing:-.03em}" +
    ".porta-cartao h1{margin:0;font:600 1.1rem/1.3 var(--fonte-disp,system-ui);letter-spacing:-.01em}" +
    ".porta-cartao p{margin:0;font-size:.82rem;color:var(--tinta-2,rgba(234,242,236,.74))}" +
    ".porta-cartao label{display:flex;flex-direction:column;gap:.25rem;font-size:.74rem;color:var(--tinta-3,rgba(234,242,236,.5))}" +
    ".porta-cartao input:not([type=checkbox]){font:inherit;font-size:1rem;color:var(--tinta,#EAF2EC);background:rgba(0,0,0,.28);border:1px solid var(--vidro-borda,rgba(255,255,255,.14));border-radius:.7rem;padding:.6rem .7rem}" +
    ".porta-cartao input:focus-visible,.porta-botao:focus-visible{outline:2px solid var(--verde-claro,#8FE3B0);outline-offset:2px}" +
    ".porta-lembrar{flex-direction:row!important;align-items:center;gap:.45rem!important;font-size:.8rem!important;color:var(--tinta-2,rgba(234,242,236,.74))!important}" +
    ".porta-botao{margin-top:.2rem;font:600 .95rem var(--fonte,system-ui);color:var(--tinta,#EAF2EC);background:rgba(231,102,36,.85);border:1px solid rgba(231,102,36,1);border-radius:999px;padding:.65rem 1rem;cursor:pointer}" +
    ".porta-botao:hover{background:#e76624}.porta-botao:disabled{opacity:.6;cursor:wait}" +
    ".porta-msg:empty{display:none}.porta-msg.erro{color:#ff8a80!important}" +
    ".porta-rodape{font-size:.7rem!important;color:var(--tinta-3,rgba(234,242,236,.5))!important;margin-top:.2rem!important}";
  document.head.appendChild(css);
})();
