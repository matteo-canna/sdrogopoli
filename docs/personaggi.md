# Le pedine

Le pedine del gioco sono 20 personaggi illustrati, originali di Gioco Folle!: banchiere, poliziotto,
ladro, muratore, signora con l'ombrellino, detective, sindaco, pilota, chef, dottoressa, uomo d'affari,
postino, giornalista, aviatore, pompiere, atleta, capitano di nave, mago, pasticcera e giardiniere.
Dal 11 dicembre 2026 sostituiscono tutte le pedine precedenti (avventurieri KayKit, robottino, gatto,
astronauta e le 30 pedine da collezione), per scelta di Matteo.

## I file

Ogni pedina è un'immagine WebP con lo sfondo trasparente in `public/pedine/<id>.webp` (circa
240×330 pixel, 15-20 KB). Sono ritagliate dal foglio originale con 20 figure in griglia 5×4: lo sfondo
si toglie con `rembg` (modello `isnet-general-use`) e l'immagine si stringe attorno alla figura.
Il banchiere è stato ritoccato a mano per distinguerlo da mascotte famose: giacca verde, nastro del
cilindro dorato, fascia blu con bordi d'oro, occhiali tondi al posto del monocolo, baffi castani e la
Ƒ dei foulbucks sul sacco.

## Dove si vedono

- Scelta della pedina (`src/ui/lookPicker.ts`): tessere con la figurina e anteprima grande su un
  piedistallo del colore del giocatore.
- Tabellone 2D (`renderBoard` in `src/ui/view.ts`): la figurina sopra un dischetto del colore del
  giocatore, con la sigla in un angolo per chi non distingue i colori.
- Vista 3D (`src/ui/three/characters3d.ts`, `IllustratedPiece`): la figurina è uno sprite sempre
  rivolto verso la telecamera, appoggiato su un anello del colore del giocatore. Le pose (`idle`,
  `walk`, `jump`, `cheer`, `hit`, `collect`, `build`, `sit`, `defeat`) sono piccoli movimenti
  dello sprite: saltelli, oscillazioni, schiacciamento, inclinazione.

## Partite e profili vecchi

Un aspetto con una pedina che non esiste più (per esempio `knight` o `char_samurai`) riceve la pedina
illustrata del suo posto e tiene il colore (`appearanceOf` in `src/ui/characters.ts`, `loadLooks` in
`lookPicker.ts`, `cleanLook` per il gioco online). I campi `hat`, `cape`, `item`, `finish`,
`accentColor` e `baseStyle` di `Appearance` restano nel tipo solo per leggere i salvataggi vecchi.

## Modalità Eroi

Ogni pedina ha l'abilità più affine al suo mestiere (`CHARACTER_TO_HERO` in `src/engine/heroes.ts`):
per esempio il banchiere ha "Contabile", il muratore "Mastro muratore", il ladro "Fiuto d'affari".

## Aggiungerne una

1. Mettere l'immagine trasparente in `public/pedine/<id>.webp`.
2. Aggiungere `[id, emoji]` a `PIECES` in `src/ui/characters.ts`.
3. Aggiungere il nome `char.<id>` in `src/i18n/it.ts`, `en.ts` ed `es.ts`.
4. Scegliere l'abilità in `CHARACTER_TO_HERO`.

`tests/pedine.test.ts` controlla che ogni pedina abbia immagine, nome e abilità.
