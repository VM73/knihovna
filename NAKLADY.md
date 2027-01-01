# Náklady – Knihovna

Kurz 21 Kč/$ je předpoklad z 1. 1. 2027. Čistý čas je podle časů sezení, bez pauz nad 15 minut.

| Etapa | Čistý čas | Claude Code | AI API | GitHub | Supabase |
| --- | --- | --- | --- | --- | --- |
| 0 + 1 (1. 1. 2027) | asi 65 min | předplatné; asi 104 tis. tokenů výstup, 13,9 mil. vstup (z toho 13,4 mil. z cache), ekvivalent asi 170 Kč | 12 volání, **3,00 Kč** (Sonnet 2,79 Kč, Haiku 0,21 Kč) | veřejné Pages zdarma, vlastní Actions 0 min | beze změny, jen čtení |
| 2, body 2 a 3 (1. 1. 2027) | asi 69 min | předplatné; asi 155 tis. tokenů výstup, 14,7 mil. vstup (z toho 14,1 mil. z cache), ekvivalent asi 215 Kč | 0 | 0 min | migrace 001, jednotky kB |
| 3, čárový kód (1. 1. 2027) | asi 31 min | předplatné; asi 97 tis. výstup, 10,4 mil. vstup (10,1 mil. z cache), ekvivalent asi 140 Kč | 0 | 0 min | beze změny |
| 4, fotka police, stavba (1. 1. 2027) | asi 20 min | předplatné; asi 125 tis. výstup, 5,5 mil. vstup (5,1 mil. z cache), ekvivalent asi 125 Kč | 0, v testech napodobeno | 0 min | nic nespuštěno |
| **Celkem** | **asi 185 min** | **ekvivalent asi 650 Kč** | **3,00 Kč** | **0 Kč** | **0 Kč** |

Ekvivalent je podle ceníku Claude Opus 5.6 (vstup 4 $, zápis do cache 8 $, čtení z cache 0,20 $, výstup 20 $ za milion tokenů). Skutečně se platí jen předplatné.

Odhad provozu etapy 4: asi 0,5 Kč za fotku, první soupis 500 knih 12 až 20 Kč, potom 3 až 5 Kč měsíčně.

Limity: workspace Anthropic `knihovna` 2 $ měsíčně. Supabase free tier 500 MB DB a 1 GB Storage sdílí všechny appky v projektu, k 1. 1. 2027 je obsazeno 12,7 MB DB.
