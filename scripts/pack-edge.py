#!/usr/bin/env python3
"""Build the Microsoft Edge Add-ons package from the same files as the Chrome one.

Edge's store rules say an extension must not reference other browsers (developer policy 1.1.2), so this swaps the
few sentences people see that name Chrome, and points the "Rate it" link at the Edge listing. The code is the
same. The repository's own files are not touched.

    scripts/pack-edge.py            writes design/edge-store/tab-roost-edge-<version>.zip
    scripts/pack-edge.py --build N  names it <version>.N: a new package for Edge alone, between two releases
    scripts/pack-edge.py --dir DIR  also leaves the unpacked extension in DIR (new or empty), to load or test it
"""
import argparse, json, pathlib, re, shutil, sys, tempfile, zipfile

root = pathlib.Path(__file__).resolve().parent.parent
# The one list of packaged files is the one in pack.sh.
files = re.search(r'^files="([^"]+)"', (root / 'scripts/pack.sh').read_text(), re.M).group(1).split()

CHROME_REVIEWS = 'https://chromewebstore.google.com/detail/tab-roost/ljgfhimpinmccmoopjemplliebfghkgg/reviews'
EDGE_LISTING = 'https://microsoftedge.microsoft.com/addons/detail/bkajejppfepolpfempckgddgihjndiik'

MESSAGES = {
    'en': {
        'privacyNote': 'Your settings are kept by Microsoft Edge and sync between your own devices if Edge sync is on. Tab Roost collects nothing.',
        'hint_site': 'the site’s pages open in the tab it already has, except links you open in the background. Back takes you to the page before; Edge skips pages you never clicked or typed in.',
        'pinNote': 'The bird is not shown in the toolbar, so the number and the ↩ cannot be seen. To show it: click the puzzle icon in the toolbar, then choose to show Tab Roost in the toolbar.',
        'pinTitle': 'Show the bird in the toolbar',
        'pinBody': 'Click the puzzle icon in the toolbar, then choose to show Tab Roost in the toolbar. The bird shows ↩ for a moment when you are switched back, and its menu lets you search tabs, undo and pause.',
        'pinBodyPlain': 'Click the puzzle icon in the toolbar, then choose to show Tab Roost in the toolbar. The bird’s menu lets you search tabs, undo and pause.',
    },
    'zh_CN': {
        'privacyNote': '设置由 Microsoft Edge 保存，开了 Edge 同步会在你自己的设备之间同步。标签归巢不收集任何数据。',
        'hint_site': '这个网站的页面都在它已开的标签里打开，后台打开的链接除外。按后退能回到之前的页面；没点过也没输入过的页面，Edge 会跳过。',
        'pinNote': '小鸟现在没有显示在工具栏上，看不到数字和 ↩。显示方法：点工具栏上的拼图图标，再让“标签归巢”显示在工具栏上。',
        'pinTitle': '让小鸟显示在工具栏上',
        'pinBody': '点工具栏上的拼图图标，再让“标签归巢”显示在工具栏上。被切回时小鸟上会闪一下 ↩；点它能搜索标签、撤销、暂停。',
        'pinBodyPlain': '点工具栏上的拼图图标，再让“标签归巢”显示在工具栏上。点小鸟能搜索标签、撤销、暂停。',
    },
}


def fail(why):
    sys.exit(f'pack-edge: {why}')


def build(to, number):
    for f in files:
        (to / f).parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(root / f, to / f)
    for lang, swaps in MESSAGES.items():
        path = to / f'_locales/{lang}/messages.json'
        data = json.loads(path.read_text())
        for key, text in swaps.items():
            if key not in data:
                fail(f'{lang}: no message "{key}" any more')
            data[key]['message'] = text
        path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n')
        left = [k for k, v in data.items() if re.search(r'chrome|google chrome', v['message'], re.I)]
        if left:
            fail(f'{lang}: these messages still name Chrome: {", ".join(left)}')
    page = to / 'options.html'
    html = page.read_text()
    if html.count(CHROME_REVIEWS) != 1:
        fail(f'expected one Chrome Web Store link in options.html, found {html.count(CHROME_REVIEWS)}')
    page.write_text(html.replace(CHROME_REVIEWS, EDGE_LISTING))
    for f in ('options.html', 'popup.html'):
        if re.search('chrome', (to / f).read_text(), re.I):
            fail(f'{f} still names Chrome')
    manifest = json.loads((to / 'manifest.json').read_text())
    if 'update_url' in manifest or re.search('chrome', manifest['name'] + manifest['description'], re.I):
        fail('manifest.json: update_url, or Chrome in the name or description')
    if number:
        manifest['version'] += f'.{number}'
        (to / 'manifest.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + '\n')
    return manifest['version']


args = argparse.ArgumentParser()
args.add_argument('--build', type=int, default=0)
args.add_argument('--dir', type=pathlib.Path)
args = args.parse_args()


with tempfile.TemporaryDirectory() as tmp:
    tmp = pathlib.Path(tmp)
    version = build(tmp, args.build)
    out = root / f'design/edge-store/tab-roost-edge-{version}.zip'
    out.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as z:
        for f in files:
            z.write(tmp / f, f)
    if args.dir:
        to = args.dir
        if to.exists() and any(to.iterdir()):
            fail(f'{to} is not empty')
        shutil.copytree(tmp, to, dirs_exist_ok=True)
    print(out, f'({len(files)} files)')
