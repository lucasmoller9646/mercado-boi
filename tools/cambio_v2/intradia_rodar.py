#!/usr/bin/env python3
"""Robô intradiário do câmbio (módulos B e C do modelo v2, seções 4 e 5 da regra de negócio), de hora em hora no pregão.

  1. junta os cortes de 30 minutos: o histórico do estudo (data/v2/bcp_intradiario_2016-2026.csv.gz), os cortes que o
     robô já guardou no ramo "intradia" (cortes_novos.csv) e os de hoje lidos no BCP (ou, se o BCP não atender, na ponte
     pública do painel, sem o interbancário);
  2. módulo C: ridge + random forest + rede neural para 30 min, 1, 2, 3, 6 e 12 horas de pregão (1, 2, 4, 6, 12 e 24
     cortes), com mid, compra e venda; os modelos são reestimados nas mesmas datas do estudo (ridge a cada 63 pregões,
     floresta e rede a cada 126), contadas a partir do primeiro corte da base, sem guardar modelo entre as rodadas;
  3. módulo B: o referencial do próximo pregão (random forest + seis redes), também nas datas de reestimação do estudo;
  4. registro: cada projeção do módulo C fica em registro_intradia.csv; o ganho das últimas 2.000 de 30 minutos decide a
     regra 5.6 (abaixo de 5%, só faixa) e dá o acerto recente de cada prazo. Na primeira rodada o registro é preenchido
     para trás com o mesmo procedimento (cada corte com os modelos que existiam nele);
  5. análise técnica do intradiário: os sinais do modelo no último corte, o que cada um soma na projeção de 30 minutos e
     de 3 horas (ridge), e o IFR e as bandas de Bollinger dos cortes como contexto.

Uso:  python3 tools/cambio_v2/intradia_rodar.py --pasta DIR [--sem-coleta]
      DIR recebe intradia.json e guarda cortes_novos.csv e registro_intradia.csv (o conteúdo do ramo "intradia").
"""
from __future__ import annotations

import argparse
import json
import math
import os
import sys
import time
import warnings
from datetime import date, datetime, timedelta, timezone

import numpy as np
import pandas as pd

warnings.filterwarnings("ignore")
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import amanha as B         # noqa: E402
import bcp_cortes as BC    # noqa: E402
import intradia as C       # noqa: E402

RAIZ = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
ARQ_BASE = os.path.join(RAIZ, "data", "v2", "bcp_intradiario_2016-2026.csv.gz")
ARQ_REF = os.path.join(RAIZ, "data", "v2", "referencial.json")
ARQ_EXT = os.path.join(RAIZ, "data", "v2", "externas_curtas.json")
PONTE = os.environ.get("PONTE_BCP", "https://script.google.com/macros/s/AKfycbwEXPbndqKzwWjeixsmZdqk0Q07u_r7-qxFsQwuzc6Dbz72rT3lnpwl6K7wjWj2qsX9/exec")
FUSO = timezone(timedelta(hours=-3))          # Assunção (UTC−3 o ano todo desde outubro de 2024)
N_REGISTRO = 2000
PASSO_R, PASSO_F = 9 * C.RIDGE_PASSO, 9 * C.RF_PASSO

NOMES = {
    "g_acum": "Corte contra o acumulado do dia", "g_ema3": "Corte contra a média de 3 cortes",
    "g_ema9": "Corte contra a média de 9 cortes", "g_ema45": "Corte contra a média de 45 cortes",
    "r1": "Último movimento (30 min)", "r2": "Movimento anterior", "r3": "Movimento de 1h30 atrás",
    "g_ib": "Clientes contra o interbancário", "hs": "Meio-spread do corte", "sn": "Corte sem negócios",
    "g_c": "Compra contra a compra acumulada", "g_v": "Venda contra a venda acumulada",
    "ret_dia": "Dia até agora contra o referencial anterior", "tend_d": "Tendência diária (10 contra 50 pregões)",
    "mom5d": "Variação de 5 pregões", "mom20d": "Variação de 20 pregões", "brl1d": "Real brasileiro no último dia",
    "brl5d": "Real brasileiro em 5 dias", "vol": "Volatilidade de 30 min", "hora": "Hora do dia",
}


def log(*a):
    print(*a, flush=True)


# ------------------------------------------------------------------ cortes

def ler_csv(caminho: str) -> pd.DataFrame:
    if not caminho or not os.path.exists(caminho):
        return pd.DataFrame(columns=BC.COLUNAS)
    df = pd.read_csv(caminho, dtype={"data": str, "hora_corte": str})
    return df[[c for c in BC.COLUNAS if c in df.columns]]


def juntar(*partes: pd.DataFrame) -> pd.DataFrame:
    partes = [p for p in partes if p is not None and len(p)]
    df = pd.concat(partes, ignore_index=True) if partes else pd.DataFrame(columns=BC.COLUNAS)
    df["data"] = df["data"].astype(str).str[:10]
    df = df.drop_duplicates(subset=["data", "hora_corte"], keep="last")
    return df.sort_values(["data", "hora_corte"]).reset_index(drop=True)


def coletar(ultimo_dia: date, hoje: date) -> tuple[pd.DataFrame, str, list[str]]:
    """Os cortes de hoje e dos dias úteis que faltam desde `ultimo_dia` (até 15), no BCP; se ele não atende, na ponte."""
    falhas, linhas = [], []
    try:
        lido, novos = BC.pregao(None)
        linhas += novos
        log(f"  BCP: pregão de {lido}, {len(novos)} cortes" + ("" if any(n['interbancario_corte'] for n in novos) else " (sem interbancário)"))
        d = ultimo_dia + timedelta(days=1)
        faltam = []
        while d < (lido or hoje) and len(faltam) < 15:
            if d.weekday() < 5:
                faltam.append(d)
            d += timedelta(days=1)
        for d in faltam:
            time.sleep(1.5)
            try:
                _, l = BC.pregao(d)
                linhas += l
                log(f"  BCP: {d}, {len(l)} cortes")
            except Exception as e:                 # noqa: BLE001
                falhas.append(f"BCP {d}: {str(e)[:120]}")
        return pd.DataFrame(linhas, columns=BC.COLUNAS), "bcp", falhas
    except Exception as e:                         # noqa: BLE001
        falhas.append(f"BCP: {str(e)[:160]}")
        log("  BCP falhou:", e)
    try:
        l = BC.da_ponte(PONTE)
        log(f"  ponte: {len(l)} cortes")
        return pd.DataFrame(l, columns=BC.COLUNAS), "ponte", falhas
    except Exception as e:                         # noqa: BLE001
        falhas.append(f"ponte: {str(e)[:160]}")
        log("  ponte falhou:", e)
    return pd.DataFrame(columns=BC.COLUNAS), "arquivo", falhas


def tabela(df: pd.DataFrame) -> pd.DataFrame:
    """Os cortes úteis (09:00 a 13:00) com as colunas dos módulos B e C (dolar-radar: modelo/v2/dados.py, cortes)."""
    b = df[df.hora_corte.isin(C.HORAS)].copy()
    b = b.rename(columns={"hora_corte": "hora", "corte_sem_negocios": "sn"})
    b["data"] = pd.to_datetime(b["data"])
    b = b.sort_values(["data", "hora"]).reset_index(drop=True)
    for c in ("compra_corte", "venda_corte", "compra_acumulado", "venda_acumulado", "interbancario_corte"):
        b[c] = pd.to_numeric(b[c], errors="coerce")
        b.loc[b[c] <= 0, c] = np.nan
        b[c] = b[c].ffill()
    b["sn"] = pd.to_numeric(b["sn"], errors="coerce").fillna(0.0).astype(float)
    b["k"] = b["hora"].map({h: i for i, h in enumerate(C.HORAS)}).astype(int)
    b["mid"] = (b.compra_corte + b.venda_corte) / 2.0
    b["mida"] = (b.compra_acumulado + b.venda_acumulado) / 2.0
    b["hs"] = 1e4 * (b.venda_corte - b.compra_corte) / b.mid / 2.0
    return b[["data", "hora", "k", "compra_corte", "venda_corte", "compra_acumulado", "venda_acumulado",
              "interbancario_corte", "sn", "mid", "mida", "hs"]]


# ------------------------------------------------------------------ referencial e séries de fora

def referencial(b: pd.DataFrame) -> pd.Series:
    """O referencial diário publicado (data/v2/referencial.json, do robô do câmbio v2) e, para os pregões fechados que ele
    ainda não tem, a média de compra e venda acumuladas do corte das 13:00 (o mesmo número do "Cierre")."""
    with open(ARQ_REF, encoding="utf-8") as f:
        s = json.load(f)["serie"]
    ref = pd.Series({pd.Timestamp(d): float(v) for d, v in s.items()}).sort_index()
    fech = b[(b.hora == "13:00")].dropna(subset=["mida"])
    extra = {d: float(m) for d, m in zip(fech.data, fech.mida) if d not in ref.index and d > ref.index[-1]}
    if extra:
        ref = pd.concat([ref, pd.Series(extra)]).sort_index()
    return ref


def externas() -> pd.DataFrame:
    with open(ARQ_EXT, encoding="utf-8") as f:
        s = json.load(f)["series"]
    XD = pd.DataFrame({n: pd.Series({pd.Timestamp(d): float(v) for d, v in pts.items()}) for n, pts in s.items()})
    return XD.sort_index()


# ------------------------------------------------------------------ módulo C com as datas de reestimação do estudo

def ajustar(X: np.ndarray, Y: dict, tr_ridge: int, tr_floresta: int, cache: dict) -> C.Modelos:
    """Os modelos que existiam com `tr_ridge` cortes na base (ridges) e `tr_floresta` cortes (floresta e rede). O cache
    guarda cada estimação pela sua base, para o preenchimento do registro não refazer a mesma floresta."""
    if ("r", tr_ridge) not in cache:
        r = {}
        for alvo_, ys in Y.items():
            for k in C.KS:
                tr = C.treino(X[:tr_ridge], ys[k][:tr_ridge], tr_ridge - 1, k)
                if len(tr) >= C.MIN_LINHAS:
                    r[(alvo_, k)] = C.mqo_ridge(X[tr], ys[k][tr])
        cache[("r", tr_ridge)] = r
    if ("f", tr_floresta) not in cache:
        rf, nn = {}, {}
        for k in C.KS:
            y = Y["mid"][k]
            tr = C.treino(X[:tr_floresta], y[:tr_floresta], tr_floresta - 1, k)
            if len(tr) >= C.MIN_LINHAS:
                rf[k] = C.aj_rf(X[tr], y[tr])
                nn[k] = C.aj_nn(X[tr], y[tr])
        cache[("f", tr_floresta)] = (rf, nn)
    mod = C.Modelos()
    mod.ridge = cache[("r", tr_ridge)]
    mod.rf, mod.nn = cache[("f", tr_floresta)]
    mod.ridge_em, mod.rf_em, mod.nn_em = tr_ridge, tr_floresta, tr_floresta
    return mod


def fronteiras(t: int) -> tuple[int, int]:
    """As bases de reestimação em vigor no corte de índice t (que já é conhecido: a base tem t + 1 cortes)."""
    n = t + 1
    return n - n % PASSO_R, n - n % PASSO_F


def prever_linhas(X: np.ndarray, mod: C.Modelos, linhas: np.ndarray) -> dict[int, np.ndarray]:
    saida = {}
    for k in C.KS:
        partes = []
        if ("mid", k) in mod.ridge:
            partes.append(C.pv_ridge(mod.ridge[("mid", k)], X[linhas]))
        if k in mod.rf:
            partes.append(mod.rf[k].predict(X[linhas]))
        if k in mod.nn:
            partes.append(C.pv_nn(mod.nn[k], X[linhas]))
        if partes:
            saida[k] = np.mean(partes, 0)
    return saida


def chave_corte(b: pd.DataFrame, i: int) -> str:
    return f"{b.data.iloc[i].date().isoformat()}T{b.hora.iloc[i]}"


def registrar(b, X, Y, reg: pd.DataFrame, cache: dict) -> pd.DataFrame:
    """Completa o registro com as projeções de 30 min a 12 h de cada corte que ainda não tem (no máximo os últimos
    N_REGISTRO + 24), cada uma com os modelos em vigor naquele corte."""
    T = len(X)
    feitas = set(reg.origem) if len(reg) else set()
    ini = max(0, T - N_REGISTRO - 24)
    faltam = [i for i in range(ini, T) if chave_corte(b, i) not in feitas and not np.isnan(X[i]).any()]
    if not faltam:
        return reg
    grupos: dict[tuple[int, int], list[int]] = {}
    for i in faltam:
        grupos.setdefault(fronteiras(i), []).append(i)
    novas = []
    for (fr, ff), idx in sorted(grupos.items()):
        log(f"  registro: {len(idx)} cortes com a base de {fr} (ridge) e {ff} (floresta e rede)")
        mod = ajustar(X, Y, fr, ff, cache)
        p = prever_linhas(X, mod, np.array(idx))
        for k, v in p.items():
            for i, f in zip(idx, v):
                novas.append((chave_corte(b, i), k, round(float(f), 2)))
    reg = pd.concat([reg, pd.DataFrame(novas, columns=["origem", "k", "prev"])], ignore_index=True)
    return reg.drop_duplicates(["origem", "k"], keep="last").sort_values(["origem", "k"]).reset_index(drop=True)


def qualidade(b, Y, reg: pd.DataFrame) -> dict[int, dict]:
    """Ganho sobre "repete o corte atual" (1 − EQM/EQM do zero) e acerto da direção, nas últimas N_REGISTRO vencidas."""
    pos = {chave_corte(b, i): i for i in range(len(b))}
    saida = {}
    for k in C.KS:
        r = reg[reg.k == k]
        ys, fs = [], []
        for o, f in zip(r.origem, r.prev):
            i = pos.get(o)
            if i is None:
                continue
            y = Y["mid"][k][i]
            if np.isfinite(y):
                ys.append(y)
                fs.append(f)
        ys, fs = np.array(ys[-N_REGISTRO:]), np.array(fs[-N_REGISTRO:])
        if len(ys) < 50:
            saida[k] = {"vencidas": int(len(ys)), "ganho": None, "acerto": None}
            continue
        ganho = 100.0 * (1 - float(((ys - fs) ** 2).sum()) / float((ys ** 2).sum()))
        m = (ys != 0) & (fs != 0)
        acerto = 100.0 * float(np.mean(np.sign(ys[m]) == np.sign(fs[m]))) if m.any() else None
        saida[k] = {"vencidas": int(len(ys)), "ganho": round(ganho, 1), "acerto": None if acerto is None else round(acerto, 1)}
    return saida


# ------------------------------------------------------------------ análise técnica do intradiário

def contribuicoes(mod: C.Modelos, X: np.ndarray, cols: list[str], k: int) -> list[dict]:
    """O que cada sinal soma na projeção do ridge de mid (bps): beta × sinal padronizado. As horas viram um item só."""
    par = mod.ridge.get(("mid", k))
    if not par:
        return []
    m, s, my, beta = par
    z = (X[-1] - m) / s
    c = beta * z
    soma = {}
    for nome, v in zip(cols, c):
        chave = "hora" if nome.startswith("k") and nome[1:].isdigit() else nome
        soma[chave] = soma.get(chave, 0.0) + float(v)
    itens = sorted(soma.items(), key=lambda kv: -abs(kv[1]))
    return [{"sinal": n, "nome": NOMES.get(n, n), "bps": round(v, 1)} for n, v in itens]


def tecnica(b: pd.DataFrame, X: np.ndarray, cols: list[str], mod: C.Modelos) -> dict:
    x = dict(zip(cols, X[-1]))
    hist = pd.DataFrame(X[-9 * 250:], columns=cols)          # um ano de cortes para dizer o que é normal
    sinais = []
    for n in ("ret_dia", "g_acum", "g_ema3", "g_ema9", "g_ema45", "r1", "g_ib", "hs", "vol", "tend_d", "mom5d", "brl1d"):
        if n not in x or not np.isfinite(x[n]):
            continue
        h = hist[n].dropna()
        pct = float((h < x[n]).mean() * 100) if len(h) else None
        sinais.append({"sinal": n, "nome": NOMES[n], "bps": round(float(x[n]), 1), "percentil": None if pct is None else round(pct),
                       "mediana": round(float(h.median()), 1) if len(h) else None})
    mid = b.mid.values
    s = pd.Series(mid)
    d = s.diff()
    up = d.clip(lower=0).ewm(alpha=1 / 14, adjust=False).mean()
    dn = (-d.clip(upper=0)).ewm(alpha=1 / 14, adjust=False).mean()
    ifr = float(100 - 100 / (1 + up.iloc[-1] / dn.iloc[-1])) if dn.iloc[-1] > 0 else 100.0
    m20, s20 = s.rolling(20).mean().iloc[-1], s.rolling(20).std().iloc[-1]
    e9, e45 = s.ewm(span=9, adjust=False).mean().iloc[-1], s.ewm(span=45, adjust=False).mean().iloc[-1]
    return {"sinais": sinais,
            "contribuicoes": {C.ROTULO[k]: contribuicoes(mod, X, cols, k)[:8] for k in (1, 6)},
            "ifr14": round(ifr, 1),
            "bollinger": {"media": round(float(m20), 2), "sup": round(float(m20 + 2 * s20), 2), "inf": round(float(m20 - 2 * s20), 2),
                          "pct_b": round(float((mid[-1] - (m20 - 2 * s20)) / (4 * s20)) * 100, 1) if s20 > 0 else None},
            "ema9": round(float(e9), 2), "ema45": round(float(e45), 2)}


# ------------------------------------------------------------------ módulo B

def amanha(ref: pd.Series, XD: pd.DataFrame, b: pd.DataFrame) -> dict | None:
    px, F, yf = B.preparar(ref, XD, b)
    if F.empty or np.isnan(F.values[-1]).any():
        log("  módulo B: o último pregão ainda não tem todos os sinais")
        return None
    T = len(yf)
    tr_rf, tr_nn, tr_alfa = T - T % B.RF_PASSO, T - T % B.NN_PASSO, T - T % B.NN_TUNE

    def pares(tlim):
        tr = B.treino(F, yf, tlim - 1)
        return F.values[tr], yf[tr]

    mod = B.Modelos()
    Xa, ya = pares(tr_alfa)
    if len(ya) < B.MIN_PARES:
        return None
    mod.alfa = B.nn_escolher_alfa(Xa, ya, 1)
    Xr, yr = pares(tr_rf)
    mod.rf = B.rf_ajustar(Xr, yr)
    Xn, yn = pares(tr_nn)
    mod.nn = B.nn_ajustar(Xn, yn, mod.alfa, list(range(B.NN_SEMENTES)))
    p = B.prever(px, F, mod)
    if p:
        p["origem"] = px.index[-1].date().isoformat()
        p["referencial_origem"] = round(float(px.iloc[-1]), 2)
    return p


# ------------------------------------------------------------------ rodada

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--pasta", required=True)
    ap.add_argument("--sem-coleta", action="store_true")
    a = ap.parse_args()
    t0 = time.time()
    os.makedirs(a.pasta, exist_ok=True)
    arq_novos = os.path.join(a.pasta, "cortes_novos.csv")
    arq_reg = os.path.join(a.pasta, "registro_intradia.csv")
    agora = datetime.now(FUSO)

    base = ler_csv(ARQ_BASE)
    fim_base = base.data.max()
    novos = ler_csv(arq_novos)
    df = juntar(base, novos)
    fonte, falhas = "arquivo", []
    if not a.sem_coleta:
        log("cortes do BCP…")
        col, fonte, falhas = coletar(date.fromisoformat(df.data.max()), agora.date())
        df = juntar(df, col)
    novos = df[df.data > fim_base]
    novos.to_csv(arq_novos, index=False)
    log(f"  {len(df)} cortes, último {df.data.iloc[-1]} {df.hora_corte.iloc[-1]}; {len(novos)} depois do arquivo do estudo")

    b = tabela(df)
    ref = referencial(b)
    XD = externas()
    log(f"referencial até {ref.index[-1].date()}; real até {XD['brl'].dropna().index[-1].date()}")

    log("módulo C…")
    X, Y, cols = C.matriz(b, ref, XD)
    T = len(X)
    fr, ff = fronteiras(T - 1)
    cache: dict = {}
    mod = ajustar(X, Y, fr, ff, cache)
    reg = pd.read_csv(arq_reg, dtype={"origem": str}) if os.path.exists(arq_reg) else pd.DataFrame(columns=["origem", "k", "prev"])
    reg = registrar(b, X, Y, reg, cache)
    reg = reg[reg.origem >= chave_corte(b, max(0, T - N_REGISTRO - 9 * 30))]
    reg.to_csv(arq_reg, index=False)
    q = qualidade(b, Y, reg)
    g1 = q[1]
    so_faixa = g1["ganho"] is not None and g1["vencidas"] >= N_REGISTRO and g1["ganho"] < 5.0
    proj = C.prever(b, X, cols, mod, so_faixa=so_faixa)
    for p in proj:
        p["recente"] = q.get(p["cortes"])
    log(f"  {len(proj)} projeções; ganho de 30 min nas últimas {g1['vencidas']}: {g1['ganho']}%" + (" → só faixa" if so_faixa else ""))

    log("módulo B…")
    am = amanha(ref, XD, b)
    if am:
        am["rotulo"] = "hoje" if date.fromisoformat(am["alvo"]) <= agora.date() else "próximo pregão"

    ult = b.iloc[-1]
    hoje_tem = ult.data.date() == agora.date()
    dias = sorted(b.data.unique())[-4:]
    rec = b[b.data.isin(dias)]
    saida = {
        "v": 1, "modelo": "v2 · módulos B e C", "gerado": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "origem": chave_corte(b, T - 1), "fonte": fonte, "falhas": falhas,
        "pregao": "aberto" if hoje_tem and ult.hora < "13:00" else ("fechado" if hoje_tem else "sem pregão hoje"),
        "base": {"data": ult.data.date().isoformat(), "hora": ult.hora, "media": round(float(ult.mid), 2),
                 "compra": float(ult.compra_corte), "venda": float(ult.venda_corte),
                 "interbancario": None if not np.isfinite(ult.interbancario_corte) else float(ult.interbancario_corte)},
        "estado": "so_faixa" if so_faixa else "ligado",
        "qualidade_30min": g1,
        "projecoes": proj,
        "amanha": am,
        "tecnica": tecnica(b, X, cols, mod),
        "reestimado": {"ridge": chave_corte(b, fr - 1), "floresta_rede": chave_corte(b, ff - 1)},
        "cortes": [[r.data.date().isoformat(), r.hora, float(r.compra_corte), float(r.venda_corte), round(float(r.mid), 2),
                    None if not np.isfinite(r.interbancario_corte) else float(r.interbancario_corte)] for r in rec.itertuples()],
        "segundos": round(time.time() - t0),
    }
    with open(os.path.join(a.pasta, "intradia.json"), "w", encoding="utf-8") as f:
        json.dump(saida, f, ensure_ascii=False, indent=1, allow_nan=False, default=lambda o: None)
        f.write("\n")
    log(f"gravado em {saida['segundos']} s")


if __name__ == "__main__":
    main()
