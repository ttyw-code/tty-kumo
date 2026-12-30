import { app, Menu, Tray, nativeImage } from 'electron';
import { getIconPath } from '@/base/platform';

export function createTray(onDoubleClick: () => void): Tray {
  const iconPath = getIconPath();
  const trayImage = nativeImage.createFromPath(iconPath);
  if (trayImage.isEmpty()) {
    console.warn('Tray icon not found or could not be loaded:', iconPath);
  }

  const tray = new Tray(trayImage);
  const contextMenu = Menu.buildFromTemplate([
    {
      label: '退出应用',
      type: 'normal',
      click: () => {
        app.quit();
      },
    },
  ]);

  tray.setToolTip('tty-kumo');
  tray.setContextMenu(contextMenu);
  tray.on('double-click', onDoubleClick);
  return tray;
}
