# NORRSKEN Ride

Egen inomhuscykel-app för BH Fitness Smart Bike Lyon (Bluetooth FTMS).

**Öppna:** https://colers-coder.github.io/Norssken-ride/
- Dator: Chrome eller Edge.
- iPhone: appen Bluefy (Safari saknar Bluetooth för webbsidor).

Fjällsjörundan (19,5 km, påhittad) i 3D med three.js: by, sjöar, skog, klättringen Vargberget, odlingslandskap, andra cyklister att köra om, segment med personbästa, älgar, publik och norrsken efter 30 minuter.

Banor: Fjällsjörundan, Norrskensnatten, Kustvägen, Ökenkusten och Neonnatten (välj på startsidan). Veckans cykelpass ligger i `plan.js`. Strava-uppladdning kräver en egen Strava API-app (instruktioner på startsidan).

Filer: `index.html` (gränssnitt och åkvyn: datapanel, minikarta, passets steg och åkare nära dig), `app.js` (Bluetooth, pass, fysik, händelser), `world.js` (3D-världen), `desert.js` (Ökenkustens öken, pyramider och kuststad), `body.js` (åkarnas kroppar: anatomi, ansikten, hår, kläder och skor), `mats.js` (riktiga material i läget Hög: fotoskannade texturer från Poly Haven, CC0, i `assets/tex/`), `route.js` (banorna), `vendor/` (three.js).
