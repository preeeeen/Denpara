#!/usr/bin/env node
// 把 Denpara 开发文档从单一源目录镜像到工作区文档包（无依赖）。
// 规则：项目 docs/dev/ 是唯一源；目标里只允许保留 LOCAL-WORKSPACE.md 与 reference/（本机专用资料）。
// 用法：
//   node docs/dev/tools/sync-docs.js --to <工作区文档目录>
//   node docs/dev/tools/sync-docs.js --to <工作区文档目录> --check     # 只检查是否一致，不一致退出码 1
//   node docs/dev/tools/sync-docs.js --to <工作区文档目录> --dry-run   # 只列出将发生的改动
'use strict';
const fs = require('fs');
const path = require('path');

function parseArgs(argv) {
    const out = {};
    for (let i = 0; i < argv.length; i++) {
        const a = argv[i];
        if (a === '--from') out.from = argv[++i];
        else if (a === '--to') out.to = argv[++i];
        else if (a === '--check') out.check = true;
        else if (a === '--dry-run') out.dryRun = true;
        else if (a === '--help' || a === '-h') out.help = true;
    }
    return out;
}
const args = parseArgs(process.argv.slice(2));
if (args.help) {
    console.log([
        'Usage: node sync-docs.js --to <workspace-docs-dir> [--from <docs/dev-dir>] [--check] [--dry-run]',
        '',
        '默认 --from 为本工具所在的 docs/dev 目录；项目 docs/dev/ 是唯一源。',
        '目标中只有 LOCAL-WORKSPACE.md 与 reference/ 会被保留为工作区专用文件/目录，其余过期文件会被清理。'
    ].join('\n'));
    process.exit(0);
}
if (!args.to) {
    console.error('缺少 --to <工作区文档目录>');
    process.exit(2);
}
const from = path.resolve(args.from || path.join(__dirname, '..'));
const to = path.resolve(args.to);
if (!fs.existsSync(from) || !fs.statSync(from).isDirectory()) {
    console.error('文档源目录不存在：' + from);
    process.exit(1);
}
if (from === to) {
    console.error('源目录与目标目录相同：' + to);
    process.exit(1);
}
fs.mkdirSync(to, { recursive: true });

function walk(dir, base = dir) {
    const out = [];
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) out.push(...walk(p, base));
        else out.push({ abs: p, rel: path.relative(base, p).split(path.sep).join('/') });
    }
    return out;
}
function readBuf(p) { return fs.readFileSync(p); }
function same(buf, b) {
    if (!fs.existsSync(b)) return false;
    const sb = fs.statSync(b);
    if (!sb.isFile() || buf.length !== sb.size) return false;
    return buf.equals(readBuf(b));
}
function protectedExtra(rel) {
    return rel === 'LOCAL-WORKSPACE.md' || rel === 'reference' || rel.startsWith('reference/');
}

// 1) 收集源文件；docs/dev 的上一级 docs/文件结构.md 也同步到目标根（工作区历史副本约定）。
const source = [];
for (const f of walk(from)) source.push({ abs: f.abs, rel: f.rel, buf: readBuf(f.abs) });
const structureFile = path.resolve(from, '..', '文件结构.md');
if (fs.existsSync(structureFile) && fs.statSync(structureFile).isFile()) {
    // 工作区把 docs/文件结构.md 放在包根，需要把相对 docs/ 的 dev/ 链接改写为根下的 features/。
    const text = fs.readFileSync(structureFile, 'utf8').replace(/\]\(dev\//g, '](');
    source.push({ abs: structureFile, rel: '文件结构.md', buf: Buffer.from(text, 'utf8') });
}

const changed = [], removed = [];
let unchanged = 0;
const sourceRels = new Set(source.map(f => f.rel));
for (const f of source) {
    const dest = path.join(to, ...f.rel.split('/'));
    if (same(f.buf, dest)) { unchanged++; continue; }
    changed.push(f.rel);
    if (!args.check && !args.dryRun) {
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.writeFileSync(dest, f.buf);
    }
}
// 2) 清理目标中已不再由源提供的通用文档；保留工作区专用项。
for (const f of walk(to)) {
    if (sourceRels.has(f.rel) || protectedExtra(f.rel)) continue;
    removed.push(f.rel);
    if (!args.check && !args.dryRun) fs.rmSync(f.abs, { force: true });
}
// 3) 清理空目录（不删除目标根、LOCAL-WORKSPACE 所在目录、reference）。
function pruneEmpty(dir) {
    if (dir === to) return;
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        if (e.isDirectory()) pruneEmpty(path.join(dir, e.name));
    }
    if (!fs.readdirSync(dir).length) fs.rmdirSync(dir);
}
if (!args.check && !args.dryRun) {
    for (const f of walk(to)) {
        const d = path.dirname(f.abs);
        if (d !== to && d !== path.join(to, 'reference') && !d.startsWith(path.join(to, 'reference') + path.sep)) pruneEmpty(d);
    }
}

const mode = args.check ? '检查' : args.dryRun ? '预演' : '同步';
const label = `${mode}：源 ${from} → 目标 ${to}`;
if (args.check) {
    if (changed.length || removed.length) {
        console.error(`${mode}不一致：需更新 ${changed.length} 个，需删除 ${removed.length} 个，未变 ${unchanged} 个`);
        for (const r of changed) console.error('  ~ ' + r);
        for (const r of removed) console.error('  - ' + r);
        process.exit(1);
    }
    console.log(`${mode}通过：${unchanged} 个文件一致`);
} else {
    console.log(`${label}：写入/更新 ${changed.length} 个，删除 ${removed.length} 个，未变 ${unchanged} 个`);
    for (const r of changed) console.log('  ~ ' + r);
    for (const r of removed) console.log('  - ' + r);
}
