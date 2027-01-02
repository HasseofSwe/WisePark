# Mätning av skyltläsningen

Mäter hur ofta AI:n (samma prompt, schema och modell som `read-sign`) skriver av en skylt fel, och vad det blir för svar i appen.

1. `NODE_PATH=$(npm root -g) npx tsx scripts/sign-eval/render.mts eval/synth` ritar 3 varianter (rak, vinklad, skymning) av varje testbankfall. Facit = bankens avskrift.
2. Riktiga foton: lägg `<id>.jpg` + `<id>.facit.json` (`{ "transcription": {...} }`, valfritt `checks`) i t.ex. `eval/riktiga/`.
3. `ANTHROPIC_API_KEY=... npx tsx scripts/sign-eval/run.mts --dir eval/synth --runs 3` skriver `eval/rapport/rapport.md`.
   Avslutskod 2 om något falskt "ja" hittas.

Falskt ja = facit säger förbjudet men appen skulle säga ok. Ska alltid vara 0.
Syntetiska bilder täcker kombinationer, tider och text, inte glans, vinklar, smuts eller riktiga symboler.
