#!/usr/bin/env python3
"""Lê o PDF "CIERRE DIARIO" da ProGrain (o anexo do e-mail diário) e acrescenta o dia em data/prograin.json.

Uso: python3 tools/prograin_pdf.py PROGRAIN_CIERRE_DIARIO_15-12-2026.pdf [outro.pdf ...]
      python3 tools/prograin_pdf.py --conferir arquivo.pdf     (só mostra o que leu, não grava)

Faz as mesmas contas de tools/prograin.py (a planilha PROGRAIN.xlsx), para a série continuar igual:
- milho_py: Canindeyú, entrega no mês corrente ou no seguinte (sem ela, até 4 meses, marcada "a termo"), ponto médio
  entre Ask (venda) e Bid (compra); com um lado só, Ask − 5 ou Bid + 5.
- milho_asuncion: o mesmo para Asunción (FAS/CPT).
- b3: "B3 <mês>" da tabela do mercado interno do Brasil (R$/saca) ÷ "Dólar vs Real" → US$/t.
- soja_py: Asunción FAS = CBOT do contrato do prêmio (|K7 → SK7) em US$/t + média do Ask/Bid do prêmio, entrega mais próxima.
- trigo_campo9: Campo 9, entrega mais próxima até 2 meses, ponto médio.
Precisa do pdftotext (poppler-utils). O texto sai com -layout: as colunas são achadas pela posição do nome da praça
no cabeçalho de cada tabela, e cada preço vai para a praça cujo nome está mais perto dele na horizontal.
"""
import json, os, re, subprocess, sys, datetime as dt

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ARQ = os.path.join(RAIZ, "data", "prograin.json")
BUSHEL_SOJA = 27.2155422
MES = {m: i for i, m in enumerate("enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre".split(), 1)}
CURTO = {"ene": 1, "feb": 2, "mar": 3, "abr": 4, "may": 5, "jun": 6, "jul": 7, "ago": 8, "sep": 9, "set": 9, "oct": 10, "nov": 11, "dic": 12}
LINHA = re.compile(r"^\s*([A-Za-zÁÉÍÓÚáéíóú]+)(?:/([A-Za-z]+))?\s+(\d{2})\b")
PAR = re.compile(r"(NS|NB|[+-]?\d+(?:[.,]\d+)?)/(NS|NB|[+-]?\d+(?:[.,]\d+)?)(?:\s*\|\s*([A-Z]\d))?")
CBOT = re.compile(r"\b([A-Z]{1,3}[FGHJKMNQUVXZ]\d)\s+(\d+)'(\d)")


def texto(pdf):
    return subprocess.run(["pdftotext", "-layout", "-f", "1", "-l", "1", pdf, "-"], check=True, capture_output=True, text=True).stdout


def data_do_boletim(txt):
    m = re.search(r"(\d{1,2}) de ([a-záéíóú]+) de (\d{4})", txt[:600], re.I)
    if not m or m.group(2).lower() not in MES:
        raise SystemExit("Não achei a data do boletim no topo do PDF.")
    return dt.date(int(m.group(3)), MES[m.group(2).lower()], int(m.group(1)))


def num(s):
    return None if s in ("NS", "NB") else float(s.replace(",", "."))


def tabela(linhas, titulo, pracas):
    """Acha a tabela pelo título (linha só com ele) e devolve {praça: {(ano, mês): (ask, bid, contrato)}} e os CBOT da tabela."""
    i0 = next((i for i, l in enumerate(linhas) if l.strip().upper().startswith(titulo)), None)
    if i0 is None:
        raise SystemExit("Não achei a tabela %s no PDF." % titulo)
    cab, i = [], i0 + 1
    while i < len(linhas) and not LINHA.match(linhas[i]):
        cab.append(linhas[i]); i += 1
    centros = {}
    for p in pracas:
        for l in cab:
            k = l.lower().find(p.lower())
            if k >= 0:
                centros[p] = k + len(p) / 2; break
    if len(centros) < len(pracas):
        raise SystemExit("Tabela %s: não achei no cabeçalho %s." % (titulo, ", ".join(sorted(set(pracas) - set(centros)))))
    out, cbot = {p: {} for p in pracas}, {}
    while i < len(linhas) and linhas[i].strip() and not linhas[i].strip().startswith(("*", "Premios", "Cierres", "Todos")):
        m = LINHA.match(linhas[i])
        if m and (m.group(1).lower() in MES or m.group(1).lower()[:3] in CURTO):
            mes = MES.get(m.group(1).lower()) or CURTO[m.group(1).lower()[:3]]   # "Jul/Ago 27" → julho
            e = (2000 + int(m.group(3)), mes)
            l = linhas[i]
            for t in PAR.finditer(l):
                c = (t.start() + t.end()) / 2
                p = min(centros, key=lambda q: abs(centros[q] - c))
                if abs(centros[p] - c) <= 14:
                    out[p][e] = (num(t.group(1)), num(t.group(2)), t.group(3))
            for t in CBOT.finditer(l):
                cbot[t.group(1)] = int(t.group(2)) + int(t.group(3)) / 8      # 1238'6 = 1238,75 cents/bu
        i += 1
    return out, cbot


def meses(d, e):
    return (e[0] - d.year) * 12 + e[1] - d.month


def mais_proxima(d, ents, maxdef):
    for e in sorted(ents):
        k = meses(d, e)
        if k < 0 or k > maxdef:
            continue
        a, b = ents[e][0], ents[e][1]
        if a is not None and b is not None: return ((a + b) / 2, e, "meio")
        if a is not None: return (a - 5, e, "venda-5")
        if b is not None: return (b + 5, e, "compra+5")
    return None


def ler(pdf):
    txt = texto(pdf); linhas = txt.splitlines(); d = data_do_boletim(txt)
    soja, cbot_s = tabela(linhas, "SOJA", ["Asunción", "Encarnación", "C. del Este", "Cascavel", "UPRVR", "PAGUA"])
    milho, _ = tabela(linhas, "MAÍZ", ["Asunción", "Oeste de PR", "Oeste de SC", "Canindeyu", "UPRVR", "PAGUA"])
    trigo, _ = tabela(linhas, "TRIGO", ["Campo 9", "Oeste de PR", "UPRVR"])
    r = {"data": d}
    x = mais_proxima(d, milho["Canindeyu"], 1)
    if x is None:
        x = mais_proxima(d, milho["Canindeyu"], 4)
        if x: x = (x[0], x[1], x[2] + " a termo +%d" % meses(d, x[1]))
    r["milho_py"] = x
    r["milho_asuncion"] = mais_proxima(d, milho["Asunción"], 1)
    r["trigo_campo9"] = mais_proxima(d, trigo["Campo 9"], 2)
    # soja em Asunción: prêmio da entrega mais próxima + CBOT do contrato do prêmio
    r["soja_py"] = None
    for e in sorted(soja["Asunción"]):
        a, b, ct = soja["Asunción"][e]
        ps = [v for v in (a, b) if v is not None]
        if meses(d, e) >= 0 and ps and ct and ("S" + ct) in cbot_s:
            pr = sum(ps) / len(ps)
            r["soja_py"] = (cbot_s["S" + ct] / 100 / BUSHEL_SOJA * 1000 + pr, "S" + ct, pr, e); break
    # milho B3 e dólar do Brasil (tabela do mercado interno)
    m = re.search(r"B3\s+([A-Za-z]{3}-\d{2})\s+(\d+[.,]\d+)", txt); brl = re.search(r"R\$\s*(\d+[.,]\d+)", txt)
    r["b3"] = None
    if m and brl:
        rs, cambio = float(m.group(2).replace(",", ".")), float(brl.group(1).replace(",", "."))
        r["b3"] = (rs / 60 * 1000 / cambio, m.group(1), rs, cambio)
    return r


def gravar(lidos):
    obj = json.load(open(ARQ, encoding="utf-8"))
    ent = lambda e: "%d-%02d" % e
    campos = {
        "milho_py": lambda x: {"v": round(x[0], 1), "entrega": ent(x[1]), "como": x[2]},
        "milho_asuncion": lambda x: {"v": round(x[0], 1), "entrega": ent(x[1]), "como": x[2]},
        "trigo_campo9": lambda x: {"v": round(x[0], 1), "entrega": ent(x[1]), "como": x[2]},
        "b3": lambda x: {"v": round(x[0], 1), "contrato": x[1], "rs_saca": x[2], "brl": x[3]},
        "soja_py": lambda x: {"v": round(x[0], 1), "contrato": x[1], "premio": round(x[2], 1), "entrega": ent(x[3])},
    }
    novos = 0
    for r in lidos:
        d = r["data"].isoformat()
        for k, f in campos.items():
            if not r.get(k): continue
            s = obj[k]; reg = f(r[k]); chaves = [c for c in s if c != "d"]
            if d in s["d"]:
                i = s["d"].index(d)
                for c in chaves: s[c][i] = reg.get(c)
            else:
                i = next((j for j, x in enumerate(s["d"]) if x > d), len(s["d"]))
                s["d"].insert(i, d)
                for c in chaves: s[c].insert(i, reg.get(c))
                novos += 1
    obj["ate"] = max(obj["milho_py"]["d"])
    obj["gerado"] = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    obj["fonte"] = "PROGRAIN: planilha PROGRAIN.xlsx (tools/prograin.py) e, dia a dia, o PDF CIERRE DIARIO do e-mail (tools/prograin_pdf.py)"
    with open(ARQ, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))
    return novos


def mostrar(r):
    print("boletim de", r["data"].strftime("%d/%m/%Y"))
    for k in ("milho_py", "milho_asuncion", "b3", "soja_py", "trigo_campo9"):
        x = r.get(k)
        print("  %-15s %s" % (k, "—" if not x else "%.1f US$/t  %s" % (x[0], " ".join(str(v) if not isinstance(v, tuple) else "%d-%02d" % v for v in x[1:]))))


if __name__ == "__main__":
    args = sys.argv[1:]
    so_ver = "--conferir" in args
    pdfs = [a for a in args if a != "--conferir"]
    if not pdfs: raise SystemExit(__doc__)
    lidos = [ler(p) for p in pdfs]
    for r in lidos: mostrar(r)
    if not so_ver:
        print("gravado em data/prograin.json:", gravar(lidos), "valores novos")
