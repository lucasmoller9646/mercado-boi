#!/usr/bin/env python3
"""Previsão sazonal NMME (NOAA/CPC) para o ponto do confinamento → data/nmme.json

Fonte: https://ftp.cpc.ncep.noaa.gov/NMME/ (domínio público). Uma emissão por mês, por volta do dia 8.
Para cada modelo: média do conjunto (fcst) e anomalia (anom) de chuva e temperatura, em grade de 1°,
interpoladas para o ponto. Desvio % da chuva = anomalia ÷ (previsão − anomalia), isto é, contra o clima do próprio modelo.
Probabilidades por tercil: arquivos prob.adj (calibrados pelo CPC), por mês e por trimestre.
Só baixa quando há emissão nova (ou com --forcar).
"""
import datetime as dt, json, os, re, sys, tempfile, urllib.request
import numpy as np, netCDF4 as nc

BASE = "https://ftp.cpc.ncep.noaa.gov/NMME"
LAT, LON = -23.32, -56.70
SAIDA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data", "nmme.json")
NOMES = {"CFSv2": "CFSv2", "CanESM5": "CanESM5", "GEM5.2_NEMO": "GEM5.2-NEMO", "NCAR_CCSM4": "CCSM4", "NCAR_CESM1": "CESM1",
         "GFDL_SPEAR": "GFDL-SPEAR", "NASA_GEOS5v2": "GEOS-S2S", "CanCM4i": "CanCM4i", "GEM5_NEMO": "GEM5-NEMO", "GEM_NEMO": "GEM-NEMO"}
CENTRO = {"CFSv2": "NOAA/NCEP", "CanESM5": "Canadá (ECCC)", "GEM5.2_NEMO": "Canadá (ECCC)", "NCAR_CCSM4": "NCAR/COLA", "NCAR_CESM1": "NCAR",
          "GFDL_SPEAR": "NOAA/GFDL", "NASA_GEOS5v2": "NASA"}
MES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"]


def baixar(url, destino=None):
    req = urllib.request.Request(url, headers={"User-Agent": "clima-confinamento (robô de leitura diária)"})
    with urllib.request.urlopen(req, timeout=180) as r:
        dados = r.read()
    if destino:
        with open(destino, "wb") as f:
            f.write(dados)
        return destino
    return dados.decode("utf-8", "replace")


def listar(url):
    return re.findall(r'href="([^"?/][^"]*)"', baixar(url))


def no_ponto(var, lats, lons):
    """Interpolação bilinear para (LAT, LON); devolve um valor por mês-alvo (None onde falta)."""
    lon = LON % 360
    if lats[0] > lats[-1]:   # grade de norte para sul
        i0 = int(np.searchsorted(-lats, -LAT) - 1)
    else:
        i0 = int(np.searchsorted(lats, LAT) - 1)
    i0 = max(0, min(len(lats) - 2, i0))
    j0 = int(np.floor(lon - lons[0])) % len(lons); j1 = (j0 + 1) % len(lons)
    fy = (LAT - lats[i0]) / (lats[i0 + 1] - lats[i0]); fx = (lon - lons[j0]) % 360 / 1.0
    a = np.ma.filled(var[:, [i0, i0 + 1], :][:, :, [j0, j1]].astype("f8"), np.nan)
    a[np.abs(a) > 1e20] = np.nan
    v = (a[:, 0, 0] * (1 - fx) + a[:, 0, 1] * fx) * (1 - fy) + (a[:, 1, 0] * (1 - fx) + a[:, 1, 1] * fx) * fy
    return [None if not np.isfinite(x) else float(x) for x in v]


def ler(caminho, nomes_var):
    d = nc.Dataset(caminho)
    lats, lons = d.variables["lat"][:].astype("f8"), d.variables["lon"][:].astype("f8")
    alvo = [int(round(float(t))) for t in d.variables["target"][:]]
    meses = ["%04d-%02d" % (1960 + t // 12, t % 12 + 1) for t in alvo]
    out = {n: no_ponto(d.variables[n], lats, lons) for n in nomes_var}
    d.close()
    return meses, out


def dias_no_mes(ym):
    a, m = int(ym[:4]), int(ym[5:])
    return (dt.date(a + (m == 12), m % 12 + 1, 1) - dt.date(a, m, 1)).days


def arred(v, n=1):
    return None if v is None else round(v, n)


def main():
    forcar = "--forcar" in sys.argv
    emissoes = sorted(x.strip("/") for x in listar(BASE + "/realtime_anom/ENSMEAN/") if re.fullmatch(r"\d{10}/?", x))
    if not emissoes:
        raise SystemExit("sem emissões na lista do CPC")
    ult = emissoes[-1]; ym = ult[:6]; emissao = ym[:4] + "-" + ym[4:]
    if os.path.exists(SAIDA) and not forcar:
        try:
            if json.load(open(SAIDA)).get("emissao") == emissao:
                print("NMME: emissão", emissao, "já gravada; nada a fazer"); return
        except Exception:
            pass
    arqs = listar("%s/realtime_anom/ENSMEAN/%s/" % (BASE, ult))
    modelos = sorted({a.split(".prate.")[0] for a in arqs if ".prate." in a and a.endswith(".ENSMEAN.fcst.nc")})
    tmp = tempfile.mkdtemp(prefix="nmme-")
    pega = lambda rel: baixar(BASE + "/" + rel, os.path.join(tmp, os.path.basename(rel)))
    chuva, temp, meses_ref = [], [], None
    for m in modelos:
        try:
            ms, f = ler(pega("realtime_anom/ENSMEAN/%s/%s.prate.%s.ENSMEAN.fcst.nc" % (ult, m, ym)), ["fcst"])
            _, a = ler(pega("realtime_anom/ENSMEAN/%s/%s.prate.%s.ENSMEAN.anom.nc" % (ult, m, ym)), ["fcst"])
        except Exception as e:
            print("NMME: sem chuva de", m, "-", e); continue
        meses_ref = ms if meses_ref is None or len(ms) > len(meses_ref) else meses_ref
        fc = [None if x is None else x * 86400 * dias_no_mes(k) for x, k in zip(f["fcst"], ms)]
        an = [None if x is None else x * 86400 * dias_no_mes(k) for x, k in zip(a["fcst"], ms)]
        cl = [None if (x is None or y is None) else x - y for x, y in zip(fc, an)]
        pct = [None if (y is None or c is None or c <= 1) else 100 * y / c for y, c in zip(an, cl)]
        chuva.append({"id": m, "nome": NOMES.get(m, m), "centro": CENTRO.get(m, ""), "meses": ms, "mm": [arred(x) for x in fc], "anomMm": [arred(x) for x in an],
                      "climMm": [arred(x) for x in cl], "desvioPct": [arred(x) for x in pct]})
        try:
            ms2, a2 = ler(pega("realtime_anom/ENSMEAN/%s/%s.tmp2m.%s.ENSMEAN.anom.nc" % (ult, m, ym)), ["fcst"])
            temp.append({"id": m, "nome": NOMES.get(m, m), "meses": ms2, "anomC": [arred(x, 2) for x in a2["fcst"]]})
        except Exception as e:
            print("NMME: sem temperatura de", m, "-", e)
    if not chuva:
        raise SystemExit("nenhum modelo lido")
    # multimodelo: média simples dos desvios dos modelos (cada um contra o próprio clima), como no estudo
    def media(listas, chave, ms):
        out = []
        for k in ms:
            v = [x[chave][x["meses"].index(k)] for x in listas if k in x["meses"] and x[chave][x["meses"].index(k)] is not None]
            out.append(arred(sum(v) / len(v), 2 if chave == "anomC" else 1) if v else None)
        return out
    # desvio do multimodelo: anomalia média ÷ clima médio dos modelos (reproduz o estudo de 15/12/2026)
    an_m, cl_m = media(chuva, "anomMm", meses_ref), media(chuva, "climMm", meses_ref)
    mm = {"meses": meses_ref, "desvioPct": [None if (a is None or c is None or c <= 1) else round(100 * a / c, 1) for a, c in zip(an_m, cl_m)],
          "anomMm": an_m, "climMm": cl_m, "n": len(chuva)}
    try:  # anomalia oficial do multimodelo (arquivo NMME.*), para conferência
        ms3, a3 = ler(pega("realtime_anom/ENSMEAN/%s/NMME.prate.%s.ENSMEAN.anom.nc" % (ult, ym)), ["fcst"])
        mm["anomMmCpc"] = [arred(None if x is None else x * 86400 * dias_no_mes(k)) for x, k in zip(a3["fcst"], ms3)][:len(meses_ref)]
    except Exception as e:
        print("NMME: sem anomalia oficial do multimodelo -", e)
    mt = {"meses": meses_ref, "anomC": media(temp, "anomC", meses_ref), "n": len(temp)} if temp else None
    # probabilidades por tercil
    def tercis(var):
        out = {}
        for esc in ("mon", "seas"):
            try:
                ms4, p = ler(pega("prob/netcdf/%s.%s.prob.adj.%s.nc" % (var, ym, esc)), ["prob_below", "prob_norm", "prob_above"])
            except Exception as e:
                print("NMME: sem probabilidades", var, esc, "-", e); continue
            linhas = []
            for i, k in enumerate(ms4):
                b, n, a = p["prob_below"][i], p["prob_norm"][i], p["prob_above"][i]
                if None in (b, n, a):
                    continue
                s = b + n + a
                if s <= 0:
                    continue
                m0 = int(k[5:]) - 1
                rot = MES[m0] if esc == "mon" else MES[m0] + "–" + MES[(m0 + 2) % 12]
                linhas.append({"alvo": k, "rotulo": rot, "abaixo": round(100 * b / s), "normal": round(100 * n / s), "acima": round(100 * a / s)})
            out["mes" if esc == "mon" else "tri"] = linhas
        return out
    saida = {"emissao": emissao, "rodada": ult, "gerado": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%MZ"), "ponto": {"lat": LAT, "lon": LON},
             "fonte": "NMME, NOAA/CPC (ftp.cpc.ncep.noaa.gov/NMME), grade de 1° interpolada para o ponto",
             "chuva": {"modelos": chuva, "multimodelo": mm}, "temp": {"modelos": temp, "multimodelo": mt},
             "tercis": {"chuva": tercis("prate"), "temp": tercis("tmp2m")}}
    os.makedirs(os.path.dirname(SAIDA), exist_ok=True)
    json.dump(saida, open(SAIDA, "w"), ensure_ascii=False, separators=(",", ":"))
    print("NMME: gravada a emissão", emissao, "com", len(chuva), "modelos:", ", ".join(x["nome"] for x in chuva))


if __name__ == "__main__":
    main()
