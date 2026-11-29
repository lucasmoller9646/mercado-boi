"""Módulo A do modelo v2 do câmbio: tendência de 7, 30, 60 e 90 dias (regra de negócio v2, seções 3 e 7; código da seção 12).

Fluxo por horizonte h (em semanas: 1, 4, 9, 13):
  sinais (24, sem soja e boi) + sazonalidade do horizonte → ridge com penalidade 5 (janela crescente) e random forest
  (reestimado a cada 4 semanas) → média dos dois → chave de 5 anos (ganho médio das últimas 260 previsões vencidas > 0,
  com pelo menos 52) → faixa de erro (volatilidade EWMA 0,90 + regressão da variância realizada + correção pelo erro efetivo)
  → z = |previsão| ÷ desvio → nível e acerto histórico.

Regra do alinhamento (não mudar): um par (sinais em s, resultado de s a s+h) só entra numa conta feita em t se s + h ≤ t.
"""
from __future__ import annotations

from datetime import date, timedelta

import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestRegressor

H_SEM = (1, 4, 9, 13)
ROTULO = {1: "7 dias", 4: "30 dias", 9: "60 dias", 13: "90 dias"}
DIAS = {1: 7, 4: 30, 9: 60, 13: 90}
SELO = {1: "fraca_comprovada", 4: "moderada_comprovada", 9: "moderada_comprovada", 13: "instavel"}
MIN_PARES, MIN_HIST, K_SAZ, LAMBDA_VOL, RF_PASSO, JANELA_CHAVE = 104, 52, 26, 0.90, 4, 260
INICIO_GRADE = date(2001, 1, 26)
INICIO_TESTE = date(2004, 1, 2)
TOLERANCIA = 14
SINAIS = ["mom1", "mom4", "mom13", "mom26", "mom52", "tend", "brl1", "brl4", "brl13", "brl13p", "dem13",
          "vix1", "vixniv", "embl4", "embpy13", "sp4", "ust13", "infl1", "infl3", "difj", "dtpm13", "dres3", "rergap"]
ATRASO = {"cpi_py": 7, "cpi_us": 20, "tpm": 3, "fed": 3, "reservas": 45}
# acerto histórico por faixa de z (seção 3.8): (limite superior de z, acerto, nível)
TABELA_Z = [(0.05, 0.53, "neutro"), (0.10, 0.53, "neutro"), (0.18, 0.62, "moderado"), (0.25, 0.67, "moderado"), (np.inf, 0.74, "forte")]


# ------------------------------------------------------------------ grade semanal

def grade(origem: date, inicio: date = INICIO_GRADE) -> pd.DatetimeIndex:
    n = (origem - inicio).days // 7
    return pd.DatetimeIndex([pd.Timestamp(origem - timedelta(days=7 * k)) for k in range(n, -1, -1)])


def na_grade(serie: dict[date, float], idx: pd.DatetimeIndex, tolerancia: int = TOLERANCIA) -> pd.Series:
    """Último valor conhecido até cada data da grade (NaN se tiver mais de `tolerancia` dias)."""
    if not serie:
        return pd.Series(np.nan, index=idx)
    s = pd.Series(serie).sort_index()
    s.index = pd.DatetimeIndex(s.index)
    s = s[s.index <= idx[-1]]
    pos = s.index.searchsorted(idx, side="right") - 1
    vals = np.where(pos >= 0, s.values[np.clip(pos, 0, None)], np.nan)
    datas = np.where(pos >= 0, s.index.values[np.clip(pos, 0, None)], np.datetime64("NaT"))
    velho = (idx.values - datas) > np.timedelta64(tolerancia, "D")
    vals = np.where(velho, np.nan, vals)
    return pd.Series(vals.astype(float), index=idx)


def mensal(serie: dict[date, float]) -> pd.Series:
    s = pd.Series(serie, dtype=float).sort_index()
    s.index = pd.DatetimeIndex(s.index)
    return s


# ------------------------------------------------------------------ sinais (seção 12.2)

def _disp(s: pd.Series, dias: int, idx: pd.DatetimeIndex) -> pd.Series:
    s = s.dropna().copy()
    if s.empty:
        return pd.Series(np.nan, index=idx)
    s.index = s.index + pd.Timedelta(days=dias)
    s = s[~s.index.duplicated(keep="last")]
    return s.reindex(s.index.union(idx)).ffill().reindex(idx)


def sinais(idx: pd.DatetimeIndex, S: pd.Series, M: dict[str, pd.Series], LV: dict[str, pd.Series]) -> pd.DataFrame:
    y = np.log(S)
    F = pd.DataFrame(index=idx)
    for k in (1, 4, 13, 26, 52):
        F[f"mom{k}"] = 100 * (y - y.shift(k))
    F["tend"] = 100 * (np.log(S.rolling(2).mean()) - np.log(S.rolling(10).mean()))
    lg = lambda c: np.log(M[c])                                                     # noqa: E731
    F["brl1"], F["brl4"], F["brl13"] = 100 * lg("brl").diff(1), 100 * lg("brl").diff(4), 100 * lg("brl").diff(13)
    F["brl13p"] = F.brl13.clip(lower=0)
    F["dem13"] = 100 * lg("dem").diff(13)
    F["vix1"] = 100 * lg("vix").diff(1)
    F["vixniv"] = 100 * (lg("vix") - lg("vix").rolling(52).mean())
    F["embl4"] = 100 * M["embl"].diff(4)
    F["embpy13"] = 100 * M["embpy"].diff(13)
    F["sp4"] = 100 * lg("sp500").diff(4)
    F["ust13"] = 100 * M["ust10"].diff(13)
    # macro com o atraso de publicação (sem olhar o futuro)
    cpi_py, cpi_us, tpm, fed, res = (LV.get(n, pd.Series(dtype=float)) for n in ("cpi_py", "cpi_us", "tpm", "fed", "reservas"))
    infl = 100 * np.log(cpi_py).diff()
    F["infl1"] = _disp(infl, ATRASO["cpi_py"], idx)
    F["infl3"] = _disp(infl.rolling(3).sum(), ATRASO["cpi_py"], idx)
    F["difj"] = _disp((tpm - fed).dropna(), ATRASO["tpm"], idx)
    F["dtpm13"] = _disp(100 * (tpm - tpm.shift(3)), ATRASO["tpm"], idx)
    F["dres3"] = _disp(100 * np.log(res).diff(3), ATRASO["reservas"], idx)
    cpi_rel = np.log(_disp(cpi_us.interpolate(), ATRASO["cpi_us"], idx)) - np.log(_disp(cpi_py, ATRASO["cpi_py"], idx))
    rer = y + cpi_rel
    F["rergap"] = 100 * (rer - rer.expanding(52).mean())
    return F[SINAIS]


def sazonalidade(S: pd.Series, idx: pd.DatetimeIndex, hs=H_SEM) -> dict[int, np.ndarray]:
    r = (100 * np.log(S).diff()).values
    T = len(r)
    hmax = max(hs)
    fut = pd.DatetimeIndex([idx[-1] + pd.Timedelta(days=7 * j) for j in range(1, hmax + 1)])
    mes = np.r_[idx.month.values, fut.month.values] - 1
    ok = ~np.isnan(r)
    CS, CN = np.zeros((T, 12)), np.zeros((T, 12))
    for k in range(12):
        m = ok & (mes[:T] == k)
        CS[:, k], CN[:, k] = np.cumsum(np.where(m, r, 0)), np.cumsum(m)
    tot, n = CS.sum(1), CN.sum(1)
    mu = np.divide(tot, n, out=np.zeros(T), where=n > 0)
    mk = np.divide(CS, CN, out=np.zeros((T, 12)), where=CN > 0)
    E = (mk - mu[:, None]) * CN / (CN + K_SAZ)
    out, acc, ar = {}, np.zeros(T), np.arange(T)
    for j in range(1, hmax + 1):
        acc = acc + E[ar, mes[ar + j]]
        if j in hs:
            out[j] = acc.copy()
    return out


# ------------------------------------------------------------------ modelos (seção 12.1)

def _lag(a, h):
    out = np.zeros_like(a, dtype=float)
    if h < len(a):
        out[h:] = a[:-h]
    return out


def alvo(lnS: np.ndarray, h: int) -> np.ndarray:
    out = np.full(len(lnS), np.nan)
    out[:-h] = 100 * (lnS[h:] - lnS[:-h])
    return out


def componente(x, yf, h, min_n=MIN_PARES):
    ok = ~np.isnan(x) & ~np.isnan(yf)
    xv, yv = np.where(ok, x, 0.0), np.where(ok, yf, 0.0)
    n, sx, sy, sxx, sxy = (_lag(np.cumsum(a), h) for a in (ok.astype(float), xv, yv, xv * xv, xv * yv))
    den = n * sxx - sx ** 2
    with np.errstate(invalid="ignore", divide="ignore"):
        b = np.where((n >= min_n) & (den > 1e-9), (n * sxy - sx * sy) / np.where(den == 0, 1, den), np.nan)
        a = (sy - b * sx) / np.where(n == 0, 1, n)
    return a + b * x, b


def ridge5(X, yf, h, k=5.0, min_n=MIN_PARES):
    T, p = X.shape
    Xf = np.nan_to_num(X, nan=0.0)
    ok = ~np.isnan(yf)
    yv = np.where(ok, yf, 0.0)
    Xo = Xf * ok[:, None]
    n = _lag(np.cumsum(ok), h)
    Sx, Sy = np.cumsum(Xo, 0), np.cumsum(yv)
    Sxx, Sxy = np.cumsum(Xo[:, :, None] * Xo[:, None, :], 0), np.cumsum(Xo * yv[:, None], 0)
    F = np.full(T, np.nan)
    I = np.eye(p)
    ultimo = None
    for t in range(h, T):
        nt = n[t]
        if nt < min_n:
            continue
        i = t - h
        m, my = Sx[i] / nt, Sy[i] / nt
        C = Sxx[i] / nt - np.outer(m, m)
        sd = np.sqrt(np.clip(np.diag(C), 1e-12, None))
        R = C / np.outer(sd, sd)
        c = (Sxy[i] / nt - m * my) / sd
        beta = np.linalg.solve(R + k * I, c)
        z = (Xf[t] - m) / sd
        F[t] = my + z @ beta
        ultimo = (my, z * beta)
    return F, ultimo


def treino_ok(yf, t, h):
    tr = np.arange(0, t - h + 1)
    return tr[~np.isnan(yf[tr]) & (tr >= 52)]


def rf_caminho(Xf, yf, h, passo=RF_PASSO, n_arv=300, desde: int = 0):
    """Random forest reestimado a cada `passo` semanas só com pares realizados. Só prevê a partir de `desde` (o resto não é
    usado: nem pela chave de 260 nem pela faixa, que só olham previsões a partir do começo do teste)."""
    T = len(yf)
    f = np.full(T, np.nan)
    mdl, ini = None, None
    for t in range(desde, T):
        tr = None
        if mdl is None or (t - ini) % passo == 0:
            tr = treino_ok(yf, t, h)
            if len(tr) < MIN_PARES:
                continue
            mdl = RandomForestRegressor(n_estimators=n_arv, max_depth=4, min_samples_leaf=20, max_features=0.33,
                                        n_jobs=-1, random_state=0).fit(Xf[tr], yf[tr])
            ini = t if ini is None else ini
        f[t] = mdl.predict(Xf[t:t + 1])[0]
    return f


def media(*fs):
    M = np.column_stack(fs)
    return np.where(np.isnan(M).any(1), np.nan, M.mean(1))


def chave(f, yf, h, janela=JANELA_CHAVE, min_hist=MIN_HIST):
    """Seção 3.6: ganho médio das últimas `janela` previsões vencidas (origens t−h−janela+1 … t−h); ligado se > 0 com pelo
    menos `min_hist` delas. Devolve (publicado, ligado)."""
    ok = ~np.isnan(f) & ~np.isnan(yf)
    fz = np.nan_to_num(f)
    d = np.where(ok, yf ** 2 - (yf - fz) ** 2, 0.0)
    cs, cn = np.cumsum(d), np.cumsum(ok)
    s = _lag(cs, h) - _lag(cs, h + janela)
    n = _lag(cn, h) - _lag(cn, h + janela)
    g = s / np.where(n == 0, 1, n)
    ligado = (n >= min_hist) & ~np.isnan(f) & (g > 0)
    return np.where(ligado, fz, 0.0), ligado, np.where(n > 0, g, np.nan)


def volatilidade(lnS):
    r = 100 * np.diff(lnS, prepend=np.nan)
    T = len(r)
    v2 = np.full(T, np.nan)
    bons = np.flatnonzero(~np.isnan(r))
    if len(bons) > 104:
        k0 = bons[103]
        v2[k0] = np.nanvar(r[bons[:104]])
        for t in range(k0 + 1, T):
            v2[t] = v2[t - 1] if np.isnan(r[t]) else LAMBDA_VOL * v2[t - 1] + (1 - LAMBDA_VOL) * r[t] ** 2
    return r, v2


def sigma_h(lnS, yf, f, h):
    """Seção 3.7 (função sigma_h do estudo). Devolve (desvio de hoje, desvio em tempos normais), em %, por data."""
    T = len(lnS)
    r, v2 = volatilidade(lnS)
    cs = np.cumsum(np.nan_to_num(r) ** 2)
    e2 = (yf - np.nan_to_num(f)) ** 2
    RV = np.full(T, np.nan)
    RV[:-h] = cs[h:] - cs[:-h]
    RV[np.isnan(yf)] = np.nan
    fit, b = componente(v2, RV, h)
    ok = ~np.isnan(e2) & ~np.isnan(RV)
    n = _lag(np.cumsum(ok), h)
    me = _lag(np.cumsum(np.where(ok, e2, 0)), h) / np.where(n == 0, 1, n)
    mr = _lag(np.cumsum(np.where(ok, RV, 0)), h) / np.where(n == 0, 1, n)
    me, mr = np.where(n >= MIN_PARES, me, np.nan), np.where(n >= MIN_PARES, mr, np.nan)
    rv = np.where(np.isnan(fit) | (np.nan_to_num(b) < 0), mr, fit)
    rv = np.fmax(rv, 0.5 * mr)
    with np.errstate(invalid="ignore", divide="ignore"):
        return np.sqrt(me / mr * rv), np.sqrt(me)


def leitura(prev: float, sigma: float, ligado: bool) -> dict:
    """Seções 3.8 e 7: direção, nível e acerto histórico da faixa de z."""
    if not ligado or not np.isfinite(prev) or not np.isfinite(sigma) or sigma <= 0:
        return {"z": None, "direcao": "neutro", "nivel": "neutro", "prob_acerto": None, "estado": "apagado"}
    z = abs(prev) / sigma
    for lim, acerto, nivel in TABELA_Z:
        if z < lim:
            break
    direcao = "neutro" if nivel == "neutro" else ("alta" if prev > 0 else "baixa")
    return {"z": round(float(z), 3), "direcao": direcao, "nivel": nivel, "prob_acerto": acerto, "estado": "ligado"}


# ------------------------------------------------------------------ qualidade (seção 3.10)

def qualidade(yf, f, sig, quais):
    m = quais & ~np.isnan(yf) & ~np.isnan(f)
    if m.sum() < 30:
        return None
    g = 100 * (1 - ((yf[m] - f[m]) ** 2).sum() / (yf[m] ** 2).sum())
    d = m & (f != 0) & (yf != 0)
    ac = 100 * float((np.sign(f[d]) == np.sign(yf[d])).mean()) if d.any() else None
    c = m & ~np.isnan(sig) & (sig > 0)
    z = np.abs(yf[c] - f[c]) / sig[c]
    return {"ganho_pct": round(float(g), 1), "acerto_pct": round(ac, 1) if ac is not None else None, "n": int(m.sum()),
            "dentro_1": round(100 * float((z <= 1).mean()), 1) if c.any() else None,
            "dentro_2": round(100 * float((z <= 2).mean()), 1) if c.any() else None}


# ------------------------------------------------------------------ rodada completa

def calcular(origem: date, ref: dict[date, float], ext: dict[str, dict[date, float]], n_arv: int = 300, log=print) -> dict:
    idx = grade(origem)
    S = na_grade(ref, idx, tolerancia=10)
    if not np.isfinite(S.iloc[-1]):
        raise ValueError(f"sem referencial perto de {origem}")
    M = {n: na_grade(ext.get(n, {}), idx) for n in ("brl", "dem", "vix", "sp500", "ust10", "embl", "embpy")}
    LV = {n: mensal(ext.get(n, {})) for n in ("cpi_py", "cpi_us", "tpm", "fed", "reservas")}
    F = sinais(idx, S, M, LV)
    saz = sazonalidade(S, idx)
    lnS = np.log(S.values)
    teste = idx >= pd.Timestamp(INICIO_TESTE)
    desde = max(0, int(np.argmax(teste)) - JANELA_CHAVE - 20)       # previsões antigas o bastante para a chave do começo do teste
    ref_hoje = float(S.iloc[-1])
    saida_h, qual = [], {}
    for h in H_SEM:
        X = np.column_stack([F.values, saz[h]])
        Xf = np.nan_to_num(X, nan=0.0)
        yf = alvo(lnS, h)
        r5, ult = ridge5(X, yf, h)
        rf = rf_caminho(Xf, yf, h, n_arv=n_arv, desde=desde)
        mix = media(r5, rf)
        pub, ligado, g260 = chave(mix, yf, h)
        sig, sig_n = sigma_h(lnS, yf, pub, h)
        t = len(idx) - 1
        prev, s_hoje = float(pub[t]), float(sig[t])
        L = leitura(prev, s_hoje, bool(ligado[t]))
        alvo_d = origem + timedelta(days=7 * h)
        centro = ref_hoje * np.exp(prev / 100)
        fx = lambda k: [round(ref_hoje * np.exp((prev - k * s_hoje) / 100)), round(ref_hoje * np.exp((prev + k * s_hoje) / 100))]  # noqa: E731
        item = {"horizonte": ROTULO[h], "semanas": h, "dias": DIAS[h], "alvo": alvo_d.isoformat(),
                "var_pct": round(prev, 3), "centro": round(float(centro)),
                "desvio_pct": round(s_hoje, 2), "desvio_normal_pct": round(float(sig_n[t]), 2),
                "faixa1": fx(1), "faixa2": fx(2), **L, "selo": SELO[h],
                "ridge_pct": None if np.isnan(r5[t]) else round(float(r5[t]), 3),
                "rf_pct": None if np.isnan(rf[t]) else round(float(rf[t]), 3),
                "media_pct": None if np.isnan(mix[t]) else round(float(mix[t]), 3),
                "ganho_260": None if np.isnan(g260[t]) else round(float(g260[t]), 3),
                "chave_ligada_pct": round(100 * float(ligado[teste].mean()), 1)}
        if ult is not None:
            parc = dict(zip(SINAIS + ["saz"], ult[1]))
            item["parcelas_ridge"] = {k: round(float(v), 3) for k, v in sorted(parc.items(), key=lambda kv: -abs(kv[1]))[:8]}
        saida_h.append(item)
        qual[ROTULO[h]] = {"publicado": qualidade(yf, pub, sig, teste), "ridge": qualidade(yf, r5, sig, teste),
                           "rf": qualidade(yf, rf, sig, teste), "media": qualidade(yf, mix, sig, teste)}
        log(f"  {ROTULO[h]}: ridge {item['ridge_pct']} rf {item['rf_pct']} média {item['media_pct']} → {prev:+.3f}% "
            f"({L['estado']}, z {L['z']}), desvio {s_hoje:.2f}% (normal {sig_n[t]:.2f}%); ganho publicado {qual[ROTULO[h]]['publicado']}")
    # 6 meses em diante: sem previsão; só a faixa em torno do centro de 90 dias (seção 3.9)
    h26 = 26
    y26 = alvo(lnS, h26)
    s26, _ = sigma_h(lnS, y26, np.zeros(len(idx)), h26)
    c90 = saida_h[-1]["centro"]
    s6 = float(s26[-1])
    longo = {"horizonte": "6 meses", "alvo": (origem + timedelta(days=182)).isoformat(), "centro": c90, "desvio_pct": round(s6, 2),
             "faixa1": [round(c90 * np.exp(-s6 / 100)), round(c90 * np.exp(s6 / 100))],
             "faixa2": [round(c90 * np.exp(-2 * s6 / 100)), round(c90 * np.exp(2 * s6 / 100))],
             "texto": "sem previsão confiável além de 90 dias"}
    hoje = {k: (None if not np.isfinite(v) else round(float(v), 3)) for k, v in F.iloc[-1].items()}
    hoje.update({f"saz_{ROTULO[h].split()[0]}d": round(float(saz[h][-1]), 3) for h in H_SEM})
    principal = saida_h[0]
    return {"origem": origem.isoformat(), "grade": "sexta" if origem.weekday() == 4 else "diaria",
            "referencial": round(ref_hoje, 2), "tendencia": saida_h, "longo": longo,
            "velocimetro": {"horizonte": principal["horizonte"], "direcao": principal["direcao"], "nivel": principal["nivel"],
                            "z": principal["z"], "prob_acerto": principal["prob_acerto"], "estado": principal["estado"]},
            "horario": {"melhor": "10:30", "janela": ["10:00", "11:30"], "evitar": ["09:00", "09:30", "13:00"]},
            "qualidade": qual, "sinais": hoje}
