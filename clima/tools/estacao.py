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
Mesmas contas do servidor da Ypoti (fechamento/estacao.py e o "Clima por período"), para os números baterem:
- cada leitura com 2 casas decimais nas unidades métricas;
- chuva = soma de todos os aumentos do acumulado total (totalrainin) entre leituras seguidas, mesmo com buraco entre elas
  (a chuva caída no buraco é chuva medida pelo pluviômetro); queda = acumulado zerado, recomeça dali; o dia começa
  da última leitura do dia anterior;
- hora válida = pelo menos 6 leituras; "horas" do dia = horas válidas (o painel usa a estação no dia com ≥ 20 horas
  ou ≥ 200 leituras); médias horárias guardadas com 2 casas.
"""
import math
import datetime as dt, json, os, sys, time, urllib.parse, urllib.request

BASE = "https://rt.ambientweather.net/v1"
FUSO = dt.timezone(dt.timedelta(hours=-3))
PASTA = os.environ.get("CLIMA_SAIDA", "").strip() or os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data")
SAIDA = os.path.join(PASTA, "estacao.json")
INICIO = dt.date(2026, 12, 1)        # a estação começou a transmitir em 01/12/2026
LEITURAS_DIA = 288                   # uma a cada 5 minutos
MAX_DIAS = 800                       # dias guardados no arquivo
HORAS = 96                           # horas recentes guardadas hora a hora
MIN_LEITURAS_HORA = 6                # hora válida (como o servidor)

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
    """Uma leitura da API em unidades métricas, com 2 casas decimais (como o servidor)."""
    t = dt.datetime.fromtimestamp(r["dateutc"] / 1000, dt.timezone.utc)
    def g(k):
        v = r.get(k)
        return float(v) if isinstance(v, (int, float)) else None
    out = {"t": t, "temp": c_de_f(g("tempf")), "ur": g("humidity"), "orvalho": c_de_f(g("dewPoint")), "sens": c_de_f(g("feelsLike")),
            "vento": kmh_de_mph(g("windspeedmph")), "rajada": kmh_de_mph(g("windgustmph")), "dir": g("winddir"),
            "pressao": hpa_de_inhg(g("baromrelin")), "rad": g("solarradiation"), "uv": g("uv"),
            "chuvaTotal": mm_de_in(g("totalrainin")), "chuvaHora": mm_de_in(g("hourlyrainin")), "chuvaDia": mm_de_in(g("dailyrainin"))}
    return {k: (round(v, 2) if isinstance(v, float) and k != "t" else v) for k, v in out.items()}


def media(v):
    v = [x for x in v if x is not None]
    return sum(v) / len(v) if v else None


def arr(x, n=1):
    return None if x is None else round(x, n)


def resumir(leituras):
    """Leituras em ordem de tempo → resumos por dia e por hora (hora local)."""
    dias, horas, ultimo_total = {}, {}, None
    for x in leituras:
        loc = x["t"].astimezone(FUSO)
        d, h = loc.date().isoformat(), loc.strftime("%Y-%m-%dT%H:00")
        ganho = 0.0
        if x["chuvaTotal"] is not None:
            # todo aumento conta, mesmo depois de um buraco nas leituras; queda = acumulado zerado (recomeça dali)
            if ultimo_total is not None and x["chuvaTotal"] > ultimo_total:
                ganho = x["chuvaTotal"] - ultimo_total
            ultimo_total = x["chuvaTotal"]
        for chave, bolsa in ((d, dias), (h, horas)):
            b = bolsa.setdefault(chave, {"n": 0, "chuva": 0.0, "temp": [], "ur": [], "vento": [], "rajada": [], "rad": [], "pressao": [], "tmax": None, "tmin": None, "u": 0.0, "v": 0.0, "nd": 0})
            b["n"] += 1; b["chuva"] += ganho
            for k in ("temp", "ur", "vento", "rajada", "rad", "pressao"):
                b[k].append(x[k])
            if x.get("dir") is not None and x.get("vento"):      # direção média da hora: soma dos vetores do vento (de onde sopra)
                b["u"] += x["vento"] * math.sin(math.radians(x["dir"])); b["v"] += x["vento"] * math.cos(math.radians(x["dir"])); b["nd"] += 1
            if x["temp"] is not None:
                if b["tmax"] is None or x["temp"] > b["tmax"][0]:
                    b["tmax"] = (x["temp"], loc.strftime("%H:%M"))
                if b["tmin"] is None or x["temp"] < b["tmin"][0]:
                    b["tmin"] = (x["temp"], loc.strftime("%H:%M"))
    def fecha(k, b, dia):
        c = 1 if dia else 2      # o dia guarda 1 casa; a hora, 2 (os índices de conforto saem das médias horárias)
        o = {"d" if dia else "h": k, "n": b["n"], "chuva": arr(b["chuva"]), "tmed": arr(media(b["temp"]), c), "ur": arr(media(b["ur"]), c),
             "vento": arr(media(b["vento"]), c), "rajada": arr(max([v for v in b["rajada"] if v is not None], default=None)), "rad": arr(media(b["rad"]), c)}
        o.update(tmax=arr(b["tmax"][0]) if b["tmax"] else None, tmin=arr(b["tmin"][0]) if b["tmin"] else None)
        if not dia:
            o["dir"] = round(math.degrees(math.atan2(b["u"], b["v"])) % 360) if b["nd"] and (b["u"] or b["v"]) else None
        if dia:
            o.update(tmaxH=b["tmax"][1] if b["tmax"] else None, tminH=b["tmin"][1] if b["tmin"] else None, pressao=arr(media(b["pressao"])))
        return o
    hs = [fecha(k, horas[k], False) for k in sorted(horas)]
    validas = {}
    for x in hs:
        if x["n"] >= MIN_LEITURAS_HORA:
            validas[x["h"][:10]] = validas.get(x["h"][:10], 0) + 1
    ds = [dict(fecha(k, dias[k], True), horas=validas.get(k, 0)) for k in sorted(dias)]
    return ds, hs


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
    primeiro = leituras[0]["t"].astimezone(FUSO).date().isoformat()
    for x in dias:
        if x["d"] == primeiro and x["d"] in feitos and feitos[x["d"]]["n"] >= x["n"]:
            feitos[x["d"]].setdefault("horas", x["horas"])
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
