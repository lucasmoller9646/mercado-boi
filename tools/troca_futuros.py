#!/usr/bin/env python3
"""Robô da relação de troca (GitHub Actions): guarda a primeira posição dos futuros que o painel divide pelo boi.

- Diesel: ULSD (NY Harbor) da NYMEX, primeira posição contínua (Yahoo HO=F), US$/galão -> US$/litro.
- Soja: CBOT, primeira posição contínua (Yahoo ZS=F), centavos/bushel -> US$/t.
- Farelo de soja: CBOT, primeira posição contínua (Yahoo ZM=F), US$/t curta -> US$/t.
- Milho: CCM da B3, primeiro vencimento (cotação pública da B3, uma leitura por dia), R$/saca de 60 kg -> US$/t pela PTAX
  do dia; antes do primeiro dia gravado, o "CCM B3 spot" semanal da StoneX (data/milho_ancora.json, até jan/2026).
- Ureia: futuro de ureia da CME/CBOT, se o Yahoo tiver algum (testa os códigos e registra no log).

Escreve data/troca_futuros.json. Só endereços públicos, sem credencial. Uma falha numa série mantém a série anterior.
"""
import json, os, re, sys, time, datetime as dt, urllib.request, urllib.error

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
UA = {"User-Agent": "Mozilla/5.0 (mercado-boi; +https://lucasmoller9646.github.io/mercado-boi/)"}
ARQ = os.path.join(RAIZ, "data", "troca_futuros.json")
DESDE = dt.date(2015, 1, 1)
GALAO = 3.785411784          # litros por galão americano
BUSHEL_SOJA = 27.2155422     # kg por bushel de soja (60 lb)
TON_CURTA = 907.18474        # kg por tonelada curta (ureia da CME)
ASU = dt.timezone(dt.timedelta(hours=-3))


def pegar(url, tempo=30, tentativas=3):
    for k in range(tentativas):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=tempo) as r:
                return json.loads(r.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            if e.code != 429 or k == tentativas - 1:
                raise
            time.sleep(30 * (k + 1))


def ler(caminho, padrao):
    try:
        with open(caminho, encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return padrao


def yahoo(simbolo, desde=DESDE):
    """Fechamentos diários de um símbolo do Yahoo: [(data, fechamento)]."""
    p1 = int(dt.datetime(desde.year, desde.month, desde.day, tzinfo=dt.timezone.utc).timestamp())
    p2 = int(time.time()) + 86400
    j = pegar("https://query1.finance.yahoo.com/v8/finance/chart/%s?period1=%d&period2=%d&interval=1d" % (simbolo, p1, p2))
    r = j["chart"]["result"][0]
    ts, cl = r.get("timestamp") or [], (r["indicators"]["quote"][0].get("close") or [])
    tz = dt.timezone(dt.timedelta(seconds=r["meta"].get("gmtoffset") or 0))
    out = {}
    for t, c in zip(ts, cl):
        if c is not None and c > 0:
            out[dt.datetime.fromtimestamp(t, tz).date().isoformat()] = c
    return sorted(out.items()), r["meta"]


def mesclar(velha, novos):
    """Junta a série gravada com os pontos novos (os novos valem por cima)."""
    m = dict(zip(velha.get("d", []), velha.get("v", [])))
    m.update(novos)
    ds = sorted(m)
    return {"d": ds, "v": [m[d] for d in ds]}


def serie_yahoo(velho, chave, simbolo, conv, casas, un, fonte):
    try:
        pts, meta = yahoo(simbolo)
        if len(pts) < 100:
            raise ValueError("só %d pontos" % len(pts))
        s = mesclar(velho.get(chave, {}), {d: round(conv(v), casas) for d, v in pts})
        s.update({"un": un, "fonte": fonte, "cod": simbolo, "contrato": meta.get("symbol")})
        print(chave, simbolo, len(pts), "pontos, último", pts[-1])
        return s
    except Exception as e:
        print(chave, simbolo, "falhou:", e, file=sys.stderr)
        return velho.get(chave)


def ptax_em(dia):
    m = ler(os.path.join(RAIZ, "data", "moedas_historico.json"), {}).get("brl") or {}
    d, v = m.get("d") or [], m.get("v") or []
    for i in range(len(d) - 1, -1, -1):
        if d[i] <= dia and v[i]:
            return v[i], d[i]
    return None, None


def ccm_primeiro():
    """Primeiro vencimento do milho na B3 que ainda não venceu, com o último preço do dia ou o ajuste anterior."""
    j = pegar("https://cotacao.b3.com.br/mds/api/v1/DerivativeQuotation/CCM")
    hoje = dt.datetime.now(ASU).date().isoformat()
    cs = []
    for s in j.get("Scty", []):
        if not re.match(r"^CCM[FGHJKMNQUVXZ]\d\d$", s.get("symb", "")) or not s.get("SctyQtn"):
            continue
        q, a = s["SctyQtn"], (s.get("asset") or {}).get("AsstSummry") or {}
        venc = a.get("mtrtyCode", "")
        preco = q.get("curPrc") or q.get("prvsDayAdjstmntPric")
        if venc >= hoje and preco:
            cs.append((venc, s["symb"], preco, bool(q.get("curPrc"))))
    if not cs:
        raise ValueError("B3 sem vencimento de CCM com preço")
    venc, cod, preco, negociado = min(cs)
    return cod, venc, float(preco), negociado, hoje


def sondar():
    """Registra no log quais símbolos de ureia, gasóleo e milho da B3 o Yahoo tem (para decidir as fontes)."""
    achados = {}
    for s in ("UFV=F", "UME=F", "UFB=F", "UFN=F", "UREA=F", "LGO=F", "GAS=F", "CCM=F", "CCMF27.SA", "CCMH27.SA", "CCMU27.SA"):
        try:
            pts, meta = yahoo(s, dt.date(2024, 1, 1))
            achados[s] = {"pontos": len(pts), "ultimo": pts[-1] if pts else None, "nome": meta.get("shortName") or meta.get("longName"), "moeda": meta.get("currency")}
        except Exception as e:
            achados[s] = "não: %s" % str(e)[:80]
        time.sleep(1)
    for k, v in achados.items():
        print("sonda", k, v)
    return achados


def main():
    velho = ler(ARQ, {})
    series = dict(velho.get("series", {}))
    series["diesel"] = serie_yahoo(series, "diesel", "HO=F", lambda v: v / GALAO, 4, "US$/litro",
                                   "NYMEX ULSD (NY Harbor), primeira posição contínua, via Yahoo Finance; US$/galão ÷ 3,785")
    series["soja"] = serie_yahoo(series, "soja", "ZS=F", lambda v: v / 100 / BUSHEL_SOJA * 1000, 2, "US$/t",
                                 "CBOT soja, primeira posição contínua, via Yahoo Finance; ¢/bushel → US$/t (1 bu = 27,216 kg)")
    series["farelo"] = serie_yahoo(series, "farelo", "ZM=F", lambda v: v / TON_CURTA * 1000, 1, "US$/t",
                                   "CBOT farelo de soja, primeira posição contínua, via Yahoo Finance; US$/t curta → US$/t")
    # milho da B3: a série da StoneX até jan/2026 e uma leitura por dia a partir daqui
    mi = dict(series.get("milho") or {})
    if not mi.get("d"):
        a = ler(os.path.join(RAIZ, "data", "milho_ancora.json"), {})
        mi = {"d": list(a.get("d", [])), "v": [round(x, 1) for x in a.get("b3", [])], "origem": ["stonex"] * len(a.get("d", []))}
    try:
        cod, venc, preco, negociado, hoje = ccm_primeiro()
        ptax, dptax = ptax_em(hoje)
        if not ptax:
            raise ValueError("sem PTAX")
        usd_t = round(preco / 60 * 1000 / ptax, 1)
        m = dict(zip(mi["d"], zip(mi["v"], mi.get("origem") or ["stonex"] * len(mi["d"]))))
        m[hoje] = (usd_t, "b3")
        ds = sorted(m)
        mi = {"d": ds, "v": [m[d][0] for d in ds], "origem": [m[d][1] for d in ds]}
        mi["ultimo"] = {"cod": cod, "venc": venc, "rs_saca": preco, "negociado": negociado, "ptax": ptax, "data_ptax": dptax, "usd_t": usd_t}
        print("milho", cod, preco, "R$/sc ->", usd_t, "US$/t (PTAX", ptax, dptax, ")")
    except Exception as e:
        print("milho B3 falhou:", e, file=sys.stderr)
    mi.update({"un": "US$/t", "fonte": "B3 CCM, primeiro vencimento (R$/saca ÷ PTAX de venda); antes de dez/2026, CCM B3 spot semanal da StoneX"})
    series["milho"] = mi
    sonda = sondar()
    for cod in ("UFV=F", "UME=F", "UFB=F", "UFN=F", "UREA=F"):
        s = sonda.get(cod)
        if isinstance(s, dict) and s.get("pontos", 0) > 100:
            series["ureia"] = serie_yahoo(series, "ureia", cod, lambda v: v / TON_CURTA * 1000, 1, "US$/t",
                                          "Ureia granular, futuro da CME/CBOT (%s), primeira posição, via Yahoo Finance; US$/t curta → US$/t" % cod)
            break
    obj = {"atualizado": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"), "series": {k: v for k, v in series.items() if v}, "sonda": sonda}
    with open(ARQ, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))
    print("gravado", {k: len(v.get("d", [])) for k, v in obj["series"].items()})


if __name__ == "__main__":
    main()
