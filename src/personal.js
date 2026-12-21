// ======================================================
// src/personal.js —— 品牌 / 个人化默认值
// ======================================================
'use strict';

module.exports = {
    // 默认 AI 人设（新 bot 账号 / 旧配置缺失时使用）
    DEFAULT_PERSONA: "你是一个友好、自然、有常识的 AI 助手，说话简短自然，不要长篇大论。",

    // 定时播报默认提示词（{time} 会替换为当前时间）
    DEFAULT_HOURLY_PROMPT: '【定时播报】现在是 {time}。',

    // 配置页 / README 中的主人 Tripcode 示例
    MASTER_TRIPCODE_EXAMPLE: 'XXXXXXXXXX.',

    // 聊天账号默认是否响应「/点播 歌名」（bot 账号始终默认开启）
    CHAT_MUSIC_AUTOPLAY_DEFAULT: false,

    // 判断一条消息是否属于定时播报（用于旧记录 / 日记折叠连续播报）
    isSpaceBroadcast(text) {
        return /^【(太空传讯|定时播报)】/.test(String(text == null ? '' : text));
    },

    // 「半静默」模式切换日志文案
    HALF_MODE_LOG_LABEL: '半静默：保活并收发消息，只记录不触发 AI / 音乐 / 指令'
};
