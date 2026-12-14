import Phaser from "phaser";
import { MOVE_HOLD_DELAY_MS, MOVE_REPEAT_MS } from "./constants";
import { Layout, UI_FONT_SIZE } from "./layout";
import { InputCallbacks } from "./InputController";

// --- Оформление кнопок ------------------------------------------------

const BUTTON_COLOR = 0x334155;
const BUTTON_PRESSED_COLOR = 0x475569;
const BUTTON_BORDER_COLOR = 0x475569;
const BUTTON_TEXT_COLOR = "#e2e8f0";
const FONT_FAMILY = "system-ui, sans-serif";

/** Значки кнопок паузы и ресета. */
const PAUSE_ICON = "II";
const PLAY_ICON = "▶";
const RESET_ICON = "↺";

/** Описание кнопки движения. */
interface TouchSpec {
  label: string;
  /** true — действие повторяется, пока кнопка удерживается. */
  repeat: boolean;
  action: () => void;
}

/** Созданная кнопка панели. */
interface TouchButton {
  repeat: boolean;
  /** true — кнопка работает и во время паузы (пауза/ресет). */
  alwaysActive: boolean;
  /** Нажата ли кнопка сейчас. */
  pressed: boolean;
  action: () => void;
  background: Phaser.GameObjects.Rectangle;
  label: Phaser.GameObjects.Text;
}

/**
 * Экранные кнопки для сенсорных устройств: кнопки движения внизу
 * (влево, вправо, вниз, поворот, мгновенный сброс) и кнопки паузы и
 * ресета в правом верхнем углу. Все они вызывают те же колбэки, что и
 * клавиатура, поэтому игровая логика о кнопках ничего не знает.
 *
 * Показываются только в компактном (телефонном) макете. Одиночное касание
 * сдвигает фигуру на одну клетку (в том числе вниз), автоповтор включается
 * только после удержания (MOVE_HOLD_DELAY_MS). Кнопки паузы и ресета
 * работают и в паузе.
 */
export class TouchController {
  private objects: Phaser.GameObjects.GameObject[] = [];
  private buttons: TouchButton[] = [];
  private pauseButton: TouchButton | null = null;
  private repeatTimer = 0;
  /** true — начальная задержка прошла, идут повторы удержания. */
  private repeating = false;
  /** Разрешено ли управление движением (false в паузе, при game over и окне). */
  private enabled = false;
  /** На паузе ли сейчас игра (для значка кнопки паузы). */
  private paused = false;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly callbacks: InputCallbacks,
  ) {}

  /** Пересобирает кнопки под новый макет (или убирает их на широком экране). */
  rebuild(layout: Layout): void {
    this.clear();
    if (!layout.showControls) return;

    this.createMovementButtons(layout);
    if (layout.showPauseButton) {
      this.createPauseButton(layout);
    }
    if (layout.showResetButton) {
      this.createResetButton(layout);
    }
    this.applyPauseIcon();
  }

  private clear(): void {
    for (const obj of this.objects) {
      obj.destroy();
    }
    this.objects = [];
    this.buttons = [];
    this.pauseButton = null;
    this.repeatTimer = 0;
    this.repeating = false;
  }

  /** Кнопки движения: подписи, признак автоповтора и действие. */
  private specs(): TouchSpec[] {
    return [
      { label: "◀", repeat: true, action: () => this.callbacks.onMove(-1) },
      { label: "▶", repeat: true, action: () => this.callbacks.onMove(1) },
      { label: "▼", repeat: true, action: () => this.callbacks.onSoftDrop() },
      { label: "↻", repeat: false, action: () => this.callbacks.onRotate() },
      { label: "⤓", repeat: false, action: () => this.callbacks.onHardDrop() },
    ];
  }

  private createMovementButtons(layout: Layout): void {
    const specs = this.specs();
    const size = layout.controlsButtonSize;
    const gap = layout.controlsGap;
    const totalWidth = specs.length * size + (specs.length - 1) * gap;
    const startX = layout.controlsCenterX - totalWidth / 2 + size / 2;
    const y = layout.controlsCenterY;
    const fontSize = Math.round(UI_FONT_SIZE.touchButton * layout.uiScale);

    specs.forEach((spec, index) => {
      this.createButton({
        x: startX + index * (size + gap),
        y,
        size,
        fontSize,
        text: spec.label,
        repeat: spec.repeat,
        alwaysActive: false,
        action: spec.action,
      });
    });
  }

  private createPauseButton(layout: Layout): void {
    this.pauseButton = this.createButton({
      x: layout.pauseButtonX,
      y: layout.pauseButtonY,
      size: layout.pauseButtonSize,
      fontSize: Math.round(UI_FONT_SIZE.touchButton * layout.uiScale),
      text: PAUSE_ICON,
      repeat: false,
      alwaysActive: true,
      action: () => this.callbacks.onTogglePause(),
    });
  }

  private createResetButton(layout: Layout): void {
    this.createButton({
      x: layout.resetButtonX,
      y: layout.resetButtonY,
      size: layout.resetButtonSize,
      fontSize: Math.round(UI_FONT_SIZE.touchButton * layout.uiScale),
      text: RESET_ICON,
      repeat: false,
      alwaysActive: true,
      action: () => this.callbacks.onRestart(),
    });
  }

  private createButton(options: {
    x: number;
    y: number;
    size: number;
    fontSize: number;
    text: string;
    repeat: boolean;
    alwaysActive: boolean;
    action: () => void;
  }): TouchButton {
    const { x, y, size, fontSize, text, repeat, alwaysActive, action } = options;
    const background = this.scene.add
      .rectangle(x, y, size, size, BUTTON_COLOR)
      .setStrokeStyle(2, BUTTON_BORDER_COLOR)
      .setInteractive();
    const label = this.scene.add
      .text(x, y, text, {
        fontFamily: FONT_FAMILY,
        fontSize: `${fontSize}px`,
        color: BUTTON_TEXT_COLOR,
      })
      .setOrigin(0.5);

    const button: TouchButton = {
      repeat,
      alwaysActive,
      pressed: false,
      action,
      background,
      label,
    };
    this.buttons.push(button);

    background.on(
      "pointerdown",
      (
        _pointer: Phaser.Input.Pointer,
        _localX: number,
        _localY: number,
        event: Phaser.Types.Input.EventData,
      ) => {
        // Тап по кнопке не должен доходить до общего обработчика сцены
        // (иначе он тут же снял бы паузу или закрыл окно фазы 2).
        event.stopPropagation();
        this.press(button);
      },
    );
    background.on("pointerup", () => this.release(button));
    background.on("pointerupoutside", () => this.release(button));
    background.on("pointerout", () => this.release(button));

    this.objects.push(background, label);
    return button;
  }

  /** Переключает значок кнопки паузы в зависимости от состояния игры. */
  setPaused(paused: boolean): void {
    this.paused = paused;
    this.applyPauseIcon();
  }

  private applyPauseIcon(): void {
    this.pauseButton?.label.setText(this.paused ? PLAY_ICON : PAUSE_ICON);
  }

  private press(button: TouchButton): void {
    if (button.pressed) return;
    // Кнопки движения не работают в паузе, пауза и ресет — работают всегда.
    if (!this.enabled && !button.alwaysActive) return;

    button.pressed = true;
    button.background.setFillStyle(BUTTON_PRESSED_COLOR, 1);
    // Первое срабатывание — сразу, автоповтор — только после удержания.
    button.action();
    this.repeatTimer = 0;
    this.repeating = false;
  }

  private release(button: TouchButton): void {
    button.pressed = false;
    button.background.setFillStyle(BUTTON_COLOR, 1);
  }

  /** Обновляет автоповтор удерживаемых кнопок. enabled — можно ли двигать. */
  update(delta: number, enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.releaseAll();
      return;
    }

    const held = this.buttons.find((button) => button.pressed && button.repeat);
    if (!held) {
      this.repeatTimer = 0;
      this.repeating = false;
      return;
    }

    this.repeatTimer += delta;
    if (!this.repeating) {
      // Одиночное касание не должно сдвигать фигуру на несколько клеток.
      if (this.repeatTimer >= MOVE_HOLD_DELAY_MS) {
        this.repeating = true;
        this.repeatTimer = 0;
        held.action();
      }
      return;
    }

    if (this.repeatTimer >= MOVE_REPEAT_MS) {
      this.repeatTimer = 0;
      held.action();
    }
  }

  /** Отпускает все кнопки (например, при рестарте). */
  reset(): void {
    this.releaseAll();
  }

  private releaseAll(): void {
    for (const button of this.buttons) {
      if (button.pressed) {
        this.release(button);
      }
    }
    this.repeatTimer = 0;
    this.repeating = false;
  }
}
