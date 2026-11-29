// tools/release.js：把 beta 版搬到正式版（根目錄）。
// 用法（在專案資料夾執行）：node tools/release.js
//
// 會做的事：
//   1. 刪掉根目錄的 css/、js/、icons/、sw.js
//   2. 從 beta/ 複製同樣的檔案過來
// 不會動的：index.html、manifest.json（正式版和 beta 的 App 名稱不同，兩邊各自維護）、
//           data/、reference/ 等其他資料夾
//
// 程式碼本身兩邊完全一樣，靠網址判斷是正式版還是 beta（見 beta/js/config.js）。

const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const beta = path.join(root, "beta");
const ITEMS = ["css", "js", "icons", "sw.js"];

// 逐檔複製（fs.cpSync 在這個專案的中文 OneDrive 路徑下會讓 Node 直接結束，所以不用它）
function copy(from, to) {
  if (fs.statSync(from).isDirectory()) {
    fs.mkdirSync(to, {recursive: true});
    for (const name of fs.readdirSync(from)) copy(path.join(from, name), path.join(to, name));
  } else {
    fs.copyFileSync(from, to);
  }
}

for (const item of ITEMS) {
  const from = path.join(beta, item);
  const to = path.join(root, item);
  if (!fs.existsSync(from)) throw new Error("beta 裡找不到 " + item);
  fs.rmSync(to, {recursive: true, force: true});
  copy(from, to);
  console.log("已複製", "beta/" + item, "→", item);
}

const version = /const VERSION = "([^"]+)"/.exec(fs.readFileSync(path.join(root, "sw.js"), "utf8"))[1];
console.log("正式版版本：", version);
