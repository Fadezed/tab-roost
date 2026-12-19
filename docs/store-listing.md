# Chrome Web Store 上架材料

## 商品详情（Store listing）

- 名称：来自 manifest。英文 `Tab Roost`，简体中文 `标签归巢 Tab Roost`
- 摘要：来自 manifest 的 description（各 ≤132 字符）
- 类别：Productivity → Tools（工具）
- 语言：English（默认），另加 简体中文
- 图标：`icons/128.png`（陶土色小鸟，源文件 `icons/icon.svg`）
- 截图：1280×800，3 张（工具栏菜单、展开某个网站的标签、设置页），本机 `design/store/out/`，不进仓库
- 小宣传图：440×280，同上
- 官方网址 / 首页网址：https://www.fadezed.com/tab-roost/
- 支持：https://github.com/Fadezed/tab-roost/issues

### Description (English)

Tab Roost keeps your tab bar tidy without you thinking about it.

Open a page that is already open in a new tab, and Tab Roost switches to the tab you have and closes the new copy. Add the sites you use every day as apps: opening an app's home page again takes you back to the tab you already have, even when the site redirects its home page, and the app's tabs gather in a Chrome tab group named after it.

What you get
• Fewer duplicate tabs: a new tab for a page that is already open switches to the open one. Single-page app routes (#/…) count as different pages.
• Apps come home: in each window, the tabs of each tool you use every day gather in its own tab group.
• Gentle with sign-in: only the first page a new tab opens is checked, so single sign-on and other redirects inside a tab are left alone. Pinned tabs, pop-up windows, tabs playing sound and the last tab of a window are never closed.
• One tab for a site, if you like: tick "One tab" for an app and its links open in the tab it already has, wherever you click them. Back in that tab returns to the page before, and if that page has unsaved changes and you choose to stay, the link keeps its own tab.
• Toolbar menu (Alt+Shift+R): search your apps and open web pages, switch with the keyboard, see each app's tabs, keep only one, or add the site you are on.
• Tidy up (Alt+Shift+T): close duplicate tabs and group your apps in one go.
• Undo: right after closing tabs from the menu, Undo reopens those same tabs. Text you had typed into a closed page may not come back.
• Settings that save as you type, drag to reorder, import and export your app list.

Private by design: no server, no analytics, no ads, no network requests of its own. Your settings stay in Chrome. Not available in incognito windows.
Open source (MIT): https://github.com/Fadezed/tab-roost

### 详细说明（简体中文）

标签归巢让标签栏自己保持整齐。

在新标签里打开一个已经开着的页面，它会切到已有的标签，并关掉新开的那个。把每天用的网站加为常用网站：再打开它的首页（哪怕网站把首页跳到了别的地址），会回到已经开着的标签；它的标签也会归进以它命名的分组。

• 少开重复标签：新开的页面如果已经开着，直接切过去。单页应用里不同的 #/ 路由算不同页面。
• 常用网站归巢：每个窗口里，每个常用网站的标签归进各自的分组。
• 尽量不打扰登录：只在新标签第一次打开页面时判断，扫码登录、单点登录这类在同一个标签里的跳转不管；固定标签、弹出窗口、正在放声音的标签和窗口里最后一个标签不会被关掉。
• 一个网站只开一个标签（可选）：给常用网站勾上“只开一个”，不管从哪里点开它的链接，都会在它已开的那个标签里打开；在那个标签里按后退能回到之前的页面。如果那个页面有没保存的内容，你选择留下，新链接会留在自己的标签里。
• 工具栏菜单（Alt+Shift+R）：搜索常用网站和已开的网页，键盘切换，展开看每个网站的标签，只留一个，添加当前网站。
• 整理全部（Alt+Shift+T）：一次关掉重复标签，并把常用网站归组。
• 可撤销：从菜单里关掉标签后，马上点“撤销”能重新打开这几个标签；页面里没保存的输入不一定能找回。
• 设置改完自动保存，可以拖动排序，能导入导出网站清单。

不上传任何数据：没有服务器，没有统计，没有广告，自己不发网络请求，设置只存在 Chrome 里。不在隐身窗口里运行。
开源（MIT）：https://github.com/Fadezed/tab-roost

## 隐私权（Privacy practices）

**Single purpose**
Tab Roost has one purpose: cut down duplicate tabs by switching to the tab that already shows a page instead of opening it again, and keep the tabs of the user's chosen sites together in one tab group per site.

**Permission justifications**
- `tabs`: read the address and title of open tabs to find a tab that already shows the page being opened, and to list and search tabs in the toolbar menu.
- `webNavigation`: see the address a new tab is opening before the server redirects it, so an app's home page is recognised even when the site redirects it elsewhere.
- `tabGroups`: create and name a tab group for each of the user's apps and move the app's tabs into it.
- `storage`: save the user's app list and settings (sync storage), which apps are expanded in the menu (local storage), and for the current browser session only, the IDs of tabs already checked (session storage). No browsing history is stored.
- `sessions`: when the user presses Undo, find the tabs the extension just closed among recently closed tabs (matched by address) and reopen only those.
- `favicon`: show each site's icon in the menu and settings, from Chrome's icon cache, so the extension never requests icons from websites.
- Host permissions: none.

**Remote code**: No, the extension does not use remote code.

**Data usage**: collects none of the listed data types. Certify: not sold to third parties; not used or transferred for purposes unrelated to the single purpose; not used for creditworthiness or lending.

**Privacy policy URL**: https://github.com/Fadezed/tab-roost/blob/main/PRIVACY.md
