import { allPages } from '../client'
import type { Game, GameResponse } from './model'

export function toGame(game: GameResponse): Game {
  return {
    ...game,
    cover: game.cover.url,
    // Older API builds omit the field; treat that like an unsampled cover.
    coverPalette: game.cover.palette ?? null,
  }
}

export async function getGames(signal: AbortSignal): Promise<Game[]> {
  // The server owns Steam aggregation and display-hour rounding.
  return (await allPages<GameResponse>('/games', signal)).map(toGame)
}
