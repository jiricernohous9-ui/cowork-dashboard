import re

with open('src/main/ipc.js', 'r') as f:
    content = f.read()

ipc_handler = """
  ipcMain.handle('notes:saveImage', async (_e, { filename, data }) => {
    // data is a base64 string
    try {
      const buffer = Buffer.from(data, 'base64');
      const assetsDir = path.join(store.config.vaultPath, 'assets');
      await fs.mkdir(assetsDir, { recursive: true });
      const safeName = filename.replace(/[^a-zA-Z0-9.-]/g, '_');
      const ext = path.extname(safeName) || '.png';
      const base = path.basename(safeName, ext);
      const uniqueName = `${base}-${Date.now()}${ext}`;
      const filePath = path.join(assetsDir, uniqueName);
      await fs.writeFile(filePath, buffer);
      return `assets/${uniqueName}`; // relative path for markdown
    } catch (e) {
      console.error('Failed to save image', e);
      throw e;
    }
  });
"""

if "notes:saveImage" not in content:
    content = content.replace("ipcMain.handle('notes:list',          () => notes.list());", ipc_handler + "\n  ipcMain.handle('notes:list',          () => notes.list());")

with open('src/main/ipc.js', 'w') as f:
    f.write(content)
