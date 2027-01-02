# Gestão do Gado (manejo + compras)

Página em `/mercado-boi/gestao/`. **Nenhum dado da fazenda fica neste repositório**, que é público: a página só traz o desenho e as contas.

- `js/dados.js` chama `panel_gestion()` no Supabase do Ypoti Campo com a sessão de quem entrou (`../js/acesso.js`, `Acesso.rpc`). A função só responde a administradores ou a quem tem o módulo `gestion`.
- A resposta tem o **pacote** (mapas, SIGOR, ControlPasto, Bovino.OS, ração, embarques e observações) e as **linhas vivas** de manejo e compras, da cópia das planilhas no Supabase.
- `js/montar.js` aplica as regras (botão repetido, COTA, rascunho, quebra, conciliação de abate) e entrega o formato das telas. Roda também no Node.
- `js/telas.js` desenha as oito telas; `js/app.js` liga abas, filtros, atualização de 15 em 15 minutos, rotação e teclado.
- Administradores veem o botão de seta no alto, que grava um pacote novo (`panel_gestion_guardar`).

A migração do banco está no repositório privado `ypoti-campo`: `supabase/migrations/20270102160000_panel_gestion.sql`.
