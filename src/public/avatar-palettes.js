// ======================================================
// src/public/avatar-palettes.js —— 头像配色预设数据与纯函数
// 浏览器暴露 window.AvatarPalettes；Node 可 require。
// ======================================================
(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.AvatarPalettes = factory();
    }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    'use strict';
/* ================= 色相元数据 ================= */
const HUE_META = {
  all:     { name: '全部',     color: 'linear-gradient(135deg,#EF4444,#F59E0B,#22C55E,#3B82F6,#A855F7)' },
  red:     { name: '红色系',   color: '#EF4444' },
  orange:  { name: '橙色系',   color: '#F97316' },
  yellow:  { name: '黄色系',   color: '#EAB308' },
  green:   { name: '绿色系',   color: '#22C55E' },
  cyan:    { name: '青色系',   color: '#06B6D4' },
  blue:    { name: '蓝色系',   color: '#3B82F6' },
  purple:  { name: '紫色系',   color: '#A855F7' },
  brown:   { name: '棕土系',   color: '#A16207' },
  neutral: { name: '中性系',   color: '#6B7280' },
};
const HUE_ORDER = ['all', 'red', 'orange', 'yellow', 'green', 'cyan', 'blue', 'purple', 'brown', 'neutral'];

/* ================= 80 组预设 ================= */
const AVATAR_PALETTES = [
  // ============ 暗底亮字（30组，原50组之一） ============
  { id: 'deep-sea',     name: '深海',     mode: 'dark', hue: 'blue',    start: '#0F2027', end: '#203A43', text: '#7FDBFF' },
  { id: 'midnight',     name: '午夜紫',   mode: 'dark', hue: 'purple',  start: '#1A1A2E', end: '#16213E', text: '#F87171' },
  { id: 'forest',       name: '森林',     mode: 'dark', hue: 'green',   start: '#134E4A', end: '#166534', text: '#A7F3D0' },
  { id: 'wine',         name: '酒红',     mode: 'dark', hue: 'red',     start: '#4A0404', end: '#7F1D1D', text: '#FCA5A5' },
  { id: 'deep-brown',   name: '深棕',     mode: 'dark', hue: 'orange',  start: '#2D1B0E', end: '#4A2C17', text: '#F5D0A9' },
  { id: 'starry',       name: '星空',     mode: 'dark', hue: 'cyan',    start: '#0D1B2A', end: '#1B263B', text: '#93C5FD' },
  { id: 'deep-purple',  name: '深紫',     mode: 'dark', hue: 'purple',  start: '#2E1065', end: '#4C1D95', text: '#DDD6FE' },
  { id: 'graphite',     name: '石墨',     mode: 'dark', hue: 'neutral', start: '#1F2937', end: '#374151', text: '#E5E7EB' },
  { id: 'deep-cyan',    name: '深青',     mode: 'dark', hue: 'cyan',    start: '#042F2E', end: '#134E4A', text: '#5EEAD4' },
  { id: 'dark-orange',  name: '暗橙',     mode: 'dark', hue: 'orange',  start: '#431407', end: '#7C2D12', text: '#FED7AA' },
  { id: 'rose',         name: '玫瑰',     mode: 'dark', hue: 'red',     start: '#4C0519', end: '#831843', text: '#FBCFE8' },
  { id: 'navy',         name: '海军蓝',   mode: 'dark', hue: 'blue',    start: '#172554', end: '#1E3A8A', text: '#93C5FD' },
  { id: 'magenta',      name: '紫红',     mode: 'dark', hue: 'purple',  start: '#3B0A2E', end: '#5B1A44', text: '#F0ABFC' },
  { id: 'ink-green',    name: '墨绿',     mode: 'dark', hue: 'green',   start: '#052E16', end: '#14532D', text: '#86EFAC' },
  { id: 'indigo',       name: '靛蓝',     mode: 'dark', hue: 'blue',    start: '#1E1B4B', end: '#312E81', text: '#C7D2FE' },
  { id: 'deep-earth',   name: '深土',     mode: 'dark', hue: 'orange',  start: '#292524', end: '#44403C', text: '#FED7AA' },
  { id: 'meteorite',    name: '陨石',     mode: 'dark', hue: 'neutral', start: '#18181B', end: '#27272A', text: '#D4D4D8' },
  { id: 'aurora',       name: '极光',     mode: 'dark', hue: 'blue',    start: '#0F172A', end: '#1E293B', text: '#5EEAD4' },
  { id: 'deep-berry',   name: '深莓',     mode: 'dark', hue: 'purple',  start: '#4A044E', end: '#701A75', text: '#F0ABFC' },
  { id: 'night-blue',   name: '夜蓝',     mode: 'dark', hue: 'blue',    start: '#0C0A3D', end: '#1E1B4B', text: '#A78BFA' },
  { id: 'dark-rust',    name: '红棕',     mode: 'dark', hue: 'red',     start: '#3B0F0F', end: '#6B1E1E', text: '#FDBA74' },
  { id: 'ink-black',    name: '墨黑',     mode: 'dark', hue: 'yellow',  start: '#0A0A0A', end: '#1C1917', text: '#FBBF24' },
  { id: 'purple-blue',  name: '紫蓝',     mode: 'dark', hue: 'blue',    start: '#1E1B4B', end: '#3730A3', text: '#FCA5A5' },
  { id: 'deep-cyan2',   name: '深青蓝',   mode: 'dark', hue: 'cyan',    start: '#083344', end: '#155E75', text: '#67E8F9' },
  { id: 'charcoal',     name: '炭灰',     mode: 'dark', hue: 'neutral', start: '#1C1917', end: '#292524', text: '#E7E5E4' },
  { id: 'dark-violet',  name: '暗紫',     mode: 'dark', hue: 'purple',  start: '#2A1B4A', end: '#3F2A6B', text: '#FDE047' },
  { id: 'deep-teal',    name: '深青绿',   mode: 'dark', hue: 'green',   start: '#022C22', end: '#064E3B', text: '#6EE7B7' },
  { id: 'dark-red',     name: '暗红',     mode: 'dark', hue: 'red',     start: '#7F1D1D', end: '#991B1B', text: '#FEF3C7' },
  { id: 'deep-indigo',  name: '深靛',     mode: 'dark', hue: 'blue',    start: '#312E81', end: '#4338CA', text: '#FDE68A' },
  { id: 'slate',        name: '深石板',   mode: 'dark', hue: 'blue',    start: '#0F172A', end: '#1E293B', text: '#F472B6' },

  // ============ 亮底偏白字（20组，原50组之一） ============
  { id: 'lemon',        name: '柠檬黄',   mode: 'light', hue: 'yellow', start: '#FDE047', end: '#FACC15', text: '#F0F9FF' },
  { id: 'light-grass',  name: '草绿',     mode: 'light', hue: 'green',  start: '#86EFAC', end: '#4ADE80', text: '#F5F3FF' },
  { id: 'light-sky',    name: '天蓝',     mode: 'light', hue: 'blue',   start: '#7DD3FC', end: '#38BDF8', text: '#FEF3C7' },
  { id: 'light-pink',   name: '粉红',     mode: 'light', hue: 'red',    start: '#F9A8D4', end: '#F472B6', text: '#ECFEFF' },
  { id: 'light-purple', name: '薰衣紫',   mode: 'light', hue: 'purple', start: '#C4B5FD', end: '#A78BFA', text: '#FEF9C3' },
  { id: 'light-orange', name: '橙色',     mode: 'light', hue: 'orange', start: '#FDBA74', end: '#FB923C', text: '#EFF6FF' },
  { id: 'light-cyan',   name: '青色',     mode: 'light', hue: 'cyan',   start: '#67E8F9', end: '#22D3EE', text: '#FFF7ED' },
  { id: 'coral',        name: '珊瑚红',   mode: 'light', hue: 'red',    start: '#FCA5A5', end: '#F87171', text: '#F0FDF4' },
  { id: 'goose-yellow', name: '淡黄',     mode: 'light', hue: 'yellow', start: '#FEF08A', end: '#FDE047', text: '#EFF6FF' },
  { id: 'light-mint',   name: '薄荷绿',   mode: 'light', hue: 'green',  start: '#6EE7B7', end: '#34D399', text: '#FEF2F2' },
  { id: 'lavender',     name: '薰衣草',   mode: 'light', hue: 'purple', start: '#D8B4FE', end: '#C084FC', text: '#FFFBEB' },
  { id: 'sand',         name: '沙黄',     mode: 'light', hue: 'yellow', start: '#FCD34D', end: '#FBBF24', text: '#F0F9FF' },
  { id: 'light-jade',   name: '翠绿',     mode: 'light', hue: 'green',  start: '#5EEAD4', end: '#2DD4BF', text: '#FEF3C7' },
  { id: 'peach',        name: '蜜桃',     mode: 'light', hue: 'orange', start: '#FFC078', end: '#FFA94D', text: '#F0F9FF' },
  { id: 'light-rose',   name: '玫瑰粉',   mode: 'light', hue: 'red',    start: '#FFB3C6', end: '#FF8FAB', text: '#EFF6FF' },
  { id: 'lime',         name: '青柠',     mode: 'light', hue: 'green',  start: '#BEF264', end: '#A3E635', text: '#F5F3FF' },
  { id: 'periwinkle',   name: '长春花',   mode: 'light', hue: 'blue',   start: '#A5B4FC', end: '#818CF8', text: '#FEF3C7' },
  { id: 'light-peach2', name: '杏橙',     mode: 'light', hue: 'orange', start: '#FDBA74', end: '#FB923C', text: '#DBEAFE' },
  { id: 'apricot',      name: '金杏',     mode: 'light', hue: 'yellow', start: '#FBBF24', end: '#F59E0B', text: '#EFF6FF' },
  { id: 'pink-purple',  name: '粉紫',     mode: 'light', hue: 'purple', start: '#E879F9', end: '#D946EF', text: '#FEF9C3' },

  // ============ 新增：亮底 15 组 ============
  { id: 'light-warm-gray',    name: '暖灰',     mode: 'light', hue: 'neutral', start: '#D6D3D1', end: '#A8A29E', text: '#F5F3F0' },
  { id: 'light-cool-gray',    name: '冷灰',     mode: 'light', hue: 'neutral', start: '#CBD5E1', end: '#94A3B8', text: '#EFF6FF' },
  { id: 'beige',              name: '米色',     mode: 'light', hue: 'brown',   start: '#E8C99B', end: '#C9A876', text: '#FFF9F0' },
  { id: 'light-tan',          name: '浅驼',     mode: 'light', hue: 'brown',   start: '#E0B98A', end: '#C69A6B', text: '#FFFBEB' },
  { id: 'light-khaki',        name: '浅卡其',   mode: 'light', hue: 'brown',   start: '#D4C194', end: '#B8A670', text: '#FFFBEB' },
  { id: 'light-coffee',       name: '浅咖啡',   mode: 'light', hue: 'brown',   start: '#C8A882', end: '#A88762', text: '#FFF9F0' },
  { id: 'light-rose-gold',    name: '浅玫瑰金', mode: 'light', hue: 'red',     start: '#F5C8B0', end: '#E5A088', text: '#FFFBEB' },
  { id: 'light-brick',        name: '浅砖红',   mode: 'light', hue: 'red',     start: '#E0A090', end: '#D07C70', text: '#FFFBEB' },
  { id: 'light-apricot',      name: '浅杏',     mode: 'light', hue: 'orange',  start: '#FFD8B0', end: '#FFBF8A', text: '#F8FAFC' },
  { id: 'light-olive',        name: '浅橄榄',   mode: 'light', hue: 'yellow',  start: '#C8CC7A', end: '#A8AE60', text: '#FFFBEB' },
  { id: 'light-mint-green',   name: '浅薄荷绿', mode: 'light', hue: 'green',   start: '#A7E0C0', end: '#7FCBA0', text: '#F5F3FF' },
  { id: 'light-spring-green', name: '浅葱绿',   mode: 'light', hue: 'green',   start: '#B8E6A8', end: '#8FD97F', text: '#F5F3FF' },
  { id: 'light-lake-blue',    name: '浅湖蓝',   mode: 'light', hue: 'cyan',    start: '#A5E4F0', end: '#7DCFE0', text: '#FFF9F0' },
  { id: 'light-denim',        name: '浅牛仔蓝', mode: 'light', hue: 'blue',    start: '#A8C5E8', end: '#7FA8DC', text: '#F8FAFC' },
  { id: 'light-lotus',        name: '浅藕荷',   mode: 'light', hue: 'purple',  start: '#D4C4E0', end: '#B8A4D0', text: '#FFF9F0' },

  // ============ 新增：暗底 15 组 ============
  { id: 'mocha',              name: '咖啡棕',   mode: 'dark', hue: 'brown',   start: '#3B2820', end: '#5A3F30', text: '#F5DEB3' },
  { id: 'chocolate',          name: '巧克力',   mode: 'dark', hue: 'brown',   start: '#3A1F1F', end: '#5C2E2E', text: '#F5D0A9' },
  { id: 'dark-camel',         name: '深驼',     mode: 'dark', hue: 'brown',   start: '#4A3520', end: '#6B4F30', text: '#F5E6D0' },
  { id: 'khaki',              name: '卡其',     mode: 'dark', hue: 'brown',   start: '#3A3220', end: '#50452C', text: '#F5EDD0' },
  { id: 'vintage-beige',      name: '复古米',   mode: 'dark', hue: 'brown',   start: '#3A3228', end: '#524534', text: '#E8D4B0' },
  { id: 'warm-gray',          name: '暗暖灰',   mode: 'dark', hue: 'neutral', start: '#3A3530', end: '#5A5048', text: '#F5E6D0' },
  { id: 'cool-gray',          name: '暗冷灰',   mode: 'dark', hue: 'neutral', start: '#2A3038', end: '#424D58', text: '#D0DCE8' },
  { id: 'dark-brick',         name: '深砖红',   mode: 'dark', hue: 'red',     start: '#4A1F1F', end: '#702828', text: '#F5C8A8' },
  { id: 'dark-mustard',       name: '深芥末',   mode: 'dark', hue: 'yellow',  start: '#4A3820', end: '#6B5228', text: '#F5E6A8' },
  { id: 'dark-olive',         name: '深橄榄',   mode: 'dark', hue: 'green',   start: '#2A3A1F', end: '#4A5C2A', text: '#D0E0A8' },
  { id: 'moss-green',         name: '苔藓绿',   mode: 'dark', hue: 'green',   start: '#2A3524', end: '#42552F', text: '#C8DCA8' },
  { id: 'dark-jade',          name: '深玉',     mode: 'dark', hue: 'green',   start: '#1A3A30', end: '#2C5C4A', text: '#A8E0C8' },
  { id: 'seaweed',            name: '深海藻',   mode: 'dark', hue: 'cyan',    start: '#1A3540', end: '#2A5560', text: '#A8D4E0' },
  { id: 'dark-denim',         name: '深牛仔',   mode: 'dark', hue: 'blue',    start: '#1E3A52', end: '#2F5478', text: '#A8C5E8' },
  { id: 'deep-plum',          name: '深梅',     mode: 'dark', hue: 'purple',  start: '#3A1A3A', end: '#5C2850', text: '#F0C8E0' },
];
    const DEFAULT_AVATAR_PALETTE_ID = AVATAR_PALETTES[0].id;
    const AVATAR_PALETTE_IDS = AVATAR_PALETTES.map(p => p.id);
    const AVATAR_PALETTE_ID_SET = new Set(AVATAR_PALETTE_IDS);

    function isAvatarPaletteId(id) {
        return typeof id === 'string' && AVATAR_PALETTE_ID_SET.has(id);
    }

    function resolveAvatarPalette(id) {
        const key = typeof id === 'string' ? id.trim() : '';
        return AVATAR_PALETTES.find(p => p.id === key) || null;
    }

    function avatarPaletteGradient(palette) {
        return 'linear-gradient(135deg, ' + palette.start + ', ' + palette.end + ')';
    }

    function palettesByHue(hue) {
        return hue === 'all' ? AVATAR_PALETTES : AVATAR_PALETTES.filter(p => p.hue === hue);
    }

    return {
        HUE_META, HUE_ORDER, AVATAR_PALETTES, AVATAR_PALETTE_IDS, DEFAULT_AVATAR_PALETTE_ID,
        isAvatarPaletteId, resolveAvatarPalette, avatarPaletteGradient, palettesByHue
    };
});