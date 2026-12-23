#!/usr/bin/env python3
"""Robô do boletim CIERRE DIARIO da ProGrain: busca o e-mail, baixa o PDF, extrai os preços e grava em data/prograin.json.

Roda no GitHub Actions (.github/workflows/prograin_email.yml), sem o Claude: não gasta tokens, exceto a revisão opcional.

1. Entra por IMAP na caixa do Gmail (GMAIL_USER e GMAIL_APP_PASSWORD, uma senha de app do Google guardada nos
   segredos do repositório) e procura, com a busca do próprio Gmail, e-mails com anexo dos últimos 12 dias com
   "cierre diario" no assunto ou vindos de report@prograin.com.
2. Aceita só anexos PROGRAIN_CIERRE_DIARIO_dd-mm-aaaa.pdf vindos de report@prograin.com ou encaminhados por alguém
   @ypoti.com, mais novos que o último dia gravado.
3. Lê cada PDF com tools/prograin_pdf.py (as mesmas contas da planilha PROGRAIN.xlsx).
4. Confere: nenhuma série pode saltar mais de 15% contra o dia anterior gravado.
5. Revisão opcional por IA (se houver ANTHROPIC_API_KEY): manda o texto da página 1 e os valores lidos para um modelo
   pequeno (PROGRAIN_MODELO, padrão claude-haiku-5-5) e só grava se ele confirmar. Uns 3 mil tokens por boletim.
6. Grava data/prograin.json; o workflow faz o commit.

Teste sem e-mail:  python3 tools/prograin_email.py --eml mensagem.eml   (lê o anexo de um .eml salvo)
Saída: escreve em $GITHUB_OUTPUT  dias=<lista>  quando gravou algo.
"""
import email, email.policy, imaplib, json, os, re, subprocess, sys, tempfile, urllib.request, datetime as dt
from email.utils import parseaddr

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import prograin_pdf as P   # noqa: E402

NOME = re.compile(r"^PROGRAIN_CIERRE_DIARIO_(\d{2})-(\d{2})-(\d{4})\.pdf$", re.I)
REMETENTES = ("report@prograin.com",)
DOMINIO_ENCAMINHA = "@ypoti.com"
SALTO_MAX = 0.15


def anexos(msg):
    """[(data, nome, bytes)] dos PDFs do boletim numa mensagem já aceita."""
    out = []
    for parte in msg.walk():
        nome = parte.get_filename() or ""
        m = NOME.match(nome.strip())
        if m and parte.get_content_type() in ("application/pdf", "application/octet-stream"):
            out.append((dt.date(int(m.group(3)), int(m.group(2)), int(m.group(1))), nome.strip(), parte.get_payload(decode=True)))
    return out


def remetente_ok(msg):
    de = parseaddr(msg.get("From", ""))[1].lower()
    if de in REMETENTES:
        return True
    # encaminhado por alguém da empresa: o corpo precisa citar o remetente original da ProGrain
    if de.endswith(DOMINIO_ENCAMINHA):
        corpo = ""
        for parte in msg.walk():
            if parte.get_content_type() == "text/plain":
                try: corpo += parte.get_content()
                except Exception: pass
        return "report@prograin.com" in corpo.lower()
    return False


def do_imap():
    # a senha de app aparece no Google em quatro blocos ("abcd efgh ijkl mnop"); os espaços não fazem parte dela
    user, senha = os.environ.get("GMAIL_USER", "").strip(), re.sub(r"\s+", "", os.environ.get("GMAIL_APP_PASSWORD", ""))
    if not user or not senha:
        raise SystemExit("Faltam GMAIL_USER e GMAIL_APP_PASSWORD nos segredos do repositório.")
    im = imaplib.IMAP4_SSL("imap.gmail.com", 993)
    im.login(user, senha)
    try:
        # a pasta com todos os e-mails tem o atributo \\All (o nome muda com o idioma da conta: All Mail, Todos os e-mails, Todos)
        pasta = "INBOX"
        typ, lista = im.list()
        for linha in lista or []:
            l = linha.decode(errors="replace")
            if "\\All" in l:
                pasta = l.rsplit(' "/" ', 1)[-1].strip(); break
        print("pasta:", pasta)
        im.select(pasta, readonly=True)
        # o filename: do Gmail não casa um pedaço do nome do anexo (PROGRAIN_CIERRE_DIARIO_15-12-2026.pdf é um token só);
        # busca pelo assunto ou pelo remetente e o nome do anexo é conferido depois, em anexos()
        consulta = os.environ.get("PROGRAIN_BUSCA") or "(subject:(cierre diario) OR from:report@prograin.com) has:attachment newer_than:12d"
        typ, dados = im.uid("SEARCH", "CHARSET", "UTF-8", "X-GM-RAW", '"%s"' % consulta)
        if typ != "OK":
            raise SystemExit("A busca no Gmail falhou: %s %s" % (typ, dados))
        print("busca:", consulta, "→", len((dados[0] or b"").split()), "e-mail(s)")
        msgs = []
        for uid in (dados[0] or b"").split():
            typ, corpo = im.uid("FETCH", uid, "(BODY.PEEK[])")   # PEEK: não marca como lido
            if typ == "OK" and corpo and isinstance(corpo[0], tuple):
                msgs.append(email.message_from_bytes(corpo[0][1], policy=email.policy.default))
        return msgs
    finally:
        try: im.logout()
        except Exception: pass


def revisar_ia(pdf, lido):
    """Pede a um modelo pequeno para conferir os números lidos contra o texto do PDF. Devolve (ok, motivo)."""
    chave = os.environ.get("ANTHROPIC_API_KEY", "")
    if not chave:
        return True, "sem revisão por IA (ANTHROPIC_API_KEY não cadastrada)"
    texto = P.texto(pdf)
    valores = {k: (None if not lido.get(k) else [round(lido[k][0], 1)] + [str(x) for x in lido[k][1:]]) for k in ("milho_py", "milho_asuncion", "b3", "soja_py", "trigo_campo9")}
    pergunta = (
        "Você confere a leitura automática de um boletim de preços de grãos (página 1 do PDF, em texto com o layout das colunas).\n"
        "Regras da leitura: milho_py = praça Canindeyu, entrega do mês corrente ou do seguinte, média de Ask/Bid (com um lado só, Ask−5 ou Bid+5); "
        "milho_asuncion = o mesmo na coluna Asunción do milho; trigo_campo9 = coluna Campo 9 do trigo, entrega mais próxima até 2 meses, média; "
        "soja_py = prêmio FAS Asunción da entrega mais próxima (média de Ask/Bid, contrato após '|', ex. |K7 → SK7) somado ao fechamento CBOT desse contrato "
        "convertido para US$/t (cents/bu ÷ 100 ÷ 27,2155 × 1000; 1238'6 = 1238,75); b3 = 'B3 <mês>' em R$/saca ÷ 60 × 1000 ÷ 'Dólar vs Real'. "
        "null quer dizer que não há preço que caiba na regra.\n\nData do boletim: %s\nValores lidos (valor em US$/t e detalhes): %s\n\nTexto da página 1:\n%s\n\n"
        "Confira cada valor contra a tabela. Responda SÓ com um JSON: {\"ok\": true|false, \"problemas\": [\"...\"]}."
    ) % (lido["data"].isoformat(), json.dumps(valores, ensure_ascii=False), texto[:12000])
    req = urllib.request.Request("https://api.anthropic.com/v1/messages", method="POST",
        headers={"x-api-key": chave, "anthropic-version": "2023-06-01", "content-type": "application/json"},
        data=json.dumps({"model": os.environ.get("PROGRAIN_MODELO") or "claude-haiku-5-5", "max_tokens": 2000,
                         "messages": [{"role": "user", "content": pergunta}]}).encode())
    try:
        with urllib.request.urlopen(req, timeout=90) as r:
            resp = json.load(r)
    except Exception as e:
        return True, "revisão por IA indisponível (%s); gravado só com as conferências automáticas" % e
    txt = "".join(b.get("text", "") for b in resp.get("content", []) if b.get("type") == "text")
    print("  revisão: modelo %s, parada %s, blocos %s, tokens %s" % (resp.get("model"), resp.get("stop_reason"),
          [b.get("type") for b in resp.get("content", [])], resp.get("usage")))
    m = re.search(r"\{.*\}", txt, re.S)
    try:
        j = json.loads(m.group(0)) if m else {}
    except Exception:
        j = {}
    if j.get("ok") is True:
        return True, "revisado por IA: ok"
    return False, "a revisão por IA apontou: " + ("; ".join(j.get("problemas") or []) or txt[:300] or "resposta sem texto")


def saltos(lido, obj):
    """Compara cada série com o último valor gravado antes do dia. Devolve a lista de saltos suspeitos."""
    ruins = []
    d = lido["data"].isoformat()
    for k in ("milho_py", "milho_asuncion", "b3", "soja_py", "trigo_campo9"):
        if not lido.get(k): continue
        s = obj[k]; ant = [i for i, x in enumerate(s["d"]) if x < d]
        if not ant: continue
        v0, v1 = s["v"][ant[-1]], lido[k][0]
        if v0 and abs(v1 / v0 - 1) > SALTO_MAX:
            ruins.append("%s foi de %.1f (%s) para %.1f" % (k, v0, s["d"][ant[-1]], v1))
    return ruins


def main():
    args = sys.argv[1:]
    if args[:1] == ["--eml"]:
        msgs = [email.message_from_bytes(open(f, "rb").read(), policy=email.policy.default) for f in args[1:]]
    else:
        msgs = do_imap()
    obj = json.load(open(P.ARQ, encoding="utf-8")); ate = obj["ate"]
    # modo de teste (PROGRAIN_CONFERIR=1, botão do workflow): relê o boletim mais recente do e-mail, mesmo já gravado,
    # passa pelas conferências e pela revisão por IA e não grava nada
    teste = os.environ.get("PROGRAIN_CONFERIR") == "1"
    if teste: ate = "0000-00-00"
    pasta = tempfile.mkdtemp(prefix="prograin-")
    novos = {}
    for msg in msgs:
        print("e-mail:", parseaddr(msg.get("From", ""))[1], "|", (msg.get("Subject") or "")[:70], "| anexos:", [p.get_filename() for p in msg.walk() if p.get_filename()])
        if not remetente_ok(msg):
            print("ignorado: remetente", parseaddr(msg.get("From", ""))[1]); continue
        for d, nome, dados in anexos(msg):
            if d.isoformat() <= ate or d in novos: continue
            caminho = os.path.join(pasta, nome); open(caminho, "wb").write(dados); novos[d] = caminho
    if not novos:
        print("Nenhum boletim novo depois de", ate); return
    if teste:
        novos = {max(novos): novos[max(novos)]}; print("MODO DE TESTE: conferindo o boletim de", max(novos).strftime("%d/%m/%Y"), "sem gravar")
    gravar, problemas = [], []
    for d in sorted(novos):
        lido = P.ler(novos[d]); P.mostrar(lido)
        if lido["data"] != d:
            problemas.append("%s: a data dentro do PDF (%s) não bate com o nome do arquivo" % (d, lido["data"])); continue
        s = saltos(lido, obj)
        if s:
            problemas.append("%s: salto suspeito, %s" % (d.strftime("%d/%m"), "; ".join(s))); continue
        ok, motivo = revisar_ia(novos[d], lido); print("  " + motivo)
        if not ok:
            problemas.append("%s: %s" % (d.strftime("%d/%m"), motivo)); continue
        gravar.append(lido)
    if teste:
        print("MODO DE TESTE: passou nas conferências" if gravar else "MODO DE TESTE: não passou"); gravar = []
    if gravar:
        P.gravar(gravar)
        dias = " ".join(x["data"].strftime("%d/%m/%Y") for x in gravar)
        print("gravado:", dias)
        if os.environ.get("GITHUB_OUTPUT"):
            with open(os.environ["GITHUB_OUTPUT"], "a") as f: f.write("dias=%s\n" % dias)
    if problemas:
        print("\nNÃO GRAVADO:\n- " + "\n- ".join(problemas))
        sys.exit(1)   # a execução fica vermelha no GitHub e o aviso de falha chega por e-mail


if __name__ == "__main__":
    main()
