#!/usr/bin/env python3
"""Worker local de transcrição do ARIES (Doutrina v15).

Roda fora da Vercel (servidor da Evolution/Oracle), com faster-whisper
small int8 em português e VAD, concorrência 1. Faz polling autenticado na
API do ARIES: claim do próximo áudio da fila (lease no Postgres), download,
transcrição local e concluir/falhar. Sem custo de API de terceiro: só CPU
do servidor e o download único do modelo (~500 MB) na primeira subida.

Configuração por ambiente (ver .env.example / README.md):
  ARIES_API_URL             ex.: https://api.ariessalessystems.app
  TRANSCRICAO_WORKER_TOKEN  mesmo token configurado na API (Vercel)
  WORKER_ID                 identidade deste worker (lease)
Sem token, o worker aguarda configuração sem quebrar: a fila fica PENDENTE.
"""
import json
import os
import signal
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.request

MODELO = os.environ.get("WHISPER_MODELO", "small")
COMPUTE = os.environ.get("WHISPER_COMPUTE", "int8")
IDIOMA = os.environ.get("WHISPER_IDIOMA", "pt")
BEAM_SIZE = int(os.environ.get("WHISPER_BEAM_SIZE", "1"))
CPU_THREADS = int(os.environ.get("WHISPER_CPU_THREADS", "0"))  # 0 = padrão da lib
POLL_SEGUNDOS = float(os.environ.get("POLL_SEGUNDOS", "5"))
API_URL = os.environ.get("ARIES_API_URL", "").rstrip("/")
TOKEN = os.environ.get("TRANSCRICAO_WORKER_TOKEN", "").strip()
WORKER_ID = os.environ.get("WORKER_ID", "transcricao-worker-1").strip()
ARQUIVO_VIVO = "/tmp/transcricao-worker-alive"

_parar = threading.Event()


def log(msg: str) -> None:
    print(f"[transcricao-worker] {msg}", flush=True)


def tocar_vivo() -> None:
    try:
        with open(ARQUIVO_VIVO, "w") as f:
            f.write(str(int(time.time())))
    except OSError:
        pass


def extensao_do_mime(mime: str | None) -> str:
    return {
        "audio/ogg": ".ogg",
        "audio/mpeg": ".mp3",
        "audio/mp4": ".m4a",
        "audio/aac": ".aac",
        "audio/amr": ".amr",
        "audio/wav": ".wav",
        "audio/x-wav": ".wav",
        "audio/webm": ".webm",
    }.get((mime or "").split(";")[0].strip().lower(), ".bin")


class ErroApi(Exception):
    def __init__(self, status: int, corpo: str):
        super().__init__(f"API respondeu {status}: {corpo[:200]}")
        self.status = status
        self.corpo = corpo


def chamar_api(metodo: str, caminho: str, corpo: dict | None = None, timeout: float = 60):
    """Chamada JSON autenticada. Devolve (status, dict)."""
    dados = json.dumps(corpo).encode() if corpo is not None else None
    req = urllib.request.Request(
        f"{API_URL}{caminho}",
        data=dados,
        method=metodo,
        headers={
            "Authorization": f"Bearer {TOKEN}",
            "x-worker-id": WORKER_ID,
            **({"Content-Type": "application/json"} if dados else {}),
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            texto = resp.read().decode("utf-8", "replace")
            return resp.status, (json.loads(texto) if texto else {})
    except urllib.error.HTTPError as e:
        raise ErroApi(e.code, e.read().decode("utf-8", "replace")) from None


def baixar_arquivo(caminho: str, destino: str) -> None:
    req = urllib.request.Request(
        f"{API_URL}{caminho}",
        headers={"Authorization": f"Bearer {TOKEN}", "x-worker-id": WORKER_ID},
    )
    with urllib.request.urlopen(req, timeout=120) as resp, open(destino, "wb") as f:
        while True:
            bloco = resp.read(64 * 1024)
            if not bloco:
                break
            f.write(bloco)


def carregar_modelo():
    from faster_whisper import WhisperModel

    log(f"carregando modelo {MODELO} ({COMPUTE}, CPU) — primeira vez baixa ~500 MB")
    kwargs = {"device": "cpu", "compute_type": COMPUTE}
    if CPU_THREADS > 0:
        kwargs["cpu_threads"] = CPU_THREADS
    modelo = WhisperModel(MODELO, **kwargs)
    log("modelo pronto")
    return modelo


def transcrever(modelo, caminho: str) -> tuple[str, str | None, float | None]:
    segmentos, info = modelo.transcribe(
        caminho,
        language=IDIOMA or None,
        beam_size=BEAM_SIZE,
        vad_filter=True,
        vad_parameters={"min_silence_duration_ms": 500},
    )
    texto = " ".join(s.text.strip() for s in segmentos if s.text.strip()).strip()
    idioma = getattr(info, "language", None) or (IDIOMA or None)
    duracao = getattr(info, "duration", None)
    return texto, idioma, (float(duracao) if duracao else None)


def heartbeat(midia_id: str, parar: threading.Event) -> None:
    """Renova o lease enquanto transcreve (áudio longo em CPU lenta)."""
    while not parar.wait(60):
        try:
            chamar_api("POST", f"/pro-labore/transcricao-worker/midias/{midia_id}/renovar",
                       {"workerId": WORKER_ID}, timeout=30)
        except Exception as e:  # lease perdido aparece no concluir (409)
            log(f"heartbeat falhou para {midia_id}: {e}")


def processar(modelo, trabalho: dict) -> None:
    midia_id = trabalho["midiaId"]
    tentativa = trabalho.get("tentativa")
    log(f"áudio {midia_id} (tentativa {tentativa}, {trabalho.get('duracaoSeg')}s)")
    parar_hb = threading.Event()
    fio = threading.Thread(target=heartbeat, args=(midia_id, parar_hb), daemon=True)
    fio.start()
    caminho = None
    try:
        with tempfile.NamedTemporaryFile(
            suffix=extensao_do_mime(trabalho.get("mime")), delete=False
        ) as tmp:
            caminho = tmp.name
        baixar_arquivo(trabalho["arquivoUrl"], caminho)
        texto, idioma, duracao = transcrever(modelo, caminho)
        if not texto:
            chamar_api("POST", f"/pro-labore/transcricao-worker/midias/{midia_id}/falhar",
                       {"workerId": WORKER_ID, "erro": "Sem fala detectada no áudio (VAD).",
                        "definitivo": True})
            log(f"áudio {midia_id}: sem fala detectada, fechado como falha definitiva")
            return
        chamar_api("POST", f"/pro-labore/transcricao-worker/midias/{midia_id}/concluir",
                   {"workerId": WORKER_ID, "texto": texto, "idioma": idioma,
                    "modelo": f"faster-whisper-{MODELO}-{COMPUTE}", "duracaoSeg": duracao})
        log(f"áudio {midia_id}: transcrito ({len(texto)} caracteres)")
    except ErroApi as e:
        if e.status == 409:
            log(f"áudio {midia_id}: lease perdido (outro worker assumiu); nada gravado")
            return
        raise
    finally:
        parar_hb.set()
        if caminho:
            try:
                os.unlink(caminho)
            except OSError:
                pass


def reportar_falha(trabalho: dict, erro: Exception) -> None:
    try:
        chamar_api("POST",
                   f"/pro-labore/transcricao-worker/midias/{trabalho['midiaId']}/falhar",
                   {"workerId": WORKER_ID, "erro": f"{type(erro).__name__}: {erro}"[:500]})
    except Exception as e:
        log(f"não conseguiu reportar falha de {trabalho['midiaId']}: {e} "
            "(lease vence e o áudio volta para a fila)")


def aguardar_configuracao() -> bool:
    """True quando dá para trabalhar. Sem token/URL, espera sem quebrar."""
    if API_URL and TOKEN:
        return True
    log("aguardando configuração: defina ARIES_API_URL e TRANSCRICAO_WORKER_TOKEN "
        "(a fila de transcrição fica PENDENTE até lá)")
    _parar.wait(60)
    return False


def main() -> int:
    signal.signal(signal.SIGTERM, lambda *_: _parar.set())
    signal.signal(signal.SIGINT, lambda *_: _parar.set())
    log(f"worker {WORKER_ID} iniciando (modelo {MODELO} {COMPUTE}, idioma {IDIOMA}, concorrência 1)")
    modelo = None
    while not _parar.is_set():
        tocar_vivo()
        if not aguardar_configuracao():
            continue
        if modelo is None:
            try:
                modelo = carregar_modelo()
            except Exception as e:
                log(f"falha ao carregar modelo: {e}; tentando de novo em 120s")
                _parar.wait(120)
                continue
        try:
            _, resposta = chamar_api("POST", "/pro-labore/transcricao-worker/claim",
                                     {"workerId": WORKER_ID}, timeout=30)
        except ErroApi as e:
            if e.status == 503:
                log("API sem TRANSCRICAO_WORKER_TOKEN configurado; aguardando (fila PENDENTE)")
                _parar.wait(60)
            elif e.status == 401:
                log("token recusado pela API (401); confira TRANSCRICAO_WORKER_TOKEN. Aguardando 300s")
                _parar.wait(300)
            else:
                log(f"claim falhou: {e}; aguardando 30s")
                _parar.wait(30)
            continue
        except Exception as e:
            log(f"claim falhou (rede?): {e}; aguardando 30s")
            _parar.wait(30)
            continue
        trabalho = resposta.get("trabalho")
        if not trabalho:
            _parar.wait(POLL_SEGUNDOS)
            continue
        try:
            processar(modelo, trabalho)
        except Exception as e:
            log(f"falha processando {trabalho.get('midiaId')}: {e}")
            reportar_falha(trabalho, e)
    log("encerrando")
    return 0


if __name__ == "__main__":
    sys.exit(main())
