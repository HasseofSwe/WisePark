# Solna: parkeringsregler från Transportstyrelsen (RDT)

Datafilen `app/src/data/solna-rdt.json` byggs i förväg (inte i appen) av:
1. Hämtning: `hamta-kommun.ps1` (SOAP mot rdt.transportstyrelsen.se, ett delresultat i taget).
2. Vägnät: NVDB (Lastkajen, GeoPackage). RDT-länk-id `3:NNN` = `Net_VAG_LinkSequence.OID`; relativ sträcka 0–1 längs sekvensen.
3. Tolkning: kod-värden översätts med RDT:s datakatalog (v35). Bara regler som tolkas helt tas med (fras 272 tillåtelse + avgift, fras 121 förbudstider, taxa, tidsgräns). Resten är gult "Fota skylten".

Så svarar appen: närmaste segment inom 18 m; olika regler på vägens två sidor ger gult; avgift ger gult med taxa ("avgiftstider på skylten", avgiftstider ingår inte i RDT-datan).
Källa och licens: Transportstyrelsen (öppna data), NVDB/Trafikverket (CC0).
Täckning v1: 642 av 1 096 parkeringsföreskrifter (1 447 vägavsnitt). Saknas: vinkelparkering, stoppförbud, rörelsehindrade, dagslag (vardag/helgdag), ordningsdagar, regler utan sträcka.
