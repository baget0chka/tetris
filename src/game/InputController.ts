import Phaser from "phaser";
import { MOVE_REPEAT_MS } from "./constants";

/** Семантические действия, которые сцена выполняет по нажатиям клавиш. */
export interface InputCallbacks {
  onMove: (direction: number) => void;
  onRotate: () => void;
  /** Мягкое падение: сдвиг фигуры на одну клетку вниз (экранная кнопка «вниз»). */
  onSoftDrop: () => void;
  onHardDrop: () => void;
  onRestart: () => void;
  onTogglePause: () => void;
  onClosePhase2Dialog: () => void;
}

/**
 * Клавиатура: WASD, пробел, R, Enter, P и Esc.
 * Отслеживает удержания (повтор движения влево/вправо)
 * и «передние фронты» нажатий (поворот, сброс, рестарт, пауза без автоповтора).
 * Во время паузы обрабатывается только переключение паузы.
 * Пока открыто окно фазы 2, игра замирает и пробел только закрывает окно.
 */
export class InputController {
  private wKey!: Phaser.Input.Keyboard.Key;
  private aKey!: Phaser.Input.Keyboard.Key;
  private sKey!: Phaser.Input.Keyboard.Key;
  private dKey!: Phaser.Input.Keyboard.Key;
  private spaceKey!: Phaser.Input.Keyboard.Key;
  private rKey!: Phaser.Input.Keyboard.Key;
  private enterKey!: Phaser.Input.Keyboard.Key;
  private pKey!: Phaser.Input.Keyboard.Key;
  private escKey!: Phaser.Input.Keyboard.Key;

  private moveTimer = 0;
  private keyHeld = false;
  private wasUpDown = false;
  private wasSpaceDown = false;
  private wasRestartDown = false;
  private wasPauseDown = false;

  constructor(
    scene: Phaser.Scene,
    private readonly callbacks: InputCallbacks,
  ) {
    if (!scene.input.keyboard) {
      throw new Error("Keyboard input is unavailable.");
    }

    this.wKey = scene.input.keyboard.addKey(
      Phaser.Input.Keyboard.KeyCodes.W,
    );
    this.aKey = scene.input.keyboard.addKey(
      Phaser.Input.Keyboard.KeyCodes.A,
    );
    this.sKey = scene.input.keyboard.addKey(
      Phaser.Input.Keyboard.KeyCodes.S,
    );
    this.dKey = scene.input.keyboard.addKey(
      Phaser.Input.Keyboard.KeyCodes.D,
    );
    this.spaceKey = scene.input.keyboard.addKey(
      Phaser.Input.Keyboard.KeyCodes.SPACE,
    );
    this.rKey = scene.input.keyboard.addKey(
      Phaser.Input.Keyboard.KeyCodes.R,
    );
    this.enterKey = scene.input.keyboard.addKey(
      Phaser.Input.Keyboard.KeyCodes.ENTER,
    );
    this.pKey = scene.input.keyboard.addKey(
      Phaser.Input.Keyboard.KeyCodes.P,
    );
    this.escKey = scene.input.keyboard.addKey(
      Phaser.Input.Keyboard.KeyCodes.ESC,
    );
  }

  update(delta: number, isPaused: boolean, isPhase2DialogOpen = false): void {
    if (isPhase2DialogOpen) {
      // Окно фазы 2 закрывается пробелом; игровые действия заблокированы,
      // а «фронты» нажатий синхронизируются, чтобы после закрытия окна
      // зажатые клавиши не вызвали сброс или поворот.
      this.handlePhase2Dialog();
      this.wasUpDown = this.wKey.isDown;
      this.wasRestartDown = this.rKey.isDown || this.enterKey.isDown;
      this.wasPauseDown = this.pKey.isDown || this.escKey.isDown;
      this.keyHeld = false;
      this.moveTimer = 0;
      return;
    }

    this.handlePause();

    if (isPaused) {
      // Во время паузы рестарт доступен, остальные действия заблокированы.
      // Остальные «фронты» нажатий синхронизируются, чтобы после снятия
      // паузы зажатые во время паузы клавиши не вызывали действий.
      this.handleRestart();
      this.wasUpDown = this.wKey.isDown;
      this.wasSpaceDown = this.spaceKey.isDown;
      return;
    }

    this.handleRestart();
    this.handleMovement(delta);
    this.handleRotation();
    this.handleHardDrop();
  }

  /** Зажата ли клавиша S (ускоренное падение). */
  isSoftDropDown(): boolean {
    return this.sKey.isDown;
  }

  /** Сбрасывает состояние удержаний (при рестарте). */
  reset(): void {
    this.moveTimer = 0;
    this.keyHeld = false;
  }

  private handleMovement(delta: number): void {
    let direction = 0;
    if (this.aKey.isDown) direction -= 1;
    if (this.dKey.isDown) direction += 1;

    if (direction === 0) {
      this.keyHeld = false;
      this.moveTimer = 0;
      return;
    }

    if (!this.keyHeld) {
      this.keyHeld = true;
      this.moveTimer = 0;
      this.callbacks.onMove(direction);
      return;
    }

    this.moveTimer += delta;
    if (this.moveTimer >= MOVE_REPEAT_MS) {
      this.callbacks.onMove(direction);
      this.moveTimer = 0;
    }
  }

  private handleRotation(): void {
    if (this.wKey.isDown && !this.wasUpDown) {
      this.callbacks.onRotate();
    }
    this.wasUpDown = this.wKey.isDown;
  }

  private handleHardDrop(): void {
    if (this.spaceKey.isDown && !this.wasSpaceDown) {
      this.callbacks.onHardDrop();
    }
    this.wasSpaceDown = this.spaceKey.isDown;
  }

  private handlePhase2Dialog(): void {
    if (this.spaceKey.isDown && !this.wasSpaceDown) {
      this.callbacks.onClosePhase2Dialog();
    }
    this.wasSpaceDown = this.spaceKey.isDown;
  }

  private handleRestart(): void {
    const pressed = this.rKey.isDown || this.enterKey.isDown;
    if (pressed && !this.wasRestartDown) {
      this.callbacks.onRestart();
    }
    this.wasRestartDown = pressed;
  }

  private handlePause(): void {
    const pressed = this.pKey.isDown || this.escKey.isDown;
    if (pressed && !this.wasPauseDown) {
      this.callbacks.onTogglePause();
    }
    this.wasPauseDown = pressed;
  }
}
