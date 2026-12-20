# Tab Roost privacy policy

Last updated: 20 December 2026

Tab Roost does not collect, send, sell or share any data. It has no server, no analytics and no ads, and it makes no network requests of its own.

## What it reads, and why

- **Your open tabs' addresses and titles** (`tabs`, `webNavigation`): to see whether a page you are opening is already open, and to show your tabs in the toolbar menu and its search. This happens inside your browser and nothing is sent anywhere. The only addresses kept are the ones listed under “What it stores”.
- **Tab groups** (`tabGroups`): to put each of your apps' tabs in its own group.
- **Recently closed tabs** (`sessions`): only to bring back tabs when you press Undo after Tab Roost closed them.
- **Site icons** (`favicon`): to show each site's icon, from Chrome's own icon cache. Tab Roost never loads icons from the sites themselves.

## What it stores

- Your list of apps (names, hosts, the home page address you typed, colours) and your settings, in Chrome's sync storage. If you have turned on Chrome sync, Chrome syncs them across your own devices, as it does for other extension settings. Avoid putting secrets such as tokens in a home page address.
- Which apps you have expanded in the toolbar menu, and until when you paused it, on this computer only.
- While the browser is open: the internal numbers (IDs) of tabs it has already checked, so it does not check them again; the IDs of tabs you took out of their group, so they are not put back; and the addresses of the tabs that Tidy up or Keep one last closed, so Undo can reopen them. These stay in the browser's memory. The addresses are dropped when you undo, when the next tidy-up closes tabs, or the next time you open the menu more than a minute later; everything here is cleared when you close the browser.

Apart from that last item, it does not keep a history of the pages you visit. Removing the extension deletes everything above.

Tab Roost does not run in incognito windows.

## Contact

Questions: open an issue at https://github.com/Fadezed/tab-roost/issues

---

# 标签归巢 隐私说明

更新日期：2026 年 12 月 20 日

标签归巢不收集、不上传、不出售、不分享任何数据。没有服务器，没有统计，没有广告，自己不发任何网络请求。

- **已开标签的网址和标题**（`tabs`、`webNavigation`）：用来判断你要打开的页面是不是已经开着，以及在工具栏菜单和搜索里列出标签。只在浏览器里处理，不上传；会留下的网址只有下面“保存的内容”里写的那一项。
- **标签分组**（`tabGroups`）：把常用网站的标签归进各自的分组。
- **最近关闭的标签**（`sessions`）：只在你点“撤销”时，把刚被关掉的标签找回来。
- **网站图标**（`favicon`）：从 Chrome 自带的图标缓存里取图标显示，不会去网站那边下载图标。

保存的内容：

- 常用网站清单（名字、域名、你填的首页地址、颜色）和设置，存在 Chrome 的同步存储里；开了 Chrome 同步的话，会在你自己的设备之间同步。首页地址里别放令牌之类的机密。
- 工具栏菜单里哪些网站是展开的、暂停到什么时候，只存在这台电脑上。
- 浏览器开着期间：已经判断过的标签的内部编号，免得重复判断；你拖出分组的标签的编号，免得又被拉回去；最近一次“整理全部”或“只留一个”关掉的标签的网址，用来撤销。这些只在浏览器内存里。网址在你撤销后、下次整理关掉标签时、或者过了一分钟后再打开菜单时删掉；关掉浏览器就全部清空。

除了上面最后一项，不记录你访问过哪些页面。卸载扩展即全部删除。标签归巢不在隐身窗口里运行。
