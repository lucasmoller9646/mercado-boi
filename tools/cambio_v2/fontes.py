"""Entradas do modelo v2 do câmbio (documento "Dólar Radar — modelo de previsão v2: regra de negócio", seção 2).

Baixa, lê e devolve as séries como {nome: {AAAA-MM-DD: valor}}:
  · ref       referencial do BCP = (compra + venda) ÷ 2 de clientes, acumulado do fechamento (desde 06/08/2012);
              antes disso, o interbancário do dia útil seguinte (o BCP publicava com um dia de atraso) — seção 2.1;
  · brl       PTAX de venda (Banco Central do Brasil, SGS 1);
  · dem       dólar contra emergentes (FRED DTWEXEMEGS), emendado antes de 2006 com DTWEXO pelos retornos;
  · vix, sp500 (CBOE), ust10 (FRED DGS10), embl e embpy (EMBI, banco central dominicano, em pontos percentuais);
  · cpi_py (FMI), cpi_us (FRED CPIAUCSL), tpm (CEPALSTAT 1206), fed (FRED FEDFUNDS), reservas (Banco Mundial) — mensais,
    datadas no fim do mês.

Os leitores `ler_*` são os do servidor do Dólar Radar (servidor/dolarradar/coleta/series.py), testados com respostas reais.
"""
from __future__ import annotations

import calendar
import csv
import datetime as dt
import html as _html
import io
import json
import re
import sys
import time
import urllib.request
from datetime import date, datetime, timedelta

AGENTE = {"User-Agent": "Mozilla/5.0 (mercado-boi; +https://lucasmoller9646.github.io/mercado-boi/)"}
BCP = "https://www.bcp.gov.py/webapps/web/cotizacion"
CORTE_REF = date(2012, 8, 6)          # a partir daqui o referencial é o de clientes
INICIO = date(2000, 6, 1)


def baixar(url: str, tentativas: int = 3, tempo: int = 90, cabecalhos: dict | None = None) -> bytes:
    for k in range(tentativas):
        try:
            req = urllib.request.Request(url, headers={**AGENTE, **(cabecalhos or {})})
            with urllib.request.urlopen(req, timeout=tempo) as r:
                return r.read()
        except Exception:
            if k == tentativas - 1:
                raise
            time.sleep(4 * (k + 1))
    raise RuntimeError("inalcançável")


def texto(url: str, **kw) -> str:
    return baixar(url, **kw).decode("utf-8", "replace")


def fim_do_mes(ano: int, mes: int) -> date:
    return date(ano, mes, calendar.monthrange(ano, mes)[1])


# ------------------------------------------------------------------ leitores (do servidor do Dólar Radar)

def ler_fred(t: str, mensal: bool = False) -> dict[date, float]:
    saida: dict[date, float] = {}
    for linha in csv.reader(io.StringIO(t)):
        if len(linha) < 2 or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", linha[0].strip()):
            continue
        try:
            valor = float(linha[1])
        except ValueError:
            continue
        d = date.fromisoformat(linha[0].strip())
        saida[fim_do_mes(d.year, d.month) if mensal else d] = valor
    if not saida:
        raise ValueError("o arquivo do FRED veio sem observações")
    return saida


def ler_cboe(t: str) -> dict[date, float]:
    saida: dict[date, float] = {}
    for linha in csv.reader(io.StringIO(t)):
        m = re.fullmatch(r"(\d{1,2})/(\d{1,2})/(\d{4})", linha[0].strip()) if linha else None
        if not m:
            continue
        try:
            valor = float(linha[-1])
        except ValueError:
            continue
        if valor > 0:
            saida[date(int(m.group(3)), int(m.group(1)), int(m.group(2)))] = valor
    if not saida:
        raise ValueError("o arquivo da CBOE veio sem observações")
    return saida


def ler_sgs(t: str) -> dict[date, float]:
    saida: dict[date, float] = {}
    for item in json.loads(t):
        m = re.fullmatch(r"(\d{2})/(\d{2})/(\d{4})", str(item.get("data", "")))
        try:
            valor = float(item.get("valor"))
        except (TypeError, ValueError):
            continue
        if m and valor > 0:
            saida[date(int(m.group(3)), int(m.group(2)), int(m.group(1)))] = valor
    return saida


def ler_embi(conteudo: bytes) -> dict[str, dict[date, float]]:
    """Spreads em pontos percentuais (é a unidade do estudo: `embl4` = 100 × variação em p.p.)."""
    import openpyxl
    livro = openpyxl.load_workbook(io.BytesIO(conteudo), read_only=True, data_only=True)
    try:
        folha = livro[livro.sheetnames[0]]
        colunas: dict[str, int] = {}
        saida: dict[str, dict[date, float]] = {"LATINO": {}, "Paraguay": {}}
        for linha in folha.iter_rows(values_only=True):
            if not colunas:
                nomes = [str(c).strip() if c is not None else "" for c in linha]
                if "Fecha" in nomes and "LATINO" in nomes and "Paraguay" in nomes:
                    colunas = {"LATINO": nomes.index("LATINO"), "Paraguay": nomes.index("Paraguay")}
                continue
            dia = linha[0]
            if isinstance(dia, datetime):
                dia = dia.date()
            if not isinstance(dia, date):
                continue
            for nome, i in colunas.items():
                valor = linha[i] if i < len(linha) else None
                if isinstance(valor, (int, float)) and not isinstance(valor, bool) and 0 < valor < 100:
                    saida[nome][dia] = float(valor)
    finally:
        livro.close()
    if not colunas or not saida["LATINO"]:
        raise ValueError("a planilha do EMBI não tem as colunas Fecha, LATINO e Paraguay")
    return saida


def ler_fmi(t: str) -> dict[date, float]:
    saida: dict[date, float] = {}
    for linha in csv.DictReader(io.StringIO(t)):
        m = re.fullmatch(r"(\d{4})-M(\d{2})", (linha.get("TIME_PERIOD") or "").strip())
        if not m or (linha.get("FREQUENCY") or "M").strip() not in ("M", ""):
            continue
        try:
            saida[fim_do_mes(int(m.group(1)), int(m.group(2)))] = float(linha.get("OBS_VALUE"))
        except (TypeError, ValueError):
            continue
    if not saida:
        raise ValueError("a resposta do FMI veio sem observações mensais")
    return saida


def ler_banco_mundial(t: str) -> dict[date, float]:
    j = json.loads(t)
    saida: dict[date, float] = {}
    for item in (j[1] if isinstance(j, list) and len(j) > 1 and j[1] else []):
        m = re.fullmatch(r"(\d{4})M(\d{2})", str(item.get("date", "")))
        if m and isinstance(item.get("value"), (int, float)):
            saida[fim_do_mes(int(m.group(1)), int(m.group(2)))] = float(item["value"])
    if not saida:
        raise ValueError("a resposta do Banco Mundial veio sem observações mensais")
    return saida


_MESES_ES = {"enero": 1, "febrero": 2, "marzo": 3, "abril": 4, "mayo": 5, "junio": 6, "julio": 7, "agosto": 8,
             "septiembre": 9, "setiembre": 9, "octubre": 10, "noviembre": 11, "diciembre": 12}


def ler_cepal(dados: str, dimensoes: str, pais: str = "PRY") -> dict[date, float]:
    anos: dict[int, int] = {}
    meses: dict[int, int] = {}
    chave_ano = chave_mes = ""
    for dim in json.loads(dimensoes)["body"]["dimensions"]:
        nomes = {m["id"]: str(m["name"]).strip() for m in dim["members"]}
        if sum(1 for n in nomes.values() if re.fullmatch(r"\d{4}", n)) > len(nomes) / 2:
            anos, chave_ano = {i: int(n) for i, n in nomes.items() if re.fullmatch(r"\d{4}", n)}, f"dim_{dim['id']}"
        elif sum(1 for n in nomes.values() if n.lower() in _MESES_ES) >= 12:
            meses, chave_mes = {i: _MESES_ES[n.lower()] for i, n in nomes.items() if n.lower() in _MESES_ES}, f"dim_{dim['id']}"
    if not anos or not meses:
        raise ValueError("as dimensões da CEPALSTAT não trazem ano e mês")
    saida: dict[date, float] = {}
    for r in json.loads(dados)["body"]["data"]:
        if r.get("iso3") != pais or r.get(chave_ano) not in anos or r.get(chave_mes) not in meses:
            continue
        try:
            saida[fim_do_mes(anos[r[chave_ano]], meses[r[chave_mes]])] = float(r["value"])
        except (TypeError, ValueError):
            continue
    if not saida:
        raise ValueError(f"a CEPALSTAT veio sem dados mensais de {pais}")
    return saida


# ------------------------------------------------------------------ BCP

def num_es(s: str) -> float | None:
    s = (s or "").strip()
    if not s or s.upper() == "ND":
        return None
    try:
        v = float(s.replace(".", "").replace(",", "."))
    except ValueError:
        return None
    return v if 1000 < v < 20000 else None


def ler_matriz_anual(pagina: str, ano: int) -> dict[date, float]:
    """Tabelas anuais do BCP (dia 1–31 × ENE…DIC). Vale para monedas-historica e para referencial-fluctuante/anual."""
    tabelas = re.findall(r"<table[^>]*>(.*?)</table>", pagina, re.S | re.I)
    alvo = next((t for t in tabelas if re.search(r">\s*ENE\s*<", t, re.I)), None)
    if alvo is None:
        raise ValueError(f"tabela anual {ano} não encontrada")
    out: dict[date, float] = {}
    for linha in re.findall(r"<tr[^>]*>(.*?)</tr>", alvo, re.S | re.I):
        cel = [_html.unescape(re.sub(r"<[^>]+>", "", c)).strip() for c in re.findall(r"<t[hd][^>]*>(.*?)</t[hd]>", linha, re.S | re.I)]
        if len(cel) < 13 or not cel[0].isdigit():
            continue
        for mes in range(1, 13):
            v = num_es(cel[mes])
            if v is None:
                continue
            try:
                out[date(ano, mes, int(cel[0]))] = v
            except ValueError:
                pass
    return out


def referencial(anos_desde: int = 2001, guardado: dict[str, float] | None = None, so_recentes: bool = False) -> dict[date, float]:
    """Monta o referencial da seção 2.1. Com `so_recentes`, rebaixa só o ano corrente (e o anterior em janeiro) e mantém o resto
    do `guardado`."""
    hoje = date.today()
    anos_cli = range(2012, hoje.year + 1)
    anos_ib = range(anos_desde, 2013)
    if so_recentes and guardado:
        manter = {date.fromisoformat(d): v for d, v in guardado.items()}
        anos_cli = [a for a in anos_cli if a >= hoje.year - (1 if hoje.month == 1 else 0)]
        anos_ib = []
    else:
        manter = {}
    compra, venda, ib = {}, {}, {}
    for a in anos_cli:
        compra.update(ler_matriz_anual(texto(f"{BCP}/referencial-fluctuante/anual?anho={a}"), a)); time.sleep(1.2)
        venda.update(ler_matriz_anual(texto(f"{BCP}/referencial-fluctuante/anual?anho={a}&tipoOperacion=venta"), a)); time.sleep(1.2)
    for a in anos_ib:
        ib.update(ler_matriz_anual(texto(f"{BCP}/monedas-historica?anho={a}&moneda=USD"), a)); time.sleep(1.2)
    out = dict(manter)
    # interbancário com o dia de atraso desfeito: o valor publicado no dia útil seguinte é o do dia
    dias_ib = sorted(ib)
    for d0, d1 in zip(dias_ib, dias_ib[1:]):
        if d0 < CORTE_REF:
            out[d0] = ib[d1]
    for d in compra:
        if d >= CORTE_REF and d in venda:
            out[d] = round((compra[d] + venda[d]) / 2, 2)
    return out


def referencial_da_ponte(ponte: str) -> dict[date, float]:
    """Dias recentes pela ponte pública do painel: referencial = (compra + venda acumulado) ÷ 2 do último corte do dia, só para
    dias com o corte das 13:00 (pregão fechado)."""
    j = json.loads(texto(ponte + ("&" if "?" in ponte else "?") + "publico=cambio", tempo=60))
    cab = j.get("cab") or []
    ix = {c: i for i, c in enumerate(cab)}
    por_dia: dict[date, tuple[str, float]] = {}
    for l in j.get("linhas") or []:
        try:
            dd, mm, aa = str(l[ix["data"]]).split("/")
            d = date(int(aa), int(mm), int(dd))
            hora = str(l[ix["hora_corte"]])
            c, v = float(l[ix["compra_acumulado"]]), float(l[ix["venda_acumulado"]])
        except (KeyError, ValueError, TypeError):
            continue
        if c > 1000 and v > 1000 and (d not in por_dia or hora > por_dia[d][0]):
            por_dia[d] = (hora, round((c + v) / 2, 2))
    return {d: v for d, (h, v) in por_dia.items() if h >= "13:00"}


# ------------------------------------------------------------------ séries externas

def _fred(codigo: str, desde: date, mensal: bool = False) -> dict[date, float]:
    return ler_fred(texto(f"https://fred.stlouisfed.org/graph/fredgraph.csv?id={codigo}&cosd={desde.isoformat()}", tempo=90), mensal)


def _sgs(numero: int, desde: date) -> dict[date, float]:
    out: dict[date, float] = {}
    ini, hoje = desde, date.today()
    while ini <= hoje:
        fim = min(hoje, date(ini.year + 4, 12, 31))       # pedidos de até 5 anos (o limite da API é 10)
        out.update(ler_sgs(texto(f"https://api.bcb.gov.br/dados/serie/bcdata.sgs.{numero}/dados?formato=json"
                                 f"&dataInicial={ini.strftime('%d/%m/%Y')}&dataFinal={fim.strftime('%d/%m/%Y')}")))
        ini = fim + timedelta(days=1)
    return out


def emendar(nova: dict[date, float], velha: dict[date, float]) -> dict[date, float]:
    """Antes do começo da `nova`, a `velha` levada ao nível da nova no primeiro dia comum (emenda pelos retornos)."""
    if not nova or not velha:
        return dict(nova or velha)
    ini = min(nova)
    comum = sorted(d for d in velha if d >= ini and d in nova)
    if not comum:
        return dict(nova)
    f = nova[comum[0]] / velha[comum[0]]
    out = {d: v * f for d, v in velha.items() if d < ini}
    out.update(nova)
    return out


def externas(desde: date = INICIO) -> tuple[dict[str, dict[date, float]], dict[str, str]]:
    """Todas as séries de fora. Devolve (séries, falhas). Série que falha fica vazia: o sinal entra como zero (seção 2.3)."""
    s: dict[str, dict[date, float]] = {}
    falhas: dict[str, str] = {}

    def tentar(nome, f):
        try:
            s[nome] = f()
            print(f"  {nome}: {len(s[nome])} pontos, {min(s[nome])} a {max(s[nome])}")
        except Exception as e:                     # noqa: BLE001
            s[nome] = {}
            falhas[nome] = str(e)[:200]
            print(f"  {nome}: FALHOU {e}", file=sys.stderr)

    def brl():
        try:
            s = _sgs(1, desde)
            if len(s) > 3000:
                return s
            raise ValueError(f"PTAX curta ({len(s)} dias)")
        except Exception as e:                     # noqa: BLE001
            print("  PTAX falhou, uso o FRED (DEXBZUS, a fonte do estudo):", e, file=sys.stderr)
            return _fred("DEXBZUS", desde)
    tentar("brl", brl)
    tentar("dem", lambda: emendar(_fred("DTWEXEMEGS", desde), _fred("DTWEXO", desde)))
    tentar("ust10", lambda: _fred("DGS10", desde))
    tentar("vix", lambda: ler_cboe(texto("https://cdn.cboe.com/api/global/us_indices/daily_prices/VIX_History.csv")))
    tentar("sp500", lambda: ler_cboe(texto("https://cdn.cboe.com/api/global/us_indices/daily_prices/SPX_History.csv")))
    embi = {}
    try:
        embi = ler_embi(baixar("https://cdn.bancentral.gov.do/documents/entorno-internacional/documents/Serie_Historica_Spread_del_EMBI.xlsx"))
    except Exception as e:                         # noqa: BLE001
        falhas["embi"] = str(e)[:200]
    tentar("embl", lambda: embi["LATINO"])
    tentar("embpy", lambda: embi["Paraguay"])
    tentar("cpi_py", lambda: ler_fmi(texto("https://api.imf.org/external/sdmx/2.1/data/IMF.STA,CPI/PRY.CPI._T.IX.M?startPeriod=2000&detail=dataonly",
                                           cabecalhos={"Accept": "application/vnd.sdmx.data+csv;version=1.0.0"})))
    tentar("cpi_us", lambda: _fred("CPIAUCSL", desde, mensal=True))
    tentar("fed", lambda: _fred("FEDFUNDS", desde, mensal=True))
    base_cepal = "https://api-cepalstat.cepal.org/cepalstat/api/v1/indicator/1206/"
    tentar("tpm", lambda: ler_cepal(texto(base_cepal + "data?format=json"), texto(base_cepal + "dimensions?format=json&lang=es")))
    tentar("reservas", lambda: ler_banco_mundial(texto("https://api.worldbank.org/v2/country/PRY/indicator/TOTRESV?source=15&format=json"
                                                       f"&per_page=1000&frequency=M&date=2000M01:{date.today().year + 1}M12")))
    # ajustes à mão (a CEPAL publica o juro do BCP com meses de atraso): tools/cambio_v2/ajustes.json
    try:
        import os
        with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "ajustes.json"), encoding="utf-8") as f:
            aj = json.load(f)
        for nome, pontos in aj.items():
            if nome.startswith("_"):
                continue
            s.setdefault(nome, {}).update({date.fromisoformat(d): float(v) for d, v in pontos.items()})
    except FileNotFoundError:
        pass
    return s, falhas


def para_json(s: dict[date, float]) -> dict[str, float]:
    return {d.isoformat(): v for d, v in sorted(s.items())}


def de_json(s: dict[str, float]) -> dict[date, float]:
    return {date.fromisoformat(d): float(v) for d, v in s.items()}
