"""Módulo B — o referencial do próximo pregão (seção 4 da regra de negócio do modelo v2). Cópia de dolar-radar/servidor/dolarradar/modelo/v2/amanha.py.

Alvo: 100 × [ln ref(D+1) − ln ref(D)], calculado depois do corte das 13:00 do dia D. Previsão: média de um random forest e de
um conjunto de seis redes neurais pequenas sobre 16 sinais diários, quatro deles tirados dos cortes do dia. O ganho é alto por
um motivo mecânico (o referencial é a média do pregão e no fechamento o mercado já está em outro ponto): é o valor esperado
da cotação do BCP, não um sinal de operação (seção 5.7).

Funções do estudo: `sinais_d` (v2_diario.py) e as da rede neural (seção 12.3).
"""
from __future__ import annotations

import math
from dataclasses import dataclass

import numpy as np
import pandas as pd

INICIO_INTRA = pd.Timestamp("2016-11-01")    # os sinais dos cortes só existem daqui em diante: o treino começa aqui
MIN_PARES = 104
RF_PASSO = 21                                # pregões
NN_PASSO = 63
NN_TUNE = 252
NN_ALFAS = (30.0, 300.0, 3000.0)
NN_SEMENTES = 6
C_DESVIO = 1.10                               # desvio = c × vol_d; reestimado a cada 63 pregões quando há registro suficiente
ALFA_VOL = 0.06
RF_PARAMS = dict(n_estimators=300, max_depth=4, min_samples_leaf=20, max_features=0.33, random_state=0)

#: Força = |previsão| ÷ vol_d: (até, acerto histórico, nível). Acima do último: 89%, forte.
FORCA = ((0.32, 0.59, "neutro"), (0.69, 0.77, "moderado"))
ACERTO_FORTE = 0.89

NOMES = ["d1", "d2", "mom5", "mom20", "tend", "brl1", "brl5", "brl20", "sp1", "vix1", "saz_mes", "saz_dia",
         "gap_fech", "gap_ult3", "gap_ib", "manha"]


def sinais(px: pd.Series, XD: pd.DataFrame, intra: pd.DataFrame | None) -> pd.DataFrame:
    """Os 16 sinais diários (função `sinais_d` do estudo). `px` é o referencial diário; `XD` as séries diárias externas
    (brl, sp500, vix); `intra` os cortes úteis (dados.cortes)."""
    px = pd.Series(px.values, index=pd.DatetimeIndex(px.index))
    px = px[px.index >= INICIO_INTRA]          # o estudo montou a base diária deste módulo a partir de 01/11/2016
    idx = px.index
    y = np.log(px)
    F = pd.DataFrame(index=idx)

    def ext(k: str) -> pd.Series:
        s = XD[k].dropna() if k in XD else pd.Series(dtype=float)
        s.index = pd.DatetimeIndex(s.index)
        return s.reindex(s.index.union(idx)).ffill(limit=4).reindex(idx)

    with np.errstate(invalid="ignore", divide="ignore"):
        F["d1"] = 100 * y.diff()
        F["d2"] = F.d1.shift(1)
        F["mom5"] = 100 * y.diff(5)
        F["mom20"] = 100 * y.diff(20)
        F["tend"] = 100 * (np.log(px.rolling(10).mean()) - np.log(px.rolling(50).mean()))
        b = np.log(ext("brl"))
        F["brl1"] = 100 * b.diff()
        F["brl5"] = 100 * b.diff(5)
        F["brl20"] = 100 * b.diff(20)
        F["sp1"] = 100 * np.log(ext("sp500")).diff()
        F["vix1"] = 100 * np.log(ext("vix")).diff()
    r = F.d1.values
    T = len(idx)
    prox = list(idx[1:]) + [idx[-1] + pd.tseries.offsets.BDay(1)]
    mes_p = np.array([d.month - 1 for d in prox])
    dow_p = np.array([d.dayofweek for d in prox])
    ok = ~np.isnan(r)

    def efeito(cat_obs, cat_prox, K, kshr):
        CS = np.zeros((T, K))
        CN = np.zeros((T, K))
        for k in range(K):
            m = ok & (cat_obs == k)
            CS[:, k] = np.cumsum(np.where(m, r, 0))
            CN[:, k] = np.cumsum(m)
        mu = CS.sum(1) / np.maximum(CN.sum(1), 1)
        mk = np.divide(CS, CN, out=np.zeros((T, K)), where=CN > 0)
        E = (mk - mu[:, None]) * CN / (CN + kshr)
        return E[np.arange(T), np.clip(cat_prox, 0, K - 1)]

    F["saz_mes"] = efeito(idx.month.values - 1, mes_p, 12, 120)
    F["saz_dia"] = efeito(np.clip(idx.dayofweek.values, 0, 4), np.clip(dow_p, 0, 4), 5, 250)
    if intra is not None and len(intra):
        g = intra.groupby("data")
        with np.errstate(invalid="ignore", divide="ignore"):
            fech = np.log(g.mid.last())
            ult3 = np.log(g.mid.apply(lambda s: s.iloc[-3:].mean()))
            F["gap_fech"] = 100 * (fech.reindex(idx) - y)
            F["gap_ult3"] = 100 * (ult3.reindex(idx) - y)
            ibf = np.log(g.interbancario_corte.last())
            F["gap_ib"] = 100 * (ibf.reindex(idx) - y)
            m10 = np.log(intra[intra.k == 2].set_index("data").mida)
            m10 = m10[~m10.index.duplicated(keep="last")]
            F["manha"] = 100 * (np.log(g.mida.last()) - m10).reindex(idx)
    else:
        for c in ("gap_fech", "gap_ult3", "gap_ib", "manha"):
            F[c] = np.nan
    return F[NOMES]


def preparar(px: pd.Series, XD: pd.DataFrame, intra: pd.DataFrame | None) -> tuple[pd.Series, pd.DataFrame, np.ndarray]:
    """O referencial do módulo (desde 01/11/2016), os sinais e o alvo 100 × [ln ref(D+1) − ln ref(D)] (NaN no último dia)."""
    F = sinais(px, XD, intra)
    p = pd.Series(px.values, index=pd.DatetimeIndex(px.index)).reindex(F.index)
    yf = np.r_[100 * np.diff(np.log(p.values)), np.nan]
    return p, F, yf


# ------------------------------------------------------------------ modelos

def _nn_prep(Xtr, ytr):
    m = Xtr.mean(0)
    s = Xtr.std(0)
    s = np.where(s < 1e-9, 1.0, s)
    my = ytr.mean()
    sy = ytr.std() or 1.0
    return m, s, my, sy


def nn_ajustar(Xtr, ytr, alfa, sementes):
    from sklearn.neural_network import MLPRegressor
    m, s, my, sy = _nn_prep(Xtr, ytr)
    Z = np.clip((Xtr - m) / s, -4, 4)
    yz = np.clip((ytr - my) / sy, -4, 4)
    redes = [MLPRegressor(hidden_layer_sizes=(8,), activation="tanh", solver="lbfgs", alpha=alfa, max_iter=300,
                          random_state=sd).fit(Z, yz) for sd in sementes]
    return (m, s, my, sy, redes)


def nn_prever(par, X):
    m, s, my, sy, redes = par
    Z = np.clip((X - m) / s, -4, 4)
    return my + sy * np.mean([r.predict(Z) for r in redes], 0)


def nn_escolher_alfa(Xtr, ytr, h=1, alfas=NN_ALFAS):
    """Validação cruzada temporal com folga de h pregões: três dobras expansivas."""
    n = len(ytr)
    cortes = [int(n * q) for q in (0.55, 0.70, 0.85)]
    erro = {a: 0.0 for a in alfas}
    for c in cortes:
        tr = np.arange(0, max(c - h, 10))
        te = np.arange(c, min(c + int(n * 0.15), n))
        for a in alfas:
            erro[a] += np.mean((ytr[te] - nn_prever(nn_ajustar(Xtr[tr], ytr[tr], a, [0, 1]), Xtr[te])) ** 2)
    return min(erro, key=erro.get)


def treino(F: pd.DataFrame, yf: np.ndarray, t: int) -> np.ndarray:
    """Pares já realizados em t (origem ≤ t − 1), só desde que existem os sinais dos cortes."""
    tr = np.arange(0, max(t, 0))
    vale = (~np.isnan(yf[tr])) & (F.index[tr] >= INICIO_INTRA) & ~np.isnan(F.values[tr]).any(1)
    return tr[vale]


def rf_ajustar(X, y):
    from sklearn.ensemble import RandomForestRegressor
    return RandomForestRegressor(n_jobs=2, **RF_PARAMS).fit(X, y)


def vol_diaria(px: pd.Series) -> np.ndarray:
    """vol_d: média exponencial (alfa 0,06) do valor absoluto da variação diária do referencial, em %."""
    d = (100 * np.log(px).diff()).abs()
    return d.ewm(alpha=ALFA_VOL, adjust=False).mean().values


def forca(prev: float, vol: float) -> dict:
    if not (math.isfinite(prev) and math.isfinite(vol)) or vol <= 0:
        return {"forca": None, "nivel": "neutro", "prob_acerto": None, "direcao": "neutro"}
    z = abs(prev) / vol
    nivel, prob = "forte", ACERTO_FORTE
    for limite, acerto, nv in FORCA:
        if z <= limite:
            nivel, prob = nv, acerto
            break
    direcao = "neutro" if nivel == "neutro" else ("alta" if prev > 0 else "baixa")
    return {"forca": round(z, 3), "nivel": nivel, "prob_acerto": prob, "direcao": direcao}


@dataclass
class Modelos:
    """O que fica guardado entre as rodadas (reestimado no ritmo da seção 10)."""
    rf: object | None = None
    rf_em: int = -10 ** 9                    # número de pregões da base quando foi ajustado
    nn: tuple | None = None
    nn_em: int = -10 ** 9
    alfa: float | None = None
    alfa_em: int = -10 ** 9
    c: float = C_DESVIO


def atualizar_modelos(F: pd.DataFrame, yf: np.ndarray, mod: Modelos, forcar: bool = False) -> Modelos:
    """Reestima o que venceu: random forest a cada 21 pregões, redes a cada 63, penalidade das redes a cada 252."""
    T = len(yf)
    tr = treino(F, yf, T - 1)
    if len(tr) < MIN_PARES:
        return mod
    X, y = F.values[tr], yf[tr]
    if forcar or mod.rf is None or T - mod.rf_em >= RF_PASSO:
        mod.rf, mod.rf_em = rf_ajustar(X, y), T
    if forcar or mod.alfa is None or T - mod.alfa_em >= NN_TUNE:
        mod.alfa, mod.alfa_em = nn_escolher_alfa(X, y, 1), T
    if forcar or mod.nn is None or T - mod.nn_em >= NN_PASSO:
        mod.nn, mod.nn_em = nn_ajustar(X, y, mod.alfa, list(range(NN_SEMENTES))), T
    return mod


def prever(px: pd.Series, F: pd.DataFrame, mod: Modelos) -> dict | None:
    """A previsão para o próximo pregão a partir da última linha de F (que precisa ter os sinais dos cortes do dia)."""
    x = F.values[-1:]
    if mod.rf is None or mod.nn is None or np.isnan(x).any():
        return None
    rf = float(mod.rf.predict(x)[0])
    nn = float(nn_prever(mod.nn, x)[0])
    prev = (rf + nn) / 2.0
    vol = float(vol_diaria(px)[-1])
    desvio = mod.c * vol
    ref = float(px.iloc[-1])
    alvo = (pd.Timestamp(px.index[-1]) + pd.tseries.offsets.BDay(1)).date()
    return {"alvo": alvo.isoformat(), "var_pct": round(prev, 4), "centro": round(ref * math.exp(prev / 100), 2),
            "desvio_pct": round(desvio, 3), "faixa1": [round(ref * math.exp((prev - desvio) / 100), 2),
                                                        round(ref * math.exp((prev + desvio) / 100), 2)],
            "rf_pct": round(rf, 4), "nn_pct": round(nn, 4), "vol_pct": round(vol, 4), **forca(prev, vol)}
