// ======================================================
// src/pow.js —— DRRR 登录/进房 PoW 求解器
//   求一个 counter，使 sha256(prefix + counter) 的十六进制以 difficulty 个 '0' 开头。
//   支持多线程与进度回调，线程数可用环境变量 DRRR_POW_THREADS 覆盖。
// ======================================================
'use strict';

const crypto = require('crypto');
const os = require('os');
const { Worker } = require('worker_threads');

function sha256hex(str) {
    return crypto.createHash('sha256').update(str, 'ascii').digest('hex');
}

function _validate(nonce, timestamp, difficulty) {
    const prefix = String(nonce) + String(timestamp);
    if (!/^[\x21-\x7e]{45}$/.test(prefix)) {
        throw new Error(`PoW: 非法的 challenge 前缀（长度/字符不符，应为45个可打印字符）`);
    }
    const diff = Number(difficulty);
    if (!Number.isInteger(diff) || diff < 1 || diff > 8) {
        throw new Error(`PoW: 非法 difficulty: ${difficulty}`);
    }
    return { prefix, diff, target: '0'.repeat(diff) };
}

function defaultThreads() {
    const env = Number(process.env.DRRR_POW_THREADS);
    if (Number.isInteger(env) && env > 0) return Math.min(env, 16);
    let n = 4;
    try {
        n = typeof os.availableParallelism === 'function' ? os.availableParallelism() : os.cpus().length;
    } catch { n = (os.cpus() || []).length || 4; }
    return Math.max(1, Math.min((n || 4) - 1, 16));
}

/** 同步版（单线程，适合自检脚本） */
function solvePoW(nonce, timestamp, difficulty, startCounter = 1000000) {
    const t0 = Date.now();
    const { prefix, target } = _validate(nonce, timestamp, difficulty);
    let counter = startCounter;
    let hashes = 0;
    for (;;) {
        const h = sha256hex(prefix + counter);
        hashes++;
        if (h.startsWith(target)) {
            return { hash: h, counter, hashes, ms: Date.now() - t0 };
        }
        counter++;
    }
}

// ---- 多线程版：worker_threads 动态分块搜索 ----
const WORKER_SRC = `
const { parentPort } = require('worker_threads');
const crypto = require('crypto');
const fastHash = typeof crypto.hash === 'function'
  ? (s) => crypto.hash('sha256', s)
  : (s) => crypto.createHash('sha256').update(s, 'ascii').digest('hex');
parentPort.on('message', (msg) => {
  const { prefix, target, start, chunk, batch } = msg;
  let counter = start;
  const limit = start + chunk;
  let done = 0;
  let lastPost = Date.now();
  while (counter < limit) {
    const end = Math.min(counter + batch, limit);
    for (let c = counter; c < end; c++) {
      const h = fastHash(prefix + c);
      if (h.charCodeAt(0) === 48 && h.startsWith(target)) {
        parentPort.postMessage({ found: true, hash: h, counter: c, hashes: done + (c - counter + 1) });
        return;
      }
    }
    done += end - counter;
    counter = end;
    if (Date.now() - lastPost >= 1000) {
      parentPort.postMessage({ progress: true, hashes: done });
      lastPost = Date.now();
    }
  }
  parentPort.postMessage({ found: false, exhausted: true, hashes: done });
});
`;

// 同一进程内（多账号）一次只跑一个 PoW：总线程数恒定在“核数-1”，
// 避免多个账号同时登录/进房时各自开满线程互相抢 CPU，结果谁的 PoW 都迟迟解不出来。
// 队列按优先级排序（大的先跑）：手动进房 3 > 自动进房 2 > 登录 1。
const powQueue = [];
let powRunning = false;
let powCurrent = null;          // 正在运行的任务：{ priority, abort }
function enqueuePow(run, priority) {
    // priority 可以是数字或函数（排队期间可动态调整）。
    const getPriority = typeof priority === 'function' ? priority : null;
    return new Promise((resolve, reject) => {
        const job = {
            run, getPriority,
            priority: Number(getPriority ? getPriority() : priority) || 0,
            resolve, reject
        };
        let idx = powQueue.findIndex(j => j.priority < job.priority);
        if (idx < 0) powQueue.push(job); else powQueue.splice(idx, 0, job);
        // 更高优先级（手动进房）到达时，先打断正在运行的低优先级任务（登录/自动进房），
        // 避免用户点一次「进入」要干等别人几分钟的 PoW；被打断的任务由上层重新排队。
        if (powRunning && powCurrent && job.priority > powCurrent.priority && typeof powCurrent.abort === 'function') {
            const abort = powCurrent.abort;
            powCurrent.abort = null;
            try { abort(); } catch { }
        }
        pumpPowQueue();
    });
}
function pumpPowQueue() {
    if (!powQueue.length) return;
    // 动态优先级：排队中的任务被提升后，在下一次分配名额时重新排序（stable sort 保持同级 FIFO）
    for (const j of powQueue) {
        if (j.getPriority) j.priority = Number(j.getPriority()) || 0;
    }
    powQueue.sort((a, b) => b.priority - a.priority);
    if (powRunning) return;
    powRunning = true;
    const job = powQueue.shift();
    const ctrl = { priority: job.priority, abort: null };
    powCurrent = ctrl;
    Promise.resolve()
        .then(() => job.run((fn) => { ctrl.abort = typeof fn === 'function' ? fn : null; }))
        .then(job.resolve, job.reject)
        .finally(() => {
            if (powCurrent === ctrl) powCurrent = null;
            powRunning = false;
            pumpPowQueue();
        });
}

/**
 * 在 PoW 队列里跑一段异步任务（占用本次 PoW 的线程预算）。
 * 进房时用它「先排队 → 再拉 challenge → 再求解」，避免排队期间 challenge 过期。
 * @param {() => Promise<any>} fn
 * @param {number} [priority]
 */
function runPowJob(fn, priority) {
    return enqueuePow(fn, priority);
}

/**
 * 异步多线程求解（默认 CPU 核数 - 1，动态分配 counter 区间）。
 * 同一进程内的多次调用会按调用顺序排队，每次独占线程预算。
 * @param {string} nonce
 * @param {string} timestamp
 * @param {number|string} difficulty
 * @param {number} [threads]
 * @param {{onProgress?:(info:{hashes:number, ms:number})=>void, priority?:number}} [opts]
 * @returns {Promise<{hash:string, counter:number, hashes:number, ms:number}>}
 */
function solvePoWAsync(nonce, timestamp, difficulty, threads, opts = {}) {
    const { prefix, diff, target } = _validate(nonce, timestamp, difficulty);
    const T = Math.max(1, Math.min(threads || defaultThreads(), 16));

    const job = (setAbort) => new Promise((resolve, reject) => {
        const CHUNK = 500000;
        const BATCH = 25000;
        const MAX_BASE = 2e9; // 搜索上限，防死循环
        const workers = new Set();
        let nextBase = 1000000; // 与官方一致的起始 counter
        let solved = false;
        let hashes = 0;
        const t0 = Date.now();
        const onProgress = opts && typeof opts.onProgress === 'function' ? opts.onProgress : null;
        let progressTimer = null;

        const cleanup = () => {
            if (progressTimer) { clearInterval(progressTimer); progressTimer = null; }
            for (const w of workers) { try { w.terminate(); } catch { } }
            workers.clear();
        };
        const fail = (err) => {
            if (solved) return;
            solved = true;
            cleanup();
            reject(err);
        };
        if (typeof setAbort === 'function') {
            // 被打断时终止全部 worker 并以 POW_PREEMPTED 拒绝，由上层（登录/自动进房）重新排队
            setAbort(() => fail(Object.assign(new Error('PoW 被更高优先级任务打断'), { code: 'POW_PREEMPTED' })));
        }
        if (onProgress) {
            progressTimer = setInterval(() => {
                if (!solved) {
                    try { onProgress({ hashes, ms: Date.now() - t0 }); } catch { /* 忽略回调异常 */ }
                }
            }, 1200);
            if (progressTimer.unref) progressTimer.unref();
        }

        const addHashes = (w, reported) => {
            const n = Number(reported) || 0;
            const d = n - (w._reported || 0);
            if (d > 0) { hashes += d; w._reported = n; }
        };

        const spawn = () => {
            if (solved) return;
            if (nextBase > MAX_BASE) {
                fail(new Error(`PoW: 搜索区间耗尽仍未找到（difficulty=${diff}）`));
                return;
            }
            const base = nextBase;
            nextBase += CHUNK;
            let w;
            try {
                w = new Worker(WORKER_SRC, { eval: true });
            } catch (e) {
                // worker 不可用时退回同步求解（单线程兜底）
                cleanup();
                try {
                    const r = solvePoW(nonce, timestamp, diff, base);
                    solved = true;
                    resolve(r);
                } catch (e2) { fail(e2); }
                return;
            }
            workers.add(w);
            w._reported = 0;
            w.on('message', (m) => {
                if (m.hashes) addHashes(w, m.hashes);
                if (m.found) {
                    if (solved) return;
                    solved = true;
                    cleanup();
                    resolve({ hash: m.hash, counter: m.counter, hashes, ms: Date.now() - t0 });
                } else if (m.exhausted) {
                    workers.delete(w);
                    try { w.terminate(); } catch { }
                    spawn(); // 该区间没找到，继续分配新区间
                }
            });
            w.on('error', () => {
                if (!workers.has(w)) return;
                workers.delete(w);
                try { w.terminate(); } catch { }
                if (!solved) spawn();
            });
            w.postMessage({ prefix, target, start: base, chunk: CHUNK, batch: BATCH });
        };

        for (let i = 0; i < T; i++) spawn();
    });

    // direct：已经在 runPowJob 名额内，直接求解，不重复排队
    if (opts && opts.direct) return job();
    return enqueuePow(job, opts && opts.priority);
}

/** 构造官方 _answer 格式的 challenged 字段（JSON 字符串） */
function buildAnswer(nonce, timestamp, difficulty, result) {
    return JSON.stringify({
        hash: result.hash,
        nonce: String(nonce),
        timestamp: String(timestamp),
        counter: result.counter,
        difficulty: Number(difficulty)
    });
}

module.exports = { solvePoW, solvePoWAsync, buildAnswer, sha256hex, defaultThreads, runPowJob };
