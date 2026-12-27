DRRR 官方网页端原版效果音
来源：https://drrr.com/media/parts/<name>.wav（2026-12-20 下载）

bubble.wav      新消息（普通）
whisper.wav     轻言轻语 / 私聊（loudness < 4，按音量衰减）
userin.wav      成员进入 / /me / 管理事件等系统提示
userout.wav     成员离开 / 超时
knock-mid.wav   敲门（短间隔）
knock-end.wav   敲门（结束）

前端播放逻辑见 src/public/app.js 的 playTalkSound()，
开关：config.json → client.soundEffects（配置抽屉「全局设置 → 音效」）。
