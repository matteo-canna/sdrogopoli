// Banco di prova dei test: molti test del motore usano le caselle del tabellone classico
// ("periferia-1", "lungolago-2"…). Da dicembre 2026 quel tabellone non si sceglie più nel gioco
// ma resta tra quelli di prima, quindi i test lo caricano prima di tutto il resto.
// I tre tabelloni nuovi hanno i loro test in tabelloni-illustrati.test.ts.
import { setBoard } from '../src/data';

setBoard('citta');
