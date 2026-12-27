# Chrome Web Store 上架材料

## 商品详情（Store listing）

- 名称：来自 manifest（1.1.0 起带一句功能说明）。英文 `Tab Roost – Duplicate Tab Switcher`，简体中文 `标签归巢 Tab Roost – 重复标签自动切回`
- 摘要：来自 manifest 的 description（各 ≤132 字符）
- 类别：Productivity → Tools（工具）
- 语言：English（默认），另加 简体中文
- 图标：`icons/128.png`（陶土色小鸟，源文件 `icons/icon.svg`）
- 截图：1280×800，中英文各 5 张，本机 `design/store/1.2.0/out/` 和 `out-zh/`（`make.py` 生成页面，`design/tests-1.2.0/store.mjs` 渲染），不进仓库。1.2.0 起的顺序：① 再开已开的页面被切回（标签栏前后对比） ② 常用网站各归一组（标签栏加菜单） ③ “只留一个”先列出会关掉哪些 ④ 给每个网站选“何时切回” ⑤ 新装后的介绍
- 小宣传图：440×280，同上
- 官方网址 / 首页网址：https://www.fadezed.com/tab-roost/
- 支持：https://github.com/Fadezed/tab-roost/issues

### Description (English)

Tab Roost stops duplicate tabs. Open a page you already have open, and instead of a second copy you are switched to the existing tab.

It also keeps the sites you use every day together: add a site and it gets its own Chrome tab group, named after it. Opening its home page again takes you back to the tab you already have, even when the site redirects its home page.

What you get
• Switch to the existing tab instead of opening a duplicate. A tab in the window you are in comes first; other windows count too, unless you choose "only the current window". Tracking tags in a link (utm_source, fbclid and the like) do not make it another page. Different views of one web app (#inbox and #sent, for example) stay different pages.
• A way out when you did want a second tab: open the page again within 10 seconds, or choose "Open in a new tab" in the toolbar menu within half a minute. A double click counts as one open.
• Each site its own way: for a site you add, choose when a new tab is sent back. "Same address" is the default. "Same document" ignores what follows ? and # in the address, and takes the open tab to the place a link points at without reloading. "One tab" loads the site's pages in the tab it already has; links you open in the background keep their own tab. "Never switch" lets you open the site as often as you like.
• Tab groups by site: add a site and its open tabs gather in a group of their own right away, in each window. A tab you drag out of its group stays out until you tidy up. If you like, the groups you are not using collapse by themselves.
• It stays out of your way: only the first page a new tab opens is checked, so single sign-on and other redirects inside a tab are left alone. A tab you duplicate or reopen is kept, and a link opened in the background never pulls you away from what you are reading: if its page is already open, the background copy just closes. Tab Roost never closes a pinned tab, a pop-up window, a tab playing sound, a tab in a split view or the last tab of a window for you.
• Toolbar menu (Alt+Shift+R): search your sites and open tabs, switch with the keyboard, see each site's tabs, see exactly which tabs are duplicates and which copy stays, add the site you are on, or pause for 10 minutes. "Keep one" lists what would close before it closes anything.
• Tidy up (Alt+Shift+T): close duplicate tabs and group your sites in one go. Undo brings the closed tabs back and leaves you on the page you are on.
• The toolbar icon shows how many duplicate tabs are open, and a short mark when you were switched back to a tab.
• A short intro after install: see how many tabs and duplicates you have open, clear them with one click (and Undo), see a switch happen once, pin the icon.
• Settings that save as you type, drag to reorder, import (add to your list or replace it) and export.

Private by design: no server, no analytics, no ads, and the extension's code never contacts a server. Your list and settings stay in Chrome (and travel between your own devices only if you use Chrome sync). Not available in incognito windows.
Free and open source (MIT): https://github.com/Fadezed/tab-roost

### 详细说明（简体中文）

标签归巢帮你不再重复开标签：再打开一个已经开着的页面，不会多出一个，而是直接切回原来那个标签。

它还把每天用的网站收在一起：加为常用网站后，每个网站的标签各归一个以它命名的 Chrome 标签分组。再打开它的首页（哪怕网站把首页跳到了别的地址），会回到已经开着的标签。

• 切回已开的标签，不多开一个：优先切到当前窗口里的那个，别的窗口里开着也算（也可以设成只看当前窗口）。链接里的跟踪参数（utm_source、fbclid 这类）不会让它变成另一个页面。同一个网页应用的不同视图（比如 #inbox 和 #sent）仍算不同页面。
• 切错了也能新开：确实想再开一个时，10 秒内再开一次，或者半分钟内在工具栏菜单里点“仍然新开”。连着双击只算开一次。
• 每个网站可以单独定：给加进来的网站选“何时切回”。“网址相同”是默认；“同一文档”不看网址里 ? 和 # 后面的部分，链接指向文档里某个位置时，已开的标签直接跳过去，不重新加载；“只开一个”会把这个网站的页面都放进它已开的标签里打开，你在后台打开的链接除外；选“从不切回”，这个网站可以重复开。
• 标签按网站分组：每个窗口里，每个常用网站的标签归进各自的分组，加进来的那一刻就归好。你拖出分组的标签不会再被拉回去，到“整理全部”时才归组。还可以让没在用的分组自动收起。
• 尽量不打扰：只在新标签第一次打开页面时判断，扫码登录、单点登录这类在同一个标签里的跳转不管。你自己复制的、重新打开的标签会留着；在后台打开的链接不会把你从正在看的页面拉走，那个页面要是已经开着，后台这个会自动关掉。固定标签、弹出的小窗口、正在放声音的标签、分屏里的标签和窗口里最后一个标签，标签归巢不会替你关。
• 工具栏菜单（Alt+Shift+R）：搜索常用网站和已开的标签，键盘切换，展开看每个网站的标签，看清哪些标签是重复的、会留下哪一个，添加当前网站，或者暂停 10 分钟。“只留一个”先列出会关掉哪些，再关。
• 整理全部（Alt+Shift+T）：一次关掉重复标签，并把常用网站归组。撤销会把刚关掉的标签找回来，你还留在正在看的页面。
• 工具栏图标上显示重复标签的数量；被切回原标签时会闪一下提示。
• 装好后有一段简短的介绍：告诉你现在开着几个标签、几个重复，可以一键清掉（能撤销），看一次切回的效果，把图标固定到工具栏。
• 设置改完自动保存，可以拖动排序；导入时可以只加新的，也可以整个替换；能导出。

不上传任何数据：没有服务器，没有统计，没有广告，扩展自己的代码不连任何服务器。常用网站清单和设置存在 Chrome 里，开了 Chrome 同步才会在你自己的设备之间同步。不在隐身窗口里运行。
免费、开源（MIT）：https://github.com/Fadezed/tab-roost

## 隐私权（Privacy practices）

**Single purpose**
Tab Roost has one purpose: cut down duplicate tabs by switching to the tab that already shows a page instead of opening it again, and keep the tabs of the user's chosen sites together in one tab group per site.

**Permission justifications**
- `tabs`: read the address and title of open tabs to find a tab that already shows the page being opened, and to list and search tabs in the toolbar menu.
- `webNavigation`: see the address a new tab is opening before the server redirects it, so a site's home page is recognised even when the site redirects it elsewhere; see that a new tab has moved on (another navigation, or a change of address inside its page), so such a tab is never closed; and, when the extension loads a page in the one tab of a site set to "One tab", see that this page has started and arrived there, so "Open in a new tab" can put that tab back to what it showed.
- `tabGroups`: create and name a tab group for each site the user added and move the site's tabs into it.
- `storage`: sync storage: the user's list of sites and settings. Local storage: which sites are expanded in the menu, and until when the extension is paused. Session storage, cleared when the browser closes: the IDs of tabs already checked; the IDs of tabs the user took out of their group; random IDs of the last twenty actions undone (no address), so one Undo is not carried out twice; for one minute, what Tidy up, Keep one or Close duplicates last closed (each tab's address, window, position and, where certain, its entry among recently closed tabs), so Undo can bring those tabs back; for half a minute, what the last switch did (the address opened, where that tab was, the ID of the tab the user was sent to and, if that tab was given the page or moved to a place in it, the address it was given and the one it showed before), so the menu can offer to open the page in a new tab after all.
- `sessions`: when the extension closes tabs for the user (Tidy up, Keep one, Close duplicates, the × on a row of the menu), it reads the list of recently closed tabs before and after, to note which entries are the tabs it just closed; when the user presses Undo, a tab is restored from its entry where there is no doubt which entry is its own, and otherwise its address is opened again. No other closed tab is restored.
- `favicon`: show each site's icon in the menu and settings, from Chrome's icon cache, so the extension never requests icons from websites.
- Host permissions: none.

**Remote code**: No, the extension does not use remote code.

**Data usage**: collects none of the listed data types. Certify: not sold to third parties; not used or transferred for purposes unrelated to the single purpose; not used for creditworthiness or lending.

**Privacy policy URL**: https://www.fadezed.com/tab-roost/privacy/ （1.1.0 提交时换上；之前是 https://github.com/Fadezed/tab-roost/blob/main/PRIVACY.md，文件保留）

## 1.2.0 提交时要动的地方（2026-12-23）

- 上传新软件包 `dist/tab-roost-1.2.0.zip`。权限没变，不会弹新的权限提示。
- 英文、简体中文两份“详细说明”换成上面的新文案。
- “隐私权”里 `webNavigation`、`tabGroups`、`storage`、`sessions` 四格理由换成上面的新文案，每格不超过 1000 个字符（多了“看出新标签已经转去别处就不关”“被切回的网址保留半分钟”“撤销过的操作编号”“撤销只恢复它自己关掉的那几条，确定不了的按网址重开”）。
- 截图换成新的 5 张（两种语言各一套）：① 标签栏前后对比 ② 归好组的标签栏和菜单 ③ “只留一个”先列清单 ④ 每个网站选“何时切回” ⑤ 新装后的介绍。
- 隐私政策网址不变；官网的隐私页在提交前已同步更新，开头多了四行大白话和一句 Chrome 要求的 Limited Use 声明。

## Microsoft Edge 扩展商店（2026-12-27 上架，1.2.0）

- 商店页：https://microsoftedge.microsoft.com/addons/detail/bkajejppfepolpfempckgddgihjndiik
- 打包：`scripts/pack-edge.py`，写到 `design/edge-store/tab-roost-edge-<版本>.zip`。代码和 Chrome 版一样；只换掉界面里提到 Chrome 的几句话，设置页的“去评分”改指向 Edge 商店页。有新的句子提到 Chrome 时脚本会停下来报错。
- 两个版本之间只给 Edge 更新：`scripts/pack-edge.py --build 1`，版本号变成 `<版本>.1`。1.2.0.1 就是这样出的（评分链接指向 Edge 商店，“试一次”认 Edge 商店页）。
- 原因：Edge 的开发者政策 1.1.2 不许提别的浏览器，1.5.2 要求隐私政策以 Edge 为主。
- 图标、截图、描述、搜索词、提交步骤在本机 `design/edge-store/`，不进仓库。
- `minimum_chrome_version` 不用动；用到的接口在 Edge 159 上都有。
