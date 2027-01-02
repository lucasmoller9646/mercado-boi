/* Gestão do Gado — busca os dados no Supabase com a sessão da pessoa (função panel_gestion) e monta o formato das telas.
   Nada é gravado neste navegador: fechou a aba, os dados somem. */
(function () {
  "use strict";
  let admin = false;
  window.Dados = {
    get admin() { return admin; },
    async carregar() {
      let r;
      try { r = await window.Acesso.rpc("panel_gestion"); }
      catch (e) {
        if (e.codigo === "42501" || e.status === 403) throw Object.assign(new Error("O seu usuário não tem o módulo Gestão do Gado no Ypoti Campo. Peça ao administrador para habilitar."), { semPermissao: true });
        if (e.status === 404) throw new Error("A função do painel ainda não foi instalada no Supabase.");
        throw e;
      }
      admin = !!r.admin;
      if (!r.base) throw Object.assign(new Error(admin ? "Escolha o arquivo pacote-gestao.json. Ele fica guardado no Supabase e vale para todos." : "O administrador ainda não carregou o pacote de dados."), { semPacote: true });
      if (!r.vivo || !r.vivo.registros || !r.vivo.registros.length) throw new Error("A cópia do app de manejo no Supabase está vazia. É preciso rodar de novo o espelho das planilhas.");
      return window.Montar.montar(r.base, r.vivo);
    },
    gravarPacote(p) { return window.Acesso.rpc("panel_gestion_guardar", { p_paquete: p, p_parcial: false }); },
  };
})();
