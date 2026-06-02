const fs = require('fs');
const path = require('path');

const viewsDir = path.join(__dirname, 'src/renderer/src/views');
const files = fs.readdirSync(viewsDir).filter(f => f.endsWith('.tsx'));

for (const file of files) {
  const filePath = path.join(viewsDir, file);
  let content = fs.readFileSync(filePath, 'utf-8');
  let original = content;

  // Add import if needed
  const needsImport = /alert\(|confirm\(|prompt\(/.test(content);
  if (needsImport && !content.includes('../utils/dialogs')) {
    content = "import { showToast, confirmDialog, promptDialog } from '../utils/dialogs';\n" + content;
  }

  // Replace alert( -> showToast(
  content = content.replace(/\balert\(([^)]+)\)/g, "showToast($1, 'error')");
  
  // Replace confirm( -> await confirmDialog(
  // This is tricky because confirm might be in an if (!confirm(...))
  content = content.replace(/!\s*confirm\(([^)]+)\)/g, "!(await confirmDialog($1))");
  content = content.replace(/\bconfirm\(([^)]+)\)/g, "await confirmDialog($1)");

  // Replace prompt( -> await promptDialog(
  content = content.replace(/\bprompt\(([^)]+)\)/g, "await promptDialog($1)");

  // Some components might have async issues if they aren't async functions
  // But usually event handlers in React are inline arrow functions like onClick={async () => { ... }}
  // We need to make sure the containing function is async.
  // This might require manual fixups if the script isn't perfect, but let's try it.
  
  if (original !== content) {
    fs.writeFileSync(filePath, content);
    console.log(`Updated ${file}`);
  }
}
