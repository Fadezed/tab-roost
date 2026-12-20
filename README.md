# Tab Roost

**One tab per page, one group per app.** A small Chrome extension for people who open the same work tools every day and end up with a tab bar full of copies.

- **No duplicate tabs.** Open a page that is already open, in any window, and Tab Roost switches to it and closes the new copy. A tab you duplicate or reopen yourself is kept, a link opened in the background never pulls you away, and if you are sent back and open the page again within 10 seconds, that copy stays.
- **Apps come home.** Add the sites you use every day as apps. Opening an app's home page again switches to the tab you already have on that host, even when the server redirects the home page somewhere else, and the app's tabs collect in a Chrome tab group named after it.
- **One tab for a site, if you like.** Tick *One tab* for an app and its pages load in the tab it already has when they would open a new tab in front of you; Back there returns to the page before. Links you open in the background keep their own tab. Tabs it already has stay until you choose *Keep one*.
- **Never in the way of sign-in.** Only a tab's first page is checked. Moving around inside a tab, such as a single sign-on round trip, is left alone. Pinned tabs and pop-up windows are skipped.
- **Toolbar menu** (`⌥⇧R` / `Alt+Shift+R`): search your apps and open web pages, switch with the keyboard, see each app's tabs and which tabs are duplicates, keep only one, add the site you are on, or pause for 10 minutes. Right after it closes tabs, Undo reopens them.
- **Tidy up** (`⌥⇧T` / `Alt+Shift+T`): close every duplicate tab and group your apps' tabs in one go.
- **Private.** No server, no analytics. Settings stay in Chrome. See [PRIVACY.md](PRIVACY.md).

English and Simplified Chinese.

## Install from source

1. Download or clone this repository.
2. Open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and choose the folder.

To start with your own app list, put a `systems.local.json` file (same format as **Export** in the settings page) in the folder before loading it. It is ignored by git and left out of the store package.

## Build the store package

```sh
scripts/pack.sh   # writes dist/tab-roost-<version>.zip
```

## License

MIT

---

# 标签归巢

**同一个页面只开一个标签，常用网站各归一组。** 给每天反复打开同一批工作网站、标签栏挤满重复页面的人用的 Chrome 扩展。

- **不再有重复标签**：打开一个已经开着的页面（在哪个窗口都算），直接切过去，新开的那个自动关掉。你自己复制的、重新打开的标签会留着；在后台打开的链接不会把你拉走；被切回之后 10 秒内再开一次同一个页面，这次会留着。
- **常用网站归巢**：把每天用的网站加进来。再打开它的首页（哪怕服务器把首页跳到了别的路径），会切回这个网站已开的标签；它的标签也会归进以它命名的分组。
- **一个网站只开一个标签（可选）**：给某个常用网站勾上“只开一个”，它的页面要在你面前新开标签时，会改到它已开的那个标签里打开，按后退能回到之前的页面；在后台打开的链接留在自己的标签里。已经多开的标签会留着，点“只留一个”再关。
- **不打断登录**：只在标签第一次打开页面时判断，已开的标签里怎么跳都不管（比如钉钉扫码登录来回跳）。固定标签和弹出的小窗口不处理。
- **工具栏菜单**（`⌥⇧R`）：搜常用网站和已开的网页，键盘切换，展开看每个网站的标签、看哪些标签是重复的、只留一个、添加当前网站、暂停 10 分钟；刚关掉的标签可以撤销。
- **整理全部**（`⌥⇧T`）：一次关掉重复标签，并把常用网站的标签归组。
- **不上传任何数据**：没有服务器，没有统计，设置只存在 Chrome 里。见 [PRIVACY.md](PRIVACY.md)。
