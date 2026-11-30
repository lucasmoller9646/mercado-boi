"""Módulo C — projeção intradiária (seção 5 da regra de negócio do modelo v2). Cópia de dolar-radar/servidor/dolarradar/modelo/v2/intradia.py.

O pregão tem nove cortes úteis (09:00 … 13:00). Os horizontes são contados em cortes e atravessam a noite e o fim de semana:
30 min = 1, 1 h = 2, 2 h = 4, 3 h = 6, 6 h = 12 e 12 h = 24. Para cada horizonte há três alvos (mid, compra e venda), em
pontos-base. O mid previsto é a média de ridge, random forest e rede neural; compra e venda saem do centro previsto ∓ o
meio-spread previsto pelos ridges de compra e de venda, para os três números ficarem sempre coerentes.

É o valor esperado do próximo número do BCP, não sinal de operação (seção 5.7): o teste de ida e volta pagando o spread deu
resultado negativo em todos os prazos.

Funções do estudo: `sinais_intra`, `alvos`, `mqo_ridge`, `aj_rf`, `aj_nn` (v2_intra_modelos.py, seção 12.5).
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field

import numpy as np
import pandas as pd

KS = (1, 2, 4, 6, 12, 24)
ROTULO = {1: "30 min", 2: "1 hora", 4: "2 horas", 6: "3 horas", 12: "6 horas", 24: "12 horas"}
HORAS = ["09:00", "09:30", "10:00", "10:30", "11:00", "11:30", "12:00", "12:30", "13:00"]
RIDGE_PASSO = 63                             # pregões
RF_PASSO = 126
NN_PASSO = 126
MIN_LINHAS = 9 * 104

#: Seção 5.5: k → (c_k, z até "fraco", acerto, z até "médio", acerto, acerto "forte"). Aqui z = |previsão| ÷ vol.
TABELA = {1: (1.30, 0.21, 0.57, 0.63, 0.72, 0.86), 2: (1.43, 0.26, 0.57, 0.69, 0.71, 0.84), 4: (1.68, 0.33, 0.56, 0.83, 0.69, 0.84),
          6: (1.93, 0.36, 0.57, 0.87, 0.67, 0.82), 12: (2.74, 0.36, 0.55, 0.93, 0.62, 0.76), 24: (3.83, 0.45, 0.52, 1.04, 0.61, 0.72)}


def sinais(b: pd.DataFrame, ref: pd.Series, XD: pd.DataFrame) -> pd.DataFrame:
    """Os 27 sinais conhecidos quando cada corte é publicado (mais k8, que é a referência e fica fora da matriz)."""
    lm = np.log(b.mid.values)
    F = pd.DataFrame(index=b.index)
    F["g_acum"] = 1e4 * (lm - np.log(b.mida.values))
    s = pd.Series(lm)
    F["g_ema3"] = 1e4 * (s - s.ewm(span=3, adjust=False).mean()).values
    F["g_ema9"] = 1e4 * (s - s.ewm(span=9, adjust=False).mean()).values
    F["g_ema45"] = 1e4 * (s - s.ewm(span=45, adjust=False).mean()).values
    for j in (1, 2, 3):
        F[f"r{j}"] = 1e4 * (s - s.shift(1)).shift(j - 1).values
    with np.errstate(invalid="ignore", divide="ignore"):
        F["g_ib"] = 1e4 * (lm - np.log(b.interbancario_corte.values))
    F["hs"] = b.hs.values
    F["sn"] = b.sn.values
    F["g_c"] = 1e4 * (np.log(b.compra_corte.values) - np.log(b.compra_acumulado.values))
    F["g_v"] = 1e4 * (np.log(b.venda_corte.values) - np.log(b.venda_acumulado.values))
    ref = pd.Series(ref.values, index=pd.DatetimeIndex(ref.index))
    lr = np.log(ref)
    dia = pd.DatetimeIndex(b.data.values)
    # o referencial "até o pregão anterior" de cada corte: o do próprio dia sai só no fechamento. No estudo era
    # lr.shift(1).reindex(dia), que dá vazio no pregão em andamento (o dia ainda não está no referencial); aqui é o último
    # valor de antes do dia, que é o mesmo número para os dias já fechados e funciona também durante o pregão.
    F["ret_dia"] = 1e4 * (np.log(b.mida.values) - _antes(lr, dia))
    tend = np.log(ref.rolling(10).mean()) - np.log(ref.rolling(50).mean())
    F["tend_d"] = 1e4 * _antes(tend, dia)
    F["mom5d"] = 1e4 * _antes(lr - lr.shift(5), dia)
    F["mom20d"] = 1e4 * _antes(lr - lr.shift(20), dia)
    br = np.log(XD["brl"].dropna()) if "brl" in XD else pd.Series(dtype=float)
    br.index = pd.DatetimeIndex(br.index)
    br = br[br.index.dayofweek < 5]
    b1 = (br - br.shift(1)).shift(1)
    b5 = (br - br.shift(5)).shift(1)
    F["brl1d"] = 1e4 * _ate(b1, dia)
    F["brl5d"] = 1e4 * _ate(b5, dia)
    a = pd.Series(np.abs(1e4 * np.r_[np.nan, np.diff(lm)]))
    F["vol"] = a.ewm(alpha=0.06, adjust=False).mean().values
    for k in range(9):
        F[f"k{k}"] = (b.k.values == k).astype(float)
    return F


def _antes(s: pd.Series, dias: pd.DatetimeIndex) -> np.ndarray:
    """O último valor de `s` com data anterior a cada um dos `dias` (estritamente antes)."""
    s = s.dropna()
    if s.empty:
        return np.full(len(dias), np.nan)
    pos = np.searchsorted(s.index.values, dias.values, side="left") - 1
    v = s.values
    return np.where(pos >= 0, v[np.clip(pos, 0, None)], np.nan)


def _ate(s: pd.Series, dias: pd.DatetimeIndex) -> np.ndarray:
    """O último valor de `s` em cada um dos `dias` (que podem se repetir)."""
    s = s.dropna()
    if s.empty:
        return np.full(len(dias), np.nan)
    unicos = pd.DatetimeIndex(dias.unique())
    v = s.reindex(s.index.union(unicos)).ffill().reindex(unicos)
    return v.reindex(dias).values


def colunas(F: pd.DataFrame) -> list[str]:
    return [c for c in F.columns if c != "k8"]


def alvos(b: pd.DataFrame, col: str) -> dict[int, np.ndarray]:
    lp = np.log(b[col].values)
    T = len(lp)
    Y = {}
    for k in KS:
        y = np.full(T, np.nan)
        y[:-k] = 1e4 * (lp[k:] - lp[:-k])
        Y[k] = y
    return Y


# ------------------------------------------------------------------ modelos

def mqo_ridge(X, y, lam=1.0):
    m = X.mean(0)
    s = X.std(0)
    s = np.where(s < 1e-9, 1, s)
    Z = (X - m) / s
    my = y.mean()
    p = Z.shape[1]
    beta = np.linalg.solve(Z.T @ Z + lam * np.eye(p), Z.T @ (y - my))
    return m, s, my, beta


def pv_ridge(par, X):
    m, s, my, b = par
    return my + ((X - m) / s) @ b


def aj_rf(X, y):
    from sklearn.ensemble import RandomForestRegressor
    return RandomForestRegressor(n_estimators=200, max_depth=6, min_samples_leaf=50, max_features=0.33, n_jobs=2,
                                 random_state=0).fit(X, y)


def aj_nn(X, y):
    from sklearn.neural_network import MLPRegressor
    m = X.mean(0)
    s = X.std(0)
    s = np.where(s < 1e-9, 1, s)
    my = y.mean()
    sy = y.std()
    Z = np.clip((X - m) / s, -5, 5)
    yz = np.clip((y - my) / sy, -6, 6)
    n = len(y)
    c = int(n * 0.8)
    best = None
    for alfa in (1.0, 30.0, 300.0):                  # a penalidade é escolhida nos últimos 20% do treino
        r = MLPRegressor(hidden_layer_sizes=(12,), activation="tanh", solver="lbfgs", alpha=alfa, max_iter=150,
                         random_state=0).fit(Z[:c], yz[:c])
        e = np.mean((yz[c:] - r.predict(Z[c:])) ** 2)
        if best is None or e < best[0]:
            best = (e, alfa)
    redes = [MLPRegressor(hidden_layer_sizes=(12,), activation="tanh", solver="lbfgs", alpha=best[1], max_iter=150,
                          random_state=sd).fit(Z, yz) for sd in range(4)]
    return (m, s, my, sy, redes, best[1])


def pv_nn(par, X):
    m, s, my, sy, redes, _ = par
    Z = np.clip((X - m) / s, -5, 5)
    return my + sy * np.mean([r.predict(Z) for r in redes], 0)


def treino(X: np.ndarray, y: np.ndarray, t: int, k: int) -> np.ndarray:
    """Linhas cujo resultado já era conhecido no corte t (origem ≤ t − k) e sem sinal faltando."""
    tr = np.arange(0, max(t - k + 1, 0))
    return tr[~np.isnan(y[tr]) & ~np.isnan(X[tr]).any(1)]


@dataclass
class Modelos:
    """Modelos guardados entre as rodadas. As chaves são (alvo, k): ridge para mid, compra e venda; rf e nn só para o mid."""
    ridge: dict = field(default_factory=dict)
    ridge_em: int = -10 ** 9                 # número de cortes da base na última estimação
    rf: dict = field(default_factory=dict)
    rf_em: int = -10 ** 9
    nn: dict = field(default_factory=dict)
    nn_em: int = -10 ** 9


def atualizar_modelos(X: np.ndarray, Y: dict[str, dict[int, np.ndarray]], mod: Modelos, forcar: bool = False,
                      com_redes: bool = True) -> Modelos:
    """Reestima o que venceu: ridges a cada 63 pregões (567 cortes); random forest e redes a cada 126."""
    T = len(X)
    if forcar or not mod.ridge or T - mod.ridge_em >= 9 * RIDGE_PASSO:
        novo = {}
        for alvo_, ys in Y.items():
            for k in KS:
                tr = treino(X, ys[k], T - 1, k)
                if len(tr) >= MIN_LINHAS:
                    novo[(alvo_, k)] = mqo_ridge(X[tr], ys[k][tr])
        mod.ridge, mod.ridge_em = novo, T
    if forcar or not mod.rf or T - mod.rf_em >= 9 * RF_PASSO:
        novo = {}
        for k in KS:
            tr = treino(X, Y["mid"][k], T - 1, k)
            if len(tr) >= MIN_LINHAS:
                novo[k] = aj_rf(X[tr], Y["mid"][k][tr])
        mod.rf, mod.rf_em = novo, T
    if com_redes and (forcar or not mod.nn or T - mod.nn_em >= 9 * NN_PASSO):
        novo = {}
        for k in KS:
            tr = treino(X, Y["mid"][k], T - 1, k)
            if len(tr) >= MIN_LINHAS:
                novo[k] = aj_nn(X[tr], Y["mid"][k][tr])
        mod.nn, mod.nn_em = novo, T
    return mod


def proximos_cortes(dia: pd.Timestamp, hora: str, n: int, feriados: set | None = None) -> list[tuple[pd.Timestamp, str]]:
    """Os n cortes seguintes a (dia, hora), pulando fins de semana (e os feriados informados)."""
    feriados = feriados or set()
    saida = []
    d, i = pd.Timestamp(dia).normalize(), HORAS.index(hora)
    while len(saida) < n:
        i += 1
        if i >= len(HORAS):
            i = 0
            d = d + pd.Timedelta(days=1)
            while d.dayofweek >= 5 or d.date() in feriados:
                d = d + pd.Timedelta(days=1)
        saida.append((d, HORAS[i]))
    return saida


def nivel(k: int, prev: float, vol: float) -> dict:
    c, z1, a1, z2, a2, a3 = TABELA[k]
    if not (math.isfinite(prev) and math.isfinite(vol)) or vol <= 0:
        return {"nivel": "neutro", "prob_acerto": None, "direcao": "neutro", "z": None}
    z = abs(prev) / vol
    if z <= z1:
        nv, p = "neutro", a1
    elif z <= z2:
        nv, p = "moderado", a2
    else:
        nv, p = "forte", a3
    return {"nivel": nv, "prob_acerto": p, "direcao": "neutro" if nv == "neutro" else ("alta" if prev > 0 else "baixa"),
            "z": round(z, 3)}


def prever(b: pd.DataFrame, X: np.ndarray, cols: list[str], mod: Modelos, feriados: set | None = None,
           so_faixa: bool = False) -> list[dict]:
    """Projeções a partir do último corte publicado. Com `so_faixa`, o centro fica no corte atual e só a faixa é mostrada
    (a regra da seção 5.6 quando o ganho recente de 30 minutos cai abaixo de 5%)."""
    x = X[-1:]
    if np.isnan(x).any():
        return []
    ult = b.iloc[-1]
    mid, compra, venda = float(ult.mid), float(ult.compra_corte), float(ult.venda_corte)
    vol = float(X[-1, cols.index("vol")])
    alvos_ = proximos_cortes(ult.data, ult.hora, max(KS), feriados)
    saida = []
    for k in KS:
        partes = []
        if ("mid", k) in mod.ridge:
            partes.append(("ridge", float(pv_ridge(mod.ridge[("mid", k)], x)[0])))
        if k in mod.rf:
            partes.append(("rf", float(mod.rf[k].predict(x)[0])))
        if k in mod.nn:
            partes.append(("nn", float(pv_nn(mod.nn[k], x)[0])))
        if not partes:
            continue
        prev = 0.0 if so_faixa else float(np.mean([p for _, p in partes]))
        centro = mid * math.exp(prev / 1e4)
        meio = (venda - compra) / 2.0
        if ("compra", k) in mod.ridge and ("venda", k) in mod.ridge:
            rc = float(pv_ridge(mod.ridge[("compra", k)], x)[0])
            rv = float(pv_ridge(mod.ridge[("venda", k)], x)[0])
            meio = max((venda * math.exp(rv / 1e4) - compra * math.exp(rc / 1e4)) / 2.0, 0.0)
        desvio = TABELA[k][0] * vol
        d, h = alvos_[k - 1]
        item = {"horizonte": ROTULO[k], "cortes": k, "alvo": f"{d.date().isoformat()}T{h}", "var_bps": round(prev, 1),
                "media": round(centro, 2), "compra": round(centro - meio, 2), "venda": round(centro + meio, 2),
                "desvio_bps": round(desvio, 1),
                "faixa1": [round(centro * math.exp(-desvio / 1e4), 2), round(centro * math.exp(desvio / 1e4), 2)],
                "modelos_bps": {n: round(p, 1) for n, p in partes}}
        item.update({} if so_faixa else nivel(k, prev, vol))
        if so_faixa:
            item.update({"nivel": "neutro", "prob_acerto": None, "direcao": "neutro", "z": None})
        saida.append(item)
    return saida


def matriz(b: pd.DataFrame, ref: pd.Series, XD: pd.DataFrame) -> tuple[np.ndarray, dict[str, dict[int, np.ndarray]], list[str]]:
    F = sinais(b, ref, XD)
    cols = colunas(F)
    Y = {"mid": alvos(b, "mid"), "compra": alvos(b, "compra_corte"), "venda": alvos(b, "venda_corte")}
    return F[cols].values.astype(float), Y, cols
