#!/usr/bin/env python3
"""Rodada do modelo v2 do câmbio para o painel: busca as entradas, calcula a tendência de 7 a 90 dias e grava
data/previsao_v2.json (formato da seção 8 da regra de negócio v2, mais a qualidade medida e os sinais do dia).

Uso:  python3 tools/cambio_v2/rodar.py                       origem = último referencial publicado
      python3 tools/cambio_v2/rodar.py --origem 2026-11-27   teste de aceite com a sexta-feira dos vetores da seção 9
      python3 tools/cambio_v2/rodar.py --tudo                refaz o referencial desde 2001
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import sys
import time
from datetime import date

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import fontes  # noqa: E402
import modelo  # noqa: E402

RAIZ = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
ARQ_REF = os.path.join(RAIZ, "data", "v2", "referencial.json")
ARQ_SAIDA = os.path.join(RAIZ, "data", "previsao_v2.json")
PONTE = os.environ.get("PONTE_BCP", "https://script.google.com/macros/s/AKfycbwEXPbndqKzwWjeixsmZdqk0Q07u_r7-qxFsQwuzc6Dbz72rT3lnpwl6K7wjWj2qsX9/exec")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--origem")
    ap.add_argument("--tudo", action="store_true")
    ap.add_argument("--arvores", type=int, default=300)
    ap.add_argument("--saida", default=ARQ_SAIDA)
    a = ap.parse_args()
    t0 = time.time()

    guardado = None
    try:
        with open(ARQ_REF, encoding="utf-8") as f:
            guardado = json.load(f)["serie"]
    except Exception:
        pass
    print("referencial do BCP…")
    ref = fontes.referencial(guardado=guardado, so_recentes=bool(guardado) and not a.tudo)
    try:
        recentes = fontes.referencial_da_ponte(PONTE)
        novos = {d: v for d, v in recentes.items() if d not in ref}
        ref.update(novos)
        print(f"  ponte: {len(recentes)} dias fechados, {len(novos)} novos")
    except Exception as e:                         # noqa: BLE001
        print("  ponte falhou:", e, file=sys.stderr)
    if len(ref) < 3000:
        raise SystemExit(f"referencial curto demais ({len(ref)} dias): não publico")
    os.makedirs(os.path.dirname(ARQ_REF), exist_ok=True)
    with open(ARQ_REF, "w", encoding="utf-8") as f:
        json.dump({"fonte": "BCP: (compra + venda) ÷ 2 de clientes, referencial-fluctuante/anual, desde 06/08/2012; antes, "
                            "monedas-historica (interbancário) com o dia de atraso desfeito; dias recentes pela ponte pública",
                   "serie": fontes.para_json(ref)}, f, ensure_ascii=False, separators=(",", ":"))
        f.write("\n")
    print(f"  {len(ref)} dias, {min(ref)} a {max(ref)}")

    print("séries externas…")
    ext, falhas = fontes.externas()
    if not a.origem:                               # para o robô intradiário (módulos B e C), que roda de hora em hora sem ir buscar fora
        curtas = {n: {d.isoformat(): v for d, v in sorted(ext.get(n, {}).items()) if d >= date(2015, 1, 1)} for n in ("brl", "sp500", "vix")}
        if all(len(s) > 1000 for s in curtas.values()):
            with open(os.path.join(RAIZ, "data", "v2", "externas_curtas.json"), "w", encoding="utf-8") as f:
                json.dump({"fonte": "PTAX de venda (BCB SGS 1) e CBOE (S&P 500 e VIX), gravadas pelo robô do câmbio v2",
                           "series": curtas}, f, separators=(",", ":"))
    origem = date.fromisoformat(a.origem) if a.origem else max(d for d in ref if d <= date.today())
    if a.origem:                                   # teste de aceite: guarda as entradas para conferir fora do robô
        import gzip
        with gzip.open(os.path.join(RAIZ, "data", "v2", "entradas_aceite.json.gz"), "wt", encoding="utf-8") as f:
            json.dump({"origem": a.origem, "ref": fontes.para_json(ref), "ext": {n: fontes.para_json(s) for n, s in ext.items()}}, f)
    print(f"modelo, origem {origem} ({'sexta' if origem.weekday() == 4 else 'grade diária'})…")
    saida = modelo.calcular(origem, ref, ext, n_arv=a.arvores)
    saida["gerado"] = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    saida["falhas"] = falhas
    saida["ultimo_dado"] = {n: (max(s).isoformat() if s else None) for n, s in ext.items()}
    saida["segundos"] = round(time.time() - t0)
    with open(a.saida, "w", encoding="utf-8") as f:
        json.dump(saida, f, ensure_ascii=False, indent=1)
        f.write("\n")
    print(f"gravado {a.saida} em {saida['segundos']} s")


if __name__ == "__main__":
    main()
