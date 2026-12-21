/* Vigia dos painéis deixados abertos (TV, notebook que dorme no fim de semana).
   1) Acordou: se o relógio pula mais de 2 min entre duas batidas (computador dormiu, aba congelada) ou a aba volta a
      ficar visível, chama aoAcordar() na hora, sem esperar o próximo ciclo de atualização.
   2) Versão nova: a cada 15 min (e ao acordar) lê o config.js publicado; se a versão mudou, recarrega a página, para
      nenhuma tela ficar dias rodando um código antigo.
   Uso: Vigia.iniciar({ versao: CFG.versao, config: "js/config.js", aoAcordar: () => carregar() }) */
(function () {
  "use strict";
  function iniciar(o) {
    let ultimo = Date.now(), ultimaVersao = 0;
    const versaoNova = async () => {
      if (Date.now() - ultimaVersao < 60000) return; ultimaVersao = Date.now();
      try {
        const r = await fetch(o.config + "?v=" + Date.now(), { cache: "no-store" }); if (!r.ok) return;
        const m = /versao:\s*"([^"]+)"/.exec(await r.text());
        if (m && m[1] !== o.versao) { console.info("[Vigia] versão nova publicada:", m[1], "(esta é", o.versao + "); recarregando"); location.reload(); }
      } catch (e) { /* sem rede agora: tenta de novo depois */ }
    };
    const acordou = (motivo) => { console.info("[Vigia]", motivo, "— atualizando os dados"); versaoNova(); try { o.aoAcordar(); } catch (e) { console.warn(e); } };
    setInterval(() => {
      const agora = Date.now(), pulo = agora - ultimo; ultimo = agora;
      if (pulo > 120000) acordou("o computador ficou parado " + Math.round(pulo / 60000) + " min");
    }, 30000);
    setInterval(versaoNova, 15 * 60000);
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") versaoNova(); });
    window.addEventListener("online", () => acordou("a internet voltou"));
  }
  window.Vigia = { iniciar };
})();
