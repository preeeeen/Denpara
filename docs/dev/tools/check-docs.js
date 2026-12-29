#!/usr/bin/env node
// 轻量文档体检（无依赖）：相对链接可解析、每个功能卡都登记在 README/AGENTS 路由里。
// 用法：node docs/dev/tools/check-docs.js [--docs <docs/dev目录>]
'use strict';
const fs = require('fs');
const path = require('path');

const argv = process.argv.slice(2);
let docsDir = path.join(__dirname, '..');
for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--docs') docsDir = path.resolve(argv[++i]);
    else if (argv[i] === '--help' || argv[i] === '-h') {
        console.log('Usage: node check-docs.js [--docs <docs/dev-dir>]');
        process.exit(0);
    }
}
docsDir = path.resolve(docsDir);
if (!fs.existsSync(docsDir)) {
    console.error('文档目录不存在：' + docsDir);
    process.exit(1);
}
function walk(dir, base = dir) {
    const out = [];
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) out.push(...walk(p, base));
        else if (/\.md$/i.test(e.name)) out.push({ abs: p, rel: path.relative(base, p).split(path.sep).join('/') });
    }
    return out;
}
const files = walk(docsDir);
const errors = [];
let linkCount = 0;
const linkRe = /\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
for (const f of files) {
    const text = fs.readFileSync(f.abs, 'utf8');
    let m;
    while ((m = linkRe.exec(text))) {
        let target = m[1].replace(/^<|>$/g, '');
        if (/^(?:[a-z]+:|\/\/|#)/i.test(target)) continue;
        target = target.split('#')[0];
        if (!target) continue;
        try { target = decodeURIComponent(target); } catch { /* 保留原样 */ }
        linkCount++;
        const resolved = path.resolve(path.dirname(f.abs), target);
        if (!fs.existsSync(resolved)) errors.push(`${f.rel}: 链接目标不存在 -> ${m[1]}`);
    }
}
const readme = fs.existsSync(path.join(docsDir, 'README.md')) ? fs.readFileSync(path.join(docsDir, 'README.md'), 'utf8') : '';
const agents = fs.existsSync(path.join(docsDir, 'AGENTS.md')) ? fs.readFileSync(path.join(docsDir, 'AGENTS.md'), 'utf8') : '';
const cards = files.filter(f => f.rel.startsWith('features/')).map(f => f.rel);
for (const card of cards) {
    if (!readme.includes(card)) errors.push(`README.md 未登记功能卡：${card}`);
    if (!agents.includes(card)) errors.push(`AGENTS.md 未登记功能卡：${card}`);
}
if (errors.length) {
    console.error(`文档检查失败（${errors.length} 项）：`);
    for (const e of errors) console.error('  - ' + e);
    process.exit(1);
}
console.log(`文档检查通过：${files.length} 个 Markdown 文件，${linkCount} 个相对链接，${cards.length} 张功能卡已登记`);
