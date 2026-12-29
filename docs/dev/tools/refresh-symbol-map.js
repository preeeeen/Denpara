#!/usr/bin/env node
// 扫描 Denpara 源码，生成 docs/dev/SYMBOL_MAP.md 的符号索引（无依赖）。
// 既识别普通顶层声明，也识别 UMD/IIFE 包装模块内同一缩进层的函数、箭头函数和 prototype 方法。
// 用法：
//   node docs/dev/tools/refresh-symbol-map.js --root . --out docs/dev/SYMBOL_MAP.md
//   node docs/dev/tools/refresh-symbol-map.js --root . --symbol <符号名> [--json]
//   node docs/dev/tools/refresh-symbol-map.js --root . --file <相对路径> [--json]
//   node docs/dev/tools/refresh-symbol-map.js --root . --check
'use strict';
const fs = require('fs');
const path = require('path');

function parseArgs(argv) {
    const out = { symbols: [], files: [] };
    for (let i = 0; i < argv.length; i++) {
        const a = argv[i];
        if (a === '--root') out.root = argv[++i];
        else if (a === '--out') out.out = argv[++i];
        else if (a === '--symbol') out.symbols.push(argv[++i]);
        else if (a === '--file') out.files.push(argv[++i]);
        else if (a === '--check') out.check = true;
        else if (a === '--json') out.json = true;
        else if (a === '--help' || a === '-h') out.help = true;
    }
    return out;
}
const args = parseArgs(process.argv.slice(2));
function usage() {
    console.log([
        'Usage:',
        '  node refresh-symbol-map.js [--root <denpara-root>] [--out <SYMBOL_MAP.md>]',
        '  node refresh-symbol-map.js [--root <denpara-root>] --symbol <name> [--json]',
        '  node refresh-symbol-map.js [--root <denpara-root>] --file <rel-path> [--json]',
        '  node refresh-symbol-map.js [--root <denpara-root>] --check [--out <SYMBOL_MAP.md>]',
        '',
        '默认生成 SYMBOL_MAP.md；--symbol/--file 只查询不写文件；--check 检查索引是否过期（过期退出码 1）。'
    ].join('\n'));
}
if (args.help) {
    usage();
    process.exit(0);
}
if ((args.symbols.length || args.files.length) && args.check) {
    console.error('--check 不能与 --symbol/--file 同时使用');
    process.exit(2);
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
    'src/music.js': 'MusicManager：搜索/点歌/官方补源/直链兜底/FM/专辑/播放确认',
    'src/music-library.js': '收藏/历史音乐库条目规范化/迁移/去重纯函数（歌名+歌手身份、可选 ID 提示与 lastUrl 缓存）',
    'src/music-provider.js': '官方音乐 Provider：网易/QQ 二维码登录态持久化、Socket RPC、过期清理与脱敏状态',
    'src/banlist.js': 'BanList 黑名单 + BanEnforcer 安保',
    'src/presence.js': 'PresenceDeduper 成员在场去重辅助',
    'src/colors.js': '名字颜色映射与持久化',
    'src/hanconv.js': '简繁转换',
    'src/imagehost.js': '图床适配：默认 Denpara 专用上传接口/自建接口、配置规范化与 URL 校验',
    'src/server.js': 'PanelServer：HTTP 静态资源/API/SSE/配置保存/更新路由',
    'src/skins.js': '皮肤包扫描/校验/静态资源解析（内置 src/skins + 用户 data/skins 文件夹或 zip）',
    'src/lanshare.js': '局域网分享网关：独立内网端口 / 可选密码与会话 / 白名单反向代理与脱敏',
    'src/watch-sync-server.js': '一起看视频独立同步服务：房间元数据/成员/SSE/聊天/时间接口与 DRRR 房间自动绑定（零依赖 CLI）',
    'src/watch.js': '一起看视频本地桥接：data/watch.json 配置/同步服务转发/本机媒体代理/B 站解析',
    'src/watch-search-sources.js': '一起看搜索源配置与适配：苹果 CMS 直链源（B 站搜索已移除）',
    'src/updater.js': '在线更新：GitHub 分支版本检查 / ZIP 解压 / 敏感信息复制 / 程序替换',
    'src/personal.js': '个人化后端默认值（不要写死私人值）',
    'src/public/personal.js': '个人化前端文案（不要写死私人值）',
    'src/public/app.js': '面板前端纯 JS：状态/SSE/渲染/配置/音乐/更新',
    'src/public/temp-log-viewer.js': '临时聊天记录查看器（独立模块）',
    'src/public/watch-together.js': '一起看视频前端独立模块（可拖动悬浮媒体框/正方形点播小框/跟随当前 DRRR 房间自动绑定/媒体同步）',
    'src/public/watch-mse.js': '一起看 B 站 DASH→MSE 轻量播放层（sidx 索引/单 video 双 SourceBuffer 分片加载/seek 与缓存回收）',
    'src/public/avatar-palettes.js': '头像配色预设',
    'src/public/drrr-avatars.js': 'DRRR 原生头像 id → 离线 SVG 映射（drrr.com 官方头像）',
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
for (const rel of ['src/public/app.js', 'src/public/temp-log-viewer.js', 'src/public/watch-mse.js', 'src/public/watch-together.js', 'src/public/avatar-palettes.js', 'src/public/drrr-avatars.js', 'src/public/bot-commands.js', 'src/public/bot-events.js']) if (fs.existsSync(path.join(root, rel))) files.push(rel);

function classSpans(lines) {
    const classes = [];
    let cur = null;
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (cur && /^\}/.test(line)) { cur.end = i; cur = null; continue; }
        const cm = line.match(/^class\s+([A-Za-z_$][\w$]*)/);
        if (cm) { cur = { name: cm[1], line: i + 1, members: [] }; classes.push(cur); continue; }
        if (cur) {
            const mm = line.match(/^    (?:static\s+)?(?:async\s+)?(?:get\s+|set\s+)?([A-Za-z_$][\w$]*)\s*\(/);
            if (mm && !['if', 'for', 'while', 'switch', 'catch'].includes(mm[1])) {
                // 参数默认值可能含嵌套括号（例如 now = Date.now()），不能用 [^)]* 截断签名。
                const openAt = line.indexOf('(', line.indexOf(mm[1]) + mm[1].length);
                const closeAt = balancedParenEnd(line, openAt);
                if (closeAt >= 0 && /^\s*\{/.test(line.slice(closeAt + 1))) {
                    cur.members.push({ name: mm[1], line: i + 1 });
                }
            }
        }
    }
    return classes;
}
function balancedParenEnd(text, start) {
    if (start < 0) return -1;
    let depth = 0;
    for (let i = start; i < text.length; i++) {
        const c = text[i];
        if (c === '(') depth++;
        else if (c === ')') {
            depth--;
            if (depth === 0) return i;
        }
    }
    return -1;
}
function topFunctions(lines) {
    const decls = [];
    const arrows = [];
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const fm = line.match(/^(\s*)(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(/);
        if (fm) { decls.push({ name: fm[2], line: i + 1, indent: fm[1].length }); continue; }
        const am = line.match(/^(\s*)(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?/);
        if (am) {
            const rest = line.slice(am[0].length);
            let isArrow = false;
            if (/^function\b/.test(rest)) isArrow = true;
            else if (rest.startsWith('(')) {
                const closeAt = balancedParenEnd(rest, 0);
                if (closeAt >= 0 && /^\s*=>/.test(rest.slice(closeAt + 1))) isArrow = true;
            } else if (/^[A-Za-z_$][\w$]*\s*=>/.test(rest)) isArrow = true;
            if (isArrow) arrows.push({ name: am[2], line: i + 1, indent: am[1].length });
        }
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

function routeRows(rel) {
    const rows = [];
    if (rel !== 'src/server.js') return rows;
    const lines = linesOf(rel);
    for (let i = 0; i < lines.length; i++) {
        const t = lines[i].trim();
        if (/^(?:if \()?.*\bp === '\/api\/[^']+'/.test(t) || /^if \(.*p\.startsWith\('\/api\/[^']+'\)/.test(t)) {
            const expr = t.replace(/^if\s*\(/, '').replace(/\)\s*\{?\s*$/, '').replace(/^\{/, '').trim();
            const m = t.match(/'(\/api\/[^']+)'/);
            rows.push({ line: i + 1, expr, route: m ? m[1] : expr });
        }
    }
    return rows;
}

function loadModel() {
    const model = [];
    for (const rel of files) {
        const lines = linesOf(rel);
        const classes = classSpans(lines);
        const funcs = topFunctions(lines).filter(f => !classes.some(c => f.line > c.line && f.line < (c.end || 1e9)));
        const protos = prototypeMethods(lines);
        model.push({ rel, lines, lineCount: lines.length, classes, funcs, protos, routes: routeRows(rel) });
    }
    return model;
}
const model = loadModel();

function buildMarkdown() {
    let md = '# Denpara 符号索引（自动生成）\n\n';
    md += '> 由 `tools/refresh-symbol-map.js` 扫描当前源码生成，**不要手改**；修改代码后重新运行工具即可。\n';
    md += '> 行号只用于快速定位；文件变化后优先按符号名搜索。项目内命令：`node docs/dev/tools/refresh-symbol-map.js --root . --out docs/dev/SYMBOL_MAP.md`。\n';
    md += '> 查询（不要整读本文件）：`--symbol <名>` 或 `--file <相对路径>`，可加 `--json`；生成后用 `--check` 确认索引未过期。\n\n';
    md += '## 文件概览\n\n| 文件 | 行数 | 职责 |\n|---|---:|---|\n';
    for (const m of model) {
        md += `| \`${m.rel}\` | ${m.lineCount} | ${escapeMd(descriptions[m.rel] || '')} |\n`;
    }
    for (const m of model) {
        if (!m.rel.endsWith('.js')) continue;
        if (!m.classes.length && !m.funcs.length && !m.protos.length) continue;
        md += `\n## ${m.rel}\n\n`;
        for (const c of m.classes) {
            md += `- **class \`${c.name}\`** — L${c.line}\n`;
            if (c.members.length) {
                md += '\n  ' + c.members.map(mm => `\`${mm.name}\` L${mm.line}`).join(' · ') + '\n\n';
            }
        }
        if (m.funcs.length) {
            md += '- 顶层函数/箭头函数：' + m.funcs.map(f => `\`${f.name}\` L${f.line}`).join(' · ') + '\n';
        }
        for (const p of m.protos) {
            md += `- **\`${p.name}.prototype\` 方法**：` + p.members.map(mm => `\`${mm.name}\` L${mm.line}`).join(' · ') + '\n';
        }
    }
    // server 路由
    const server = model.find(m => m.rel === 'src/server.js');
    md += '\n## HTTP 路由（src/server.js）\n\n| 行 | 条件/路由 |\n|---:|---|\n';
    for (const r of server ? server.routes : []) md += `| ${r.line} | \`${escapeMd(r.expr)}\` |\n`;
    // 前端关键函数已包含在 topFunctions 输出；补一段状态/localStorage 键
    const app = read('src/public/app.js');
    md += '\n## 前端关键键与常量（src/public/app.js）\n\n';
    md += '- localStorage 键：' + [...new Set([...app.matchAll(/const\s+([A-Z_]+_KEY)\s*=\s*'([^']+)'/g)].map(x => `\`${x[1]}\` = \`${x[2]}\``))].join('；') + '\n';
    const sBlock = app.slice(app.indexOf('const S = {'), app.indexOf('};', app.indexOf('const S = {')) + 2);
    md += '- 全局状态 `S` 字段：' + [...new Set([...sBlock.matchAll(/^    ([a-zA-Z_]+):/gm)].map(x => '`' + x[1] + '`'))].join('、') + '\n';
    return md;
}

function normalizeRel(input) {
    let rel = String(input).trim().replace(/\\/g, '/').replace(/^\.\//, '');
    if (model.some(m => m.rel === rel)) return rel;
    for (const prefix of ['src/', 'src/public/', 'docs/dev/']) {
        if (model.some(m => m.rel === prefix + rel)) return prefix + rel;
    }
    return rel;
}

if (args.files.length || args.symbols.length) {
    let entries = [];
    for (const m of model) {
        for (const c of m.classes) entries.push({ file: m.rel, name: c.name, line: c.line, kind: 'class', memberCount: c.members.length });
        for (const f of m.funcs) entries.push({ file: m.rel, name: f.name, line: f.line, kind: 'function' });
        for (const p of m.protos) for (const mm of p.members) entries.push({ file: m.rel, name: `${p.name}.${mm.name}`, line: mm.line, kind: 'method' });
        for (const c of m.classes) for (const mm of c.members) entries.push({ file: m.rel, name: `${c.name}.${mm.name}`, line: mm.line, kind: 'method' });
        for (const r of m.routes) entries.push({ file: m.rel, name: r.route, line: r.line, kind: 'route', route: r.route, expr: r.expr });
    }
    if (args.files.length) {
        const wanted = new Set(args.files.map(normalizeRel));
        const missing = [...wanted].filter(rel => !model.some(m => m.rel === rel));
        if (missing.length) {
            console.error('未找到文件：' + missing.join('、'));
            process.exit(1);
        }
        entries = entries.filter(e => wanted.has(e.file));
    }
    if (args.symbols.length) {
        const queries = args.symbols.filter(Boolean);
        const picked = [];
        for (const q of queries) {
            const lower = q.toLowerCase();
            const hits = entries.filter(e => e.name.toLowerCase().includes(lower) || (e.kind === 'route' && String(e.expr).toLowerCase().includes(lower)));
            // 精确匹配类名时展开该类成员，便于按类名一次性定位。
            const exactClass = entries.find(e => e.kind === 'class' && e.name.toLowerCase() === lower);
            if (exactClass) {
                for (const e of entries) if (e.file === exactClass.file && e.name.startsWith(exactClass.name + '.')) hits.push(e);
            }
            for (const h of hits) if (!picked.some(p => p.file === h.file && p.kind === h.kind && p.name === h.name && p.line === h.line)) picked.push(h);
        }
        picked.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line);
        entries = picked;
        if (!entries.length) {
            if (args.json) console.log('[]');
            else console.error('未找到符号：' + queries.join('、'));
            process.exitCode = 1;
        }
    } else {
        entries.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line);
    }
    if (args.json) {
        console.log(JSON.stringify(entries, null, 2));
    } else {
        for (const e of entries) {
            const label = e.kind === 'route' ? `route ${e.expr}` : `${e.kind}${e.memberCount != null ? `, ${e.memberCount} members` : ''}`;
            console.log(`${e.file}:${e.line}  ${e.name}  (${label})`);
        }
    }
    process.exit(process.exitCode || 0);
}

const md = buildMarkdown();
if (args.check) {
    const existing = fs.existsSync(outFile) ? fs.readFileSync(outFile, 'utf8') : null;
    if (existing === md) {
        console.log(`SYMBOL_MAP 已是最新：${outFile}`);
        process.exit(0);
    }
    console.error(`SYMBOL_MAP 已过期（${existing == null ? '文件不存在' : '内容与源码不一致'}）：${outFile}\n请运行：node docs/dev/tools/refresh-symbol-map.js --root . --out docs/dev/SYMBOL_MAP.md`);
    process.exit(1);
}

fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, md, 'utf8');
console.log(`已生成 ${outFile}（${model.length} 个文件，${md.length} 字符）`);
