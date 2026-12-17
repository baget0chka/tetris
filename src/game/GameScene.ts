import Phaser from "phaser";
import { track } from "../analytics";
import { Board } from "./Board";
import { BoardRenderer } from "./BoardRenderer";
import { UiRenderer } from "./UiRenderer";
import { InputController, InputCallbacks } from "./InputController";
import { TouchController } from "./TouchController";
import { computeLayout } from "./layout";
import { createPiece, resetPieceBag } from "./PieceFactory";
import { ActivePiece, rotateClockwise } from "./tetrominoes";
import {
  FALL_INTERVAL_MS,
  LINE_CLEAR_PAUSE_MS,
  PHASE_2_AUTO_DROP_ROW,
  PHASE_2_SCORE,
  PHASE_2_SPEEDUP,
  PHASE_3_SCORE,
  ROTATION_KICKS,
  SOFT_DROP_INTERVAL_MS,
} from "./constants";

/**
 * Тетрис: сверху падают фигуры, из заполненных рядов линии исчезают,
 * при отсутствии места для новой фигуры игра заканчивается.
 *
 * Управление: A / D — движение, W — поворот, S — ускоренное падение,
 * Пробел — мгновенный сброс вниз (и закрытие окна фазы),
 * R / Enter — начать заново, P / Esc — пауза и продолжение.
 *
 * Сцена-координатор: связывает модель (Board), ввод (InputController),
 * отрисовку (BoardRenderer) и интерфейс (UiRenderer).
 */
export class GameScene extends Phaser.Scene {
  private board = new Board();
  private boardRenderer!: BoardRenderer;
  private uiRenderer!: UiRenderer;
  private inputController!: InputController;
  private touchController!: TouchController;

  /** Есть ли на устройстве сенсорный ввод (телефон/планшет). */
  private hasTouch = false;

  private piece: ActivePiece | null = null;

  private isGameOver = false;
  private isPaused = false;
  /** Текущая фаза: 1 — базовая, 2 — ускорение и автосброс, 3 — только ускорение. */
  private phase = 1;
  /** Открыто окно-объяснение о начале новой фазы: игра замирает. */
  private isPhaseDialogOpen = false;
  private dropTimer = 0;
  /** Остаток короткой паузы после сборки линии (0 — паузы нет). */
  private lineClearPauseTimer = 0;

  constructor() {
    super("GameScene");
  }

  create(): void {
    if (!this.input.keyboard) {
      throw new Error("Keyboard input is unavailable.");
    }

    this.boardRenderer = new BoardRenderer(this);
    this.uiRenderer = new UiRenderer(this);

    // Сенсорный ввод: на телефоне показываем экранные кнопки.
    this.hasTouch = navigator.maxTouchPoints > 0;

    const callbacks: InputCallbacks = {
      onMove: (direction) => this.movePiece(direction),
      onRotate: () => this.rotatePiece(),
      onSoftDrop: () => this.softDropStep(),
      onHardDrop: () => this.hardDrop(),
      onRestart: () => this.restart(),
      onTogglePause: () => this.togglePause(),
      onClosePhaseDialog: () => this.closePhaseDialog(),
    };

    this.inputController = new InputController(this, callbacks);
    this.touchController = new TouchController(this, callbacks);

    // Первичная раскладка под текущий размер окна.
    this.rebuildLayout(this.scale.width, this.scale.height);

    // На телефоне тап закрывает окна (пауза/конец игры/фаза).
    this.input.on("pointerdown", this.handlePointerDown, this);

    // При изменении размера окна/экрана пересобираем макет.
    this.scale.on("resize", this.handleResize, this);
    this.events.once("shutdown", () => {
      this.scale.off("resize", this.handleResize, this);
      this.input.off("pointerdown", this.handlePointerDown, this);
    });

    this.spawnPiece();
    track("game_start");
  }

  /**
   * Тап по экрану на сенсорном устройстве: закрывает окно фазы 2 и
   * перезапускает игру после проигрыша. Пауза управляется кнопкой паузы.
   */
  private handlePointerDown(): void {
    if (this.isPhaseDialogOpen) {
      this.closePhaseDialog();
    } else if (this.isGameOver) {
      this.restart();
    }
  }

  private handleResize(gameSize: Phaser.Structs.Size): void {
    this.rebuildLayout(gameSize.width, gameSize.height);
  }

  /**
   * Пересобирает доску и интерфейс под новый размер экрана и
   * восстанавливает текущее состояние (счёт, панели, фазу).
   */
  private rebuildLayout(width: number, height: number): void {
    const layout = computeLayout(width, height, this.hasTouch);
    this.boardRenderer.rebuild(layout);
    this.uiRenderer.rebuild(layout);
    this.touchController.rebuild(layout);
    this.boardRenderer.draw(this.board, this.piece);
    this.syncUi();
  }

  /** Приводит интерфейс в соответствие с текущим состоянием игры. */
  private syncUi(): void {
    this.uiRenderer.setScore(this.board.score);

    if (this.phase > 1) this.uiRenderer.showPhaseLabel(this.phase);
    else this.uiRenderer.hidePhaseLabel();

    if (this.isGameOver) this.uiRenderer.showGameOver(this.board.score);
    else this.uiRenderer.hideGameOver();

    if (this.isPaused) this.uiRenderer.showPause();
    else this.uiRenderer.hidePause();

    if (this.isPhaseDialogOpen) this.uiRenderer.showPhaseDialog(this.phase);
    else this.uiRenderer.hidePhaseDialog();

    this.touchController.setPaused(this.isPaused);
  }

  update(_time: number, delta: number): void {
    this.inputController.update(delta, this.isPaused, this.isPhaseDialogOpen);
    this.touchController.update(
      delta,
      !this.isPaused && !this.isGameOver && !this.isPhaseDialogOpen,
    );

    // Во время паузы, game over и открытого окна фазы игровое состояние
    // не меняется: таймер падения не тикает, движения и спавн не выполняются.
    if (this.isPaused || this.isGameOver || this.isPhaseDialogOpen) return;

    // Короткая пауза после сборки линии: поле «замирает», чтобы игрок
    // успел заметить результат. Новая фигура появится по её окончании.
    if (this.lineClearPauseTimer > 0) {
      this.lineClearPauseTimer = Math.max(0, this.lineClearPauseTimer - delta);
      if (this.lineClearPauseTimer === 0) {
        this.spawnPiece();
      }
      return;
    }

    if (!this.piece) return;

    this.handleGravity(delta);

    // Вторая фаза: фигура мгновенно сбрасывается, достигнув заданной строки.
    // Третья фаза автосброс отключает — фигурой снова управляет игрок.
    if (this.piece && this.phase === 2 && this.piece.y >= PHASE_2_AUTO_DROP_ROW) {
      this.hardDrop();
    }
  }

  // --- Спавн и гравитация ---------------------------------------------

  private spawnPiece(): void {
    const piece = createPiece();

    if (this.board.collides(piece.shape, piece.x, piece.y)) {
      this.gameOver();
      return;
    }

    this.piece = piece;
    this.dropTimer = 0;
    this.boardRenderer.draw(this.board, this.piece);
  }

  private handleGravity(delta: number): void {
    // Со второй фазы падение ускоряется; третья фаза сохраняет эту скорость.
    const speedup = this.phase >= 2 ? PHASE_2_SPEEDUP : 1;
    const interval =
      (this.inputController.isSoftDropDown()
        ? SOFT_DROP_INTERVAL_MS
        : FALL_INTERVAL_MS) / speedup;
    this.dropTimer += delta;
    if (this.dropTimer >= interval) {
      this.dropTimer = 0;
      this.stepDown();
    }
  }

  // --- Пауза ------------------------------------------------------------

  private togglePause(): void {
    if (this.isGameOver || this.isPhaseDialogOpen) return;

    this.isPaused = !this.isPaused;
    this.inputController.reset();
    this.touchController.setPaused(this.isPaused);

    if (this.isPaused) {
      this.uiRenderer.showPause();
    } else {
      this.uiRenderer.hidePause();
    }
  }

  // --- Окно начала новой фазы -------------------------------------------

  private openPhaseDialog(): void {
    this.isPhaseDialogOpen = true;
    this.uiRenderer.showPhaseLabel(this.phase);
    this.uiRenderer.showPhaseDialog(this.phase);
  }

  private closePhaseDialog(): void {
    if (!this.isPhaseDialogOpen) return;

    this.isPhaseDialogOpen = false;
    this.uiRenderer.hidePhaseDialog();
  }

  // --- Действия с фигурой ---------------------------------------------

  private movePiece(direction: number): void {
    if (this.isGameOver || !this.piece) return;
    if (this.board.collides(this.piece.shape, this.piece.x + direction, this.piece.y))
      return;

    this.piece.x += direction;
    this.boardRenderer.draw(this.board, this.piece);
  }

  private rotatePiece(): void {
    if (this.isGameOver || !this.piece) return;

    const rotated = rotateClockwise(this.piece.shape);
    for (const kick of ROTATION_KICKS) {
      if (!this.board.collides(rotated, this.piece.x + kick, this.piece.y)) {
        this.piece.shape = rotated;
        this.piece.x += kick;
        this.boardRenderer.draw(this.board, this.piece);
        return;
      }
    }
  }

  /** Мягкое падение: сдвиг фигуры ровно на одну клетку вниз. */
  private softDropStep(): void {
    if (this.isGameOver || !this.piece) return;
    this.stepDown();
  }

  private stepDown(): void {
    if (!this.piece) return;

    if (this.board.collides(this.piece.shape, this.piece.x, this.piece.y + 1)) {
      this.lockPiece();
      return;
    }

    this.piece.y += 1;
    this.boardRenderer.draw(this.board, this.piece);
  }

  private hardDrop(): void {
    if (this.isGameOver || !this.piece) return;

    while (!this.board.collides(this.piece.shape, this.piece.x, this.piece.y + 1)) {
      this.piece.y += 1;
    }
    this.lockPiece();
  }

  private lockPiece(): void {
    if (!this.piece) return;

    const { shape, x, y, color } = this.piece;
    const cleared = this.board.lockPiece(shape, x, y, color);
    if (cleared > 0) {
      this.uiRenderer.setScore(this.board.score);

      // Переход в следующую фазу по достижении порога очков:
      // показываем окно с объяснением, игра замирает до нажатия пробела.
      // Фаза 3 важнее: если одним ходом перескочили оба порога, берём её.
      if (this.phase < 3 && this.board.score >= PHASE_3_SCORE) {
        this.phase = 3;
        track("phase_3_reached");
        this.openPhaseDialog();
      } else if (this.phase < 2 && this.board.score >= PHASE_2_SCORE) {
        this.phase = 2;
        track("phase_2_reached");
        this.openPhaseDialog();
      }
    }

    this.piece = null;
    this.dropTimer = 0;

    if (cleared > 0) {
      // Линия собрана: замираем на LINE_CLEAR_PAUSE_MS и только потом
      // выпускаем следующую фигуру.
      this.lineClearPauseTimer = LINE_CLEAR_PAUSE_MS;
      this.boardRenderer.draw(this.board, null);
      return;
    }

    this.spawnPiece();
  }

  // --- Конец игры и рестарт -------------------------------------------

  private trackAttemptFinish(reason: "loss" | "manual_restart"): void {
    track("attempt_finished", {
      score: this.board.score,
      end_phase: String(this.phase),
      end_reason: reason,
    });
  }

  private gameOver(): void {
    if (this.isGameOver) return;
    this.isGameOver = true;
    this.piece = null;
    this.trackAttemptFinish("loss");
    track("game_over");

    this.uiRenderer.showGameOver(this.board.score);
    this.boardRenderer.draw(this.board, null);
  }

  private restart(): void {
    const afterLoss = this.isGameOver;
    if (!afterLoss) this.trackAttemptFinish("manual_restart");

    this.board.reset();
    resetPieceBag();
    this.isGameOver = false;
    this.isPaused = false;
    this.phase = 1;
    this.isPhaseDialogOpen = false;
    this.piece = null;
    this.dropTimer = 0;
    this.lineClearPauseTimer = 0;
    this.inputController.reset();
    this.touchController.reset();

    this.uiRenderer.setScore(0);
    this.uiRenderer.hideGameOver();
    this.uiRenderer.hidePause();
    this.uiRenderer.hidePhaseLabel();
    this.uiRenderer.hidePhaseDialog();

    this.spawnPiece();
    if (afterLoss) track("restart_after_loss");
    track("game_start");
  }
}
