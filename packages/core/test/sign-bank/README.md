# Testbank för skyltmotorn (facit)

Varje fall i `cases.ts` är en skylt som AI:n ska skriva av (schema v2, tavla för tavla)
plus facit: vid en viss tid och för en viss förare, vad svaret måste bli.
Foton ligger i `photos/`.

- Nytt fel från verkligheten: lägg till fotot i `photos/`, skriv avskriften och facit i `cases.ts`.
- Fall med `retake: true` måste ge "ta en ny bild", aldrig ett svar.
- Körs av `npx vitest run` (och GitHub Actions på varje PR).

Kalender i facit: december 2026, mån 7, tis 8, ons 9, tor 10, fre 11, lör 12, sön 13.
Ons 23/12 = dag före helgdag (julafton), tor 24/12 = helgdag.
