/* Clima do Confinamento — configuração. Nada aqui é segredo: as chaves da estação ficam só nos segredos do GitHub Actions. */
window.CC_CONFIG = {
  versao: "2026-12-30a",
  ponto: { lat: -23.31889, lon: -56.69539, nome: "Confinamento Ypoti", fuso: "America/Asuncion", utc: -3 },
  // Chuva normal de cada mês (jan…dez), mm: GPCC Normals v2022, 1991–2020, grade de 0,25° interpolada para o ponto.
  normalChuva: [157.9, 171.2, 124.6, 147.0, 126.3, 77.9, 46.0, 37.4, 85.1, 153.5, 196.0, 170.5],
  // Estação Ambient Weather: um dia só vale como "medido" com pelo menos 200 das 288 leituras de 5 minutos.
  // Os arquivos da estação ficam no ramo clima-dados (regravado pelo robô a cada 30 minutos).
  estacao: { desde: "2026-12-01", minLeituras: 200, minHorasDia: 20, minLeiturasHora: 6, atrasoMaxMin: 45, url: "https://raw.githubusercontent.com/lucasmoller9646/mercado-boi/clima-dados/" },
  // Conforto térmico do gado: um índice só, o CCI (Cattle Comfort Index / Comprehensive Climate Index, Mader et al. 2010), o mesmo dos
  // mapas do NACP australiano. É uma temperatura aparente em °C: ar + umidade + vento + sol. "faixas": limite de baixo de cada categoria
  // de calor; "frio": abaixo dele começa o estresse por frio. Limites da tabela do NACP, para animais suscetíveis ou não aclimatados.
  conforto: { faixas: [
      { nome: "leve", de: 25, cor: "#f0d48a" }, { nome: "moderado", de: 30, cor: "#f0a63c" }, { nome: "severo", de: 35, cor: "#e76624" },
      { nome: "extremo", de: 40, cor: "#d0313a" }, { nome: "perigo extremo", de: 45, cor: "#a43fc4" } ],
    severo: 35, frio: 5, vento10mPara2m: 0.75 },
  atualizarMin: 30,          // de quanto em quanto tempo o painel refaz as consultas
  validadePrevisaoMin: 55,   // por quanto tempo uma resposta da Open-Meteo vale antes de consultar de novo
  // Modelos de previsão. "nomes" lista os identificadores aceitos pela Open-Meteo; o painel usa o primeiro que responder.
  // ★ = melhor sistema para o horizonte no estudo de 15/12/2026 (verificação publicada e teste retroativo próprio).
  modelos: {
    ifs:     { nome: "IFS", centro: "ECMWF", tipo: "rodada única", familia: "ifs", nomes: ["ecmwf_ifs025", "ecmwf_ifs"], dias: 15 },
    aifs:    { nome: "AIFS (IA)", centro: "ECMWF", tipo: "rodada única", familia: "aifs", nomes: ["ecmwf_aifs025_single", "ecmwf_aifs025"], dias: 15 },
    gfs:     { nome: "GFS", centro: "NOAA", tipo: "rodada única", familia: "gfs", nomes: ["gfs_seamless", "ncep_gfs_seamless", "gfs_global"], dias: 16 },
    ifsEns:  { nome: "IFS-ENS", centro: "ECMWF", tipo: "conjunto de 51", familia: "ifs", estrela: true, nomes: ["ecmwf_ifs025", "ecmwf_ifs025_ensemble"], dias: 15 },
    aifsEns: { nome: "AIFS-ENS (IA)", centro: "ECMWF", tipo: "conjunto de 51", familia: "aifs", nomes: ["ecmwf_aifs025", "ecmwf_aifs025_ensemble"], dias: 15 },
    gefs:    { nome: "GEFS", centro: "NOAA", tipo: "conjunto de 31, até 35 dias", familia: "gfs", nomes: ["gfs_seamless", "ncep_gefs_seamless", "gfs05", "ncep_gefs05"], dias: 35 },
    ec46:    { nome: "ECMWF 46 dias", centro: "ECMWF", tipo: "conjunto de 51, estendido", familia: "ext", nomes: ["ecmwf_ec46"], dias: 46 },
    seas5:   { nome: "SEAS5 (bruto)", centro: "ECMWF", tipo: "conjunto de 51, sazonal, sem correção de viés", familia: "ext", nomes: ["ecmwf_seas5", "ecmwf_seasonal_seamless"], dias: 215 },
  },
  // O que o estudo mediu, para o painel dizer quanta confiança cada horizonte merece.
  estudo: {
    data: "15/12/2026",
    dias: "Horizonte mais confiável. ★ IFS-ENS: melhor sistema na verificação publicada (área ROC de 0,72 na semana 1 na América do Sul).",
    semanas: "Confiança baixa: a área ROC do ECMWF cai de 0,63 na semana 2 para 0,58 na semana 4 (0,5 = sem informação).",
    meses: "Confiança baixa no verão: no teste retroativo, a correlação do multimodelo NMME com a chuva observada foi de 0,28 no mês seguinte e 0,33 no trimestre seguinte.",
    tercis: "As probabilidades do NMME são tímidas no lado úmido: quando indicaram 40 a 45% de trimestre acima do normal, ele ocorreu em 64% dos casos.",
  },
};
