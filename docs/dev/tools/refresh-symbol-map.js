#!/usr/bin/env node
// 扫描 Denpara 源码，生成 docs/dev/SYMBOL_MAP.md 的符号索引（无依赖）。
// 既识别普通顶层声明，也识别 UMD/IIFE 包装模块内同一缩进层的函数、箭头函数和 prototype 方法。
// 用法：node docs/dev/tools/refresh-symbol-map.js --root . --out docs/dev/SYMBOL_MAP.md
'use strict';
const fs = require('fs');
const path = require('path');

function parseArgs(argv) {
    const out = {};
    for (let i = 0; i < argv.length; i++) {
        if (argv[i] === '--root') out.root = argv[++i];
        else if (argv[i] === '--out') out.out = argv[++i];
        else if (argv[i] === '--help' || argv[i] === '-h') out.help = true;
    }
    return out;
}
const args = parseArgs(process.argv.slice(2));
if (args.help) {
    console.log('Usage: node refresh-symbol-map.js [--root <denpara-root>] [--out <SYMBOL_MAP.md>]');
    process.exit(0);
}
function looksLikeDenparaRoot(dir) {
    try {
        const pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
        return pkg && pkg.name === 'denpara' && fs.existsSync(path.join(dir, 'index.js')) && fs.existsSync(path.join(dir, 'src'));
    } catch { return false; }
}
let root = args.root ? path.resolve(args.root) : path.resolve(__dirname, '../../..');
if (!looksLikeDenparaRoot(root)) {
    root = process.cwd();
    if (!looksLikeDenparaRoot(root)) {
        console.error('找不到 Denpara 根目录；请用 --root <Denpara根目录> 指定（需有 package.json、index.js、src/）');
        process.exit(1);
    }
}
const outFile = args.out ? path.resolve(args.out) : path.join(root, 'docs/dev/SYMBOL_MAP.md');

function read(rel) { return fs.readFileSync(path.join(root, rel), 'utf8'); }
function linesOf(rel) { return read(rel).split(/\r?\n/); }
function escapeMd(s) { return String(s).replace(/\|/g, '\\|'); }

const descriptions = {
    'index.js': '启动入口：加载配置 → AccountManager → PanelServer → startAll',
    'watchdog.js': '守护进程：健康检查/崩溃重启/回房/单实例锁',
    'src/config.js': '配置默认值 / deepMerge / 账号规范化',
    'src/store.js': 'JSON 原子持久化 / 路径 / debouncedSaver',
    'src/accounts.js': 'AccountRuntime（账号运行时）+ AccountManager（多账号管理）',
    'src/drrr.js': 'DRRR HTTP 客户端：登录/进房/大厅/发言/管理/房间设置/会话',
    'src/conn.js': 'Socket.IO 实时连接封装（new-talk/rewind/控制事件）',
    'src/pow.js': 'PoW 求解器与队列',
    'src/talk.js': 'talk 规范化 / 系统文案本地化 / 原生命令解析 / URL/mention 工具',
    'src/ai.js': 'AIBrain：消息处理 / AI 对话 / 发送 / 记忆日结 / 指令 / 定时播报',
    'src/providers.js': '多 AI Provider 适配（openai/anthropic/gemini/webhook/custom）',
    'src/music.js': 'MusicManager：搜索/点歌/直链兜底/FM/专辑/播放确认',
    'src/music-library.js': '收藏/历史音乐库条目规范化/迁移/去重纯函数（歌名+歌手身份、可选 ID 提示与 lastUrl 缓存）',
    'src/banlist.js': 'BanList 黑名单 + BanEnforcer 安保',
    'src/presence.js': 'PresenceDeduper 成员在场去重辅助',
    'src/colors.js': '名字颜色映射与持久化',
    'src/hanconv.js': '简繁转换',
    'src/server.js': 'PanelServer：HTTP 静态资源/API/SSE/配置保存/更新路由',
    'src/skins.js': '皮肤包扫描/校验/静态资源解析（内置 src/skins + 用户 data/skins 文件夹或 zip）',
    'src/lanshare.js': '局域网分享网关：独立内网端口 / 可选密码与会话 / 白名单反向代理与脱敏',
    'src/watch-sync-server.js': '一起看视频独立同步服务：房间元数据/成员/SSE/聊天/时间接口与 DRRR 房间自动绑定（零依赖 CLI）',
    'src/watch.js': '一起看视频本地桥接：data/watch.json 配置/同步服务转发/本机媒体代理/B 站解析',
    'src/updater.js': '在线更新：GitHub 分支版本检查 / ZIP 解压 / 敏感信息复制 / 程序替换',
    'src/personal.js': '个人化后端默认值（不要写死私人值）',
    'src/public/personal.js': '个人化前端文案（不要写死私人值）',
    'src/public/app.js': '面板前端纯 JS：状态/SSE/渲染/配置/音乐/更新',
    'src/public/temp-log-viewer.js': '临时聊天记录查看器（独立模块）',
    'src/public/watch-together.js': '一起看视频前端独立模块（可拖动悬浮媒体框/正方形点播小框/跟随当前 DRRR 房间自动绑定/媒体同步）',
    'src/public/watch-mse.js': '一起看 B 站 DASH→MSE 轻量播放层（sidx 索引/单 video 双 SourceBuffer 分片加载/seek 与缓存回收）',
    'src/public/avatar-palettes.js': '头像配色预设',
    'src/public/bot-commands.js': 'Bot 指令触发词共享定义/解析/校验（UMD）',
    'src/public/bot-events.js': 'Bot 自定义事件共享定义/校验/匹配/模板（UMD）',
    'src/public/index.html': '面板静态 DOM 壳',
    'src/public/style.css': '面板样式与主题变量',
    'src/public/skin-island.css': '动物岛皮肤（独立可选样式）'
};

const files = [];
for (const rel of ['index.js', 'watchdog.js', ...fs.readdirSync(path.join(root, 'src'), { withFileTypes: true }).filter(e => e.isFile() && e.name.endsWith('.js')).map(e => 'src/' + e.name).sort()]) {
    if (fs.existsSync(path.join(root, rel))) files.push(rel);
}
for (const rel of ['src/public/app.js', 'src/public/temp-log-viewer.js', 'src/public/watch-mse.js', 'src/public/watch-together.js', 'src/public/avatar-palettes.js', 'src/public/bot-commands.js', 'src/public/bot-events.js']) if (fs.existsSync(path.join(root, rel))) files.push(rel);

function classSpans(lines) {
    const classes = [];
    let cur = null;
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (cur && /^\}/.test(line)) { cur.end = i; cur = null; continue; }
        const cm = line.match(/^class\s+([A-Za-z_$][\w$]*)/);
        if (cm) { cur = { name: cm[1], line: i + 1, members: [] }; classes.push(cur); continue; }
        if (cur) {
            const mm = line.match(/^    (?:static\s+)?(?:async\s+)?(?:get\s+|set\s+)?([A-Za-z_$][\w$]*)\s*\([^)]*\)\s*\{/);
            if (mm && !['if', 'for', 'while', 'switch', 'catch', 'constructor'].includes(mm[1])) cur.members.push({ name: mm[1], line: i + 1 });
            else if (mm && mm[1] === 'constructor') cur.members.push({ name: 'constructor', line: i + 1 });
        }
    }
    return classes;
}
function topFunctions(lines) {
    const decls = [];
    const arrows = [];
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const fm = line.match(/^(\s*)(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(/);
        if (fm) { decls.push({ name: fm[2], line: i + 1, indent: fm[1].length }); continue; }
        const am = line.match(/^(\s*)(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:function\b|\([^)]*\)\s*=>|[A-Za-z_$][\w$]*\s*=>)/);
        if (am) arrows.push({ name: am[2], line: i + 1, indent: am[1].length });
    }
    // 普通模块取顶层（缩进 0）；UMD/IIFE 包装模块取工厂函数体所在的缩进层（最小正缩进）。
    // 不按“出现次数最多的缩进”判断：大函数内部会嵌很多同名回调（如 cleanup/onError），数量可能超过顶层声明。
    const wrapped = /^\s*\(\s*function\b/m.test(lines.join('\n'));
    let level = 0;
    if (wrapped) {
        const inner = decls.filter(d => d.indent > 0).map(d => d.indent);
        if (inner.length) level = Math.min(...inner);
        else {
            const outer = arrows.filter(a => a.indent > 0).map(a => a.indent);
            if (outer.length) level = Math.min(...outer);
        }
    }
    return [...decls, ...arrows].filter(f => f.indent === level).sort((a, b) => a.line - b.line);
}
function prototypeMethods(lines) {
    const groups = new Map();
    for (let i = 0; i < lines.length; i++) {
        const m = lines[i].match(/^\s*([A-Za-z_$][\w$]*)\.prototype\.([A-Za-z_$][\w$]*)\s*=\s*(?:async\s+)?function\b/);
        if (!m) continue;
        if (!groups.has(m[1])) groups.set(m[1], []);
        groups.get(m[1]).push({ name: m[2], line: i + 1 });
    }
    return [...groups.entries()].map(([name, members]) => ({ name, members }));
}

let md = '# Denpara 符号索引（自动生成）\n\n';
md += '> 由 `tools/refresh-symbol-map.js` 扫描当前源码生成，**不要手改**；修改代码后重新运行工具即可。\n';
md += '> 行号只用于快速定位；文件变化后优先按符号名搜索。项目内命令：`node docs/dev/tools/refresh-symbol-map.js --root . --out docs/dev/SYMBOL_MAP.md`。\n\n';
md += '## 文件概览\n\n| 文件 | 行数 | 职责 |\n|---|---:|---|\n';
for (const rel of files) {
    const n = linesOf(rel).length;
    md += `| \`${rel}\` | ${n} | ${escapeMd(descriptions[rel] || '')} |\n`;
}

for (const rel of files) {
    if (!rel.endsWith('.js')) continue;
    const lines = linesOf(rel);
    const classes = classSpans(lines);
    const funcs = topFunctions(lines).filter(f => !classes.some(c => f.line > c.line && f.line < (c.end || 1e9)));
    const protos = prototypeMethods(lines);
    if (!classes.length && !funcs.length && !protos.length) continue;
    md += `\n## ${rel}\n\n`;
    for (const c of classes) {
        md += `- **class \`${c.name}\`** — L${c.line}\n`;
        if (c.members.length) {
            md += '\n  ' + c.members.map(m => `\`${m.name}\` L${m.line}`).join(' · ') + '\n\n';
        }
    }
    if (funcs.length) {
        md += '- 顶层函数/箭头函数：' + funcs.map(f => `\`${f.name}\` L${f.line}`).join(' · ') + '\n';
    }
    for (const p of protos) {
        md += `- **\`${p.name}.prototype\` 方法**：` + p.members.map(m => `\`${m.name}\` L${m.line}`).join(' · ') + '\n';
    }
}

// server 路由
md += '\n## HTTP 路由（src/server.js）\n\n| 行 | 条件/路由 |\n|---:|---|\n';
const serverLines = linesOf('src/server.js');
for (let i = 0; i < serverLines.length; i++) {
    const t = serverLines[i].trim();
    if (/^(?:if \()?.*\bp === '\/api\/[^']+'/.test(t) || /^if \(.*p\.startsWith\('\/api\/[^']+'\)/.test(t)) {
        const expr = t.replace(/^if\s*\(/, '').replace(/\)\s*\{?\s*$/, '').replace(/^\{/, '').trim();
        md += `| ${i + 1} | \`${escapeMd(expr)}\` |\n`;
    }
}

// 前端关键函数已包含在 topFunctions 输出；补一段状态/localStorage 键
const app = read('src/public/app.js');
md += '\n## 前端关键键与常量（src/public/app.js）\n\n';
md += '- localStorage 键：' + [...new Set([...app.matchAll(/const\s+([A-Z_]+_KEY)\s*=\s*'([^']+)'/g)].map(m => `\`${m[1]}\` = \`${m[2]}\``))].join('；') + '\n';
const sBlock = app.slice(app.indexOf('const S = {'), app.indexOf('};', app.indexOf('const S = {')) + 2);
md += '- 全局状态 `S` 字段：' + [...new Set([...sBlock.matchAll(/^    ([a-zA-Z_]+):/gm)].map(m => '`' + m[1] + '`'))].join('、') + '\n';

fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, md, 'utf8');
console.log(`已生成 ${outFile}（${files.length} 个文件，${md.length} 字符）`);
