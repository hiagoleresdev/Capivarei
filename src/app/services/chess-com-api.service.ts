import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import {
  ChessComArchivesResponse,
  ChessComMonthlyGamesResponse,
  ImportedGame,
} from '../models/chess.model';
import { normalizeChessComGame } from './chess-com-normalizer';

const CHESS_COM_API_BASE = 'https://api.chess.com/pub/player';

@Injectable({
  providedIn: 'root',
})
export class ChessComApiService {
  private readonly http = inject(HttpClient);

  async fetchRecentGames(username: string, limit = 15): Promise<ImportedGame[]> {
    const cleanUsername = username.trim().toLowerCase();
    if (!cleanUsername) {
      throw new Error('Digite um nome de usuário do Chess.com.');
    }

    let archives: string[];
    try {
      const response = await firstValueFrom(
        this.http.get<ChessComArchivesResponse>(
          `${CHESS_COM_API_BASE}/${encodeURIComponent(cleanUsername)}/games/archives`,
        ),
      );
      archives = response.archives ?? [];
    } catch (error) {
      throw this.mapHttpError(error, cleanUsername);
    }

    if (archives.length === 0) {
      return [];
    }

    const collected: ImportedGame[] = [];

    // Percorre dos meses mais recentes para os mais antigos até atingir o limite desejado
    for (let i = archives.length - 1; i >= 0 && collected.length < limit; i--) {
      const archiveUrl = archives[i];
      if (!archiveUrl) {
        continue;
      }

      try {
        const monthData = await firstValueFrom(
          this.http.get<ChessComMonthlyGamesResponse>(archiveUrl),
        );
        const rawGames = monthData.games ?? [];

        for (let j = rawGames.length - 1; j >= 0 && collected.length < limit; j--) {
          const rawGame = rawGames[j];
          if (!rawGame) {
            continue;
          }
          const normalized = normalizeChessComGame(rawGame, cleanUsername);
          if (normalized) {
            collected.push(normalized);
          }
        }
      } catch (error) {
        throw this.mapHttpError(error, cleanUsername);
      }
    }

    return collected.sort((a, b) => b.endTime - a.endTime);
  }

  private mapHttpError(error: unknown, username: string): Error {
    if (error instanceof HttpErrorResponse) {
      if (error.status === 404) {
        return new Error(`Usuário "${username}" não encontrado no Chess.com.`);
      }
      if (error.status === 429) {
        return new Error('Limite de requisições do Chess.com atingido. Aguarde alguns segundos e tente novamente.');
      }
      if (error.status === 0) {
        return new Error('Não foi possível conectar à API do Chess.com. Verifique sua conexão.');
      }
    }
    return new Error('Erro inesperado ao buscar partidas no Chess.com.');
  }
}
