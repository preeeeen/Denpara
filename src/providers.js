// ======================================================
// src/providers.js —— AI Provider 适配（OpenAI 兼容 / Anthropic / Gemini / Webhook / 自定义模块）
// 不依赖第三方库；配置支持 env:变量名 引用。
// ======================================================
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT_DIR = path.join(__dirname, '..');

/** 把配置里的 env:NAME 替换成环境变量；缺失时明确报错 */
function expandEnv(value) {
    if (typeof value === 'string') {
        return value.replace(/env:([A-Za-z_][A-Za-z0-9_]*)/g, (_, key) => {
            const v = process.env[key];
            if (v === undefined || v === '') throw new Error(`环境变量 ${key} 未设置（配置里引用 env:${key}）`);
            return v;
        });
    }
    if (Array.isArray(value)) return value.map(expandEnv);
    if (value && typeof value === 'object') {
        const out = {};
        for (const [k, v] of Object.entries(value)) out[k] = expandEnv(v);
        return out;
    }
    return value;
}

async function requestJson(url, { method = 'POST', headers = {}, body, signal } = {}) {
    let res;
    try {
        res = await fetch(url, { method, headers, body, signal });
    } catch (e) {
        if (e && (e.name === 'AbortError' || e.name === 'TimeoutError')) throw e;
        const cause = e && e.cause && (e.cause.code || e.cause.message) || '';
        throw new Error(`网络请求失败：${(e && e.message) || e}${cause ? '（' + cause + '）' : ''}`);
    }
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { /* 保留原始文本 */ }
    if (!res.ok) {
        const fromJson = data && data.error && (data.error.message || (typeof data.error === 'string' ? data.error : ''))
            || (data && data.message) || '';
        const detail = String(fromJson || text || '').replace(/\s+/g, ' ').trim().slice(0, 300);
        throw new Error(`HTTP ${res.status}${detail ? '：' + detail : ''}`);
    }
    return { data, text };
}

function contentToText(content) {
    if (typeof content === 'string') return content;
    if (Array.isArray(content)) {
        return content.map(part => {
            if (typeof part === 'string') return part;
            if (part && typeof part === 'object') return part.text || part.content || '';
            return '';
        }).join('');
    }
    if (content && typeof content === 'object') return content.text || content.content || '';
    return '';
}

function appendPath(base, suffix) {
    const b = String(base || '').replace(/\/+$/, '');
    const s = String(suffix || '');
    if (!s) return b;
    return b.endsWith(s) ? b : b + s;
}

function getPath(obj, expr) {
    if (obj == null || !expr) return undefined;
    const parts = String(expr).replace(/\[(\d+)\]/g, '.$1').split('.').filter(Boolean);
    let cur = obj;
    for (const part of parts) {
        if (cur == null) return undefined;
        cur = cur[part];
    }
    return cur;
}

function renderTemplate(value, vars) {
    if (typeof value === 'string') {
        return value.replace(/\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g, (match, key) => {
            if (!(key in vars)) return match;
            const v = vars[key];
            return v == null ? '' : String(v);
        });
    }
    if (Array.isArray(value)) return value.map(v => renderTemplate(v, vars));
    if (value && typeof value === 'object') {
        const out = {};
        for (const [k, v] of Object.entries(value)) out[k] = renderTemplate(v, vars);
        return out;
    }
    return value;
}

function hasHeader(headers, name) {
    return Object.keys(headers || {}).some(k => k.toLowerCase() === name.toLowerCase());
}

async function openaiChat(provider, { system, messages, signal }) {
    const model = provider.model;
    if (!model) throw new Error('provider.model 未配置');
    const base = provider.baseUrl || 'https://api.openai.com/v1';
    const url = provider.url || appendPath(base, '/chat/completions');
    const body = {
        ...(provider.options && typeof provider.options === 'object' && !Array.isArray(provider.options) ? provider.options : {}),
        model,
        messages: [
            ...(system ? [{ role: 'system', content: system }] : []),
            ...messages.map(m => ({ role: m.role || 'user', content: m.content }))
        ],
        stream: false
    };
    if (provider.temperature !== undefined) body.temperature = Number(provider.temperature);
    if (provider.maxTokens !== undefined) body.max_tokens = Number(provider.maxTokens);
    const headers = { 'content-type': 'application/json', ...(provider.headers || {}) };
    if (provider.apiKey && !hasHeader(headers, 'authorization')) headers.authorization = 'Bearer ' + provider.apiKey;
    const { data, text } = await requestJson(url, { method: 'POST', headers, body: JSON.stringify(body), signal });
    const choice = data && data.choices && data.choices[0];
    const reply = contentToText(choice && choice.message && choice.message.content) || contentToText(choice && choice.text);
    if (!reply) {
        const detail = data && data.error && (data.error.message || data.error) || text.slice(0, 200);
        throw new Error(`OpenAI 兼容接口返回异常：${String(detail).replace(/\s+/g, ' ').slice(0, 300) || '没有回复内容'}`);
    }
    return reply;
}

async function anthropicChat(provider, { system, messages, signal }) {
    const model = provider.model;
    if (!model) throw new Error('provider.model 未配置');
    let url;
    if (provider.url) url = provider.url;
    else {
        const base = String(provider.baseUrl || 'https://api.anthropic.com').replace(/\/+$/, '');
        if (/\/v1\/messages$/.test(base)) url = base;
        else if (/\/v1$/.test(base)) url = base + '/messages';
        else url = base + '/v1/messages';
    }
    const body = {
        ...(provider.options && typeof provider.options === 'object' && !Array.isArray(provider.options) ? provider.options : {}),
        model,
        max_tokens: Number(provider.maxTokens ?? 300),
        messages: messages.map(m => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: m.content }))
    };
    if (system) body.system = system;
    if (provider.temperature !== undefined) body.temperature = Number(provider.temperature);
    const headers = {
        'content-type': 'application/json',
        'anthropic-version': provider.anthropicVersion || '2023-06-01',
        ...(provider.headers || {})
    };
    if (provider.apiKey) {
        if (String(provider.auth || '').toLowerCase() === 'bearer') headers.authorization = 'Bearer ' + provider.apiKey;
        else headers['x-api-key'] = provider.apiKey;
    }
    const { data, text } = await requestJson(url, { method: 'POST', headers, body: JSON.stringify(body), signal });
    const reply = Array.isArray(data && data.content)
        ? data.content.filter(c => c && (c.type === 'text' || !c.type)).map(c => c.text || '').join('')
        : contentToText(data && data.content);
    if (!reply) {
        const detail = data && data.error && (data.error.message || data.error) || text.slice(0, 200);
        throw new Error(`Anthropic 接口返回异常：${String(detail).replace(/\s+/g, ' ').slice(0, 300) || '没有回复内容'}`);
    }
    return reply;
}

async function geminiChat(provider, { system, messages, signal }) {
    if (!provider.model) throw new Error('provider.model 未配置');
    let url;
    if (provider.url) url = provider.url;
    else {
        const base = String(provider.baseUrl || 'https://generativelanguage.googleapis.com').replace(/\/+$/, '');
        const model = encodeURIComponent(provider.model);
        if (base.endsWith(':generateContent')) url = base;
        else if (/\/v\d+(?:beta)?$/.test(base)) url = `${base}/models/${model}:generateContent`;
        else url = `${base}/v1beta/models/${model}:generateContent`;
    }
    const generationConfig = {
        ...(provider.options && typeof provider.options === 'object' && !Array.isArray(provider.options) ? provider.options : {})
    };
    if (provider.temperature !== undefined) generationConfig.temperature = Number(provider.temperature);
    if (provider.maxTokens !== undefined) generationConfig.maxOutputTokens = Number(provider.maxTokens);
    const body = {
        contents: messages.map(m => ({
            role: m.role === 'assistant' ? 'model' : 'user',
            parts: [{ text: m.content }]
        })),
        generationConfig
    };
    if (system) body.systemInstruction = { parts: [{ text: system }] };
    const headers = { 'content-type': 'application/json', ...(provider.headers || {}) };
    if (provider.apiKey && !hasHeader(headers, 'x-goog-api-key')) headers['x-goog-api-key'] = provider.apiKey;
    const { data, text } = await requestJson(url, { method: 'POST', headers, body: JSON.stringify(body), signal });
    const parts = data && data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts;
    const reply = Array.isArray(parts) ? parts.filter(p => p && !p.thought).map(p => p.text || '').join('') : '';
    if (!reply) {
        const block = data && data.promptFeedback && data.promptFeedback.blockReason
            || data && data.candidates && data.candidates[0] && data.candidates[0].finishReason || '';
        const detail = data && data.error && data.error.message || block || text.slice(0, 200);
        throw new Error(`Gemini 接口返回异常：${String(detail).replace(/\s+/g, ' ').slice(0, 300) || '没有回复内容'}`);
    }
    return reply;
}

async function webhookChat(provider, { system, messages, meta, signal }) {
    if (!provider.url) throw new Error('webhook provider 缺少 url');
    const prompt = messages.map(m => m.content).join('\n');
    const history = Array.isArray(meta && meta.history) ? meta.history : [];
    const vars = {
        system: system || '',
        prompt,
        text: meta && meta.text || '',
        sender: meta && meta.sender || '',
        botName: meta && meta.botName || '',
        room: meta && meta.roomId || '',
        history: history.map(h => `${h.from}${h.self ? '（你）' : ''}: ${h.text}`).join('\n'),
        historyJson: JSON.stringify(history),
        messagesJson: JSON.stringify(messages)
    };
    const template = provider.body !== undefined ? provider.body : { system: '{{system}}', prompt: '{{prompt}}' };
    const body = renderTemplate(template, vars);
    const headers = { ...(provider.headers || {}) };
    let payload;
    if (typeof body === 'string') {
        payload = body;
        if (!hasHeader(headers, 'content-type')) headers['content-type'] = 'text/plain; charset=utf-8';
    } else {
        payload = JSON.stringify(body);
        if (!hasHeader(headers, 'content-type')) headers['content-type'] = 'application/json';
    }
    const { data, text } = await requestJson(provider.url, {
        method: String(provider.method || 'POST').toUpperCase(),
        headers, body: payload, signal
    });
    let out;
    if (provider.responsePath) out = getPath(data, provider.responsePath);
    else if (provider.responseRegex) {
        const m = new RegExp(provider.responseRegex, provider.responseFlags || '').exec(text);
        if (m) out = m[1] !== undefined ? m[1] : m[0];
    } else if (typeof data === 'string') out = data;
    else if (data && typeof data === 'object') out = data.reply ?? data.text ?? data.answer ?? data.message ?? data.content ?? data.output;
    if (out === undefined || out === null) out = text;
    if (typeof out !== 'string') out = typeof out === 'object' ? JSON.stringify(out) : String(out);
    return out;
}

function loadCustomAdapter(provider) {
    const raw = String(provider.module || '').trim();
    if (!raw) throw new Error('自定义 AI 模块缺少 module 路径');
    const file = path.isAbsolute(raw) ? raw : path.resolve(ROOT_DIR, raw);
    if (!fs.existsSync(file)) throw new Error(`找不到自定义 AI 模块：${raw}`);
    try { delete require.cache[require.resolve(file)]; } catch { /* 忽略 */ }
    const mod = require(file);
    const fn = typeof mod === 'function' ? mod : (mod && typeof mod.chat === 'function' ? mod.chat : null);
    if (!fn) throw new Error('自定义 AI 模块需要导出 chat({ provider, system, messages, meta, signal }) 函数');
    return (args) => fn.call(mod, args);
}

/** 调用一个 provider，返回纯文本回复 */
async function callProvider(rawProvider, { system = '', messages = [], meta = {}, signal } = {}) {
    const provider = expandEnv(rawProvider || {});
    const type = String(provider.type || 'openai').trim().toLowerCase();
    if (provider.module) {
        const fn = loadCustomAdapter(provider);
        const res = await fn({ provider, system, messages, meta, signal });
        return typeof res === 'string' ? res : (res && (res.text ?? res.content) || '');
    }
    if (type === 'openai' || type === 'openai-compatible' || type === 'openai_compatible') {
        return openaiChat(provider, { system, messages, meta, signal });
    }
    if (type === 'anthropic') return anthropicChat(provider, { system, messages, meta, signal });
    if (type === 'gemini') return geminiChat(provider, { system, messages, meta, signal });
    if (type === 'webhook') return webhookChat(provider, { system, messages, meta, signal });
    throw new Error(`未知的 AI Provider 类型：${provider.type}（支持 openai / anthropic / gemini / webhook，或填写 module）`);
}

module.exports = { expandEnv, callProvider, contentToText };
