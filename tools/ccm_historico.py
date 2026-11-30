#!/usr/bin/env python3
"""Milho na B3 (CCM) da frente, semana a semana, para continuar o "Paraguai interno" depois do relatório da StoneX.

O relatório da StoneX traz o milho interno do Paraguai (nível produtor) e o spread contra o CCM da B3 à vista. Quando
só chega o gráfico do spread (basis), o interno sai de CCM + basis. Este robô guarda o ajuste do primeiro vencimento do
CCM de cada segunda-feira (ou do último pregão antes dela), em R$/saca e em US$/t pela PTAX de venda do mesmo dia.

Fonte: B3, "Ajustes do pregão" (www2.bmf.com.br/pages/portal/bmfbovespa/lumis/lum-ajustes-do-pregao-ptBR.asp?dData1=dd/mm/aaaa).
Grava data/ccm_historico.json; só busca as segundas que faltam (desde 26/01/2026, onde a série da StoneX termina).
"""
from __future__ import annotations

import json
import os
import re
import sys
import time
import urllib.request
from datetime import date, timedelta

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ARQ = os.path.join(RAIZ, "data", "ccm_historico.json")
ARQ_PTAX = os.path.join(RAIZ, "data", "moedas_historico.json")
URL = "https://www2.bmf.com.br/pages/portal/bmfbovespa/lumis/lum-ajustes-do-pregao-ptBR.asp?dData1={d}"
INICIO = date(2026, 1, 26)


def pedir(url: str) -> str:
    """A página responde vazia ao GET; o formulário dela manda a data por POST (dData1). Tenta POST e, se vier vazio, GET."""
    base, _, qs = url.partition("?")
    for corpo, alvo in ((qs.encode(), base), (None, url)):
        req = urllib.request.Request(alvo, data=corpo, headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124 Safari/537.36",
                                                                 "Accept-Language": "pt-BR", "Content-Type": "application/x-www-form-urlencoded",
                                                                 "Referer": "https://www2.bmf.com.br/pages/portal/bmfbovespa/lumis/lum-ajustes-do-pregao-ptBR.asp"})
        with urllib.request.urlopen(req, timeout=40) as r:
            h = r.read().decode("latin-1", "replace")
        if len(h) > 500:
            return h
    return h


def limpo(s: str) -> str:
    s = re.sub(r"<[^>]+>", " ", s).replace("&nbsp;", " ")
    return re.sub(r"\s+", " ", s).strip()


def numero(s: str) -> float | None:
    s = re.sub(r"[^\d,.-]", "", s or "")
    if not s:
        return None
    try:
        return float(s.replace(".", "").replace(",", "."))
    except ValueError:
        return None


def ccm_frente(html: str) -> tuple[str, float] | None:
    """(vencimento, ajuste atual em R$/saca) do primeiro vencimento do CCM na tabela de ajustes."""
    atual = None
    for tr in re.findall(r"<tr[\s\S]*?</tr>", html, flags=re.I):
        c = [limpo(x) for x in re.findall(r"<td[\s\S]*?</td>", tr, flags=re.I)]
        if not c:
            continue
        if re.match(r"^[A-Z0-9]{3}\s*-", c[0]):           # linha que abre a mercadoria: "CCM - Milho", vencimento, ...
            atual = c[0][:3]
            resto = c[1:]
        elif re.fullmatch(r"[FGHJKMNQUVXZ]\d{2}", c[0]):   # linhas seguintes da mesma mercadoria
            resto = c
        else:
            continue
        if atual == "CCM" and len(resto) >= 3 and re.fullmatch(r"[FGHJKMNQUVXZ]\d{2}", resto[0]):
            v = numero(resto[2])                          # vencimento, ajuste anterior, ajuste atual, ...
            if v and 20 < v < 300:
                return resto[0], v
    return None


def main():
    try:
        with open(ARQ, encoding="utf-8") as f:
            serie = json.load(f)
    except Exception:                                      # noqa: BLE001
        serie = {"fonte": "B3, ajustes do pregão: primeiro vencimento do CCM; US$/t pela PTAX de venda do dia", "pontos": []}
    feitos = {p["semana"] for p in serie["pontos"]}
    with open(ARQ_PTAX, encoding="utf-8") as f:
        pt = json.load(f)["brl"]
    ptax = dict(zip(pt["d"], pt["v"] if "v" in pt else pt["brl"]))
    hoje = date.today()
    seg = INICIO
    novos = 0
    while seg <= hoje:
        if seg.isoformat() not in feitos:
            for atraso in range(0, 5):                    # segunda sem pregão (feriado): o último pregão antes dela
                dia = seg - timedelta(days=atraso)
                if dia.weekday() >= 5:
                    continue
                try:
                    html = pedir(URL.format(d=dia.strftime("%d/%m/%Y")))
                    r = ccm_frente(html)
                    if not r and not getattr(main, "mostrou", False):   # diagnóstico: mostra o trecho da tabela uma vez
                        main.mostrou = True
                        txt = limpo(re.sub(r"<script[\s\S]*?</script>|<style[\s\S]*?</style>", " ", html))
                        i = max(txt.find("Mercadoria"), txt.find("Milho"), txt.find("Ajuste"))
                        print("  [diagnóstico]", len(html), "bytes; tabelas:", len(re.findall(r"<table", html, flags=re.I)), "; texto:", txt[max(0, i - 300):i + 1500] if i >= 0 else txt[:1800], file=sys.stderr)
                except Exception as e:                    # noqa: BLE001
                    print(f"  {dia}: {e}", file=sys.stderr)
                    r = None
                time.sleep(1.0)
                if r:
                    px = next((ptax[(dia - timedelta(days=k)).isoformat()] for k in range(0, 6) if (dia - timedelta(days=k)).isoformat() in ptax), None)
                    p = {"semana": seg.isoformat(), "pregao": dia.isoformat(), "venc": r[0], "rs": r[1], "ptax": px,
                         "usd": round(r[1] / 60 * 1000 / px, 2) if px else None}
                    serie["pontos"].append(p)
                    novos += 1
                    print("  ", p)
                    break
            else:
                print(f"  {seg}: sem ajuste do CCM", file=sys.stderr)
        seg += timedelta(days=7)
    serie["pontos"].sort(key=lambda p: p["semana"])
    with open(ARQ, "w", encoding="utf-8") as f:
        json.dump(serie, f, ensure_ascii=False, indent=1)
        f.write("\n")
    print(f"{novos} semanas novas; {len(serie['pontos'])} no total")


if __name__ == "__main__":
    main()
