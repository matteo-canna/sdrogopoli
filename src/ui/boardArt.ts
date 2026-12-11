// Le illustrazioni dei tabelloni (il centro, raddrizzato dalle immagini di Matteo).
// Servono alla scelta del tabellone, al centro del tabellone 2D e al suolo della vista 3D.
import lagoArt from '../assets/images/board_lago.jpg';
import alpiArt from '../assets/images/board_alpi.jpg';
import ventiArt from '../assets/images/board_venti.jpg';

export const BOARD_ART: Record<string, string> = {
  lago: lagoArt,
  alpi: alpiArt,
  venti: ventiArt,
};

export function boardArt(id: string): string | undefined {
  return BOARD_ART[id];
}
