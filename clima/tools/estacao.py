#!/usr/bin/env python3
"""Estação meteorológica do confinamento (Ambient Weather) → estacao.json e horas-AAAA-MM.json

Os arquivos vão para a pasta da variável CLIMA_SAIDA (no GitHub Actions, o ramo clima-dados, que o painel lê direto;
o ramo é regravado a cada rodada, sem acumular histórico de versões). Sem a variável, grava em clima/data.
estacao.json: leitura de agora, resumo de cada dia e as últimas 96 horas. horas-AAAA-MM.json: todas as horas do mês.

As duas chaves NUNCA ficam no repositório: vêm dos segredos do GitHub Actions
(AMBIENT_API_KEY e AMBIENT_APP_KEY). Sem elas o robô sai sem erro e sem gravar nada.

API: https://rt.ambientweather.net/v1/devices (lista e última leitura) e /v1/devices/{mac}?limit=288&endDate=… (até 288
leituras por chamada, da mais nova para a mais antiga). Limite da Ambient: 1 chamada por segundo.
A API responde em unidades imperiais; aqui vira °C, mm, km/h e hPa. Dia = dia civil do Paraguai (UTC−3 fixo).
Chuva do dia = soma dos aumentos do acumulado total (totalrainin), que não zera à meia-noite.
"""
import datetime as dt, json, os, sys, time, urllib.parse, urllib.request

BASE = "https://rt.ambientweather.net/v1"
FUSO = dt.timezone(dt.timedelta(hours=-3))
PASTA = os.environ.get("CLIMA_SAIDA", "").strip() or os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data")
SAIDA = os.path.join(PASTA, "estacao.json")
INICIO = dt.date(2026, 12, 1)        # a estação começou a transmitir em 01/12/2026
LEITURAS_DIA = 288                   # uma a cada 5 minutos
MAX_DIAS = 800                       # dias guardados no arquivo
HORAS = 96                           # horas recentes guardadas hora a hora

c_de_f = lambda f: None if f is None else (f - 32) * 5 / 9
mm_de_in = lambda x: None if x is None else x * 25.4
kmh_de_mph = lambda x: None if x is None else x * 1.609344
hpa_de_inhg = lambda x: None if x is None else x * 33.8639


def chamar(caminho, chaves, **par):
    par.update(apiKey=chaves[0], applicationKey=chaves[1])
    url = BASE + caminho + "?" + urllib.parse.urlencode(par)
    for tentativa in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "clima-confinamento"}), timeout=60) as r:
                dados = json.load(r)
            time.sleep(1.2)
            return dados
        except Exception as e:   # nunca imprimir a URL: ela leva as chaves
            cod = getattr(e, "code", None)
            print("Ambient: tentativa %d falhou (%s)" % (tentativa + 1, cod or type(e).__name__))
            time.sleep(3 + 4 * tentativa)
    raise SystemExit("Ambient: sem resposta depois de 4 tentativas")


def leitura(r):
    """Uma leitura da API em unidades métricas."""
    t = dt.datetime.fromtimestamp(r["dateutc"] / 1000, dt.timezone.utc)
    g = r.get
    return {"t": t, "temp": c_de_f(g("tempf")), "ur": g("humidity"), "orvalho": c_de_f(g("dewPoint")), "sens": c_de_f(g("feelsLike")),
            "vento": kmh_de_mph(g("windspeedmph")), "vento2": kmh_de_mph(g("windspdmph_avg2m")), "vento10": kmh_de_mph(g("windspdmph_avg10m")), "rajada": kmh_de_mph(g("windgustmph")), "dir": g("winddir"),
            "pressao": hpa_de_inhg(g("baromrelin")), "rad": g("solarradiation"), "uv": g("uv"),
            "chuvaTotal": mm_de_in(g("totalrainin")), "chuvaHora": mm_de_in(g("hourlyrainin")), "chuvaDia": mm_de_in(g("dailyrainin"))}


def media(v):
    v = [x for x in v if x is not None]
    return sum(v) / len(v) if v else None


def arr(x, n=1):
    return None if x is None else round(x, n)


def resumir(leituras):
    """Leituras em ordem de tempo → resumos por dia e por hora (hora local)."""
    dias, horas, ant = {}, {}, None
    for x in leituras:
        loc = x["t"].astimezone(FUSO)
        d, h = loc.date().isoformat(), loc.strftime("%Y-%m-%dT%H:00")
        ganho = 0.0
        if ant is not None and x["chuvaTotal"] is not None and ant["chuvaTotal"] is not None:
            dif = x["chuvaTotal"] - ant["chuvaTotal"]
            # aumento só conta entre leituras vizinhas (até 30 min); queda = contador zerado
            if 0 < dif < 150 and (x["t"] - ant["t"]).total_seconds() <= 1800:
                ganho = dif
        for chave, bolsa in ((d, dias), (h, horas)):
            b = bolsa.setdefault(chave, {"n": 0, "chuva": 0.0, "temp": [], "ur": [], "vento": [], "rajada": [], "rad": [], "pressao": [], "tmax": None, "tmin": None})
            b["n"] += 1; b["chuva"] += ganho
            for k in ("temp", "ur", "vento", "rajada", "rad", "pressao"):
                b[k].append(x[k])
            if x["temp"] is not None:
                if b["tmax"] is None or x["temp"] > b["tmax"][0]:
                    b["tmax"] = (x["temp"], loc.strftime("%H:%M"))
                if b["tmin"] is None or x["temp"] < b["tmin"][0]:
                    b["tmin"] = (x["temp"], loc.strftime("%H:%M"))
        ant = x
    def fecha(k, b, dia):
        o = {"d" if dia else "h": k, "n": b["n"], "chuva": arr(b["chuva"]), "tmed": arr(media(b["temp"])), "ur": arr(media(b["ur"]), 0),
             "vento": arr(media(b["vento"])), "rajada": arr(max([v for v in b["rajada"] if v is not None], default=None)), "rad": arr(media(b["rad"]), 0)}
        o.update(tmax=arr(b["tmax"][0]) if b["tmax"] else None, tmin=arr(b["tmin"][0]) if b["tmin"] else None)
        if dia:
            o.update(tmaxH=b["tmax"][1] if b["tmax"] else None, tminH=b["tmin"][1] if b["tmin"] else None, pressao=arr(media(b["pressao"])))
        return o
    return [fecha(k, dias[k], True) for k in sorted(dias)], [fecha(k, horas[k], False) for k in sorted(horas)]


def diagnostico(leituras):
    """Chuva por dia calculada de quatro jeitos, para comparar com o servidor (só números, nada de chaves)."""
    v = {}
    ant = None
    for x in leituras:
        d = x["t"].astimezone(FUSO).date().isoformat()
        o = v.setdefault(d, {"n": 0, "a": 0.0, "b": 0.0, "dmax": 0.0, "dult": None, "gap": 0})
        o["n"] += 1
        if ant is not None and x["chuvaTotal"] is not None and ant["chuvaTotal"] is not None:
            dif = x["chuvaTotal"] - ant["chuvaTotal"]
            seg = (x["t"] - ant["t"]).total_seconds()
            if 0 < dif < 150:
                o["b"] += dif
                if seg <= 1800:
                    o["a"] += dif
                else:
                    o["gap"] += 1
        if x["chuvaDia"] is not None:
            o["dmax"] = max(o["dmax"], x["chuvaDia"]); o["dult"] = x["chuvaDia"]
        ant = x
    print("DIAG dia n atual sem_limite dailyrain_max dailyrain_ultimo saltos>30min")
    for d in sorted(v):
        o = v[d]
        print("DIAG %s %d %.1f %.1f %.1f %s %d" % (d, o["n"], o["a"], o["b"], o["dmax"], "-" if o["dult"] is None else "%.1f" % o["dult"], o["gap"]))
    # conforto: médias horárias sem arredondar (leituras com 2 casas, como o servidor), três ventos, HLI com troca seca ou suave
    import math
    hs = {}
    for x in leituras:
        k = x["t"].astimezone(FUSO).strftime("%Y-%m-%dT%H")
        b = hs.setdefault(k, [])
        b.append(x)
    def r2(z):
        return None if z is None else round(z, 2)
    def med(b, c):
        z = [r2(y[c]) for y in b if y.get(c) is not None]
        return sum(z) / len(z) if z else None
    def globo(t, r): return 1.33 * t - 2.65 * math.sqrt(max(0, t)) + 3.21 * math.log10((r or 0) + 1) + 3.5
    def hli(t, ur, ws, r, seco):
        bg = globo(t, r); ws = max(0, ws)
        q = 8.62 + 0.38 * ur + 1.55 * bg - 0.5 * ws + math.exp(2.4 - ws); a = 10.66 + 0.28 * ur + 1.3 * bg - ws
        if seco: return q if bg > 25 else a
        s = 1 / (1 + math.exp(-(bg - 25) / 2.25)); return a + (q - a) * s
    def cci(t, ur, ws, r):
        e = (ur / 100) * 6.105 * math.exp(17.27 * t / (237.7 + t))
        rh = e * (math.exp(0.00182 * ur + 1.8e-5 * t * ur)) * (0.000054 * t * t + 0.00192 * t - 0.0246) * (ur - 30)
        wsc = -6.56 / (math.exp(1 / ((2.26 * ws + 0.23) ** 0.45) * (2.9 + 1.14e-6 * ws ** 2.5 - math.log(2.26 * ws + 0.33, 0.3)) ** -2)) - 0.00566 * ws * ws + 3.33
        rad = 0.0076 * r - 0.00002 * r * t + 0.00005 * t * t * math.sqrt(r) + 0.1 * t - 2
        return t + rh + wsc + rad
    for campo in ("vento", "vento2", "vento10"):
        for seco in (True, False):
            aH = aZ = 0.0; hh = hz = 0; im = (0, ""); ah = (0, ""); az = (0, ""); cm = (0, "")
            for k in sorted(hs):
                b = hs[k]
                if len(b) < 6: continue
                t, ur, rad = med(b, "temp"), med(b, "ur"), med(b, "rad")
                ws = med(b, {"vento": "vento", "vento2": "vento2", "vento10": "vento10"}[campo])
                if t is None or ur is None: continue
                ws = (ws or 0) / 3.6
                h = hli(t, ur, ws, rad, seco)
                def passo(a, lim): return max(0.0, a + (h - lim) if h > lim else (a + (h - 77) / 2 if h < 77 else a))
                aH, aZ = passo(aH, 93), passo(aZ, 96)
                if not ("2026-12-02" <= k[:10] <= "2026-12-15"): continue
                hh += h > 93; hz += h > 96
                i = 0.8 * t + ur / 100 * (t - 14.4) + 46.4
                if i > im[0]: im = (round(i, 2), k)
                try:
                    c = cci(t, ur, ws, rad or 0)
                    if c > cm[0]: cm = (round(c, 2), k)
                except Exception:
                    pass
                if aH > ah[0]: ah = (round(aH, 2), k)
                if aZ > az[0]: az = (round(aZ, 2), k)
            print("DIAGC vento=%s seco=%s horas %d/%d ITU %s AHL %s %s CCI %s" % (campo, seco, hh, hz, im, ah, az, cm))


def main():
    chaves = (os.environ.get("AMBIENT_API_KEY", "").strip(), os.environ.get("AMBIENT_APP_KEY", "").strip())
    if not all(chaves):
        print("Estação: segredos AMBIENT_API_KEY e AMBIENT_APP_KEY ainda não cadastrados; nada a fazer."); return
    antigo = json.load(open(SAIDA)) if os.path.exists(SAIDA) else {}
    disp = chamar("/devices", chaves)
    if not disp:
        raise SystemExit("Estação: a conta não tem nenhuma estação")
    mac_alvo = os.environ.get("AMBIENT_MAC", "").strip().upper()
    est = next((x for x in disp if x.get("macAddress", "").upper() == mac_alvo), disp[0])
    mac = est["macAddress"]
    agora_utc = dt.datetime.now(dt.timezone.utc)
    hoje = agora_utc.astimezone(FUSO).date()
    feitos = {x["d"]: x for x in antigo.get("diario", [])}
    # quantos dias buscar: tudo desde o início na primeira vez; depois, os dias incompletos e os 2 últimos
    pedido = next((int(a.split("=")[1]) for a in sys.argv if a.startswith("--dias=")), None)
    if pedido is None:
        falta = [INICIO + dt.timedelta(days=i) for i in range((hoje - INICIO).days + 1)
                 if (INICIO + dt.timedelta(days=i)).isoformat() not in feitos]
        pedido = max(2, (hoje - min(falta)).days + 1) if falta else 2
    pedido = min(pedido, 370)
    brutas, fim = {}, agora_utc
    limite = dt.datetime.combine(hoje - dt.timedelta(days=pedido), dt.time(0), FUSO).astimezone(dt.timezone.utc) - dt.timedelta(minutes=10)
    for _ in range(pedido + 3):
        lote = chamar("/devices/" + mac, chaves, limit=288, endDate=int(fim.timestamp() * 1000))
        if not lote:
            break
        for r in lote:
            if "dateutc" in r:
                brutas[r["dateutc"]] = r
        mais_antiga = dt.datetime.fromtimestamp(min(r["dateutc"] for r in lote if "dateutc" in r) / 1000, dt.timezone.utc)
        if mais_antiga <= limite or mais_antiga >= fim:
            break
        fim = mais_antiga
    leituras = [leitura(brutas[k]) for k in sorted(brutas)]
    if not leituras:
        raise SystemExit("Estação: nenhuma leitura no período")
    dias, horas = resumir(leituras)
    if os.environ.get("CLIMA_DIAGNOSTICO"):
        diagnostico(leituras)
    primeiro = leituras[0]["t"].astimezone(FUSO).date().isoformat()
    for x in dias:
        if x["d"] == primeiro and x["d"] in feitos and feitos[x["d"]]["n"] >= x["n"]:
            continue          # o primeiro dia da janela veio cortado: fica o resumo antigo, mais completo
        feitos[x["d"]] = x
    diario = [feitos[k] for k in sorted(feitos)][-MAX_DIAS:]
    hs = {x["h"]: x for x in antigo.get("horas", [])}
    for x in horas:   # uma hora já gravada só é trocada por outra com pelo menos as mesmas leituras (a 1ª hora da janela vem cortada)
        if x["h"] not in hs or x["n"] >= hs[x["h"]].get("n", 0):
            hs[x["h"]] = x
    horas_out = [hs[k] for k in sorted(hs)][-HORAS:]
    # todas as horas, um arquivo por mês
    os.makedirs(PASTA, exist_ok=True)
    por_mes = {}
    for x in horas:
        por_mes.setdefault(x["h"][:7], []).append(x)
    for ym, novas in por_mes.items():
        arq = os.path.join(PASTA, "horas-%s.json" % ym)
        mes = {}
        if os.path.exists(arq):
            try:
                mes = {y["h"]: y for y in json.load(open(arq)).get("horas", [])}
            except Exception:
                mes = {}
        for x in novas:
            if x["h"] not in mes or x["n"] >= mes[x["h"]].get("n", 0):
                mes[x["h"]] = x
        json.dump({"mes": ym, "fuso": "-03:00", "horas": [mes[k] for k in sorted(mes)]}, open(arq, "w"), ensure_ascii=False, separators=(",", ":"))
    u = leitura(est["lastData"]) if est.get("lastData", {}).get("dateutc") else leituras[-1]
    loc = u["t"].astimezone(FUSO)
    hoje_res = feitos.get(loc.date().isoformat(), {})
    agora = {"t": loc.strftime("%Y-%m-%dT%H:%M"), "temp": arr(u["temp"]), "ur": arr(u["ur"], 0), "orvalho": arr(u["orvalho"]), "sens": arr(u["sens"]),
             "vento": arr(u["vento"]), "rajada": arr(u["rajada"]), "dir": u["dir"], "pressao": arr(u["pressao"]), "rad": arr(u["rad"], 0), "uv": u["uv"],
             "chuvaHora": arr(u["chuvaHora"]), "chuvaHoje": hoje_res.get("chuva")}
    saida = {"conectada": True, "gerado": agora_utc.strftime("%Y-%m-%dT%H:%MZ"), "fuso": "-03:00", "leiturasPorDia": LEITURAS_DIA,
             "nome": (est.get("info") or {}).get("name"), "agora": agora, "horas": horas_out, "diario": diario}
    os.makedirs(PASTA, exist_ok=True)
    json.dump(saida, open(SAIDA, "w"), ensure_ascii=False, separators=(",", ":"))
    print("Estação: %d leituras lidas, %d dias no arquivo, última leitura às %s" % (len(leituras), len(diario), agora["t"]))


if __name__ == "__main__":
    main()
