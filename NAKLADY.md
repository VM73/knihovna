# Náklady – Knihovna

Kurz 21 Kč/$ je předpoklad z 1. 1. 2027. Čistý čas je podle časů sezení, bez pauz nad 15 minut.

| Etapa | Čistý čas | Claude Code | AI API | GitHub | Supabase |
| --- | --- | --- | --- | --- | --- |
| 0 + 1 (1. 1. 2027) | asi 65 min | předplatné; asi 104 tis. tokenů výstup, 13,9 mil. vstup (z toho 13,4 mil. z cache), ekvivalent asi 170 Kč | 12 volání, **3,00 Kč** (Sonnet 2,79 Kč, Haiku 0,21 Kč) | veřejné Pages zdarma, vlastní Actions 0 min | beze změny, jen čtení |
| 2, body 2 a 3 (1. 1. 2027) | asi 69 min | předplatné; asi 155 tis. tokenů výstup, 14,7 mil. vstup (z toho 14,1 mil. z cache), ekvivalent asi 215 Kč | 0 | 0 min | migrace 001, jednotky kB |
| 3, čárový kód (1. 1. 2027) | asi 31 min | předplatné; asi 97 tis. výstup, 10,4 mil. vstup (10,1 mil. z cache), ekvivalent asi 140 Kč | 0 | 0 min | beze změny |
| 4, fotka police, stavba, nasazení a oprava přihlášení (1. a 2. 1. 2027) | asi 43 min | předplatné; asi 173 tis. výstup, 19,6 mil. vstup (19,1 mil. z cache), ekvivalent asi 255 Kč | 0, v testech napodobeno | 0 min | migrace 002 a funkce `knihovna-cti-polici`, 0 Kč |
| Verze 6: hlavní řada u fotky, hledání, filtry, hromadný přesun (2. 1. 2027) | asi 25 min | předplatné; asi 61 tis. výstup, 5,5 mil. vstup (5,2 mil. z cache), ekvivalent asi 90 Kč | 0, v testech napodobeno | 0 min | beze změny, bez migrace |
| Verze 6, doplnění: přesun bez nechtěného mazání, nasazení webu, zkouška promptu (2. 1. 2027) | asi 20 min | předplatné; asi 35 tis. výstup, 4,5 mil. vstup (4,2 mil. z cache), ekvivalent asi 70 Kč | 6 volání Sonnet, **2,86 Kč** | 0 min | beze změny, funkce nenasazena |
| Prompt pro fotku police: pravidlo o zadní řadě, zkouška, nasazení funkce (2. 1. 2027) | asi 5 min | předplatné; asi 15 tis. výstup, 2,3 mil. vstup (skoro vše z cache), ekvivalent asi 25 Kč | 4 volání Sonnet, **2,11 Kč** | 0 min | funkce `knihovna-cti-polici` verze 3, 0 Kč |
| Verze 7: pohled Police, obálky, žánry, další filtry (2. 1. 2027) | asi 20 min | předplatné; asi 65 tis. výstup, 4,0 mil. vstup (3,7 mil. z cache), ekvivalent asi 95 Kč | 0 | 0 min | beze změny, bez migrace |
| Verze 7 nasazení, verze 8: rozložení pro počítač (2. 1. 2027) | asi 25 min | předplatné; asi 75 tis. výstup, 4,3 mil. vstup (4,0 mil. z cache), ekvivalent asi 95 Kč | 0 | 0 min | beze změny, bez migrace |
| Verze 8 nasazení, verze 9: fotky polic na počítači (2. 1. 2027) | asi 20 min | předplatné; asi 50 tis. výstup, 4,0 mil. vstup (3,9 mil. z cache), ekvivalent asi 60 Kč | 0, v testech napodobeno | 0 min | beze změny, bez migrace |
| Verze 9 nasazení, zákaz spojení testů na Supabase (2. 1. 2027) | asi 6 min | předplatné, ekvivalent asi 25 Kč | 0, v testech napodobeno | 0 min | beze změny, bez migrace |
| Verze 10: záloha, připomínka, kontrola zálohy, README (2. 1. 2027) | asi 15 min | předplatné, ekvivalent asi 50 Kč | 0, v testech napodobeno | 0 min | beze změny, bez migrace |
| **Celkem** | **asi 344 min** | **ekvivalent asi 1 290 Kč** | **7,97 Kč** | **0 Kč** | **0 Kč** |

Ekvivalent je podle ceníku Claude Opus 5.6 (vstup 4 $, zápis do cache 8 $, čtení z cache 0,20 $, výstup 20 $ za milion tokenů). Skutečně se platí jen předplatné.

Odhad provozu etapy 4: asi 0,5 Kč za fotku, první soupis 500 knih 12 až 20 Kč, potom 3 až 5 Kč měsíčně.

Limity: workspace Anthropic `knihovna` 2 $ měsíčně. Supabase free tier 500 MB DB a 1 GB Storage sdílí všechny appky v projektu, k 1. 1. 2027 je obsazeno 12,7 MB DB.
