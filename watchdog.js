// ======================================================
// watchdog.js —— 客户端守护进程
//   客户端退出后自动拉起，并在守护重启时自动回到上次所在房间。
// ======================================================
'use strict';

const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const net = require('net');

const ROOT = __dirname;
const DATA = path.join(ROOT, 'data');
const LOG_DIR = path.join(DATA, 'logs');
const STATE_API = 'http://127.0.0.1:5151/api/state';
const HEALTH_API = 'http://127.0.0.1:5151/api/accounts';
const ROOM_API = 'http://127.0.0.1:5151/api/room';
const ROOM_FILE = path.join(DATA, 'watchdog-room.json');
const LOCK_PORT = 5160;
const CHECK_MS = 10000;          // 状态检查间隔
const RESTART_DELAY_MS = 15000;  // 退出后等多久再拉起
const MAX_ARCHIVES = 30;         // 每种日志保留的归档份数
const JOIN_MAX_TRIES = 12;       // 自动回房最多尝试次数（每次间隔 ≥30s）

fs.mkdirSync(DATA, { recursive: true });

const sleep = ms => new Promise(r => setTimeout(r, ms));

function log(msg) {
    const line = `[${new Date().toLocaleString('zh-CN')}] ${msg}`;
    console.log(line);
    try { fs.appendFileSync(path.join(DATA, 'watchdog.log'), line + '\n'); } catch { }
}

/** 重启前把旧日志挪到 data/logs/，避免每次覆盖丢现场 */
function archiveLog(file) {
    try {
        if (!fs.existsSync(file) || fs.statSync(file).size === 0) return;
        fs.mkdirSync(LOG_DIR, { recursive: true });
        const base = path.basename(file, '.log');
        const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
        fs.renameSync(file, path.join(LOG_DIR, `${base}-${stamp}.log`));
        const olds = fs.readdirSync(LOG_DIR).filter(f => f.startsWith(base + '-')).sort();
        for (const f of olds.slice(0, Math.max(0, olds.length - MAX_ARCHIVES))) {
            try { fs.unlinkSync(path.join(LOG_DIR, f)); } catch { }
        }
    } catch (e) { log('归档日志失败：' + e.message); }
}

function rememberRoom(id) {
    if (!id) return;
    try {
        const cur = JSON.parse(fs.readFileSync(ROOM_FILE, 'utf8'));
        if (cur && cur.id === id) return;
    } catch { }
    try {
        fs.writeFileSync(ROOM_FILE, JSON.stringify({ id, at: Date.now() }), 'utf8');
        log(`记住当前房间：${id}`);
    } catch (e) { log('保存房间记录失败：' + e.message); }
}

function recallRoom() {
    try {
        const d = JSON.parse(fs.readFileSync(ROOM_FILE, 'utf8'));
        return d && d.id ? String(d.id) : '';
    } catch { return ''; }
}

async function getState() {
    try {
        const r = await fetch(STATE_API, { signal: AbortSignal.timeout(4000) });
        if (!r.ok) return null;
        return await r.json();
    } catch { return null; }
}

/** 面板存活探测：/api/accounts 始终返回 200（/api/state 在没有账号时是 404，不能拿它判活） */
async function panelAlive() {
    try {
        const r = await fetch(HEALTH_API, { signal: AbortSignal.timeout(4000) });
        if (!r.ok) return false;
        const j = await r.json().catch(() => null);
        return !!(j && j.ok === true);
    } catch { return false; }
}

async function joinRoom(id) {
    try {
        const r = await fetch(ROOM_API, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'join', id }),
            signal: AbortSignal.timeout(90000)
        });
        return await r.json().catch(() => ({ ok: false, error: '返回非 JSON' }));
    } catch (e) { return { ok: false, error: e.message }; }
}

function hasExited(child) {
    return !child || child.exitCode !== null || child.signalCode !== null;
}

function startClient() {
    archiveLog(path.join(DATA, 'real-out.log'));
    archiveLog(path.join(DATA, 'real-err.log'));
    const out = fs.openSync(path.join(DATA, 'real-out.log'), 'a');
    const err = fs.openSync(path.join(DATA, 'real-err.log'), 'a');
    let child;
    try {
        child = spawn(process.execPath, [path.join(ROOT, 'index.js')], {
            cwd: ROOT, windowsHide: true, stdio: ['ignore', out, err]
        });
    } finally {
        try { fs.closeSync(out); fs.closeSync(err); } catch { }
    }
    child.on('error', e => log('启动客户端失败：' + e.message));
    log(`客户端已启动（PID ${child.pid}）`);
    return child;
}

async function mainLoop() {
    let child = null;
    let deadStreak = 0;
    let pendingRejoin = false;   // 只有「守护拉起的重启」才自动回房
    let joinTries = 0;
    let lastJoinAt = 0;

    log('守护进程启动：每 10s 检查一次客户端状态（Ctrl+C 可连同客户端一起关闭）');

    while (true) {
        // 自己拉起的客户端退出了 → 等一会儿再拉
        if (child && hasExited(child)) {
            log(`客户端已退出（code=${child.exitCode}${child.signalCode ? ', signal=' + child.signalCode : ''}）`);
            child = null;
            deadStreak = 0;
            await sleep(RESTART_DELAY_MS);
        }

        const st = await getState();

        if (!st) {
            // 没有账号时 /api/state 为 404，但面板仍可用；先确认面板存活，避免误判并重复拉起客户端
            if (await panelAlive()) {
                deadStreak = 0;
                await sleep(CHECK_MS);
                continue;
            }
            deadStreak++;
            // 首次启动（child 为空）检测到面板未运行就立即拉起；客户端退出后连续 2 次失败才重启
            if (hasExited(child) && (child ? deadStreak >= 2 : deadStreak >= 1)) {
                log(child ? '客户端无响应（连续 2 次检测失败），重新拉起' : '面板未运行，启动客户端');
                deadStreak = 0;
                pendingRejoin = !!recallRoom();
                joinTries = 0;
                lastJoinAt = 0;
                child = startClient();
            }
            await sleep(CHECK_MS);
            continue;
        }

        deadStreak = 0;

        if (st.inRoom && st.room) {
            const hostRoomId = st.room.host && st.room.host.room_id;
            const anyUserRoomId = (st.room.users || []).map(u => u && u.room_id).find(Boolean);
            rememberRoom(hostRoomId || anyUserRoomId);
            pendingRejoin = false;
            joinTries = 0;
        } else if (st.loggedIn && pendingRejoin) {
            const rid = recallRoom();
            if (!rid) {
                pendingRejoin = false;
            } else if (joinTries >= JOIN_MAX_TRIES) {
                log('自动回房多次失败，停止重试（房间可能已解散，请手动进房）');
                pendingRejoin = false;
            } else if (Date.now() - lastJoinAt >= 30000) {
                lastJoinAt = Date.now();
                joinTries++;
                const jr = await joinRoom(rid);
                if (jr && jr.ok) {
                    log(`已自动回到房间 ${rid}`);
                    pendingRejoin = false;
                } else {
                    log(`自动回房失败（第 ${joinTries}/${JOIN_MAX_TRIES} 次）：${(jr && jr.error) || '未知错误'}`);
                }
            }
        }

        await sleep(CHECK_MS);
    }
}

// ---------- 单实例锁：同一时间只允许一个守护 ----------
const lock = net.createServer();
lock.once('error', (e) => {
    log(e.code === 'EADDRINUSE' ? '已有守护进程在运行，本实例退出' : '守护锁端口错误：' + e.message);
    process.exit(0);
});
lock.listen(LOCK_PORT, '127.0.0.1', () => {
    mainLoop().catch(e => {
        log('守护异常退出：' + (e && e.message || e));
        process.exit(1);
    });
});

let quitting = false;
for (const sig of ['SIGINT', 'SIGTERM']) {
    process.on(sig, () => {
        if (quitting) return;
        quitting = true;
        log('收到退出信号，守护关闭（客户端若在运行会自行退出）');
        try { lock.close(); } catch { }
        setTimeout(() => process.exit(0), 300);
    });
}
