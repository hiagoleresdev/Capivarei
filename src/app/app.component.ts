import { Component, signal } from '@angular/core';
import { ConnectChessComComponent } from './components/connect-chess-com/connect-chess-com.component';
import { GameReviewComponent } from './components/game-review/game-review.component';
import { ImportedGame } from './models/chess.model';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [ConnectChessComComponent, GameReviewComponent],
  templateUrl: './app.component.html',
  styleUrl: './app.component.css',
})
export class AppComponent {
  readonly title = 'Capivarei';
  readonly selectedGame = signal<ImportedGame | null>(null);

  onGameSelected(game: ImportedGame): void {
    this.selectedGame.set(game);
  }
}
