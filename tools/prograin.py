#!/usr/bin/env python3
"""Converte o PROGRAIN.xlsx (boletim diário de grãos que o Lucas recebe) em data/prograin.json para a relação de troca.

Uso: python3 tools/prograin.py caminho/PROGRAIN.xlsx

Séries gravadas (diárias, US$/t):
- milho_py: milho em Canindeyú, entrega no mês corrente ou no seguinte (sem ela, a mais próxima até 4 meses, marcada "a termo"), ponto médio entre oferta (Venda) e pedido (Compra);
  com só um lado, venda − 5 ou compra + 5 (metade do spread mediano de 10). Na sobreposição com a StoneX (abr/2025 a
  jan/2026) fica, em média, 0,1 US$/t do preço ao produtor da StoneX + 17 (o "disponível" do painel).
- milho_asuncion: o mesmo para Asunción (só para consulta; corre 10 a 20 US$/t acima a partir do 2º semestre de 2025).
- b3: milho da B3 (aba Brasil, "B3 <mês>", o vencimento de referência do boletim, 0 a 2 meses à frente), R$/saca ÷ R$/US$
  da aba Diário → US$/t.
- soja_py: soja em Asunción = CBOT do contrato de referência do prêmio (aba Futuros) em US$/t + prêmio médio (Venda e
  Compra) da entrega mais próxima.
- trigo_campo9: trigo em Campo 9, entrega mais próxima, ponto médio (guardado para uso futuro).
"""
import json, os, re, sys, datetime as dt, collections
import openpyxl

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BUSHEL_SOJA = 27.2155422
MES_ES = {m: i for i, m in enumerate("enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre".split(), 1)}
MES_B3 = {m: i for i, m in enumerate("Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(), 1)}
MES_B3.update({"Ene": 1, "Fev": 2, "Abr": 4, "Mai": 5, "Ago": 8, "Set": 9, "Out": 10, "Dic": 12, "Dez": 12})


def entrega(s):
    p = str(s or "").strip().lower().split()
    return (2000 + int(p[1]), MES_ES[p[0]]) if len(p) == 2 and p[0] in MES_ES and p[1].isdigit() else None


def meses(d, e):
    return (e[0] - d.year) * 12 + e[1] - d.month


def mais_proxima(linhas, maxdef, lado):
    """linhas: {(data): {entrega: (venda, compra)}} -> {data: (valor, entrega, como)} pela entrega mais próxima com preço."""
    out = {}
    for d, ents in linhas.items():
        for e in sorted(ents):
            k = meses(d, e)
            if k < 0 or k > maxdef:
                continue
            v, c = ents[e]
            if lado == "meio":
                if v is not None and c is not None:
                    out[d] = ((v + c) / 2, e, "meio")
                elif v is not None:
                    out[d] = (v - 5, e, "venda-5")
                elif c is not None:
                    out[d] = (c + 5, e, "compra+5")
                else:
                    continue
            break
    return out


def serie(m, casas=1, extra=None):
    ds = sorted(m)
    s = {"d": [d.isoformat() for d in ds], "v": [round(m[d][0], casas) for d in ds]}
    if extra:
        for nome, f in extra.items():
            s[nome] = [f(m[d]) for d in ds]
    return s


def main(caminho):
    wb = openpyxl.load_workbook(caminho, data_only=True)
    # ---- milho por praça
    praca = collections.defaultdict(lambda: collections.defaultdict(dict))
    for r in wb["Milho"].iter_rows(min_row=6, values_only=True):
        if r[1] and r[5] == "Preço" and r[6] == "US$/t" and entrega(r[4]):
            praca[r[3]][r[1].date()][entrega(r[4])] = (r[7], r[8])
    mpy = mais_proxima(praca["Canindeyú"], 1, "meio")
    # entressafra (mar–mai/2026): sem entrega próxima, o boletim só cota a colheita da safrinha; usa a entrega mais próxima até
    # 4 meses à frente, marcada como preço a termo
    for d, x in mais_proxima(praca["Canindeyú"], 4, "meio").items():
        if d not in mpy:
            mpy[d] = (x[0], x[1], x[2] + " a termo +%d" % meses(d, x[1]))
    mas = mais_proxima(praca["Asunción"], 1, "meio")
    # ---- milho B3 em US$/t
    brl = {r[1].date(): r[14] for r in wb["Diário"].iter_rows(min_row=6, values_only=True) if r[1] and r[14]}
    b3 = {}
    for r in wb["Brasil"].iter_rows(min_row=6, values_only=True):
        if r[1] and str(r[4] or "").startswith("B3") and r[5] and r[1].date() in brl:
            d = r[1].date()
            b3[d] = (r[5] / 60 * 1000 / brl[d], str(r[4]).replace("B3 ", ""), r[5], brl[d])
    # ---- soja em Asunción: CBOT do contrato de referência + prêmio
    fut = {(r[1].date(), r[4]): r[5] for r in wb["Futuros"].iter_rows(min_row=6, values_only=True) if r[1] and r[2] == "Soja" and r[5]}
    soja = collections.defaultdict(dict)
    for r in wb["Outros físicos"].iter_rows(min_row=6, values_only=True):
        if r[1] and r[2] == "Soja" and r[3] == "Asunción" and r[5] == "Prêmio" and entrega(r[4]) and r[9]:
            d = r[1].date(); cbot = fut.get((d, "S" + str(r[9])))
            ps = [x for x in (r[7], r[8]) if x is not None]
            if cbot and ps:
                soja[d][entrega(r[4])] = (cbot / 100 / BUSHEL_SOJA * 1000 + sum(ps) / len(ps), "S" + str(r[9]), sum(ps) / len(ps))
    spy = {}
    for d, ents in soja.items():
        e = min((e for e in ents if meses(d, e) >= 0), default=None)
        if e:
            spy[d] = ents[e] + (e,)
    # ---- trigo Campo 9
    trigo = collections.defaultdict(dict)
    for r in wb["Outros físicos"].iter_rows(min_row=6, values_only=True):
        if r[1] and r[2] == "Trigo" and r[3] == "Campo 9" and r[6] == "US$/t" and entrega(r[4]):
            trigo[r[1].date()][entrega(r[4])] = (r[7], r[8])
    tri = mais_proxima(trigo, 2, "meio")
    ent = lambda x: "%d-%02d" % x[1]
    obj = {
        "fonte": "PROGRAIN (boletim diário), arquivo enviado por Lucas; convertido por tools/prograin.py",
        "gerado": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "ate": max(mpy).isoformat(),
        "milho_py": serie(mpy, 1, {"entrega": ent, "como": lambda x: x[2]}),
        "milho_asuncion": serie(mas, 1, {"entrega": ent, "como": lambda x: x[2]}),
        "b3": serie(b3, 1, {"contrato": lambda x: x[1], "rs_saca": lambda x: x[2], "brl": lambda x: x[3]}),
        "soja_py": serie(spy, 1, {"contrato": lambda x: x[1], "premio": lambda x: round(x[2], 1), "entrega": lambda x: "%d-%02d" % x[3]}),
        "trigo_campo9": serie(tri, 1, {"entrega": ent, "como": lambda x: x[2]}),
    }
    with open(os.path.join(RAIZ, "data", "prograin.json"), "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))
    for k in ("milho_py", "milho_asuncion", "b3", "soja_py", "trigo_campo9"):
        s = obj[k]
        print(k, len(s["d"]), s["d"][0] if s["d"] else None, "→", s["d"][-1] if s["d"] else None, "último", s["v"][-1] if s["v"] else None)


if __name__ == "__main__":
    main(sys.argv[1])
