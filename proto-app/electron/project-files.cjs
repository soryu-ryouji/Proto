const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

function registerProjectFiles(ipcMain, dialog, getWindow, origin) {
  const files = new Map();
  const filters = [{ name: 'Proto 项目', extensions: ['proto'] }];
  function owner(event) {
    const window = getWindow();
    if (!window || event.sender !== window.webContents || event.senderFrame !== event.sender.mainFrame ||
        new URL(event.senderFrame.url).origin !== origin || new URL(event.senderFrame.url).pathname !== '/') {
      throw new Error('仅编辑器可以访问项目文件');
    }
    return window;
  }
  function remember(location) {
    const token = randomUUID();
    files.set(token, location);
    return { token, name: path.basename(location) };
  }
  ipcMain.handle('proto:file-open', async event => {
    const window = owner(event);
    const result = await dialog.showOpenDialog(window, {title:'打开项目', properties:['openFile'], filters:[...filters,{name:'JSON 项目',extensions:['json']}]});
    if (result.canceled) return null;
    const location = result.filePaths[0];
    const text = await fs.readFile(location, 'utf8');
    return { ...remember(location), text };
  });
  ipcMain.handle('proto:file-save', async (event, token, suggested, text) => {
    const window = owner(event);
    if (typeof text !== 'string' || typeof suggested !== 'string') throw new Error('项目文件无效');
    let location = token ? files.get(token) : undefined;
    if (token && !location) throw new Error('请重新选择保存位置');
    if (!location) {
      const result = await dialog.showSaveDialog(window, { title:'保存项目', defaultPath:path.basename(suggested), filters });
      if (result.canceled || !result.filePath) return null;
      location = result.filePath;
    }
    const temp = path.join(path.dirname(location), '.' + randomUUID() + '.tmp');
    try {
      await fs.writeFile(temp, text, {flag:'wx'});
      await fs.rename(temp,location);
    } finally {
      await fs.rm(temp,{force:true}).catch(()=>{});
    }
    return token ? {token,name:path.basename(location)} : remember(location);
  });
  return () => files.clear();
}
module.exports = {registerProjectFiles};
