// src/public/drrr-avatars.js —— DRRR 原生头像映射（离线 SVG + id 查询）
// 数据来源：2026-12-29 从 drrr.com 官方页面与其样式表
//   https://drrr.com/ （登录页 .login-icons-list 的 23 个可选头像）
//   https://drrr.com/css/app.css （.avatar-* 规则）
// 头像已解码为同目录 avatars/<id>.svg；id 与 app.js 的 ICON_OPTIONS 一一对应。
(function () {
    'use strict';
    const SOURCE = {
        site: 'https://drrr.com/',
        css: 'https://drrr.com/css/app.css',
        capturedAt: '2026-12-29',
        note: '23 个登录页可选原生头像'
    };
    const IDS = [
        'sharo-2x', 'gg', 'zaika', 'rotchi-2x', 'ya-2x', 'tanaka-2x', 'kuromu-2x', 'kakka',
        'junsui-2x', 'tanaka', 'zawa', 'saki-2x', 'eight', 'san-2x', 'bakyura', 'zaika-2x',
        'bakyura-2x', 'kanra', 'setton', 'kyo-2x', 'kanra-2x', 'setton-2x', 'gaki-2x'
    ];
    const ID_SET = Object.create(null);
    for (const id of IDS) ID_SET[id] = true;

    /** 归一化头像标识：去空格/转小写，兼容带 avatar- 前缀的写法；未知返回空串 */
    function normalizeId(id) {
        let s = String(id == null ? '' : id).trim().toLowerCase();
        if (s.indexOf('avatar-') === 0) s = s.slice(7);
        return s;
    }
    function has(id) {
        return !!ID_SET[normalizeId(id)];
    }
    function url(id) {
        const key = normalizeId(id);
        if (!ID_SET[key]) return '';
        return '/public/avatars/' + encodeURIComponent(key) + '.svg';
    }
    function get(id) {
        const key = normalizeId(id);
        return ID_SET[key] ? { id: key, url: url(key) } : null;
    }
    /** 可直接赋给 CSS background 的值；未知头像返回空串，由调用方回退文字头像 */
    function backgroundCss(id) {
        const u = url(id);
        return u ? 'url("' + u + '") center / contain no-repeat' : '';
    }

    window.DrrrAvatars = { SOURCE, IDS, normalizeId, has, get, url, backgroundCss };
})();
