"""Mapa da chuva prevista para as próximas 72 h em volta do confinamento (para a animação da aba Radar).

Duas grades com a chuva horária do ECMWF IFS 0,25° pela API pública da Open-Meteo, somada em blocos de 3 h:
"perto" (0,25°, ±2,5° em volta do confinamento, 21 × 21, para o mapa do radar) e "longe" (1°, ±12°, 25 × 25,
para o mapa do satélite). Grava um JSON pequeno que o painel desenha
por cima do mapa, quadro a quadro, depois das 2 h de radar observado.

Uso: python clima/tools/mapa_chuva.py <saida.json>
"""
import json, sys, time, urllib.request, urllib.parse, datetime as dt

LAT0, LON0 = -23.31889, -56.69539      # confinamento Ypoti
GRADES = {"perto": (2.5, 0.25), "longe": (12.0, 1.0)}   # (meia largura, passo) em graus: 21 × 21 e 25 × 25 pontos
HORAS, BLOCO = 87, 3                   # 29 blocos de 3 h: mesmo com o robô rodando de 6 em 6 h (e o atraso do GitHub), a animação chega a +72 h
MODELO = "ecmwf_ifs025"
URL = "https://api.open-meteo.com/v1/forecast"
LOTE = 150                             # pontos por consulta



def grade(meio, passo):
    n = int(round(2 * meio / passo)) + 1
    lats = [round(LAT0 - meio + i * passo, 3) for i in range(n)]   # sul → norte
    lons = [round(LON0 - meio + j * passo, 3) for j in range(n)]   # oeste → leste
    return n, lats, lons, [(la, lo) for la in lats for lo in lons]


def consultar(lote):
    q = {"latitude": ",".join(str(p[0]) for p in lote), "longitude": ",".join(str(p[1]) for p in lote),
         "hourly": "precipitation", "models": MODELO, "forecast_hours": HORAS + 6, "past_hours": 3, "timezone": "GMT", "timeformat": "unixtime"}
    req = urllib.request.Request(URL + "?" + urllib.parse.urlencode(q), headers={"User-Agent": "ypoti-clima-confinamento/1.0"})
    for tentativa in range(5):
        try:
            with urllib.request.urlopen(req, timeout=90) as r:
                j = json.load(r)
            return j if isinstance(j, list) else [j]
        except urllib.error.HTTPError as e:
            if e.code in (429, 502, 503) and tentativa < 4:
                time.sleep(20 * (tentativa + 1)); continue
            raise
        except urllib.error.URLError:
            if tentativa < 4:
                time.sleep(10 * (tentativa + 1)); continue
            raise


def chuva(pontos, tempos):
    grade = [[None] * len(pontos) for _ in tempos]
    for a in range(0, len(pontos), LOTE):
        lote = pontos[a:a + LOTE]
        resp = consultar(lote)
        if len(resp) != len(lote):
            raise SystemExit("Open-Meteo devolveu %d pontos para %d pedidos" % (len(resp), len(lote)))
        for i, r in enumerate(resp):
            h = r.get("hourly") or {}
            hora = dict(zip(h.get("time") or [], h.get("precipitation") or []))
            for k, fim in enumerate(tempos):
                vals = [hora.get(fim - s * 3600) for s in range(BLOCO)]   # as 3 horas que terminam em `fim`
                vals = [v for v in vals if v is not None]
                if vals:
                    grade[k][a + i] = round(sum(vals) * BLOCO / len(vals), 1)
        time.sleep(2)
    validos = sum(v is not None for linha in grade for v in linha)
    if validos < 0.8 * len(tempos) * len(pontos):
        raise SystemExit("Poucos valores na grade (%d de %d): não grava." % (validos, len(tempos) * len(pontos)))
    return grade


def main(saida):
    agora = int(time.time())
    inicio = (agora // (BLOCO * 3600)) * BLOCO * 3600          # começo do bloco de 3 h em andamento (UTC)
    tempos = [inicio + (k + 1) * BLOCO * 3600 for k in range(HORAS // BLOCO)]   # fim de cada bloco
    out = {
        "gerado": dt.datetime.fromtimestamp(agora, dt.timezone.utc).isoformat(timespec="minutes"),
        "fonte": "ECMWF IFS 0,25° pela Open-Meteo (CC BY 4.0)", "modelo": MODELO,
        "unidade": "mm em 3 h", "bloco_h": BLOCO, "t": tempos, "grades": {},
    }
    for nome, (meio, passo) in GRADES.items():
        n, lats, lons, pontos = grade(meio, passo)
        mm = chuva(pontos, tempos)
        out["grades"][nome] = {"lat0": lats[0], "lon0": lons[0], "passo": passo, "nlat": n, "nlon": n, "mm": mm}
        mx = max(v for linha in mm for v in linha if v is not None)
        print("grade %s: %d pontos, máximo %.1f mm em 3 h" % (nome, len(pontos), mx))
    with open(saida, "w") as f:
        json.dump(out, f, separators=(",", ":"))
    print("mapa: %d quadros de 3 h até %s, gerado %s" % (len(tempos), dt.datetime.fromtimestamp(tempos[-1], dt.timezone.utc).isoformat(timespec="minutes"), out["gerado"]))


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "mapa-chuva.json")
