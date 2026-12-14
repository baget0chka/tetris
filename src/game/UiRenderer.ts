import Phaser from "phaser";
import { PHASE_2_AUTO_DROP_ROW, PHASE_2_SPEEDUP } from "./constants";
import { Layout, SCREEN_MARGIN, UI_FONT_SIZE } from "./layout";

// --- Цвета и размеры интерфейса --------------------------------------

const TITLE_COLOR = "#38bdf8";
const TEXT_COLOR = "#ffffff";
const HINT_COLOR = "#94a3b8";
const HINT_BACKGROUND_COLOR = "#334155";
const GAME_OVER_PANEL_COLOR = 0x334155;
const GAME_OVER_TITLE_COLOR = "#f87171";
const GAME_OVER_HINT_COLOR = "#cbd5e1";
const PAUSE_PANEL_COLOR = 0x334155;
const PAUSE_TITLE_COLOR = "#fbbf24";
const PAUSE_HINT_COLOR = "#cbd5e1";
const PHASE_LABEL_COLOR = "#fbbf24";
const PHASE_DIALOG_PANEL_COLOR = 0x334155;
const PHASE_DIALOG_HINT_COLOR = "#cbd5e1";

const FONT_FAMILY = "system-ui, sans-serif";

/** Текст подсказки по управлению (число строк = HINT_LINE_COUNT в layout). */
const HINT_TEXT =
  "A / D — движение\n" +
  "W — поворот\n" +
  "S — падение быстрее\n" +
  "Пробел — сброс вниз\n" +
  "P / Esc — пауза\n" +
  "R / Enter — заново";

/** Подписи панелей: на сенсорных экранах — без упоминания клавиш. */
const GAME_OVER_HINT_KEYBOARD = "R или Enter — начать заново";
const GAME_OVER_HINT_TOUCH = "Коснитесь экрана";
const PAUSE_HINT_KEYBOARD = "P или Esc — продолжить";
const PHASE_DIALOG_HINT_KEYBOARD = "Пробел — продолжить";
const PHASE_DIALOG_HINT_TOUCH = "Коснитесь экрана";

/** Базовые размеры панелей при масштабе 1. */
const GAME_OVER_PANEL = { width: 380, height: 200 };
const PAUSE_PANEL = { width: 300, height: 140 };
const PHASE_DIALOG_PANEL = { width: 400, height: 240 };

/** Вертикальные позиции строк панели как доля от её высоты. */
const GAME_OVER_ROWS = { title: -0.28, score: -0.05, hint: 0.22 };
const PAUSE_ROWS = { title: -0.25, hint: 0.18 };
const PHASE_DIALOG_ROWS = { title: -0.35, body: -0.02, hint: 0.33 };

type FontSizer = (size: number) => number;

/** Пояснение в окне фазы: для второй и третьей фаз текст отличается. */
function phaseDialogBody(phase: number): string {
  if (phase >= 3) {
    return (
      "Скорость падения такая же, как во 2 фазе,\n" +
      "но автосброс отключён: управляйте\n" +
      "фигурой вручную, как в 1 фазе."
    );
  }
  return (
    `Фигуры падают в ${PHASE_2_SPEEDUP} раза быстрее.\n` +
    `Дойдя до ${PHASE_2_AUTO_DROP_ROW}-й линии сверху,\n` +
    "фигура сразу сбрасывается вниз."
  );
}

/**
 * Статичные элементы интерфейса: заголовок, счёт, подсказка
 * по управлению, метка текущей фазы, панели «Игра окончена», «Пауза»
 * и окно-объяснение при переходе в новую фазу.
 *
 * Раскладка берётся из Layout: на широких экранах элементы стоят в левой
 * колонке, на телефонах — вертикально (заголовок сверху, подсказка снизу).
 * На сенсорных экранах подписи панелей не упоминают клавиатуру.
 * При изменении размера окна элементы пересобираются методом rebuild().
 */
export class UiRenderer {
  private objects: Phaser.GameObjects.GameObject[] = [];
  private scoreText!: Phaser.GameObjects.Text;
  private phaseLabel!: Phaser.GameObjects.Text;
  private gameOverPanel!: Phaser.GameObjects.Rectangle;
  private gameOverTitle!: Phaser.GameObjects.Text;
  private gameOverScoreText!: Phaser.GameObjects.Text;
  private gameOverHint!: Phaser.GameObjects.Text;
  private pausePanel!: Phaser.GameObjects.Rectangle;
  private pauseTitle!: Phaser.GameObjects.Text;
  private pauseHint!: Phaser.GameObjects.Text;
  /** Показывать ли подсказку паузы (на сенсорных экранах — нет). */
  private pauseHintEnabled = true;
  private phaseDialogPanel!: Phaser.GameObjects.Rectangle;
  private phaseDialogTitle!: Phaser.GameObjects.Text;
  private phaseDialogBody!: Phaser.GameObjects.Text;
  private phaseDialogHint!: Phaser.GameObjects.Text;

  constructor(private readonly scene: Phaser.Scene) {}

  /** Пересобирает элементы интерфейса под новый макет. */
  rebuild(layout: Layout): void {
    this.clear();
    this.createUi(layout);
  }

  private clear(): void {
    for (const obj of this.objects) {
      obj.destroy();
    }
    this.objects = [];
  }

  private track<T extends Phaser.GameObjects.GameObject>(obj: T): T {
    this.objects.push(obj);
    return obj;
  }

  private createUi(layout: Layout): void {
    const font: FontSizer = (size) => Math.round(size * layout.uiScale);

    // Заголовок, счёт и метка фазы.
    this.track(
      this.scene.add
        .text(layout.headerCenterX, layout.titleY, "ТЕТРИС", {
          fontFamily: FONT_FAMILY,
          fontSize: `${font(UI_FONT_SIZE.title)}px`,
          color: TITLE_COLOR,
        })
        .setOrigin(0.5, 0),
    );

    this.scoreText = this.track(
      this.scene.add
        .text(layout.headerCenterX, layout.scoreY, "СЧЁТ: 0", {
          fontFamily: FONT_FAMILY,
          fontSize: `${font(UI_FONT_SIZE.score)}px`,
          color: TEXT_COLOR,
        })
        .setOrigin(0.5, 0),
    );

    this.phaseLabel = this.track(
      this.scene.add
        .text(layout.headerCenterX, layout.phaseY, "", {
          fontFamily: FONT_FAMILY,
          fontSize: `${font(UI_FONT_SIZE.phase)}px`,
          color: PHASE_LABEL_COLOR,
        })
        .setOrigin(0.5, 0)
        .setVisible(false),
    );

    // Подсказка по управлению. На телефоне её место занимают экранные кнопки.
    if (!layout.showControls) {
      this.track(
        this.scene.add
          .text(layout.hintCenterX, layout.hintBottom, HINT_TEXT, {
            fontFamily: FONT_FAMILY,
            fontSize: `${Math.round(layout.hintFontSize)}px`,
            color: HINT_COLOR,
            backgroundColor: HINT_BACKGROUND_COLOR,
            padding: { x: 14, y: 10 },
            align: "center",
          })
          .setOrigin(0.5, 1),
      );
    }

    this.createGameOver(layout, font);
    this.createPause(layout, font);
    this.createPhaseDialog(layout, font);
  }

  private createGameOver(layout: Layout, font: FontSizer): void {
    const cx = layout.width / 2;
    const cy = layout.height / 2;
    const width = Math.min(
      GAME_OVER_PANEL.width * layout.uiScale,
      layout.width - SCREEN_MARGIN * 2,
    );
    const height = GAME_OVER_PANEL.height * layout.uiScale;
    const hint = layout.showControls
      ? GAME_OVER_HINT_TOUCH
      : GAME_OVER_HINT_KEYBOARD;

    this.gameOverPanel = this.track(
      this.scene.add.rectangle(cx, cy, width, height, GAME_OVER_PANEL_COLOR),
    );
    this.gameOverTitle = this.track(
      this.scene.add
        .text(cx, cy + height * GAME_OVER_ROWS.title, "ИГРА ОКОНЧЕНА", {
          fontFamily: FONT_FAMILY,
          fontSize: `${font(UI_FONT_SIZE.gameOverTitle)}px`,
          color: GAME_OVER_TITLE_COLOR,
        })
        .setOrigin(0.5),
    );
    this.gameOverScoreText = this.track(
      this.scene.add
        .text(cx, cy + height * GAME_OVER_ROWS.score, "Счёт: 0", {
          fontFamily: FONT_FAMILY,
          fontSize: `${font(UI_FONT_SIZE.gameOverScore)}px`,
          color: TEXT_COLOR,
        })
        .setOrigin(0.5),
    );
    this.gameOverHint = this.track(
      this.scene.add
        .text(cx, cy + height * GAME_OVER_ROWS.hint, hint, {
          fontFamily: FONT_FAMILY,
          fontSize: `${font(UI_FONT_SIZE.gameOverHint)}px`,
          color: GAME_OVER_HINT_COLOR,
        })
        .setOrigin(0.5),
    );

    this.setGameOverVisible(false);
  }

  private createPause(layout: Layout, font: FontSizer): void {
    const cx = layout.width / 2;
    const cy = layout.height / 2;
    const width = Math.min(
      PAUSE_PANEL.width * layout.uiScale,
      layout.width - SCREEN_MARGIN * 2,
    );
    const height = PAUSE_PANEL.height * layout.uiScale;

    this.pausePanel = this.track(
      this.scene.add.rectangle(cx, cy, width, height, PAUSE_PANEL_COLOR),
    );
    this.pauseTitle = this.track(
      this.scene.add
        .text(cx, cy + height * PAUSE_ROWS.title, "ПАУЗА", {
          fontFamily: FONT_FAMILY,
          fontSize: `${font(UI_FONT_SIZE.pauseTitle)}px`,
          color: PAUSE_TITLE_COLOR,
        })
        .setOrigin(0.5),
    );
    this.pauseHint = this.track(
      this.scene.add
        .text(cx, cy + height * PAUSE_ROWS.hint, PAUSE_HINT_KEYBOARD, {
          fontFamily: FONT_FAMILY,
          fontSize: `${font(UI_FONT_SIZE.pauseHint)}px`,
          color: PAUSE_HINT_COLOR,
        })
        .setOrigin(0.5),
    );
    // На сенсорных экранах подсказку паузы не показываем.
    this.pauseHintEnabled = !layout.showControls;

    this.setPauseVisible(false);
  }

  private createPhaseDialog(layout: Layout, font: FontSizer): void {
    const cx = layout.width / 2;
    const cy = layout.height / 2;
    const width = Math.min(
      PHASE_DIALOG_PANEL.width * layout.uiScale,
      layout.width - SCREEN_MARGIN * 2,
    );
    const height = PHASE_DIALOG_PANEL.height * layout.uiScale;
    const hint = layout.showControls
      ? PHASE_DIALOG_HINT_TOUCH
      : PHASE_DIALOG_HINT_KEYBOARD;

    this.phaseDialogPanel = this.track(
      this.scene.add.rectangle(cx, cy, width, height, PHASE_DIALOG_PANEL_COLOR),
    );
    this.phaseDialogTitle = this.track(
      this.scene.add
        .text(cx, cy + height * PHASE_DIALOG_ROWS.title, "", {
          fontFamily: FONT_FAMILY,
          fontSize: `${font(UI_FONT_SIZE.phaseDialogTitle)}px`,
          color: PAUSE_TITLE_COLOR,
        })
        .setOrigin(0.5),
    );
    this.phaseDialogBody = this.track(
      this.scene.add
        .text(cx, cy + height * PHASE_DIALOG_ROWS.body, "", {
          fontFamily: FONT_FAMILY,
          fontSize: `${font(UI_FONT_SIZE.phaseDialogBody)}px`,
          color: TEXT_COLOR,
          align: "center",
        })
        .setOrigin(0.5),
    );
    this.phaseDialogHint = this.track(
      this.scene.add
        .text(cx, cy + height * PHASE_DIALOG_ROWS.hint, hint, {
          fontFamily: FONT_FAMILY,
          fontSize: `${font(UI_FONT_SIZE.phaseDialogHint)}px`,
          color: PHASE_DIALOG_HINT_COLOR,
        })
        .setOrigin(0.5),
    );

    this.setPhaseDialogVisible(false);
  }

  setScore(score: number): void {
    this.scoreText.setText(`СЧЁТ: ${score}`);
  }

  showGameOver(score: number): void {
    this.gameOverScoreText.setText(`Счёт: ${score}`);
    this.setGameOverVisible(true);
    this.setPauseVisible(false);
  }

  hideGameOver(): void {
    this.setGameOverVisible(false);
  }

  private setGameOverVisible(visible: boolean): void {
    this.gameOverPanel.setVisible(visible);
    this.gameOverTitle.setVisible(visible);
    this.gameOverScoreText.setVisible(visible);
    this.gameOverHint.setVisible(visible);
  }

  showPause(): void {
    this.setPauseVisible(true);
  }

  hidePause(): void {
    this.setPauseVisible(false);
  }

  private setPauseVisible(visible: boolean): void {
    this.pausePanel.setVisible(visible);
    this.pauseTitle.setVisible(visible);
    this.pauseHint.setVisible(visible && this.pauseHintEnabled);
  }

  /** Показывает метку текущей фазы (например, «ФАЗА 3»). */
  showPhaseLabel(phase: number): void {
    this.phaseLabel.setText(`ФАЗА ${phase}`);
    this.phaseLabel.setVisible(true);
  }

  hidePhaseLabel(): void {
    this.phaseLabel.setVisible(false);
  }

  /** Открывает окно-объяснение фазы с текстом, зависящим от её номера. */
  showPhaseDialog(phase: number): void {
    this.phaseDialogTitle.setText(`ФАЗА ${phase}`);
    this.phaseDialogBody.setText(phaseDialogBody(phase));
    this.setPhaseDialogVisible(true);
  }

  hidePhaseDialog(): void {
    this.setPhaseDialogVisible(false);
  }

  private setPhaseDialogVisible(visible: boolean): void {
    this.phaseDialogPanel.setVisible(visible);
    this.phaseDialogTitle.setVisible(visible);
    this.phaseDialogBody.setVisible(visible);
    this.phaseDialogHint.setVisible(visible);
  }
}
