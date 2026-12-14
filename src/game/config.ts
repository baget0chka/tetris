import Phaser from 'phaser';
import { GameScene } from './GameScene';

export function createGame(parent: string): Phaser.Game {
  const config: Phaser.Types.Core.GameConfig = {
    type: Phaser.AUTO,
    parent,
    backgroundColor: '#0f172a',
    scene: [GameScene],
    scale: {
      // Канвас подстраивается под размер окна один к одному (без растяжения
      // картинки): сцена получает реальные CSS-пиксели, а макет считает
      // computeLayout() — на телефонах интерфейс перестраивается вертикально.
      mode: Phaser.Scale.RESIZE,
      autoCenter: Phaser.Scale.CENTER_BOTH,
      width: window.innerWidth,
      height: window.innerHeight,
    },
  };

  return new Phaser.Game(config);
}
