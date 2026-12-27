# Tab Roost

**One tab per page, one group per site.** A small Chrome and Edge extension for people who open the same work tools every day and end up with a tab bar full of copies.

**Install:** [Chrome Web Store](https://chromewebstore.google.com/detail/tab-roost/ljgfhimpinmccmoopjemplliebfghkgg?utm_source=github) · [Microsoft Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/bkajejppfepolpfempckgddgihjndiik)

- **No duplicate tabs.** Open a page that is already open and Tab Roost switches to it and closes the new copy: a tab in the window you are in first, then other windows (or only the current window, if you choose so). Links that differ only in tracking tags (`utm_source`, `fbclid`, the `usp` of a shared Google Docs link) are the same page, and so is the first tab of a Google Docs or Sheets file with and without its `?tab=t.0` or `gid=0`. A tab you duplicate or reopen yourself is kept, a link opened in the background never pulls you away (if its page is already open, the background copy just closes), and a double click counts as one open.
- **A way out.** Sent back, but you did want a second tab? Open the page again within 10 seconds, or choose *Open in a new tab* in the toolbar menu within half a minute.
- **Sites come home.** Add the sites you use every day. Their open tabs gather in a Chrome tab group named after the site at once, and opening a site's home page again switches to the tab you already have on that host, even when the server redirects the home page somewhere else.
- **Each site its own way.** For each site, choose when a new tab is sent back: *Same address* (the default); *Same document*, which ignores what follows `?` and `#` and takes the open tab to the place a link points at, without reloading; *One tab*, where the site's pages load in the tab it already has; or *Never switch*. With *One tab*, Back returns to the last page you clicked or typed in (Chrome passes over pages you only looked at), links you open in the background keep their own tab, and tabs the site already has stay until you choose *Keep one*. A link from another program is only seen once its page has arrived in the new tab, so moving it to the site's tab asks the site for that page a second time.
- **Never in the way of sign-in.** Only a tab's first page is checked. Moving around inside a tab, such as a single sign-on round trip, is left alone. Pinned tabs, tabs playing sound, tabs in a split view and pop-up windows are skipped, and so is a new tab that has already moved on inside its page.
- **Toolbar menu** (`⌥⇧R` / `Alt+Shift+R`): search your sites and open web pages, switch with the keyboard, see each site's tabs and which tabs are duplicates, add the site you are on, or pause for 10 minutes. *Keep one* lists what would close before it closes anything. Undo brings the closed tabs back and leaves you on the page you are on; the icon says how many came back. A tab comes back as it was where Chrome's list of recently closed tabs leaves no doubt which is which; otherwise its address is opened again.
- **Tidy up** (`⌥⇧T` / `Alt+Shift+T`): close every duplicate tab and group your sites' tabs in one go.
- **Tidy tab bar, if you like.** Switch on *Collapse the tab groups you are not using* and only the group you are in stays open.
- **Private.** No server, no analytics, and its code never contacts one. Your list and settings stay in the browser. See [PRIVACY.md](PRIVACY.md).

English and Simplified Chinese.

## Install from source

1. Download or clone this repository.
2. Open `chrome://extensions` (`edge://extensions` in Edge), turn on **Developer mode**, click **Load unpacked** and choose the folder.

To start with your own list of sites, put a `systems.local.json` file (same format as **Export** in the settings page) in the folder before loading it. It is ignored by git and left out of the store package.

## Build the store packages

```sh
scripts/pack.sh        # Chrome: dist/tab-roost-<version>.zip
scripts/pack-edge.py   # Edge: design/edge-store/tab-roost-edge-<version>.zip
```

## License

MIT

---

# 标签归巢

**同一个页面只开一个标签，常用网站各归一组。** 给每天反复打开同一批工作网站、标签栏挤满重复页面的人用的 Chrome、Edge 扩展。

**安装**：[Chrome 应用商店](https://chromewebstore.google.com/detail/tab-roost/ljgfhimpinmccmoopjemplliebfghkgg?utm_source=github) · [Edge 扩展商店](https://microsoftedge.microsoft.com/addons/detail/bkajejppfepolpfempckgddgihjndiik)

- **不再有重复标签**：打开一个已经开着的页面，直接切过去，新开的那个自动关掉。优先切到当前窗口里的那个，其次才是别的窗口（也可以设成只看当前窗口）。网址只差跟踪参数的算同一个页面，比如 `utm_source`、`fbclid`、Google 文档分享链接里的 `usp`；Google 文档、表格的第一页，网址带不带 `?tab=t.0`、`gid=0` 也算同一个。你自己复制的、重新打开的标签会留着；在后台打开的链接不会把你拉走，那个页面要是已经开着，后台这个会自动关掉；连着双击只算开一次。
- **切错了也能新开**：被切回了，但确实想再开一个：10 秒内再开一次，或者半分钟内在工具栏菜单里点“仍然新开”。
- **常用网站归巢**：把每天用的网站加进来，它已开的标签马上归进以它命名的分组。再打开它的首页（哪怕服务器把首页跳到了别的路径），会切回这个网站已开的标签。
- **每个网站可以单独定**：给常用网站选“何时切回”。“网址相同”是默认；“同一文档”不看网址里 `?` 和 `#` 后面的部分，链接指向文档里某个位置时，已开的标签直接跳过去，不重新加载；“只开一个”会把它的页面都放进已开的那个标签里打开；选“从不切回”，这个网站可以重复开。选“只开一个”时，按后退能回到你点过或输入过的上一个页面（只是看过的页面 Chrome 会跳过）；在后台打开的链接留在自己的标签里；已经多开的标签会留着，点“只留一个”再关。从别的软件点开的链接，要等页面到了新标签里才看得到，所以把它挪进已开的标签时，网站会被再请求一次。
- **不打断登录**：只在标签第一次打开页面时判断，已开的标签里怎么跳都不管（比如钉钉扫码登录来回跳）。固定标签、正在放声音的标签、分屏里的标签和弹出的小窗口不处理；新标签已经在页面里往下走了，也不处理。
- **工具栏菜单**（`⌥⇧R`）：搜常用网站和已开的网页，键盘切换，展开看每个网站的标签、看哪些标签是重复的、添加当前网站、暂停 10 分钟。“只留一个”先列出会关掉哪些再关。撤销会把刚关掉的标签找回来，你还留在正在看的页面，图标上显示恢复了几个：在 Chrome 的“最近关闭”里能确定是哪一条的按原样恢复，确定不了的按网址重新打开。
- **整理全部**（`⌥⇧T`）：一次关掉重复标签，并把常用网站的标签归组。
- **标签栏更清爽（可选）**：打开“自动收起没在用的标签分组”，标签栏上只展开正在用的那一组。
- **不上传任何数据**：没有服务器，没有统计，扩展自己的代码不连任何服务器；清单和设置只存在浏览器里。见 [PRIVACY.md](PRIVACY.md)。
