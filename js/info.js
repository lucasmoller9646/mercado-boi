/* Mercado do Boi — textos da bolinha de informação de cada cartão: de onde vem o dado, que conta foi feita e como ler.
   Cada entrada pode ser um objeto ou uma função do modelo (para citar as configurações em uso). */
(function () {
  "use strict";
  const pct = (v) => Math.round(v * 100);
  // formatação dos números (a mesma das telas); chamada só quando a bolinha abre, depois de telas.js carregar
  const F = { n: (v, d) => window.Telas.F.n(v, d), pct: (v, d, s) => window.Telas.F.pct(v, d, s), mesAno: (d) => window.Telas.F.mesAno(d), dia: (d) => window.Telas.F.dia(d) };
  const F2 = (v) => (v == null ? "–" : String(Math.round(v * 1e4) / 1e4).replace(".", ","));
  const baseTxt = { vendedor: "preço por cabeça ÷ peso informado pelo vendedor", balanca: "preço por cabeça ÷ peso de balança na chegada", posto: "custo posto fazenda (animal + frete + comissão) ÷ peso de balança" };

  function trocaInfo(M, k, fonte, conta, ressalva) {
    const x = M.trocaF && M.trocaF[k];
    const ler = "A linha é a relação semanal desde " + (x ? x.desde.slice(0, 4) : "2015") + " (boi do Paraguai: âncora Correlación até mai/2026, depois o novillo do Valor Agro). A faixa verde é o quarto melhor da história (acima do percentil 75: o boi compra mais que em três de cada quatro semanas), a vermelha o quarto pior (abaixo do percentil 25), e a tracejada a mediana. O ponto é hoje. " + ressalva +
      (x && x.hoje != null ? " Hoje: " + F.n(x.hoje, x.dec) + " " + x.un + ", percentil " + F.n(x.pos * 100, 0) + " (faixa " + F.n(x.p25, x.dec) + " a " + F.n(x.p75, x.dec) + ", mediana " + F.n(x.p50, x.dec) + ")." : "");
    return { fonte, conta, ler };
  }

  window.MB_INFO = {
    // ------------------------------------------------------------ boi gordo e milho
    "g-troca-diesel": (M) => trocaInfo(M, "diesel", "NYMEX, ULSD (diesel de baixo enxofre, porto de Nova York), primeira posição contínua, via Yahoo Finance, em US$/galão ÷ 3,785 = US$/litro. É o futuro de diesel com dados abertos; o gasóleo da ICE (Londres) tem volume parecido, mas sem fonte aberta, e os dois andam juntos.",
      "Litros de diesel = preço do boi (US$/kg de carcaça) ÷ diesel (US$/litro).",
      "É diesel de bolsa, sem frete, impostos e margem: o litro na bomba do Paraguai custa bem mais, então o número absoluto é maior que o da vida real. O que importa é a posição contra a própria história."),
    "g-troca-milhoPy": (M) => trocaInfo(M, "milhoPy", "Milho disponível no Paraguai. Até 26/01/2026: preço ao produtor do interior da StoneX + o ajuste para disponível da engrenagem (padrão 17 US$/t). Depois: PROGRAIN, milho em Canindeyú, entrega no mês corrente ou no seguinte, ponto médio entre oferta e pedido (com um lado só, oferta − 5 ou pedido + 5). Na entressafra de mar–mai/2026 o boletim só cota a safrinha: entra a entrega mais próxima, até 4 meses à frente (preço a termo). Na sobreposição de abr/2025 a jan/2026, Canindeyú ficou em média 0,1 US$/t da StoneX + 17 (diferença típica de 3 US$/t). A linha tracejada amarela é o milho da B3 (primeira posição), para comparar.",
      "kg de milho = 1.000 × boi (US$/kg de carcaça) ÷ milho disponível (US$/t).",
      "É o milho que o confinamento compra no Paraguai. A distância até a linha da B3 é o basis: quando o milho daqui fica barato contra o Brasil, a linha branca sobe acima da amarela."),
    "g-troca-farelo": (M) => trocaInfo(M, "farelo", "CBOT (Chicago), farelo de soja, primeira posição contínua, via Yahoo Finance, em US$ por tonelada curta → US$/t métrica. O PROGRAIN traz os prêmios FOB de Paranaguá e Upriver e o mesmo futuro da CBOT, mas não um preço do farelo posto no Paraguai.",
      "kg de farelo = 1.000 × boi (US$/kg de carcaça) ÷ farelo (US$/t).",
      "É a proteína da dieta do confinamento. Farelo de bolsa, sem frete e sem o desconto da origem sul-americana: vale a posição contra a história, não o número absoluto."),
    "g-troca-milho": (M) => trocaInfo(M, "milho", "B3, milho (CCM), primeiro vencimento, em R$/saca de 60 kg ÷ PTAX de venda (no robô) ou ÷ dólar do momento (o ponto de hoje) = US$/t. Antes de dez/2026, o “CCM B3 spot” semanal que a StoneX usa no estudo do basis (nov/2019 a jan/2026). De fev a nov/2026 não há dado: o robô grava o CCM uma vez por dia daqui em diante.",
      "kg de milho = 1.000 × boi (US$/kg de carcaça) ÷ milho (US$/t).",
      "É o milho da bolsa brasileira; o milho posto no Paraguai sai pelo basis (ver o cartão do milho na tela do boi, que usa o milho interno e as nossas compras)."),
    "g-troca-soja": (M) => trocaInfo(M, "soja", "CBOT (Chicago), soja em grão, primeira posição contínua, via Yahoo Finance, em centavos de dólar por bushel → US$/t (1 bushel = 27,216 kg). A linha tracejada amarela é a soja em Asunción (PROGRAIN, desde abr/2025): CBOT do contrato de referência + prêmio médio de oferta e pedido da entrega mais próxima.",
      "kg de soja = 1.000 × boi (US$/kg de carcaça) ÷ soja (US$/t).",
      "Mostra o boi contra a lavoura que disputa a terra com ele: com a relação alta, a pecuária ganha da soja no uso da área; baixa, a soja paga mais."),
    "g-troca-ureia": (M) => trocaInfo(M, "ureia", "CME, ureia granular FOB Golfo dos EUA (UFV), primeira posição contínua, via Yahoo Finance, em US$ por tonelada curta → US$/t métrica. É o futuro de ureia com mais história; a CME também tem a ureia CFR Brasil (UFB), mais perto do Paraguai, só desde 2024.",
      "kg de ureia = 1.000 × boi (US$/kg de carcaça) ÷ ureia (US$/t).",
      "Ureia de bolsa (FOB Golfo), sem frete até o Paraguai: serve para dizer se adubar pasto está caro ou barato em boi, não para orçar a compra."),
    "g-limites": (M) => {
      const L = M.sen && M.sen.limites, h = L && L.hoje;
      return {
        fonte: "DATAGRO, com base em dados do SENACSA e do Valor Agro. Preço ao produtor: novillo do Valor Agro da segunda-feira de cada semana (aba Preço ao produtor da planilha do SENACSA; depois da última semana digitada, o painel segue sozinho com o Valor Agro). Preço exportado: SENACSA, receita ÷ volume de todos os destinos no mês.",
        conta: "Limite inferior = preço exportado do mês × " + (L ? F2(L.fInf) : "0,5988") + "; limite superior = preço exportado × " + (L ? F2(L.fSup) : "0,7519") + " (os fatores da aba LIMITES TEORICOS). O SENACSA publica a exportação com um a dois meses de atraso: nas semanas depois do último mês publicado" + (L && L.mesExp ? " (" + L.mesExp.slice(5, 7) + "/" + L.mesExp.slice(0, 4) + ")" : "") + ", os limites repetem o último preço exportado (trecho tracejado, sombreado). Posição na faixa = (produtor − piso) ÷ (teto − piso)." +
          " Segunda faixa, pontilhada (Novillo Tipo, APPEC): a mesma ideia com outra receita do frigorífico — o valor do novilho tipo (480 kg vivo, 54% de rendimento, 259,2 kg de carcaça: carne, miúdos e subprodutos) ÷ 259,2 = receita por kg de carcaça. Piso e teto = essa receita × os percentis " + (L && L.nt ? F.n(L.nt.pInf * 100, 0) + " e " + F.n(L.nt.pSup * 100, 0) + " da razão custo de compra ÷ valor do novilho desde " + L.nt.desde + " (" + F.n(L.nt.fInf, 3) + " e " + F.n(L.nt.fSup, 3) + ", " + L.nt.n + " meses)" : "5 e 95 da razão custo de compra ÷ valor do novilho desde 2010") + ".",
        ler: "É o termômetro do mercado do boi: o preço ao produtor tende a andar entre os dois limites. Perto do teto, o frigorífico paga caro pelo boi em relação ao que a carne rende lá fora — a margem aperta e o preço tende a parar ou cair. Perto do piso, sobra margem na indústria e há espaço para o boi subir. Quando o preço exportado sobe, a faixa inteira sobe e puxa o boi junto." +
          (h ? " Hoje o produtor está em " + F.n(h.prod, 2) + ", " + F.pct(h.pos, 0) + " do caminho entre o piso (" + F.n(h.inf, 2) + ") e o teto (" + F.n(h.sup, 2) + ")" + (L.posMed != null ? "; a mediana desde 2023 é " + F.pct(L.posMed, 0) : "") + "." : "") +
          (h && h.posNT != null ? " Pelo Novillo Tipo: " + F.pct(h.posNT, 0) + " entre " + F.n(h.ntInf, 2) + " e " + F.n(h.ntSup, 2) + "." : "") +
          (L && L.cobertura ? " Desde " + F.mesAno(L.cobertura.desde) + ", das " + L.cobertura.n + " semanas com as duas faixas publicadas, o preço ficou dentro da faixa SENACSA em " + L.cobertura.senacsa + " e dentro da do Novillo Tipo em " + L.cobertura.nt + "; a do Novillo Tipo é mais estreita (" + F.n(L.cobertura.largN, 2) + " contra " + F.n(L.cobertura.largS, 2) + " US$/kg em média)." : ""),
      };
    },
    "g-boi-serie": {
      fonte: "Paraguai: novillo do Valor Agro, raspado todo dia para a planilha “Precios Valor Agro”; antes do início da raspagem, a série da planilha Correlación. Brasil: até 2025, a série âncora da planilha Correlación; de 2026 em diante, o Indicador do Boi DATAGRO SP dia a dia (a série histórica de 2026 da DATAGRO e, a partir de 27/11, a primitiva pública que o robô do repositório guarda todo dia), em R$/@ ÷ 15 kg ÷ PTAX de venda do mesmo dia (Banco Central do Brasil). De janeiro a abril de 2026 as duas séries do Brasil diferem menos de 1 %; os quatro últimos dias da âncora (29/04 a 05/05) estavam de 3 % a 5 % acima e foram substituídos. Ypoti: Resultados do Confinamento.",
      conta: "Tudo em US$ por kg de carcaça. A linha da Ypoti é o preço médio do mês, ponderado pelas cabeças abatidas (por padrão, só lotes da Rural Bioenergia).",
      ler: "A distância entre a linha azul e a verde é o basis do Paraguai sobre o Brasil. A laranja acima da azul quer dizer que vendemos com prêmio sobre o mercado.",
    },
    "g-boi-basis": (M) => ({
      fonte: "Mesmas séries diárias de Paraguai e Brasil do gráfico ao lado, desde 2015.",
      conta: "Basis = preço do Paraguai ÷ preço do Brasil − 1, dia a dia. Para cada mês do ano, a faixa vai do percentil " + pct(M.S.qmin) + " ao " + pct(M.S.qmax) + " de todos os anos e a linha tracejada é a mediana. A linha azul é o ano corrente; o mês atual usa o Valor Agro de hoje contra o primeiro vencimento do BGI.",
      ler: "Mostra em que época do ano o Paraguai costuma valer mais ou menos que o Brasil. Ano corrente perto do topo da faixa: o Paraguai está caro em relação ao padrão histórico; perto da base, barato.",
    }),
    "g-boi-curva": (M) => ({
      fonte: "Contratos futuros de boi gordo (BGI) e de dólar (DOL) da B3, com atraso de 15 minutos. Sem negócio no dia, vale o ajuste do pregão anterior.",
      conta: "R$/@ ÷ 15 kg ÷ dólar futuro do mesmo vencimento = US$/kg no Brasil. Para trazer ao Paraguai, aplica-se o basis histórico do mês do vencimento: mediana (linha tracejada) e faixa entre os percentis " + pct(M.S.qmin) + " e " + pct(M.S.qmax) + ".",
      ler: "É o preço que o mercado futuro “enxerga” para o novillo paraguaio em cada mês. As linhas horizontais mostram onde estão hoje o Valor Agro e a nossa venda, para comparar com o que vem pela frente.",
    }),
    "g-milho-serie": {
      fonte: "Paraguai interno e CCM à vista: série semanal do relatório da StoneX (até onde o relatório alcança). Ponto verde: primeiro vencimento do CCM hoje, na B3. Ypoti: contratos de milho seco das planilhas de matéria-prima, pela data do contrato.",
      conta: "Tudo em US$ por tonelada. CCM: R$/saca ÷ 60 kg × 1.000 ÷ dólar. A linha da Ypoti é a média do mês ponderada pelas toneladas contratadas.",
      ler: "O interno do Paraguai e o basis da StoneX são preço ao produtor; a linha fina soma o frete até o preço disponível (17 US$/t por padrão, na engrenagem), que é o que compara com as nossas compras. A distância entre o Paraguai e a B3 é o basis do milho. A linha laranja mostra se compramos acima ou abaixo do mercado interno em cada mês. Na chave “Boi ÷ milho”: quantos kg de milho 1 kg de carcaça de novillo compra. Linha azul: novillo Valor Agro ÷ milho disponível (o interno da StoneX, que é preço ao produtor, + o frete até disponível, 17 US$/t por padrão, ajustável na engrenagem), semanal até onde o relatório alcança; laranja pontilhada: novillo do mês ÷ nossas compras de milho do mês; ponto verde: hoje, Valor Agro ÷ (CCM da frente em dólar + o último basis da StoneX, ou a mediana do mês se ele tiver mais de três semanas, + o frete até disponível); ponto laranja: nossa venda ÷ nosso milho; amarela tracejada: curva da B3 (BGI e CCM do mesmo mês, os dois levados ao Paraguai pela mediana do basis, o milho + o frete até disponível). Conta: US$/kg de carcaça ÷ (US$/t de milho ÷ 1.000); ÷ 4 dá as sacas de 60 kg por arroba de 15 kg, a medida usada no Brasil. Relação alta = boi caro em milho: bom para engordar no cocho; baixa = milho caro, aperta a margem do confinamento. A faixa cinza vai do P10 ao P90 do histórico semanal.",
    },
    "g-milho-basis": (M) => ({
      fonte: "Série semanal da StoneX (Paraguai interno, nível produtor, menos CCM à vista), desde novembro de 2019; de fevereiro a 30/11/2026 lida do gráfico “Spread físico × B3” do relatório (erro médio de uns US$ 5/t no trecho em que dá para conferir).",
      conta: "Basis = milho no Paraguai ao produtor − CCM na B3, em US$/t. Faixa entre os percentis " + pct(M.S.qmin) + " e " + pct(M.S.qmax) + " de cada mês do ano; tracejado = mediana. O ponto laranja é o nosso basis hoje levado ao nível produtor: preço das nossas compras recentes − " + (M.milho ? M.milho.disp : 17) + " US$/t de frete até disponível − o primeiro vencimento do CCM.",
      ler: "O basis do milho paraguaio é negativo (desconto sobre a B3) e mais fundo na safra. Ponto laranja abaixo da faixa: compramos melhor que o padrão do mês.",
    }),
    "g-milho-curva": (M) => ({
      fonte: "Contratos futuros de milho da B3 (CCM) e dólar futuro (DOL), com atraso de 15 minutos. Chicago: contratos de milho da CME, atualizados algumas vezes por dia.",
      conta: "B3: R$/saca ÷ 60 × 1.000 ÷ dólar futuro = US$/t; mais o basis histórico do mês (mediana e faixa P" + pct(M.S.qmin) + "–P" + pct(M.S.qmax) + ") = milho posto no Paraguai. Chicago: centavos de dólar por bushel × 0,39368 = US$/t.",
      ler: "Mostra para onde o mercado aponta o milho paraguaio nos próximos meses. Chicago serve de referência internacional: quando sobe e a B3 não acompanha, o prêmio brasileiro está encolhendo.",
    }),

    // ------------------------------------------------------------ reposição
    "g-repo-pesos": {
      fonte: "Planilha “Preços de Invernada PY”: lotes raspados dos remates (Everdem, Tropeando, Invernada e outros) na aba BASE e o indicador semanal na aba INDICADOR.",
      conta: "As linhas são o indicador semanal para o macho de 180, 230, 300 e 360 kg, saído do ajuste α + β · peso da semana. Cada bolinha é um lote de machos vendido em leilão: a cor é a fonte e o tamanho, o número de cabeças.",
      ler: "Passe o mouse numa bolinha para ver o negócio (feira, lote, categoria, cabeças, peso, preço, departamento, observações); clique para abrir a página da fonte. Animal mais leve vale mais por quilo: por isso a linha de 180 kg fica acima da de 360 kg.",
    },
    "g-repo-agio": (M) => ({
      fonte: "Indicador semanal dos leilões, novillo do Valor Agro e câmbio do dia. Linha laranja: nossas compras de machos (BD Compras).",
      conta: "Ágio = preço do kg vivo da reposição ÷ preço do kg vivo do gordo − 1. O gordo vem de carcaça para peso vivo com rendimento de " + pct(M.S.rcVivo) + "%.",
      ler: "Quanto o quilo do bezerro custa a mais que o quilo do boi pronto. Ágio alto aperta a margem de quem recria e engorda; ágio baixo é hora boa de repor.",
    }),
    "g-repo-nuvem": (M) => ({
      fonte: "Lotes de leilão das últimas " + M.S.semanasNuvem + " semanas (aba BASE) e nossas compras dos últimos " + M.S.diasCompras + " dias.",
      conta: "Reta: valor por cabeça = α + β · peso, como no indicador da planilha (cada lote pesa igual). Curva de 2º grau (violeta): valor por cabeça = β · (k · peso + c + d · peso²), com o mesmo β da semana e a mesma correção de fonte; k, c e d saem dos lotes de machos das 104 semanas anteriores (156 se houver menos de 250 lotes): com menos lotes a curvatura fica instável. A tracejada branca é a reta ponderada pelas cabeças de cada lote.",
      ler: "À esquerda, valor por cabeça; à direita, o mesmo em preço por quilo. Onde a curva se afasta da reta, a reta erra o preço naquele peso. Bolinha laranja abaixo das linhas: compramos mais barato que o mercado naquele peso.",
    }),
    "g-repo-alfa": {
      fonte: "Aba INDICADOR da planilha de reposição: α estimado toda semana com os lotes dos leilões, um para macho e outro para fêmea.",
      conta: "α = β × c, em milhões de Gs por cabeça. É a parte do preço que não depende do peso.",
      ler: "α é o “serviço da vaca”: o que se paga pelo bezerro existir. Sobe quando falta bezerro no mercado, mesmo com o quilo (β) parado.",
    },
    "g-repo-beta": {
      fonte: "β da reta: aba INDICADOR. Curva em 180 e 360 kg: régua de 2º grau calculada no painel com os lotes da aba BASE (a mesma conta está na aba REGUA_2_GRAU da planilha).",
      conta: "Na reta, o quilo a mais vale β em qualquer peso. Na curva, o quilo a mais vale a derivada do valor por cabeça: β · (k + 2 · d · peso), calculada em 180 e em 360 kg.",
      ler: "Se a linha de 180 kg fica acima da de 360 kg, o quilo a mais vale mais no animal leve: o mercado paga mais por ganho no bezerro do que no toretón, e vice-versa. Na reta as duas seriam iguais a β.",
    },
    "g-repo-razao": {
      fonte: "Régua de 2º grau (linhas cheias) e régua da planilha (tracejadas), semana a semana.",
      conta: "Valor do kg a mais ÷ preço do kg do animal, no mesmo peso: β(peso) ÷ p(peso). Na reta é peso ÷ (peso + c). Em economia é a elasticidade do valor do animal ao peso; na literatura americana, o “value of gain” dividido pelo preço do bezerro.",
      ler: "Mostra quanto de dinheiro cada kg produzido traz para cada guarani imobilizado em um kg do animal. 60% em 180 kg quer dizer que o kg engordado vale 60% do que custou cada kg do bezerro comprado: o resto do preço é o ágio por ele existir (α). Multiplicado pelo ganho diário ÷ peso, vira o retorno bruto diário sobre o capital do animal.",
    },
    "g-lucro-serie": (M) => ({
      fonte: "Mesmo método da apresentação Rentabilidade Histórica, refeito mês a mês: preços de compra da Ypoti (BD COMPRAS), venda, pesos, dias, diária e rendimento dos lotes abatidos (BD RESULT CONF), câmbio do mês.",
      conta: "Recria (com a RIP): peso de entrada no confinamento × preço do toretón − 180 kg × preço do desmamante, tudo ÷ câmbio, menos US$ " + (M.lucro.PY.custoRecria) + " por cabeça. Confinamento: peso de saída × rendimento × preço do gordo − dias × diária − peso de entrada × preço do toretón ÷ câmbio. Sem juros, quebra nem mortalidade, como na conta manual. A TIR de cada etapa é (receita ÷ desembolso) elevado a 365 ÷ dias − 1; a do ciclo sai do fluxo de caixa.",
      ler: "Use os botões para ver em dólares por cabeça ou em TIR ao ano. Clique num mês para fixá-lo: a tabela ao lado passa a mostrar a conta daquele mês. O preço do toretón divide o lucro entre as etapas; o ciclo completo não depende dele.",
    }),
    "g-lucro-oper": {
      fonte: "Planilha de resultados do confinamento (BD RESULT CONF), lotes da Rural Bioenergia, por mês de abate.",
      conta: "Médias do mês ponderadas pelas cabeças: custo de entrada do animal (U$/Cab. Entrada), custo do confinamento (Custo Conf.) e receita total. No modo “a mercado”, a compra vira peso de entrada × preço do toretón do mês ÷ câmbio.",
      ler: "A linha branca acima das áreas é margem; abaixo, prejuízo. O custo real de entrada mostra o resultado contábil do confinamento; a mercado, quanto o confinamento ganha se tivesse comprado o boi magro no dia.",
    },
    "g-lucro-sens": {
      fonte: "Mesmo cálculo da conta de hoje (ou do mês fixado).",
      conta: "Refaz o lucro do ciclo para sete preços do gordo (de −0,60 a +0,60 US$/kg) e sete preços do desmamante (de −15% a +15%).",
      ler: "A célula com borda branca é a situação atual. Andar para a direita é o gordo subir; para cima, o desmamante encarecer. O verde mostra onde ainda há lucro.",
    },
    "conta-lucro": {
      fonte: "Apresentação Rentabilidade Histórica (conta manual), com os dados mais recentes.",
      conta: "A recria compra o desmamante de 180 kg e entrega o toretón no peso de entrada do confinamento; o confinamento compra esse toretón ao preço de mercado e vende o gordo. No ciclo, a passagem interna se cancela.",
      ler: "A coluna Ciclo é a operação inteira. A segunda tabela mostra os preços e a zootecnia que entraram; com um mês fixado no gráfico, aparece a coluna daquele mês ao lado da de hoje.",
    },

    // ------------------------------------------------------------ câmbio
    "g-cambio-hist": (M) => ({
      fonte: "Câmbio referencial do BCP (mercado flutuante com clientes não financeiros), raspado a cada corte de 30 minutos para a planilha “Câmbio BCP USD-PYG intradiário”.",
      conta: "Cada vela é um dia: abertura, máxima, mínima e fechamento do preço médio entre compra e venda. Médias móveis de 10 e 50 pregões. Pico ou vale confirmado depois de uma reversão de " + ((M.S.limiarPivo || 0.02) * 100).toFixed(1).replace(".", ",") + "%. O leque à direita é a projeção: tendência recente amortecida mais a oscilação diária dos últimos 60 pregões; a faixa escura cobre 50% dos casos e a clara, 80%.",
      ler: "Vela verde: o dólar subiu no dia; vermelha: caiu. Média curta acima da longa indica tendência de alta. O último pico confirmado funciona como resistência e o último vale, como suporte. A projeção não é previsão: diz onde o dólar tende a estar se continuar se comportando como nos últimos meses. Travas de câmbio (NDF, vendas de dólar a termo; só com o login): o losango azul marca o dia da contratação no dólar daquele dia, e os círculos, a taxa travada na data de cada vencimento (verde = terminou com ganho, vermelho = com perda, azul = em aberto). Na chave “Travas (NDF)” o gráfico vira o mapa de todas as travas: a linha pontilhada liga a contratação a cada taxa, a barra vertical é a distância entre a taxa travada e o dólar do vencimento (o resultado por dólar), e o quadro ao lado lista os contratos. Resultado = (taxa travada − câmbio da liquidação) × volume; sem a liquidação na planilha, vale o dólar do BCP no dia (≈). Nessa chave, o gráfico de força relativa passa a cobrir todo o período das travas, com um losango no dia de cada contratação: quem vende dólar a termo quer travar com o IFR alto (dólar esticado para cima).",
    }),
    "g-cambio-termo": {
      fonte: "Previsão de 7 dias do modelo v2 do estudo do câmbio (robô do repositório, depois do fechamento do BCP): referencial do BCP desde 2001, PTAX, dólar contra emergentes e juro de 10 anos (FRED), VIX e S&P 500 (CBOE), EMBI (banco central dominicano), inflação do Paraguai (FMI) e dos EUA, juro do BCP (CEPAL), Fed funds e reservas (Banco Mundial).",
      conta: "A previsão é a média de um ridge e de um random forest sobre 24 sinais, estimados só com o passado. O ponteiro vem de z = |previsão| ÷ desvio: abaixo de 0,10 é neutro (sinal fraco), de 0,10 a 0,25 é alta ou queda, de 0,25 em diante é forte. A porcentagem é o acerto que de fato aconteceu de 2004 a 2026 com sinais dessa força (53%, 62%, 67% ou 74%), não uma conta teórica. Se as últimas 260 previsões vencidas não ganharam de “o câmbio não muda”, o prazo fica apagado. O quadro ao lado traz os quatro prazos (7, 30, 60 e 90 dias) e a faixa de 6 meses, que não tem previsão.",
      ler: "É a tendência esperada do dólar em guaranis, não uma ordem de compra ou venda. O de 7 dias tem a evidência mais firme; o de 90 dias é instável. A lista de baixo é a análise técnica de antes, mantida como contexto: ela não entra no ponteiro.",
    },

    "g-cambio-dia": {
      fonte: "Cortes de 30 minutos do BCP, de hoje e dos últimos 60 pregões. A regra do horário vem do estudo do câmbio (2.516 pregões de 2016 a 2026).",
      conta: "Linhas cheias: compra e venda de hoje. Faixa cinza: o dia típico dos últimos 60 pregões, aplicado à média de hoje. Faixa verde: a janela boa do estudo (10:00 a 11:30), com o melhor corte às 10:30; vermelho: abertura e fechamento, os cortes mais caros.",
      ler: "Trocar às 10:30 em vez de às 09:00 rendeu em média 33 pontos-base a mais para quem vende dólar (cerca de US$ 3.300 por milhão) e 18 para quem compra. O padrão se repetiu em 2016–2019, 2020–2022 e 2023–2026; escolher o corte do dia pelo modelo não ganhou da regra fixa.",
    },

    "g-cambio-moedas": {
      fonte: "Guarani: cotização referencial do BCP dia a dia e, no dia de hoje, a média do BCP do painel. Real: PTAX de venda do Banco Central do Brasil e, hoje, o dólar comercial do momento. DXY: índice do dólar da ICE (fechamento diário, via Yahoo). O robô do repositório atualiza as três séries.",
      conta: "Cada linha é dividida pelo seu valor no início do período escolhido (3 meses a 5 anos) e multiplicada por 100. As três estão como moeda local por dólar, então todas sobem quando o dólar se fortalece.",
      ler: "Se o guarani sobe junto com o DXY, é o dólar ganhando força no mundo; se sobe sozinho, a causa é local (BCP, Paraguai). Se acompanha o real e não o DXY, o motor é o Brasil, maior parceiro comercial. A distância entre as linhas no fim do período é quanto cada moeda perdeu ou ganhou contra o dólar desde o início.",
    },
    "g-cambio-ifr": {
      fonte: "Fechamentos diários do dólar do BCP.",
      conta: "Índice de Força Relativa de 14 pregões (método de Wilder): compara o tamanho médio das altas com o das quedas e devolve um número de 0 a 100.",
      ler: "Acima de 70 (faixa vermelha) o dólar subiu rápido demais e a leitura clássica é de correção para baixo, não de que vai subir mais. Abaixo de 30 (faixa verde) caiu rápido demais e costuma repicar. No meio, sem exagero. Neste par o IFR sozinho não deu resultado: serve de alerta, não de gatilho.",
    },
    "tecnica-cambio": {
      fonte: "Previsão: modelo v2 (robô do repositório). Níveis, picos e vales: fechamentos diários do BCP.",
      conta: "Centro = referencial × exp(previsão). Faixas de 1 e 2 desvios, proporcionais à volatilidade recente (média exponencial semanal com fator 0,90, corrigida pelo erro que o modelo de fato teve). Ganho = 1 − soma dos erros ao quadrado do modelo ÷ a de “não muda”, nas previsões de 2004 a hoje. De 6 meses em diante só há a faixa, em torno do centro de 90 dias.",
      ler: "1 desvio conteve o resultado em cerca de 4 de cada 5 vezes; 2 desvios, em 19 de cada 20. Faixa larga hoje quer dizer volatilidade alta, que volta ao normal sozinha. Ganho de 5% a 12% é pouco em absoluto, mas foi comprovado fora da amostra e contra histórias embaralhadas.",
    },

    // ------------------------------------------------------------ abate e exportação (SENACSA)
    "g-abate-mensal": (M) => ({
      fonte: "SENACSA, faena mensal por categoria (novillos, toros, vacas e vaquillas, cabeças e kg de carcaça), digitada na planilha “Mercado do Boi - SENACSA (atualização manual)”; histórico de janeiro de 2006 em diante.",
      conta: "Cabeças = soma das quatro categorias. % fêmeas = (vacas + vaquillas) ÷ total. Carcaça dos toros = kg de carcaça dos toros ÷ cabeças de toros. A faixa vai do mínimo ao máximo de cada mês nos dez anos que terminam dois anos atrás" + (M.sen && M.sen.abate ? " (" + M.sen.abate.anosFaixa[0] + "–" + M.sen.abate.anosFaixa[1] + ")" : "") + "; a linha tracejada é a mediana.",
      ler: "Abate abaixo da faixa com fêmeas em queda é retenção de matrizes: menos oferta de gado gordo à frente e preço firme. Fêmeas acima de 40% é liquidação de matrizes, que aumenta a oferta agora e a reduz depois. Carcaça dos toros acima do máximo histórico mostra mais terminação intensiva (confinamento e suplementação).",
    }),
    "g-abate-ciclo": {
      fonte: "SENACSA: abate anual de 1990 a 2005 e, de 2006 em diante, a soma dos meses da planilha.",
      conta: "Barras: cabeças abatidas no ano, em milhões (a do ano em curso, mais clara, vai até o último mês publicado). Linha: fêmeas ÷ total abatido.",
      ler: "É o ciclo pecuário do Paraguai: anos de fêmeas acima de 40% são de descarte de matrizes (o rebanho encolhe e, depois, falta boi); quando a participação cai, o rebanho está sendo retido e o abate tende a cair no curto prazo.",
    },
    "g-abate-limites": (M) => ({
      fonte: "Preço ao produtor: novillo do Valor Agro da segunda-feira (planilha do SENACSA, aba Preço ao produtor; depois da última semana digitada, o próprio Valor Agro). Preço exportado: SENACSA, receita ÷ volume de todos os destinos no mês.",
      conta: "Chave “Novillo Tipo”: custo de compra do gado ÷ valor do novilho tipo da APPEC, mês a mês desde 2000 (aba Novillo Tipo da planilha), com a faixa entre os percentis que fazem o piso e o teto do gráfico da tela do boi; no tooltip, a margem bruta do frigorífico (valor − compra + recupero de IVA). Chave “Ágio SENACSA”: ágio = preço exportado ÷ preço ao produtor − 1. A faixa vai de " + (M.sen ? F.pct(1 / M.sen.limites.fSup - 1, 0) + " (produtor no teto) a " + F.pct(1 / M.sen.limites.fInf - 1, 0) + " (produtor no piso)" : "1 ÷ teto − 1 a 1 ÷ piso − 1") + ": é a mesma faixa dos limites teóricos, em porcentagem.",
      ler: "Ágio alto é carne bem paga lá fora contra um boi barato aqui: margem boa para o frigorífico e espaço para o boi subir. Ágio baixo, perto do fundo da faixa, é o boi caro para o que a carne rende: tende a frear o preço.",
    }),
    "g-abate-volume": {
      fonte: "SENACSA, exportação de carne bovina por país de destino, publicada como acumulado do ano.",
      conta: "Volume do mês = acumulado do mês − acumulado do mês anterior do mesmo ano (em janeiro, o próprio acumulado). Os destinos mostrados um a um são os da aba Parâmetros; os demais entram em Outros. Maio de 2023 não aparece porque a série começa ali já acumulada desde janeiro.",
      ler: "Mostra para onde vai a carne do Paraguai e quanto cada mercado pesa. Queda de volume num destino grande (Chile, EUA, Israel, Taiwan) costuma antecipar preço mais fraco do boi.",
    },
    "g-abate-preco": {
      fonte: "Paraguai: SENACSA (receita ÷ volume por destino, mensal). Argentina: APEA, preços de exportação por mercado (quinzenal; Chile pela série “manual provisória” do arquivo Nowcast, China comparada com Taiwan do Paraguai).",
      conta: "Destinos: preço médio de cada destino e a média ponderada de todos. × Argentina: a mesma praça nos dois países, em US$/kg (APEA ÷ 1.000).",
      ler: "A Argentina publica antes: quando o preço argentino de um mercado sobe ou cai, o paraguaio do mesmo mercado costuma seguir nos meses seguintes (é o “nowcast”).",
    },
    "tab-abate-exp": {
      fonte: "SENACSA, último mês publicado na planilha.",
      conta: "mês = contra o mês anterior; ano = contra o mesmo mês do ano passado; no ano = janeiro até o mês contra o mesmo período do ano passado. Preço = receita ÷ volume. Total = todos os destinos (bate com o “Total general” do SENACSA).",
      ler: "Volume caindo com preço subindo é demanda firme com oferta curta; os dois caindo juntos é mercado fraco.",
    },

    // ------------------------------------------------------------ câmbio intradiário
    "g-intra-proj": {
      fonte: "Cortes de 30 minutos do BCP (referencial flutuante de clientes e interbancário): o arquivo do estudo, de novembro de 2016 a 27/11/2026, e daí em diante os cortes que o robô do repositório lê no site do BCP de hora em hora durante o pregão (09:07 a 13:37 de Assunção). Referencial diário, PTAX, S&P 500 e VIX: os mesmos do modelo de tendência.",
      conta: "Módulo C do modelo v2: para 30 minutos e 1, 2, 3, 6 e 12 horas de pregão (1 a 24 cortes à frente, atravessando a noite e o fim de semana), a média de um ridge, de um random forest e de uma rede neural pequena sobre 27 sinais do corte. Os modelos são reestimados nas mesmas datas do estudo (ridge a cada 63 pregões, floresta e rede a cada 126), só com o que já se sabia. O leque é de 1 desvio (fator do prazo × volatilidade dos cortes) e, entre os prazos do modelo, é interpolado. Com a chave da ponte, a linha verde mostra o que de fato saiu depois da projeção.",
      ler: "É o valor esperado do próximo número do BCP e a faixa onde ele deve cair em cerca de 4 de cada 5 vezes. Não é sinal para comprar e vender de volta: no estudo, a ida e volta pagando o spread perdeu dinheiro em todos os prazos. Serve para escolher a hora de uma troca que já vai acontecer e para saber se o número de agora está fora do esperado.",
    },
    "tab-intradia": {
      fonte: "Projeções do módulo C (cortes) e do módulo B (referencial do próximo pregão) do modelo v2, rodadas pelo robô do repositório de hora em hora no pregão.",
      conta: "Média = último corte × exp(previsão). Compra e venda saem da média ∓ o meio-spread previsto pelos ridges de compra e de venda. Leitura pela força z = |previsão| ÷ volatilidade dos cortes, com os limites e os acertos do estudo para cada prazo (por exemplo, 30 min: até 0,21 neutro, 57%; até 0,63 moderado, 72%; acima, forte, 86%). O referencial do próximo pregão (módulo B) é a média de um random forest e de seis redes neurais sobre 16 sinais diários; acerto 59%, 77% ou 89% conforme a força. Recente = acerto da direção nas últimas 2.000 projeções vencidas. Regra 5.6: se o ganho das últimas 2.000 projeções de 30 minutos cair abaixo de 5%, o quadro passa a mostrar só a faixa.",
      ler: "As horas são de pregão, não de relógio: 9 cortes por dia útil, das 09:00 às 13:00. “12 horas” cai cerca de dois pregões e meio adiante. O ganho é forte em 30 minutos e 1 hora e cai depressa com o prazo; acima de 6 horas vale mais a faixa do que o centro.",
    },
    "tec-intradia": {
      fonte: "Os mesmos cortes de 30 minutos do BCP e os sinais calculados pelo módulo C no último corte.",
      conta: "Sinais em pontos-base (0,01%): o corte contra o acumulado do dia, contra as médias exponenciais de 3, 9 e 45 cortes, o último movimento, clientes contra interbancário, meio-spread, volatilidade de 30 min, a tendência e a variação de 5 pregões do referencial e o real do dia anterior. “Normal” é a mediana do último ano de cortes; o percentil diz onde o valor de agora cai nesse ano. Embaixo, o IFR de 14 cortes, as bandas de Bollinger de 20 cortes e o cruzamento das médias de 9 e 45 cortes, que não entram no modelo.",
      ler: "Percentil perto de 0 ou de 100 é situação fora do comum para o intradiário. Spread no percentil baixo é hora barata de trocar; volatilidade alta alarga a faixa das projeções. O IFR e as bandas são leitura clássica, para contexto.",
    },
    "g-intra-contrib": {
      fonte: "Ridge do módulo C (mid), na última reestimação.",
      conta: "Para cada sinal: coeficiente do ridge × valor do sinal padronizado (em desvios da média do treino). A soma de todas as barras mais a média do treino dá a previsão do ridge, que é um terço da projeção (os outros dois terços são o random forest e a rede, que não se decompõem assim). As nove horas do dia viram uma barra só (“Hora do dia”).",
      ler: "Barra para a direita empurra o dólar para cima no prazo; para a esquerda, para baixo. Em 30 minutos mandam os sinais do próprio pregão (o corte contra as médias curtas, o último movimento, a hora); em 3 horas pesam mais a tendência e a variação dos últimos pregões.",
    },

  };
})();
