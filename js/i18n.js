(function () {
  const translations = {
    en: {
      /* document */
      'doc.title': 'Doodle Doom — Brutal Boss Fights on Notebook Paper',

      /* main menu */
      'menu.logo': 'DOODLE<br>DOOM',
      'menu.tagline': 'The notebook fights back. You will die a lot. ✏️',
      'menu.solo': '▶ Solo',
      'menu.local': '👥 Local co-op (one keyboard)',
      'menu.host': '🌐 Host online co-op',
      'menu.join': '🔌 Join a friend',
      'menu.controls': '⚙️ Controls',
      'menu.joinGo': 'Join',
      'menu.codePlaceholder': 'CODE',

      /* level select */
      'levels.title': 'Choose your doom',
      'levels.expert': '💀 EXPERT (faster, meaner, 2 hearts)',
      'levels.back': '← Menu',
      'levels.clientStatus': 'Connected! The host picks the fight.',
      'levels.waitingHost': 'Waiting for the host…',

      /* controls / key bindings */
      'controls.title': '⚙️ Controls',
      'controls.clickToRebind': 'Click a key to rebind it.',
      'controls.pressKey': 'Press a key… (Esc to cancel)',
      'controls.reset': '↺ Reset to defaults',
      'controls.back': '← Menu',
      'bind.p1': 'P1 🔵',
      'bind.p2': 'P2 🔴',
      'bind.moveLeft': 'Move left',
      'bind.moveRight': 'Move right',
      'bind.jump': 'Jump / aim up',
      'bind.shoot': 'Shoot',
      'bind.dash': 'Dash',
      'bind.super': 'Super',
      'bind.pause': 'Pause',
      'bind.mute': 'Mute',

      /* controls hint line */
      'hint.move': 'move',
      'hint.jump': 'jump',
      'hint.shoot': 'shoot',
      'hint.dash': 'dash',
      'hint.super': 'super',
      'hint.pause': 'pause',
      'hint.mute': 'mute',
      'hint.pinkTip': 'Dash through <span class="pink">pink stars</span> to charge your super',

      /* hosting */
      'hosting.title': 'Room code',
      'hosting.tip': 'Your friend opens this site → “Join a friend” → enters the code.',
      'hosting.cancel': '← Cancel',

      /* in-game banners & HUD */
      'banner.ready': 'READY?',
      'banner.go': 'GO!',
      'banner.erased': 'ERASED!',
      'banner.retryHint': 'R to retry · Enter for level select',
      'banner.hostFate': 'The host decides your fate…',
      'banner.knockout': 'A KNOCKOUT!!',
      'banner.grade': 'Grade ',
      'banner.replayHint': ' · R replay · Enter for level select',
      'banner.waitingHostSub': ' · waiting for host',
      'hud.superReady': 'SUPER READY!',
      'hud.paused': 'PAUSED',
      'defeat.progress': 'You got them to {pct}% — so close!',

      /* bosses */
      'boss.blotto.name': 'Blotto',
      'boss.blotto.sub': 'The Angry Ink Blot',
      'boss.kettle.name': 'Grandma Kettle',
      'boss.kettle.sub': 'Steamed & Steaming',
      'boss.wobble.name': 'Wobble Witch',
      'boss.wobble.sub': 'She Hexes, You Vexes',
      'boss.sharky.name': 'Sketchy the Shark',
      'boss.sharky.sub': 'Land Shark. Sorry.',
      'boss.dragon.name': 'Crayon Dragon',
      'boss.dragon.sub': 'Breathes Scribbles',
      'boss.eraser.name': 'The Eraser',
      'boss.eraser.sub': 'Un-draws You',
      'boss.inkopus.name': 'Inkopus',
      'boss.inkopus.sub': 'Eight Arms, Zero Chill',
      'boss.colossus.name': 'Crayon Colossus',
      'boss.colossus.sub': 'Built Different (Badly)',
      'boss.ace.name': 'The Paper Ace',
      'boss.ace.sub': 'Sky Full of Spite',
      'boss.pencil.name': 'THE PENCIL LORD',
      'boss.pencil.sub': 'He Who Draws Your Doom',

      /* networking */
      'net.serviceUnreachable': "Couldn't reach the connection service — try again shortly.",
      'net.connectionError': 'Connection error: ',
      'net.friendConnected': 'Friend connected! Pick a fight.',
      'net.partnerLeft': 'Your co-op partner disconnected. Continuing is possible but lonely — back to the menu.',
      'net.codeLength': 'Codes are 4 characters.',
      'net.joining': 'Joining {code}…',
      'net.hostVanished': "The host vanished — room's gone.",
      'net.roomNotFound': 'Room {code} not found — double-check the code.',
    },
    zh: {
      /* document */
      'doc.title': '涂鸦末日 — 笔记本上的残酷Boss战',

      /* main menu */
      'menu.logo': '涂鸦<br>末日',
      'menu.tagline': '笔记本开始反击。你会死很多次。✏️',
      'menu.solo': '▶ 单人',
      'menu.local': '👥 本地双人（共用键盘）',
      'menu.host': '🌐 创建联机房间',
      'menu.join': '🔌 加入好友',
      'menu.controls': '⚙️ 按键设置',
      'menu.joinGo': '加入',
      'menu.codePlaceholder': '房间码',

      /* level select */
      'levels.title': '选择你的死法',
      'levels.expert': '💀 专家模式（更快、更狠、只有2颗心）',
      'levels.back': '← 主菜单',
      'levels.clientStatus': '已连接！由房主选择关卡。',
      'levels.waitingHost': '等待房主选择…',

      /* controls / key bindings */
      'controls.title': '⚙️ 按键设置',
      'controls.clickToRebind': '点击按键即可重新绑定。',
      'controls.pressKey': '请按一个键…（Esc 取消）',
      'controls.reset': '↺ 恢复默认',
      'controls.back': '← 主菜单',
      'bind.p1': '玩家1 🔵',
      'bind.p2': '玩家2 🔴',
      'bind.moveLeft': '向左移动',
      'bind.moveRight': '向右移动',
      'bind.jump': '跳跃 / 向上瞄准',
      'bind.shoot': '射击',
      'bind.dash': '冲刺',
      'bind.super': '必杀',
      'bind.pause': '暂停',
      'bind.mute': '静音',

      /* controls hint line */
      'hint.move': '移动',
      'hint.jump': '跳跃',
      'hint.shoot': '射击',
      'hint.dash': '冲刺',
      'hint.super': '必杀',
      'hint.pause': '暂停',
      'hint.mute': '静音',
      'hint.pinkTip': '冲刺穿过<span class="pink">粉色星星</span>为必杀充能',

      /* hosting */
      'hosting.title': '房间码',
      'hosting.tip': '让好友打开本站 → 点「加入好友」 → 输入房间码。',
      'hosting.cancel': '← 取消',

      /* in-game banners & HUD */
      'banner.ready': '准备好？',
      'banner.go': '上！',
      'banner.erased': '被擦掉了！',
      'banner.retryHint': '按 R 重试 · Enter 返回选关',
      'banner.hostFate': '你的命运由房主决定…',
      'banner.knockout': '完胜！！',
      'banner.grade': '评价 ',
      'banner.replayHint': ' · R 重打 · Enter 返回选关',
      'banner.waitingHostSub': ' · 等待房主',
      'hud.superReady': '必杀已就绪！',
      'hud.paused': '已暂停',
      'defeat.progress': '只剩 {pct}% 了——就差一点！',

      /* bosses */
      'boss.blotto.name': '墨墨',
      'boss.blotto.sub': '愤怒的墨点',
      'boss.kettle.name': '水壶奶奶',
      'boss.kettle.sub': '热气腾腾，火气冲天',
      'boss.wobble.name': '摇摆女巫',
      'boss.wobble.sub': '她施咒，你遭殃',
      'boss.sharky.name': '素描鲨',
      'boss.sharky.sub': '陆地鲨鱼，抱歉了',
      'boss.dragon.name': '蜡笔火龙',
      'boss.dragon.sub': '喷的全是涂鸦',
      'boss.eraser.name': '橡皮擦',
      'boss.eraser.sub': '把你擦掉',
      'boss.inkopus.name': '墨水章鱼',
      'boss.inkopus.sub': '八条腕，零冷静',
      'boss.colossus.name': '蜡笔巨像',
      'boss.colossus.sub': '构造清奇（偷工减料）',
      'boss.ace.name': '纸飞机王牌',
      'boss.ace.sub': '满天都是怨气',
      'boss.pencil.name': '铅笔领主',
      'boss.pencil.sub': '亲手画下你的末日',

      /* networking */
      'net.serviceUnreachable': '无法连接服务器——请稍后再试。',
      'net.connectionError': '连接错误：',
      'net.friendConnected': '好友已连接！选个Boss开打。',
      'net.partnerLeft': '队友掉线了。一个人也能打，但太孤单——返回主菜单。',
      'net.codeLength': '房间码是 4 位字符。',
      'net.joining': '正在加入 {code}…',
      'net.hostVanished': '房主消失了——房间没了。',
      'net.roomNotFound': '找不到房间 {code}——请核对房间码。',
    }
  };
  let lang = localStorage.getItem('lang') || 'en';
  function t(key) {
    const v = (translations[lang] && translations[lang][key]);
    return v !== undefined ? v : (translations.en[key] !== undefined ? translations.en[key] : key);
  }
  function apply() {
    document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
    document.querySelectorAll('[data-i18n]').forEach(el => { el.innerHTML = t(el.getAttribute('data-i18n')); });
    document.querySelectorAll('[data-i18n-placeholder]').forEach(el => { el.placeholder = t(el.getAttribute('data-i18n-placeholder')); });
    document.querySelectorAll('[data-i18n-title]').forEach(el => { el.title = t(el.getAttribute('data-i18n-title')); });
    const dt = document.body.getAttribute('data-i18n-doc-title'); if (dt) document.title = t(dt);
    const b = document.getElementById('lang-toggle');
    if (b) b.textContent = lang === 'zh' ? 'EN' : '中文';
  }
  function setLang(l) { lang = l; localStorage.setItem('lang', l); apply(); document.dispatchEvent(new CustomEvent('langchange', { detail: lang })); }
  window.i18n = { t, setLang, apply, get lang() { return lang; } };
  document.addEventListener('DOMContentLoaded', () => {
    const btn = document.getElementById('lang-toggle');
    if (btn) btn.addEventListener('click', () => setLang(lang === 'zh' ? 'en' : 'zh'));
    apply();
  });
})();
