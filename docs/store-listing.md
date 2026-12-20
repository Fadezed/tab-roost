# Chrome Web Store 上架材料

## 商品详情（Store listing）

- 名称：来自 manifest（1.1.0 起带一句功能说明）。英文 `Tab Roost – Duplicate Tab Switcher`，简体中文 `标签归巢 Tab Roost – 重复标签自动切回`
- 摘要：来自 manifest 的 description（各 ≤132 字符）
- 类别：Productivity → Tools（工具）
- 语言：English（默认），另加 简体中文
- 图标：`icons/128.png`（陶土色小鸟，源文件 `icons/icon.svg`）
- 截图：1280×800，3 张（工具栏菜单、展开某个网站的标签、设置页），本机 `design/store/out/`，不进仓库
- 小宣传图：440×280，同上
- 官方网址 / 首页网址：https://www.fadezed.com/tab-roost/
- 支持：https://github.com/Fadezed/tab-roost/issues

### Description (English)

Tab Roost stops duplicate tabs. Open a page you already have open, and instead of a second copy you are switched to the existing tab.

It also keeps the sites you use every day together: add them as apps and each gets its own Chrome tab group, named after it. Opening an app's home page again takes you back to the tab you already have, even when the site redirects its home page.

What you get
• Switch to the existing tab instead of opening a duplicate, in whichever window it is. Different views of one web app (#inbox and #sent, for example) count as different pages.
• Tab groups by site: in each window, the tabs of each tool you use every day gather in its own group. A tab you drag out of its group stays out until you tidy up.
• It stays out of your way: only the first page a new tab opens is checked, so single sign-on and other redirects inside a tab are left alone. A tab you duplicate or reopen is kept, a link opened in the background never pulls you away from what you are reading, and if you are sent back and open the page again within 10 seconds, that copy stays. Pinned tabs, pop-up windows, tabs playing sound and the last tab of a window are never closed.
• One tab for a site, if you like: tick "One tab" for an app and its pages load in the tab it already has when they would open a new tab in front of you. Back in that tab returns to the page before; if that page has unsaved changes and you choose to stay, the link keeps its own tab, and so does a link you open in the background.
• Toolbar menu (Alt+Shift+R): search your apps and open tabs, switch with the keyboard, see each app's tabs, see exactly which tabs are duplicates and which copy stays, add the site you are on, or pause for 10 minutes.
• Tidy up (Alt+Shift+T): close duplicate tabs and group your apps in one go, with Undo.
• The toolbar icon shows how many duplicate tabs are open, and a short mark when you were switched back to a tab.
• Settings that save as you type, drag to reorder, import (add to your list or replace it) and export.

Private by design: no server, no analytics, no ads, no network requests of its own. Your settings stay in Chrome. Not available in incognito windows.
Free and open source (MIT): https://github.com/Fadezed/tab-roost

### 详细说明（简体中文）

标签归巢帮你不再重复开标签：再打开一个已经开着的页面，不会多出一个，而是直接切回原来那个标签。

它还把每天用的网站收在一起：加为常用网站后，每个网站的标签各归一个以它命名的 Chrome 标签分组。再打开它的首页（哪怕网站把首页跳到了别的地址），会回到已经开着的标签。

• 切回已开的标签，不多开一个：它在哪个窗口都一样。同一个网页应用的不同视图（比如 #inbox 和 #sent）算不同页面。
• 标签按网站分组：每个窗口里，每个常用网站的标签归进各自的分组。你拖出分组的标签不会再被拉回去，到“整理全部”时才归组。
• 尽量不打扰：只在新标签第一次打开页面时判断，扫码登录、单点登录这类在同一个标签里的跳转不管。你自己复制的、重新打开的标签会留着；在后台打开的链接不会把你从正在看的页面拉走；被切回之后 10 秒内再开一次同一个页面，这次会留着。固定标签、弹出窗口、正在放声音的标签和窗口里最后一个标签不会被关掉。
• 一个网站只开一个标签（可选）：给常用网站勾上“只开一个”，它的页面要在你面前新开标签时，会改到它已开的那个标签里打开；在那个标签里按后退能回到之前的页面。如果那个页面有没保存的内容、你选择留下，新链接会留在自己的标签里；在后台打开的链接也一样。
• 工具栏菜单（Alt+Shift+R）：搜索常用网站和已开的标签，键盘切换，展开看每个网站的标签，看清哪些标签是重复的、会留下哪一个，添加当前网站，或者暂停 10 分钟。
• 整理全部（Alt+Shift+T）：一次关掉重复标签，并把常用网站归组，可以撤销。
• 工具栏图标上显示重复标签的数量；被切回原标签时会闪一下提示。
• 设置改完自动保存，可以拖动排序；导入时可以只加新的，也可以整个替换；能导出。

不上传任何数据：没有服务器，没有统计，没有广告，自己不发网络请求，设置只存在 Chrome 里。不在隐身窗口里运行。
免费、开源（MIT）：https://github.com/Fadezed/tab-roost

## 隐私权（Privacy practices）

**Single purpose**
Tab Roost has one purpose: cut down duplicate tabs by switching to the tab that already shows a page instead of opening it again, and keep the tabs of the user's chosen sites together in one tab group per site.

**Permission justifications**
- `tabs`: read the address and title of open tabs to find a tab that already shows the page being opened, and to list and search tabs in the toolbar menu.
- `webNavigation`: see the address a new tab is opening before the server redirects it, so an app's home page is recognised even when the site redirects it elsewhere.
- `tabGroups`: create and name a tab group for each of the user's apps and move the app's tabs into it.
- `storage`: save the user's app list and settings (sync storage); which apps are expanded in the menu and until when the user paused the extension (local storage); and for the current browser session only, the IDs of tabs already checked, the IDs of tabs the user took out of their group, and the addresses of the tabs that Tidy up or Keep one last closed, so Undo can reopen them (session storage: dropped on undo, on the next tidy-up or after a minute, and cleared when the browser closes).
- `sessions`: when the user presses Undo, find the tabs the extension just closed among recently closed tabs (matched by address) and reopen only those.
- `favicon`: show each site's icon in the menu and settings, from Chrome's icon cache, so the extension never requests icons from websites.
- Host permissions: none.

**Remote code**: No, the extension does not use remote code.

**Data usage**: collects none of the listed data types. Certify: not sold to third parties; not used or transferred for purposes unrelated to the single purpose; not used for creditworthiness or lending.

**Privacy policy URL**: https://www.fadezed.com/tab-roost/privacy/ （1.1.0 提交时换上；之前是 https://github.com/Fadezed/tab-roost/blob/main/PRIVACY.md，文件保留）
