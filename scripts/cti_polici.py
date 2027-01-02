"""Etapa 1: čtení polic z fotek (lokální pokus, mimo appku).

  .venv\\Scripts\\python scripts\\cti_polici.py --odhad                 jen spočítá velikost a cenu, nic neposílá
  .venv\\Scripts\\python scripts\\cti_polici.py --model sonnet --max 1  pošle nejvýš 1 fotku

Jedna fotka = jedno volání, bez opakování. Stejná fotka se stejným modelem a promptem se podruhé neposílá.
Výsledky a spotřeba jdou do vysledky/ (mimo git).
"""
import argparse
import base64
import csv
import hashlib
import io
import json
import math
import sys
import time
from datetime import datetime
from pathlib import Path

from PIL import Image, ImageOps, UnidentifiedImageError

KOREN = Path(__file__).resolve().parent.parent
FOTKY = KOREN / "testy-fotky"
VYSLEDKY = KOREN / "vysledky"
LOG = VYSLEDKY / "spotreba.csv"

# Ceny v $ za milion tokenů, ceník ověřen 1. 1. 2027: vstup, zápis do cache, čtení z cache, výstup
MODELY = {
    "sonnet": ("claude-sonnet-5-6", 2.00, 2.50, 0.10, 10.00),
    "haiku": ("claude-haiku-5-5", 0.10, 0.125, 0.01, 0.50),
}
KURZ = 21.0  # Kč/$, předpoklad
MAX_HRANA = 2576  # dokumentace: modely 4.7 a novější
MAX_TOKENU_OBRAZKU = 4784
MAX_VYSTUP = 16000

PROMPT = """Na fotce je police s knihami. Přepiš knihy z hlavní řady, tedy z řady vpředu na jedné focené polici, podle textu na hřbetech, zleva doprava, potom knihy položené naležato vpředu na téže polici.

Pravidla:
- Zadní řadu, knihy ze sousedních polic a knihy useknuté okrajem fotky vynech: nedávej je do seznamu, nepočítej je do necitelnych a nehlas je.
- Knihy stojící za komínem ležatých knih nebo za opřenou knihou jsou zadní řada, i když jdou jejich hřbety přečíst. Knihy stojící vedle komínu ve stejné hloubce patří do hlavní řady.
- Jediná výjimka: částečně useknutá kniha z hlavní řady, u které jde přečíst název, do seznamu patří s jistotou "castecne".
- Piš jen to, co na hřbetu opravdu vidíš. Chybějící nebo nečitelný text nedoplňuj z paměti, ani když knihu poznáváš.
- Zachovej českou diakritiku.
- autor a nakladatel: když na hřbetu nejsou nebo nejdou přečíst, dej null. Nakladatele uveď i podle čitelného loga s názvem.
- jistota: "precteno", když je název i autor celý čitelný. "castecne", když je kterákoli část nejistá, useknutá nebo odhadnutá.
- Neuseknutou knihu z hlavní řady, u které nepřečteš ani název, do seznamu nedávej a započítej ji do necitelnych.
- Každou fyzickou knihu uveď jednou.
- upozorneni: jen to, co se opravdu týká hlavní řady (zakryté knihy, hřbet otočený dozadu, rozmazaná fotka)."""

# NEOTESTOVÁNO. Pravidlo pro etapu 4, zatím se do PROMPT nepřidává (změna promptu znamená nové placené volání).
# Potřebuje i novou hodnotu "jine_medium" ve SCHEMA (upozorneni).
PRAVIDLA_ETAPA4 = """- Gramodesky, CD a DVD nedávej mezi knihy ani do necitelnych. Když na fotce jsou, přidej do upozorneni hodnotu "jine_medium"."""


def text_nebo_null():
    return {"anyOf": [{"type": "string"}, {"type": "null"}]}


SCHEMA = {
    "type": "object",
    "additionalProperties": False,
    "required": ["knihy", "necitelnych", "upozorneni"],
    "properties": {
        "knihy": {
            "type": "array",
            "items": {
                "type": "object",
                "additionalProperties": False,
                "required": ["nazev", "autor", "nakladatel", "jistota"],
                "properties": {
                    "nazev": {"type": "string"},
                    "autor": text_nebo_null(),
                    "nakladatel": text_nebo_null(),
                    "jistota": {"type": "string", "enum": ["precteno", "castecne"]},
                },
            },
        },
        "necitelnych": {"type": "integer"},
        "upozorneni": {
            "type": "array",
            "items": {"type": "string", "enum": ["zakryte", "hrbetem_dozadu", "rozmazane"]},
        },
    },
}


def tokeny_obrazku(w, h):
    return math.ceil(w / 28) * math.ceil(h / 28)


def zmensi(cesta):
    """JPEG v největší velikosti, kterou model využije. Nikdy nezvětšuje."""
    with Image.open(cesta) as im:
        im = ImageOps.exif_transpose(im).convert("RGB")
    w, h = im.size
    m = min(1.0, MAX_HRANA / max(w, h))
    while tokeny_obrazku(round(w * m), round(h * m)) > MAX_TOKENU_OBRAZKU:
        m *= 0.995
    if m < 1:
        im = im.resize((round(w * m), round(h * m)), Image.LANCZOS)
    buf = io.BytesIO()
    im.save(buf, "JPEG", quality=90)  # nový soubor bez EXIF, tedy i bez polohy
    return buf.getvalue(), im.size


def cena(model, vstup, zapis, cteni, vystup):
    _, c_vstup, c_zapis, c_cteni, c_vystup = MODELY[model]
    return (vstup * c_vstup + zapis * c_zapis + cteni * c_cteni + vystup * c_vystup) / 1e6


def zapis_log(radek):
    novy = not LOG.exists()
    with LOG.open("a", newline="", encoding="utf-8-sig" if novy else "utf-8") as f:
        w = csv.DictWriter(f, fieldnames=list(radek), delimiter=";")
        if novy:
            w.writeheader()
        w.writerow(radek)


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    p = argparse.ArgumentParser()
    p.add_argument("--model", choices=MODELY, default="sonnet")
    p.add_argument("--max", type=int, default=1, help="nejvýš tolik volání (výchozí 1)")
    p.add_argument("--effort", choices=["low", "medium", "high"], default="medium")
    p.add_argument("--odhad", action="store_true", help="nic neposílá")
    a = p.parse_args()

    fotky = sorted(f for f in FOTKY.glob("*") if f.suffix.lower() in {".jpg", ".jpeg", ".png", ".heic"}) if FOTKY.exists() else []
    if not fotky:
        sys.exit(f"Ve složce {FOTKY} nejsou žádné fotky.")
    VYSLEDKY.mkdir(exist_ok=True)
    nastaveni = json.dumps([PROMPT, SCHEMA, a.effort, MAX_HRANA], ensure_ascii=False, sort_keys=True)

    client = None
    poslano = 0
    for f in fotky:
        otisk = hashlib.sha256(f.read_bytes() + nastaveni.encode()).hexdigest()[:16]
        cil = VYSLEDKY / f"{f.stem}_{a.model}_{otisk}.json"
        if cil.exists():
            print(f"{f.name}: už zpracováno, neposílám")
            continue
        try:
            data, (w, h) = zmensi(f)
        except UnidentifiedImageError:
            print(f"{f.name}: nejde otevřít (HEIC?), ulož ji jako JPG")
            continue
        tok = tokeny_obrazku(w, h)
        print(f"{f.name}: {w}x{h}, {len(data) // 1024} kB, obrázek asi {tok} tokenů, "
              f"odhad {cena(a.model, tok + 1000, 0, 0, 1500) * KURZ:.2f} Kč")
        if a.odhad:
            continue
        if poslano >= a.max:
            print(f"Konec: limit {a.max} volání.")
            break

        import anthropic
        if client is None:
            from dotenv import dotenv_values
            klic = dotenv_values(KOREN / ".env").get("KNIHOVNA_ANTHROPIC_API_KEY")
            if not klic:
                sys.exit("V souboru .env chybí KNIHOVNA_ANTHROPIC_API_KEY.")
            client = anthropic.Anthropic(api_key=klic, max_retries=0, timeout=180)

        poslano += 1
        zacatek = time.time()
        try:
            r = client.messages.create(
                model=MODELY[a.model][0],
                max_tokens=MAX_VYSTUP,
                system=[{"type": "text", "text": PROMPT, "cache_control": {"type": "ephemeral"}}],
                output_config={"effort": a.effort, "format": {"type": "json_schema", "schema": SCHEMA}},
                messages=[{"role": "user", "content": [
                    {"type": "image", "source": {"type": "base64", "media_type": "image/jpeg",
                                                 "data": base64.standard_b64encode(data).decode()}},
                    {"type": "text", "text": "Přepiš knihy z této fotky."},
                ]}],
            )
        except anthropic.APIStatusError as e:
            sys.exit(f"Chyba API {e.status_code}: {e.message}")
        except anthropic.APIConnectionError as e:
            sys.exit(f"Spojení selhalo: {e}")

        u = r.usage
        zapis, cteni = u.cache_creation_input_tokens or 0, u.cache_read_input_tokens or 0
        usd = cena(a.model, u.input_tokens, zapis, cteni, u.output_tokens)
        text = next((b.text for b in reversed(r.content) if b.type == "text"), "")
        zapis_log({
            "cas": datetime.now().isoformat(timespec="seconds"), "misto": "cti_polici.py", "spoustec": "rucni",
            "model": r.model, "effort": a.effort, "input": u.input_tokens, "cache_creation": zapis, "cache_read": cteni,
            "output": u.output_tokens, "delka_promptu": len(PROMPT), "delka_odpovedi": len(text),
            "stop": r.stop_reason, "sekund": round(time.time() - zacatek, 1), "usd": f"{usd:.6f}",
        })
        if r.stop_reason != "end_turn":
            sys.exit(f"{f.name}: nepoužitelná odpověď ({r.stop_reason}), zaplaceno {usd * KURZ:.2f} Kč")
        vysledek = json.loads(text)
        cil.write_text(json.dumps({"fotka": f.name, "model": r.model, "usd": usd, **vysledek},
                                  ensure_ascii=False, indent=2), encoding="utf-8")
        print(f"  {len(vysledek['knihy'])} knih, nečitelných {vysledek['necitelnych']}, {usd * KURZ:.2f} Kč, "
              f"{time.time() - zacatek:.0f} s -> {cil.name}")


if __name__ == "__main__":
    main()
