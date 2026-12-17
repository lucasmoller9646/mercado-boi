#!/usr/bin/env python3
"""Histórico público do ponto do confinamento (NASA POWER) → data/historico.json

Serve de reserva para a página "Passado" quando a Open-Meteo não responde no navegador, e dá a normal de temperatura
(média de 1991 a 2020 das máximas e mínimas de cada mês). A normal de chuva é a do GPCC (ver js/config.js).
NASA POWER: https://power.larc.nasa.gov (dados abertos, sem chave). Os últimos 2 a 3 dias costumam vir vazios (-999).
"""
import datetime as dt, json, os, urllib.request

LAT, LON = -23.32, -56.70
SAIDA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data", "historico.json")
PARS = ["PRECTOTCORR", "T2M_MAX", "T2M_MIN", "RH2M", "WS2M"]


def baixar(ini, fim):
    url = ("https://power.larc.nasa.gov/api/temporal/daily/point?parameters=%s&community=AG&longitude=%s&latitude=%s&start=%s&end=%s&format=JSON"
           % (",".join(PARS), LON, LAT, ini.strftime("%Y%m%d"), fim.strftime("%Y%m%d")))
    req = urllib.request.Request(url, headers={"User-Agent": "clima-confinamento (robô diário)"})
    with urllib.request.urlopen(req, timeout=240) as r:
        return json.load(r)["properties"]["parameter"]


def main():
    hoje = dt.datetime.now(dt.timezone.utc).date()
    antigo = json.load(open(SAIDA)) if os.path.exists(SAIDA) else {}
    v = lambda x: None if x is None or x <= -900 else x
    if not antigo.get("normal"):   # primeira vez: 1991 a 2020 para a normal
        p = baixar(dt.date(1991, 1, 1), dt.date(2020, 12, 31))
        soma = {k: [[0.0, 0] for _ in range(12)] for k in ("T2M_MAX", "T2M_MIN")}
        chuva_mes = {}
        for d, x in p["T2M_MAX"].items():
            m = int(d[4:6]) - 1
            for k in soma:
                y = v(p[k][d])
                if y is not None:
                    soma[k][m][0] += y; soma[k][m][1] += 1
            c = v(p["PRECTOTCORR"][d])
            if c is not None:
                chuva_mes.setdefault(d[:6], 0.0); chuva_mes[d[:6]] += c
        chuva = [[0.0, 0] for _ in range(12)]
        for ym, c in chuva_mes.items():
            chuva[int(ym[4:]) - 1][0] += c; chuva[int(ym[4:]) - 1][1] += 1
        antigo["normal"] = {"periodo": "1991-2020", "fonte": "NASA POWER (MERRA-2)", "tmaxMes": [round(s / n, 1) for s, n in soma["T2M_MAX"]],
                            "tminMes": [round(s / n, 1) for s, n in soma["T2M_MIN"]], "chuvaMesPower": [round(s / n) for s, n in chuva]}
    p = baixar(hoje - dt.timedelta(days=800), hoje)
    dias = []
    for d in sorted(p["T2M_MAX"]):
        c, tx, tn, ur, ve = (v(p[k][d]) for k in PARS)
        if c is None and tx is None:
            continue
        dias.append([d[:4] + "-" + d[4:6] + "-" + d[6:], None if c is None else round(c, 1), None if tx is None else round(tx, 1), None if tn is None else round(tn, 1),
                     None if ur is None else round(ur), None if ve is None else round(ve * 3.6, 1)])
    saida = {"gerado": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%MZ"), "ponto": {"lat": LAT, "lon": LON},
             "fonte": "NASA POWER, diário (chuva PRECTOTCORR, temperatura a 2 m)", "colunas": ["data", "chuva_mm", "tmax_c", "tmin_c", "ur_pct", "vento_kmh"],
             "normal": antigo["normal"], "diario": dias}
    json.dump(saida, open(SAIDA, "w"), ensure_ascii=False, separators=(",", ":"))
    print("Histórico: %d dias, de %s a %s" % (len(dias), dias[0][0], dias[-1][0]))


if __name__ == "__main__":
    main()
