# Clima do Confinamento · Ypoti

Endereço: https://lucasmoller9646.github.io/mercado-boi/clima/ · fica numa pasta do repositório do Mercado do Boi e usa a mesma folha de estilo (`../css/app.css`) e as mesmas imagens (`../assets`).

Painel de clima do confinamento (23,32°S 56,70°O), no mesmo desenho do Mercado do Boi. Duas telas:

- **Passado** — em cima, o que a estação publicou por último (temperatura, umidade, vento, chuva, radiação, pressão e o conforto do gado agora). Depois, um período entre duas datas (ou um atalho: 48 h, 7 dias, 30 dias, este mês, mês passado, 90 dias, este ano, 12 meses) com os indicadores do período, os gráficos e o botão **Excel**. Os gráficos saem por hora (até 5 dias), por dia (até 92 dias) ou por mês (acima disso). Nos dias sem a estação entra a API pública (Open-Meteo e, de reserva, NASA POWER) para o ponto.
- **Futuro** — por padrão o **modo simples**: só as datas à frente e o valor central de cada modelo (chuva por dia, por semana e por mês, temperatura, calor previsto para o gado e um resumo em texto). O botão **Modo avançado** abre as estatísticas completas: conjuntos com mediana e faixa do P10 ao P90, probabilidades, tabela modelo por modelo e tercis, com ★ no melhor sistema de cada horizonte segundo o estudo de 15/12/2026.

## Conforto térmico do gado

- Um índice só: o **CCI** (Cattle Comfort Index, também chamado Comprehensive Climate Index; Mader, Johnson e Gaughan 2010, doi 10.2527/jas.2009-2586), o mesmo dos [mapas do NACP](https://nacp.org.au/cattle_thermal_stress_forecasts). É a temperatura do ar mais os ajustes de umidade, vento e radiação solar, em °C. Substituiu o ITU e o HLI em 30/12/2026.
- Categorias de calor: leve de 25 a 30, moderado de 30 a 35, severo de 35 a 40, extremo de 40 a 45, perigo extremo acima de 45. Abaixo de 5 começa o estresse por frio. Os limites são para animais suscetíveis ou não aclimatados; não há limite publicado por genótipo.
- A conta é hora a hora. Nos dias da estação usa as leituras dela, com o vento como a estação mede; nos demais e na previsão, a Open-Meteo (vento de 10 m vezes 0,75).
- Conferência: o exemplo do artigo (30 °C, 50%, 1 m/s, 500 W/m²) dá 37,9; o máximo de 01 a 16/12/2026 dá 44,5 °C, igual ao "Aparente máximo" do servidor.
- As categorias ficam em `js/config.js` (`conforto`).

Teclas: `1` e `2` trocam de tela, `F` tela cheia, `R` atualiza agora, `T` liga a troca automática de tela (45 s). `?tela=futuro` e `?rot=60` na URL fazem o mesmo.

## De onde vem cada número

| O quê | Fonte | Como chega | Frequência |
|---|---|---|---|
| Estação do confinamento | Ambient Weather (`rt.ambientweather.net`) | robô `clima/tools/estacao.py` → ramo `clima-dados` (`estacao.json` e `horas-AAAA-MM.json`) | a cada 30 min |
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
