#!/usr/bin/env python3
"""Série diária longa do dólar no Paraguai: cotização referencial do BCP (Gs por US$), 2010 em diante.

Fonte: https://www.bcp.gov.py/webapps/web/cotizacion/monedas-historica?anho=AAAA&moneda=USD
(uma tabela por ano: linhas = dia 1 a 31, colunas = ENE a DIC, "ND" onde não houve cotação).

Grava data/pyg_historico.json = {"fonte", "atualizado", "d": [AAAA-MM-DD...], "v": [Gs...]}.
Com o arquivo já existente, busca só o ano corrente (e o anterior em janeiro); `--tudo` refaz desde 2010.
O painel usa a série para o histórico do termômetro técnico (o que o câmbio fez depois de leituras parecidas).

Grava também data/moedas_historico.json = {"brl": {"d", "v"}, "dxy": {"d", "v"}} para o gráfico de índice 100
(guarani, real e DXY): PTAX de venda do Banco Central (SGS 1) e o índice do dólar DXY (Yahoo DX-Y.NYB).
"""
import datetime as dt
import html
import json
import os
import re
import sys
import time
import urllib.request

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ARQ = os.path.join(RAIZ, "data", "pyg_historico.json")
ARQ_MOEDAS = os.path.join(RAIZ, "data", "moedas_historico.json")
URL = "https://www.bcp.gov.py/webapps/web/cotizacion/monedas-historica?anho=%d&moneda=USD"
UA = {"User-Agent": "Mozilla/5.0 (mercado-boi; +https://lucasmoller9646.github.io/mercado-boi/)"}
INICIO = 2010


def baixar(url, tentativas=3):
    for k in range(tentativas):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
                return r.read().decode("utf-8", "replace")
        except Exception:
            if k == tentativas - 1:
                raise
            time.sleep(5 * (k + 1))


def num_es(s):
    s = s.strip()
    if not s or s.upper() == "ND":
        return None
    try:
        return float(s.replace(".", "").replace(",", "."))
    except ValueError:
        return None


def ano(a):
    """{AAAA-MM-DD: Gs} de um ano."""
    pag = baixar(URL % a)
    tabelas = re.findall(r"<table[^>]*>(.*?)</table>", pag, re.S | re.I)
    alvo = next((t for t in tabelas if re.search(r">\s*ENE\s*<", t)), None)
    if alvo is None:
        raise ValueError("tabela do ano %d não encontrada" % a)
    out = {}
    for linha in re.findall(r"<tr[^>]*>(.*?)</tr>", alvo, re.S | re.I):
        cel = [html.unescape(re.sub(r"<[^>]+>", "", c)).strip() for c in re.findall(r"<t[hd][^>]*>(.*?)</t[hd]>", linha, re.S | re.I)]
        if len(cel) < 13 or not cel[0].isdigit():
            continue
        dia = int(cel[0])
        for mes in range(1, 13):
            v = num_es(cel[mes])
            if v is None:
                continue
            try:
                d = dt.date(a, mes, dia)
            except ValueError:
                continue
            if 1000 < v < 20000:
                out[d.isoformat()] = round(v, 2)
    return out


def ptax(desde):
    """PTAX de venda dia a dia (SGS 1); o SGS limita cada pedido a 10 anos de série diária."""
    out, ini, hoje = {}, desde, dt.date.today()
    while ini <= hoje:
        fim = min(hoje, dt.date(ini.year + 9, 12, 31))
        url = "https://api.bcb.gov.br/dados/serie/bcdata.sgs.1/dados?formato=json&dataInicial=%s&dataFinal=%s" % (ini.strftime("%d/%m/%Y"), fim.strftime("%d/%m/%Y"))
        for x in json.loads(baixar(url)):
            d, m, a = x["data"].split("/")
            out["%s-%s-%s" % (a, m, d)] = round(float(x["valor"]), 4)
        ini = fim + dt.timedelta(days=1)
    return out


def dxy(desde):
    """Índice do dólar (ICE, DX-Y.NYB) pelo Yahoo, fechamento diário no dia de Nova York."""
    p1 = int(dt.datetime.combine(desde, dt.time(), dt.timezone.utc).timestamp())
    p2 = int(dt.datetime.now(dt.timezone.utc).timestamp()) + 86400
    r = json.loads(baixar("https://query1.finance.yahoo.com/v8/finance/chart/DX-Y.NYB?period1=%d&period2=%d&interval=1d" % (p1, p2)))["chart"]["result"][0]
    desloc = (r.get("meta") or {}).get("gmtoffset") or 0
    fech = (r.get("indicators", {}).get("quote") or [{}])[0].get("close") or []
    out = {}
    for t, v in zip(r.get("timestamp") or [], fech):
        if v and 50 < v < 200:
            out[dt.datetime.fromtimestamp(t + desloc, dt.timezone.utc).date().isoformat()] = round(v, 3)
    return out


def moedas():
    try:
        with open(ARQ_MOEDAS, encoding="utf-8") as f:
            velho = json.load(f)
    except Exception:
        velho = {}
    obj = {"fonte": "PTAX de venda (Banco Central do Brasil, SGS 1) e índice do dólar DXY (ICE, via Yahoo DX-Y.NYB), fechamento diário"}
    for nome, f in (("brl", ptax), ("dxy", dxy)):
        try:
            s = f(dt.date(INICIO, 1, 1))
            if len(s) < 1000:
                raise ValueError("só %d dias" % len(s))
            ds = sorted(s)
            obj[nome] = {"d": ds, "v": [s[d] for d in ds]}
            print(nome, len(ds), "dias", ds[0], "a", ds[-1])
        except Exception as e:
            print(nome, "falhou:", e, file=sys.stderr)
            if nome in velho:
                obj[nome] = velho[nome]
    if all(velho.get(k) == obj.get(k) for k in ("brl", "dxy")):
        print("moedas: nada mudou")
        return
    obj["atualizado"] = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    with open(ARQ_MOEDAS, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))
        f.write("\n")


def main():
    tudo = "--tudo" in sys.argv
    hoje = dt.date.today()
    serie, velho = {}, None
    try:
        with open(ARQ, encoding="utf-8") as f:
            velho = json.load(f)
        serie = dict(zip(velho["d"], velho["v"]))
    except Exception:
        tudo = True
    anos = range(INICIO, hoje.year + 1) if tudo else ([hoje.year - 1] if hoje.month == 1 else []) + [hoje.year]
    for a in anos:
        novo = ano(a)
        if not novo:
            print("ano", a, "veio vazio", file=sys.stderr)
            continue
        for k in [k for k in serie if k.startswith("%d-" % a)]:
            del serie[k]
        serie.update(novo)
        print("ano", a, len(novo), "dias")
    ds = sorted(serie)
    obj = {"fonte": "BCP, cotização referencial do dólar (Gs por US$), dia a dia — webapps/web/cotizacion/monedas-historica",
           "atualizado": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"), "d": ds, "v": [serie[d] for d in ds]}
    if velho and velho.get("d") == obj["d"] and velho.get("v") == obj["v"]:
        print("nada mudou")
        return
    with open(ARQ, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))
        f.write("\n")
    print("gravado", len(ds), "dias", ds[0], "a", ds[-1])


if __name__ == "__main__":
    if "--so-moedas" not in sys.argv:
        try:
            main()
        except Exception as e:
            print("BCP falhou:", e, file=sys.stderr)
    moedas()
