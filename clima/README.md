# Clima do Confinamento · Ypoti

Endereço: https://lucasmoller9646.github.io/mercado-boi/clima/ · fica numa pasta do repositório do Mercado do Boi e usa a mesma folha de estilo (`../css/app.css`) e as mesmas imagens (`../assets`).

Painel de clima do confinamento (23,32°S 56,70°O), no mesmo desenho do Mercado do Boi. Duas telas:

- **Passado** — o que choveu e as temperaturas: estação Ambient Weather do confinamento; nos dias sem a estação, a API pública (Open-Meteo e, de reserva, NASA POWER) para o ponto.
- **Futuro** — o que cada modelo indica para 7 a 15 dias, 4 a 6 semanas e 6 meses, com ★ no melhor sistema de cada horizonte segundo o estudo de 15/12/2026.

Teclas: `1` e `2` trocam de tela, `F` tela cheia, `R` atualiza agora, `T` liga a troca automática de tela (45 s). `?tela=futuro` e `?rot=60` na URL fazem o mesmo.

## De onde vem cada número

| O quê | Fonte | Como chega | Frequência |
|---|---|---|---|
| Estação do confinamento | Ambient Weather (`rt.ambientweather.net`) | robô `clima/tools/estacao.py` → `clima/data/estacao.json` | a cada 30 min |
| Observado sem a estação | Open-Meteo (arquivo e análise dos modelos) | direto do navegador | a cada 30 min |
| Observado, reserva | NASA POWER | robô `clima/tools/historico.py` → `clima/data/historico.json` | 2 vezes por dia |
| IFS, AIFS, GFS (rodada única) | Open-Meteo, Forecast API | direto do navegador | a cada 30 min |
| ★ IFS-ENS, AIFS-ENS, GEFS (conjuntos) | Open-Meteo, Ensemble API | direto do navegador | a cada 30 min |
| ECMWF 46 dias e SEAS5 | Open-Meteo, Seasonal API | direto do navegador | a cada 30 min |
| ★ NMME (5 modelos, multimodelo e tercis) | NOAA/CPC (`ftp.cpc.ncep.noaa.gov/NMME`) | robô `clima/tools/nmme.py` → `clima/data/nmme.json` | emissão mensal, conferida 2 vezes por dia |
| Normal de chuva | GPCC Normals v2022, 1991–2020, 0,25° | fixa em `js/config.js` | — |
| Normal de temperatura | NASA POWER, 1991–2020 | `data/historico.json` | — |

Regras: um dia só conta como medido pela estação com pelo menos 200 das 288 leituras de 5 minutos; chuva do dia = soma dos aumentos do acumulado total da estação; dia = dia civil do Paraguai (UTC−3). Nos conjuntos, o painel mostra a mediana e a faixa do P10 ao P90 dos membros; a probabilidade é a parcela dos membros acima do limite.

## Chaves da estação

As duas chaves da Ambient Weather **não ficam no repositório**. Cadastre no repositório `mercado-boi`, em *Settings › Secrets and variables › Actions › New repository secret*:

- `AMBIENT_API_KEY` — a "Clave API";
- `AMBIENT_APP_KEY` — a "clave de aplicación".

Depois rode o fluxo **Clima: estação (Ambient Weather)** em *Actions › Run workflow*. Na primeira vez ele busca tudo desde 01/12/2026. Se a conta tiver mais de uma estação, crie a variável `AMBIENT_MAC` com o endereço MAC da estação do confinamento.

## Limites conhecidos

- A Open-Meteo é gratuita para uso não comercial, com limite de consultas por endereço de internet. Para uso da empresa, vale avaliar o plano pago (a chave entraria num robô, não no navegador).
- SEAS5 aparece em mm brutos, sem correção de viés (costuma ser mais úmido que o observado).
- O "Estatístico ENSO" do estudo (regressão própria no ONI) não está no painel.
