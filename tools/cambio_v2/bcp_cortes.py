"""Cortes de 30 minutos do BCP (referencial flutuante de clientes e interbancário), para os módulos B e C do modelo v2.

Leitores copiados do dolar-radar (servidor/dolarradar/coleta/bcp.py), com urllib no lugar do httpx:

  · /webapps/web/cotizacion/referencial-fluctuante                   GET = último pregão; POST fecha=dd/mm/aaaa = um dia
  · /webapps/web/cotizacion/referencial-fluctuante-interbancario?fecha=dd/mm/aaaa

Se o BCP não atender, a alternativa é a ponte pública do painel (?publico=cambio: os últimos 40 cortes de clientes da
planilha "Câmbio BCP USD-PYG intradiário", sem o interbancário; o modelo repete o último interbancário conhecido).

Linhas no formato do arquivo do estudo (bcp_intradiario_2016-2026.csv): data, hora_corte, compra_corte, venda_corte,
compra_acumulado, venda_acumulado, corte_sem_negocios, interbancario_corte, interbancario_acumulado,
interbancario_sem_negocios.
"""
from __future__ import annotations

import json
import re
import time
import urllib.parse
import urllib.request
from datetime import date

BASE = "https://www.bcp.gov.py/webapps/web/cotizacion"
URL_INTRADIA = BASE + "/referencial-fluctuante"
URL_IB = BASE + "/referencial-fluctuante-interbancario?fecha={fecha}"
AGENTE = "Mozilla/5.0 (painel Mercado do Boi da Ypoti; robo de cotacoes, 1 pedido por hora)"
MINIMO, MAXIMO = 1000.0, 20000.0
COLUNAS = ["data", "hora_corte", "compra_corte", "venda_corte", "compra_acumulado", "venda_acumulado", "corte_sem_negocios",
           "interbancario_corte", "interbancario_acumulado", "interbancario_sem_negocios"]
MESES = {"enero": 1, "febrero": 2, "marzo": 3, "abril": 4, "mayo": 5, "junio": 6, "julio": 7, "agosto": 8,
         "septiembre": 9, "setiembre": 9, "octubre": 10, "noviembre": 11, "diciembre": 12}


class PaginaInesperada(Exception):
    pass


def pedir(url: str, dados: dict | None = None, tempo: int = 40, tentativas: int = 2) -> str:
    corpo = urllib.parse.urlencode(dados).encode() if dados else None
    ultimo = None
    for i in range(tentativas):
        try:
            req = urllib.request.Request(url, data=corpo, headers={"User-Agent": AGENTE, "Accept-Language": "es-PY,es;q=0.9"})
            with urllib.request.urlopen(req, timeout=tempo) as r:
                return r.read().decode("utf-8", "replace")
        except Exception as e:                         # noqa: BLE001
            ultimo = e
            time.sleep(2 * (i + 1))
    raise ultimo


def numero(texto) -> float | None:
    """"6.438,80" → 6438.8. "ND" ou vazio → None."""
    if texto is None:
        return None
    s = re.sub(r"[^\d.,-]", "", str(texto))
    if not s or not re.search(r"\d", s):
        return None
    if "," in s:
        s = s.replace(".", "").replace(",", ".")
    elif s.count(".") >= 1 and all(len(p) == 3 for p in s.split(".")[1:]):
        s = s.replace(".", "")
    try:
        return round(float(s), 2)
    except ValueError:
        return None


def _valido(n) -> bool:
    return n is not None and MINIMO < n < MAXIMO


def _limpo(html: str) -> str:
    t = re.sub(r"<script[\s\S]*?</script>|<style[\s\S]*?</style>|<!--[\s\S]*?-->", " ", html, flags=re.I)
    t = re.sub(r"<[^>]+>", " ", t)
    for a, b in (("&nbsp;", " "), ("&oacute;", "ó"), ("&iacute;", "í"), ("&aacute;", "á"), ("&eacute;", "é"),
                 ("&uacute;", "ú"), ("&ntilde;", "ñ"), ("&amp;", "&")):
        t = t.replace(a, b)
    return re.sub(r"\s+", " ", t).strip()


def _linhas(html: str) -> list[list[str]]:
    saida = []
    for tr in re.findall(r"<tr[\s\S]*?</tr>", html, flags=re.I):
        c = [_limpo(x) for x in re.findall(r"<t[dh][\s\S]*?</t[dh]>", tr, flags=re.I)]
        if c:
            saida.append(c)
    return saida


def _dia(html: str) -> date:
    m = re.search(r"COTIZACIONES\s+DEL\s+(\d{1,2})\s+DE\s+([A-Za-zÁÉÍÓÚáéíóúñÑ]+)\s+DE\s+(\d{4})", _limpo(html), flags=re.I)
    if not m or m.group(2).lower() not in MESES:
        raise PaginaInesperada("sem o título 'COTIZACIONES DEL … DE …'")
    return date(int(m.group(3)), MESES[m.group(2).lower()], int(m.group(1)))


def ler_intradia(html: str) -> tuple[date, list[dict], tuple | None]:
    """A tabela do pregão de clientes. Colunas: hora · acumulado compra · acumulado venda · corte compra · corte venda.
    Devolve (dia, cortes, fechamento da véspera (compra, venda) da linha "(*)Prom.")."""
    dia = _dia(html)
    cortes, anterior = [], None
    for c in _linhas(html):
        rot = c[0].strip()
        h = re.fullmatch(r"(\d{1,2}):(\d{2})", rot)
        if h and len(c) >= 5:
            ca, va, co, ve = (numero(x) for x in c[1:5])
            if _valido(co) and _valido(ve):
                cortes.append({"hora": f"{int(h.group(1)):02d}:{h.group(2)}", "compra": co, "venda": ve,
                               "compra_acum": ca if _valido(ca) else None, "venda_acum": va if _valido(va) else None})
        elif re.search(r"Prom\.", rot, flags=re.I) and len(c) >= 5:
            co, ve = numero(c[3]), numero(c[4])
            if _valido(co) and _valido(ve):
                anterior = (co, ve)
    cortes.sort(key=lambda k: k["hora"])
    antes = anterior
    for k in cortes:                                   # corte que repete o anterior = sem negócios (regra da planilha)
        k["sn"] = int(antes is not None and (k["compra"], k["venda"]) == antes)
        antes = (k["compra"], k["venda"])
    return dia, cortes, anterior


def ler_ib(html: str) -> tuple[date, dict[str, tuple]]:
    """A tabela do interbancário: hora → (acumulado ou None, corte)."""
    dia = _dia(html)
    saida = {}
    for c in _linhas(html):
        h = re.fullmatch(r"(\d{1,2}):(\d{2})", c[0].strip())
        if not h:
            continue
        nums = [n for n in (numero(x) for x in c[1:]) if n is not None]
        chave = f"{int(h.group(1)):02d}:{h.group(2)}"
        if len(nums) >= 2 and _valido(nums[1]):
            saida[chave] = (nums[0] if _valido(nums[0]) else None, nums[1])
        elif len(nums) == 1 and _valido(nums[0]):
            saida[chave] = (None, nums[0])
    return dia, saida


def pregao(dia: date | None = None) -> tuple[date | None, list[dict]]:
    """Os cortes de um dia (ou do último pregão) já no formato do arquivo do estudo, com o interbancário quando a página
    dele responde. Dia sem publicação (feriado) devolve lista vazia."""
    html = pedir(URL_INTRADIA) if dia is None else pedir(URL_INTRADIA, {"fecha": dia.strftime("%d/%m/%Y")})
    lido, cortes, _ = ler_intradia(html)
    if dia is not None and lido != dia:
        return dia, []
    ib = {}
    if cortes:
        try:
            d2, ib = ler_ib(pedir(URL_IB.format(fecha=lido.strftime("%d/%m/%Y"))))
            if d2 != lido:
                ib = {}
        except Exception:                              # noqa: BLE001 (o interbancário é opcional)
            ib = {}
    linhas, ib_ant = [], None
    for k in cortes:
        a, v = ib.get(k["hora"], (None, None))
        linhas.append({"data": lido.isoformat(), "hora_corte": k["hora"], "compra_corte": k["compra"], "venda_corte": k["venda"],
                       "compra_acumulado": k["compra_acum"], "venda_acumulado": k["venda_acum"], "corte_sem_negocios": k["sn"],
                       "interbancario_corte": v, "interbancario_acumulado": a,
                       "interbancario_sem_negocios": int(v is not None and v == ib_ant)})
        ib_ant = v if v is not None else ib_ant
    return lido, linhas


def da_ponte(url: str) -> list[dict]:
    """Os últimos cortes de clientes pela ponte pública do painel (sem interbancário)."""
    j = json.loads(pedir(url + ("&" if "?" in url else "?") + "publico=cambio", tempo=60))
    cab = j.get("cab") or []
    saida = []
    for r in j.get("linhas") or []:
        d = dict(zip(cab, r))
        s = str(d.get("data") or "").strip()
        m = re.fullmatch(r"(\d{1,2})/(\d{1,2})/(\d{4})", s)
        try:
            dia = date(int(m.group(3)), int(m.group(2)), int(m.group(1))) if m else date.fromisoformat(s[:10])
        except (ValueError, AttributeError):
            continue
        h = re.search(r"(\d{1,2}):(\d{2})", str(d.get("hora_corte") or ""))
        c, v = numero(d.get("compra_corte")), numero(d.get("venda_corte"))
        if not h or not _valido(c) or not _valido(v):
            continue
        ca, va = numero(d.get("compra_acumulado")), numero(d.get("venda_acumulado"))
        sn = str(d.get("corte_sem_negocios") or "").strip().upper()
        saida.append({"data": dia.isoformat(), "hora_corte": f"{int(h.group(1)):02d}:{h.group(2)}", "compra_corte": c,
                      "venda_corte": v, "compra_acumulado": ca if _valido(ca) else None,
                      "venda_acumulado": va if _valido(va) else None, "corte_sem_negocios": int(sn in ("1", "S", "SI", "SÍ", "TRUE")),
                      "interbancario_corte": None, "interbancario_acumulado": None, "interbancario_sem_negocios": None})
    return saida
