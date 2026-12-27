// ======================================================
// Denpara —— 多账号全自动独立挂机程序
//   node index.js    启动（面板: http://127.0.0.1:5151）
// ======================================================
'use strict';

const { AccountManager } = require('./src/accounts');
const { PanelServer } = require('./src/server');
const { applyProxy } = require('./src/proxy');
const APP_VERSION = require('./package.json').version;

function consoleLine(line) {
    const t = new Date().toLocaleTimeString('zh-CN', { hour12: false });
    console.log(`[${t}] ${line}`);
}

async function main() {
    console.log('==========================================================');
    console.log(`  Denpara v${APP_VERSION} —— 多账号全自动独立挂机`);
    console.log('==========================================================');
    console.log('  🌐 网络：DNS 优先 IPv4（规避 IPv6 链路卡死导致的假掉线）');

    const manager = new AccountManager();
    global.__drrrManager = manager;
    const config = manager.load();
    // 全局网络代理（config.client.proxy）：在启动任何账号请求之前应用；默认 off 直连
    const proxyStatus = applyProxy(config.client && config.client.proxy);
    if (proxyStatus.supported === false) {
        consoleLine(proxyStatus.mode === 'off'
            ? '🌐 网络代理：直连（当前 Node 版本不支持运行时切换代理）'
            : '🌐 网络代理：当前 Node 版本不支持运行时切换代理（需 Node 24.14+），已按直连运行');
    } else if (proxyStatus.active) {
        consoleLine('🌐 网络代理：已启用（' + (proxyStatus.source === 'manual' ? '手动代理' : '跟随系统代理') + '）'
            + (proxyStatus.effective ? ' · ' + proxyStatus.effective : ''));
    } else if (proxyStatus.mode === 'system') {
        consoleLine('🌐 网络代理：跟随系统代理，但未检测到可用的系统代理，按直连运行');
    } else if (proxyStatus.mode === 'manual') {
        consoleLine('🌐 网络代理：手动代理未生效' + (proxyStatus.error ? '：' + proxyStatus.error : ''));
    } else {
        consoleLine('🌐 网络代理：直连');
    }
    manager.initRuntimes();

    const c = config.client || {};
    const port = Number(c.panelPort) || 5151;
    const host = c.panelHost || '127.0.0.1';
    const panel = new PanelServer({ port, host, manager });
    manager.setPanel(panel);
    try {
        await panel.start();
        consoleLine(`🖥️ 面板已启动：http://${host}:${port}`);
    } catch (e) {
        consoleLine(`⚠️ 面板启动失败：${e.message}（客户端继续运行）`);
    }

    const bad = manager.listAccounts().filter(a => !a.name || String(a.name).trim().length > 10);
    if (bad.length) {
        consoleLine(`💡 有 ${bad.length} 个账号尚未填写有效用户名（≤10 字符）：打开面板左侧「+」或头像配置填写并保存`);
    }
    if (!manager.config.accounts.length) {
        consoleLine('⚠️ 当前没有任何账号，请在面板左侧「+」添加账号');
    }

    manager.startAll();
}

process.on('SIGINT', () => {
    console.log('\n收到退出信号，保存数据...');
    try { global.__drrrManager && global.__drrrManager.stopAll(); } catch { }
    process.exit(0);
});
process.on('uncaughtException', (e) => {
    consoleLine(`💥 未捕获异常: ${e && e.message || e}（继续运行）`);
});
process.on('unhandledRejection', (e) => {
    consoleLine(`💥 未处理的 Promise 异常: ${e && e.message || e}`);
});

main().catch(e => {
    consoleLine(`❌ 启动失败：${e && e.stack || e}`);
    process.exit(1);
});
