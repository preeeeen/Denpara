// ======================================================
// src/store.js —— JSON 文件持久化（config / memory / 日志）
//   支持默认 data/ 目录与自定义绝对路径。
// ======================================================
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT_DIR = path.join(__dirname, '..');
const DATA_DIR = path.join(ROOT_DIR, 'data');
const ACCOUNTS_DIR = path.join(DATA_DIR, 'accounts');

function ensureDir(dir) { fs.mkdirSync(dir || DATA_DIR, { recursive: true }); }

/** 把 name 解析成实际文件路径（绝对路径原样返回；相对路径拼到 baseDir） */
function resolveFile(name, baseDir = DATA_DIR) {
    if (path.isAbsolute(name)) return name;
    return path.join(baseDir || DATA_DIR, name);
}

/** 账号数据目录（不含创建） */
function accountDir(accountId) {
    const safe = String(accountId || '').replace(/[^a-zA-Z0-9_-]/g, '_') || 'account';
    return path.join(ACCOUNTS_DIR, safe);
}

/** 旧版数据是否还是默认 data/ 目录（用于兼容旧调用） */
function legacyDataDir() { return DATA_DIR; }

function loadJSONFile(file, fallback) {
    try {
        const raw = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
        return JSON.parse(raw);
    } catch {
        return fallback;
    }
}

function saveJSONFile(file, data) {
    try {
        ensureDir(path.dirname(file));
        const tmp = file + '.tmp';
        fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
        fs.renameSync(tmp, file);
        return true;
    } catch (e) {
        console.error('[store] 保存失败', file, e.message);
        return false;
    }
}

function loadJSON(name, fallback, baseDir = DATA_DIR) {
    const file = resolveFile(name, baseDir);
    ensureDir(path.dirname(file));
    return loadJSONFile(file, fallback);
}

function saveJSON(name, data, baseDir = DATA_DIR) {
    const file = resolveFile(name, baseDir);
    return saveJSONFile(file, data);
}

/** 防抖保存器：高频调用时每 intervalMs 才真正落盘一次；stop()/flush() 时立即落盘 */
function debouncedSaver(name, intervalMs = 5000, baseDir = DATA_DIR) {
    const file = resolveFile(name, baseDir);
    let dirty = false;
    let timer = null;
    return {
        mark(obj) { this._obj = obj; dirty = true; },
        flush() {
            if (!dirty || !this._obj) return;
            if (saveJSONFile(file, this._obj)) dirty = false;
        },
        start() {
            if (timer) return;
            timer = setInterval(() => this.flush(), intervalMs);
            if (timer.unref) timer.unref();
        },
        stop() { if (timer) { clearInterval(timer); timer = null; } this.flush(); }
    };
}

module.exports = {
    ROOT_DIR, DATA_DIR, ACCOUNTS_DIR,
    accountDir, ensureDir, resolveFile,
    loadJSON, saveJSON, loadJSONFile, saveJSONFile,
    debouncedSaver, legacyDataDir
};
