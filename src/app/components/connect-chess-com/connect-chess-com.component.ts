import { DatePipe } from '@angular/common';
import { Component, inject, output, signal } from '@angular/core';
import { ImportedGame } from '../../models/chess.model';
import { ChessComApiService } from '../../services/chess-com-api.service';

const LAST_USERNAME_KEY = 'capivarei:last-chesscom-username';

const TIME_CLASS_LABELS: Record<string, string> = {
  bullet: 'Bullet',
  blitz: 'Blitz',
  rapid: 'Rápida',
  daily: 'Diária',
};

@Component({
  selector: 'app-connect-chess-com',
  standalone: true,
  imports: [DatePipe],
  templateUrl: './connect-chess-com.component.html',
  styleUrl: './connect-chess-com.component.css',
})
export class ConnectChessComComponent {
  private readonly chessComApi = inject(ChessComApiService);

  readonly gameSelected = output<ImportedGame>();

  readonly username = signal<string>(this.loadSavedUsername());
  readonly loading = signal<boolean>(false);
  readonly errorMessage = signal<string | null>(null);
  readonly games = signal<ImportedGame[]>([]);
  readonly selectedGameId = signal<string | null>(null);
  readonly hasSearched = signal<boolean>(false);

  onUsernameInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.username.set(input.value);
  }

  async onSubmit(event: Event): Promise<void> {
    event.preventDefault();
    const current = this.username().trim();
    if (!current) {
      this.errorMessage.set('Digite seu usuário do Chess.com para buscar as partidas.');
      return;
    }

    this.loading.set(true);
    this.errorMessage.set(null);
    this.hasSearched.set(true);

    try {
      const imported = await this.chessComApi.fetchRecentGames(current, 15);
      this.games.set(imported);
      localStorage.setItem(LAST_USERNAME_KEY, current);
      if (imported.length > 0 && !this.selectedGameId()) {
        this.selectGame(imported[0]);
      }
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Falha ao buscar partidas no Chess.com.';
      this.errorMessage.set(message);
      this.games.set([]);
    } finally {
      this.loading.set(false);
    }
  }

  selectGame(game: ImportedGame): void {
    this.selectedGameId.set(game.id);
    this.gameSelected.emit(game);
  }

  formatTimeClass(timeClass: string): string {
    return TIME_CLASS_LABELS[timeClass] ?? timeClass;
  }

  private loadSavedUsername(): string {
    try {
      return localStorage.getItem(LAST_USERNAME_KEY) ?? '';
    } catch {
      return '';
    }
  }
}
