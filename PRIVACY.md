# Tab Roost privacy policy

Last updated: 27 December 2026

Tab Roost does not collect, send, sell or share any data. In short:

- **What it looks at:** the addresses and titles of your open tabs. They are compared on your computer only.
- **What it stores:** your list of sites and your settings. They reach your other devices only if you turn on sync in your browser (Edge sync, for example).
- **What it remembers for a moment:** the few addresses it just switched you to or closed, for about a minute, so you can undo it. They are never written to disk.
- **Who gets any of it:** nobody. There is no server, no analytics and no ads, and its code never contacts a server.

The use of information received from Google APIs will adhere to the [Chrome Web Store User Data Policy](https://developer.chrome.com/docs/webstore/program-policies/limited-use), including the Limited Use requirements.

The rest of this page says the same in detail. It is the same in Microsoft Edge and in every other browser Tab Roost runs in; “the browser” is the one you use it in.

## When a page is loaded

What it does is switch, close, open and group tabs in your browser. Pages are loaded by the browser, as when you click a link, and only because you asked:

- when you open one of your sites from the menu, or bring closed tabs back with Undo;
- when you open a page of a site you set to *One tab*: the page loads in the tab the site already has. If the new tab had already started or finished loading that page (a link from another program, for example), the site is asked for the page a second time;
- when you choose *Open in a new tab* after a switch: the page opens in a tab of its own, and if another tab had been given that page, it goes back to the page it showed before, which can load that page again;
- when you click *Try it* in the intro: a page you already have open is opened once more, in a new tab, to show how that tab is sent back. Only an extension's page in an extension store or the front page of a site is used for this; if neither is open, nothing is opened.

## What it reads, and why

- **Your open tabs' addresses and titles** (`tabs`, `webNavigation`): to see whether a page you are opening is already open, to notice that a tab has moved on to something else (such a tab is not closed), and to show your tabs in the toolbar menu and its search. This happens inside your browser and nothing is sent anywhere. The only addresses kept are the ones listed under “What it stores”.
- **Tab groups** (`tabGroups`): to put each of your sites' tabs in its own group.
- **Recently closed tabs** (`sessions`): when Tab Roost closes tabs for you, it looks at this list before and after, to note which entries are the tabs it just closed. Undo brings a tab back from its entry, as it was, where there is no doubt which entry is its own; otherwise it opens the tab's address again. No other closed tab is brought back.
- **Site icons** (`favicon`): to show each site's icon, from the browser's own icon cache. Tab Roost never loads icons from the sites themselves.

## What it stores

- Your list of sites (names, domains, the home page address you typed, colours, and when a new tab is sent back for each) and your settings, in the browser's sync storage. If you have turned on sync in the browser (Edge sync in Microsoft Edge), it syncs them across your own devices, as it does for other extension settings. Avoid putting secrets such as tokens in a home page address.
- Which sites you have expanded in the toolbar menu, and until when you paused it, on this computer only.
- While the browser is open: the internal numbers (IDs) of tabs it has already checked, so it does not check them again (tabs that Undo brought back are among them, so they are not closed again); the IDs of tabs you took out of their group, so they are not put back; and an ID for each of your last twenty undos (a time and a few random letters, no address), so that one Undo is not carried out twice.
- For one minute: the addresses of the tabs that Tidy up, Keep one or Close duplicates last closed, where each was (its window and its place in the tab bar) and, where that is beyond doubt, which entry among the browser's recently closed tabs is its own, so Undo can bring those tabs back. A single tab you close from its row in the menu is remembered by the open menu only, for the same purpose.
- For half a minute: the address of the page a tab was last sent back for, where that tab was and which tab you were sent to; and, if that tab was given the page or moved to a place in it, the address it was given, the address it ended up on and the one it showed before. The menu needs these to offer *Open in a new tab*.
- For seconds, while it works: the address a new tab opens first, until that page has been checked against your other tabs (or the tab has moved on or closed); and the addresses of a page you were just sent back for (the one its tab started with and the one it ended on), for ten seconds, so that opening it again keeps the copy.

The last four items stay in the browser's memory and are never written to disk. The addresses kept for a minute or half a minute are dropped when you use them (Undo, *Open in a new tab*), when the next action replaces them, or once their time is over: at that moment if Tab Roost is still running, otherwise with the next tab that opens, closes or changes, or the next time you open the menu. Everything in memory is cleared when you close the browser.

Apart from those addresses, it does not keep a history of the pages you visit. Removing the extension deletes everything above.

Tab Roost does not run in private windows (InPrivate in Microsoft Edge).

## Contact

Questions: open an issue at https://github.com/Fadezed/tab-roost/issues

---

# 标签归巢 隐私说明

更新日期：2026 年 12 月 27 日

标签归巢不收集、不上传、不出售、不分享任何数据。简单说：

- **看什么**：已开标签的网址和标题，只在你的电脑上比对。
- **存什么**：你的常用网站清单和设置。开了浏览器的同步（比如 Edge 同步），才会到你自己的其他设备。
- **临时记什么**：刚切回、刚关掉的几个网址，留一分钟左右，用来撤销，不写进硬盘。
- **给谁**：谁都不给。没有服务器，没有统计，没有广告，扩展自己的代码不连任何服务器。

标签归巢使用从 Google API 得到的信息时，遵守 [Chrome 应用商店用户数据政策](https://developer.chrome.com/docs/webstore/program-policies/limited-use)，包括其中的“有限使用”（Limited Use）要求。

下面是同样内容的详细版。在 Microsoft Edge 和其他能装标签归巢的浏览器里都一样，下面说的“浏览器”就是你装它的那个。

什么时候会加载网页：

它做的事是在你的浏览器里切换、关闭、打开标签，给标签归组。网页由浏览器加载，和你点链接一样，而且只在你要它开的时候：

- 从菜单打开常用网站，或者用“撤销”找回关掉的标签；
- 打开设了“只开一个”的网站的页面：这个页面在它已开的那个标签里加载。如果新标签那时已经开始加载或者已经加载完这个页面（比如从别的软件点开的链接），网站会被请求第二次；
- 被切回后点“仍然新开”：这个页面单独开一个标签；如果之前有个标签被换成了这个页面，它会退回原来的页面，原来的页面可能因此重新加载；
- 点介绍里的“试一次”：把一个你已经开着的页面在新标签里再开一次，让你看到这个标签被切回去。只用扩展商店里的扩展详情页，或者某个网站的首页来演示；这两种都没开着，就什么也不打开。

读取的内容：

- **已开标签的网址和标题**（`tabs`、`webNavigation`）：用来判断你要打开的页面是不是已经开着，看出一个标签是不是已经转去别处（这样的标签不关），以及在工具栏菜单和搜索里列出标签。只在浏览器里处理，不上传；会留下的网址只有下面“保存的内容”里写的那几项。
- **标签分组**（`tabGroups`）：把常用网站的标签归进各自的分组。
- **最近关闭的标签**（`sessions`）：标签归巢替你关标签时，在关之前和关之后各看一次这个列表，记下哪几条是它刚关掉的。点“撤销”时，能确定是哪一条的标签按原样恢复，确定不了的按网址重新打开；别的已关闭标签不动。
- **网站图标**（`favicon`）：从浏览器自带的图标缓存里取图标显示，不会去网站那边下载图标。

保存的内容：

- 常用网站清单（名字、域名、你填的首页地址、颜色、各自的“何时切回”）和设置，存在浏览器的同步存储里；开了浏览器的同步（在 Microsoft Edge 里是 Edge 同步）的话，会在你自己的设备之间同步。首页地址里别放令牌之类的机密。
- 工具栏菜单里哪些网站是展开的、暂停到什么时候，只存在这台电脑上。
- 浏览器开着期间：已经判断过的标签的内部编号，免得重复判断（撤销找回的标签也记在这里，免得又被关掉）；你拖出分组的标签的编号，免得又被拉回去；最近 20 次已经撤销过的操作的编号（一个时间加几个随机字母，不含网址），免得同一次撤销做两遍。
- 保留一分钟：最近一次“整理全部”“只留一个”或“关掉重复标签”关掉的标签的网址，每个标签原来在哪个窗口、标签栏的第几个，以及能确定时它在浏览器“最近关闭”里是哪一条，用来撤销。你在菜单里点某一行的 × 关掉的那一个标签，只由开着的菜单记着，用途一样。
- 保留半分钟：最近一次被切回时你要打开的那个网址、那个标签原来的位置、你被带到了哪个标签；如果那个标签被换成了这个页面，或者被带到了页面里的某个位置，还有换上的网址、它最后停在的网址和它之前显示的网址。菜单里的“仍然新开”要用。
- 工作时留几秒：新标签打开的第一个网址，留到这一页和其他标签核对完为止（或者这个标签转去别处、关掉）；刚被切回的那个页面的网址（那个标签一开始打开的和最后停在的），留 10 秒，这样再开一次时能留下副本。

后四项只在浏览器内存里，不写进硬盘。保留一分钟、半分钟的网址在用掉之后（撤销、仍然新开）、被下一次操作替换时、或者时间到了之后删掉：标签归巢那时还在运行就当场删，否则等下一次有标签打开、关闭、变化，或者你再打开菜单时删。关掉浏览器，内存里的全部清空。

除了这几个网址，不记录你访问过哪些页面。卸载扩展即全部删除。标签归巢不在隐私窗口（Microsoft Edge 里叫 InPrivate）里运行。
