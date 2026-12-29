// ==UserScript==
// @name         Bilibili Ultimate Purifier — Zero-Duplicate Feed · WBI Paging Refill · Native Feedback
// @name:zh-CN   B站终极净化引擎（零重复推荐 · WBI真翻页并发补位 · 原生直连反馈）
// @name:zh      B站终极净化引擎（零重复推荐 · WBI真翻页并发补位 · 原生直连反馈）
// @namespace    https://github.com/bili-purifier/bilibili-ultimate-purifier
// @version      7.2.0
// @license      CC-BY-NC-SA-4.0
// @description  Full-featured Bilibili web feed purifier & native negative feedback engine (EN/ZH bilingual, open-source non-commercial): 5-layer zero-duplicate recommendation engine (WBI signed paging refill, zero duplicate fallback, atomic concurrency reservation, initial SSR indexing, DOM dedup wall); dual quick-action buttons (× Not Interested / ⊘ Mute Creator) wired directly to Bilibili's official feedback API with true undo (Alt+Z) without consuming the 1,000-slot official blocklist; view & duration range filters, regex keywords, unlimited local creator blocklist, ad & charging-exclusive removal, cross-tab sync, JSON backup; zero network hooks & true hydration gate on video pages.
// @description:zh-CN  B站网页端全功能纯净过滤与原生负反馈脚本（中英双语自适应 · 开源非商用）：五重零重复推荐引擎（WBI 真翻页并发补位 + 废除重复回填 + 并发原子占位 + 首屏入库 + 物理去重墙）；视频底部双极简快捷按钮（× 内容不感兴趣 / ⊘ 不想看此UP主）直连 B站 官方反馈接口，不占 1000 官方黑名单且支持官方真撤销（Alt+Z）；支持播放量与时长区间过滤、正则关键词、本地无限 UP 主屏蔽、去广告与充电专属、跨标签页同步与配置备份；播放页零网络钩子、真水合闸门、零顶栏冲突、弹幕零观测损耗
// @description:zh     B站网页端全功能纯净过滤与原生负反馈脚本（中英双语自适应 · 开源非商用）：五重零重复推荐引擎（WBI 真翻页并发补位 + 废除重复回填 + 并发原子占位 + 首屏入库 + 物理去重墙）；视频底部双极简快捷按钮（× 内容不感兴趣 / ⊘ 不想看此UP主）直连 B站 官方反馈接口，不占 1000 官方黑名单且支持官方真撤销（Alt+Z）；支持播放量与时长区间过滤、正则关键词、本地无限 UP 主屏蔽、去广告与充电专属、跨标签页同步与配置备份；播放页零网络钩子、真水合闸门、零顶栏冲突、弹幕零观测损耗
// @author       B站净化引擎开源社区
// @homepageURL  https://github.com/yinglongwu0222/bilibili-ultimate-purifier
// @supportURL   https://github.com/yinglongwu0222/bilibili-ultimate-purifier/issues
// @downloadURL  https://raw.githubusercontent.com/yinglongwu0222/bilibili-ultimate-purifier/main/bilibili-ultimate-purifier.user.js
// @updateURL    https://raw.githubusercontent.com/yinglongwu0222/bilibili-ultimate-purifier/main/bilibili-ultimate-purifier.user.js
// @match        https://www.bilibili.com/
// @match        https://www.bilibili.com/?*
// @match        https://www.bilibili.com/index.html*
// @match        https://www.bilibili.com/video/*
// @icon         https://www.bilibili.com/favicon.ico
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @grant        GM_unregisterMenuCommand
// @grant        GM_addValueChangeListener
// @grant        GM_xmlhttpRequest
// @grant        GM_openInTab
// @grant        unsafeWindow
// @connect      raw.githubusercontent.com
// @run-at       document-start
// ==/UserScript==

(function () {
    'use strict';

    const win = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
    const rawFetch = typeof win.fetch === 'function'
        ? win.fetch.bind(win)
        : window.fetch.bind(window);

    // ==================== 0. 常量、配置校验与多版本无缝继承 ====================

    const VERSION = '7.2.0';
    const UPDATE_SCRIPT_URL = 'https://raw.githubusercontent.com/yinglongwu0222/bilibili-ultimate-purifier/main/bilibili-ultimate-purifier.user.js';
    const UPDATE_HOMEPAGE_URL = 'https://github.com/yinglongwu0222/bilibili-ultimate-purifier';
    const STORAGE_MISSING = '__BILI_ULT_MISSING_SENTINEL__';
    const KEY_CONFIG = 'bili_ult7_config';
    const KEY_UPS = 'bili_ult7_ups';
    const KEY_KW = 'bili_ult7_kw';
    const KEY_DISMISSED = 'bili_ult7_dismissed';
    const KEY_DOCK = 'bili_ult7_dockPos';
    const KEY_WBI = 'bili_ult7_wbi';

    const VALID_UI_LANGS = new Set(['auto', 'en', 'zh']);

    const DEFAULT_CONFIG = Object.freeze({
        uiLang: 'auto',           // 界面语言：'auto'=跟随系统, 'en'=English, 'zh'=简体中文
        enabled: true,
        minViews: 10000,          // 最低播放量（0=不限）
        unit: 10000,              // 10000=万, 1000=千, 1=次
        minDuration: 0,           // 最短视频时长（秒）：0=不限, 60, 180, 300, 600
        maxDuration: 0,           // 最长视频时长（秒）：0=不限, 600, 1800, 3600, 7200
        keepFollowed: false,      // 保留「已关注」UP主的视频
        filterVideoPage: true,    // 同时过滤播放页右侧推荐
        decommercialize: true,    // 内容区去商业化（广告/推广/侧栏推流，绝不触碰顶栏）
        blockNonVideo: true,      // 过滤直播/番剧/专栏/课堂等非普通视频卡片
        blockCharging: true,      // 过滤「充电专属」付费视频
        hideCarousel: false,      // 隐藏首页左上角大轮播图
        enableQuickActions: true, // 在视频底部显示原生快捷按钮
        dualButtonMode: true,     // true=双按钮（× + ⊘）；false=单按钮 ×（右键/Shift屏蔽UP）
        syncMuteUpLocal: true,    // 点「不想看此UP主」时同时记入本地无限过滤表（不占1000官方黑名单）
        autoCollapseMask: true,   // 提交反馈后自动收起卡片保持网格无空洞
    });

    const I18N = Object.freeze({
        en: Object.freeze({
            appTitle: 'Bilibili Ultimate Purifier',
            closeTitle: 'Close (Esc)',
            dockTitle: 'Click to open panel (Drag to move · Alt+B toggle · Alt+Z undo)',
            tabFilter: 'Filter & Refill',
            tabClean: 'Purify & Quick',
            tabLists: 'Lists & Setup',

            badgePurifyOnly: 'Purify · Dup {dup} · Ads {ad}',
            badgeDisabled: 'Bilibili Filter: Off',
            badgeRefilling: '≥{views} · Refilling...',
            badgeAnyViews: 'Any views',
            badgeMinViews: '≥{views}',
            badgeFiltered: 'Hid {count}',
            badgeDups: 'Dup {count}',
            badgeCooling: 'CD {sec}s',

            diagDedup: 'Dedup',
            diagWbiRefill: 'WBI Pages',
            diagPool: 'Pool',
            diagNativeApi: 'Native API',
            diagAdChargeNonVid: 'Ad/Chg/Other',
            diagShortcuts: 'Keys',

            unlimited: 'Any',
            durHours: '{prefix}{n}h',
            durMins: '{prefix}{n}m',
            unitSelectTitle: 'Select view unit',
            unit10k: '×10K',
            unit1k: '×1K',
            unit1: '×1',
            viewsPlaceholder: '0 = Any',
            btnApply: 'Apply',
            presetAny: 'Any',
            preset5k: '5K',
            preset10k: '10K',
            preset50k: '50K',
            preset100k: '100K',
            preset500k: '500K',

            swMasterTitle: 'Enable View / Duration Filter & Zero-Dup Refill',
            swMasterSub: 'WBI signed concurrent paging + 5-layer dedup guard',
            lblMinViews: 'Minimum Views (0 = Unlimited)',
            lblMinDuration: 'Minimum Duration (filter short filler)',
            lblMaxDuration: 'Maximum Duration (filter long VODs)',
            swKeepFollowed: 'Keep videos from followed creators',
            swFilterVideoPage: 'Also filter video-page sidebar recommendations',
            btnRollRefresh: '↻ Refresh Feed',
            btnRescanSidebar: '↻ Rescan Sidebar',
            btnClearDedupPool: '🧹 Clear Dedup Pool',

            swQuickActionsTitle: 'Show native quick-action buttons on cards',
            swQuickActionsSub: 'Calls official feedback API without using the 1,000-slot blocklist',
            swDualBtnTitle: 'Dual-button mode (× Not Interested + ⊘ Mute Creator)',
            swDualBtnSub: 'When off, collapses to × only (right-click or Shift+click mutes creator)',
            swSyncUpLocalTitle: 'Sync ⊘ to local unlimited creator blocklist',
            swSyncUpLocalSub: 'Applies instantly across tabs beyond official blocklist limits',
            swCollapseMaskTitle: 'Auto-collapse card after feedback',
            swCollapseMaskSub: 'Eliminates grid gaps to keep the layout neat',
            swDecommTitle: 'De-commercialize content area (ads / promos / sidebar)',
            swDecommSub: 'Strictly scoped to feed & sidebar — never touches top navbar',
            swBlockNonVideoTitle: 'Hide Live / Anime / Article / Course cards',
            swBlockNonVideoSub: 'Toggle off to restore immediately',
            swBlockChargingTitle: 'Block Charging-Exclusive paid videos',
            swHideCarouselTitle: 'Hide homepage top-left banner carousel',

            lblKwList: 'Title Keywords / Regex (click to remove)',
            kwPlaceholder: 'Keyword or /regex/i, press Enter',
            btnAdd: 'Add',
            kwEmpty: 'No blocked keywords yet (plain text or /regex/i supported)',
            kwChipTitleRegex: 'Regex rule · Click to remove',
            kwChipTitleText: 'Click to remove',

            lblUpList: 'Local Unlimited Creator Blocklist (click to remove)',
            upPlaceholder: 'Search or paste space URL / UID / name + Enter',
            btnBlock: 'Block',
            upEmpty: 'No local blocked creators yet (click ⊘ on cards to report & optionally add here)',
            upNoMatch: 'No matching creators found',
            upChipTitleWithUid: 'UID: {mid} · Click to unblock locally',
            upChipTitleNoUid: 'Click to unblock locally',
            upMoreHidden: '… {count} more hidden — type to filter',

            btnUndo: '↺ Undo Feedback',
            btnUndoCount: '↺ Undo ({count})',
            btnUndoTitle: 'Undo latest × / ⊘ feedback (Alt+Z)',
            btnClearHistory: '🗑 Clear × History',
            btnExport: 'Export JSON',
            btnImport: 'Import JSON',
            btnResetDefaults: 'Reset Prefs',

            lblLanguage: 'Interface Language',
            langAuto: 'Auto',
            langActiveAutoEn: 'System: EN',
            langActiveAutoZh: 'System: 中文',
            langActiveEn: 'EN',
            langActiveZh: '中文',

            qbtnNotInterestedAria: 'Not Interested',
            qbtnNotInterestedTitle: 'Native feedback: Not Interested\n(Right-click or Shift+click: Mute Creator · Alt+Z Undo)',
            qbtnMuteUpAria: 'Mute Creator',
            qbtnMuteUpTitle: 'Native feedback: Mute Creator (does not use 1,000-slot official blocklist · Alt+Z Undo)',

            toastUndo: 'Undo',
            toastUndoTitle: 'Undo this feedback (Alt+Z)',
            toastEmptyBatch: 'Strict filters left no fresh videos. Try lowering thresholds or refreshing.',
            toastNoUndo: 'No feedback action to undo',
            toastUndoneServer: '↺ Feedback withdrawn from Bilibili',
            toastUndoneLocal: '↺ Restored hidden video',
            labelNotInterested: 'Not Interested',
            labelMuteUp: 'Mute Creator',
            labelMuteUpNamed: 'Mute Creator · {name}',
            toastFeedbackSending: 'Submitting "{label}" to Bilibili...',
            toastFeedbackExtra: ' ({count} cards cleared)',
            toastFeedbackOfficialOk: '✓ Official feedback sent: "{label}"{extra}',
            toastFeedbackUnauth: 'Not logged in · Hidden locally: "{label}"{extra}',
            toastFeedbackLocalOnly: 'Hidden locally: "{label}"{extra}',
            toastDockReset: 'Floating dock reset to bottom-left',
            toastPoolCleared: 'Dedup history & refill pool cleared',
            backupFilename: 'bilibili-purifier-backup-{date}.json',
            toastExportOk: '✓ Exported settings & blocklists backup JSON',
            toastImportOk: '✓ Imported ({ups} creators / {kws} keywords)',
            toastImportFail: 'Import failed: invalid backup JSON format',
            toastUpAdded: 'Added to local blocklist: {target}',
            toastSidebarRescanned: 'Video-page sidebar recommendations rescanned',
            toastDismissedCleared: 'Cleared dismissed video history',
            toastResetDefaults: 'Default filter settings restored (blocklists preserved)',
            toastAddFailed: 'Failed to add rule',

            kwErrEmpty: 'Keyword cannot be empty',
            kwErrRegexTooLong: 'Regex pattern is too long (≤140 chars)',
            kwErrRegexSyntax: 'Invalid regular expression syntax',
            kwErrDuplicate: 'Keyword rule already exists',

            apiErrNotLoggedIn: 'Not logged in',
            apiErrMissingAid: 'Missing video ID',
            apiErrTimeout: 'Request timed out',
            apiErrNetwork: 'Network error',

            menuOpenPanel: '⚙ Open Bilibili Ultimate Purifier (Alt+B)',
            menuUndoFeedback: '↺ Undo Last × / ⊘ Feedback (Alt+Z)',
            menuClearDedup: '🧹 Clear Dedup History & Refill Pool',
            menuResetDock: '📍 Reset Floating Dock Position',
            menuClearDismissed: '🗑 Clear Dismissed (×) Video History',
            menuCheckUpdates: '🔄 Check for Updates',
            updateChecking: 'Checking GitHub for updates...',
            updateUpToDate: 'Already up to date (v{ver})',
            updateAvailableToast: 'New version v{latest} available (current v{current})',
            updateConfirmInstall: 'New version v{latest} is available (current: v{current}).\n\nOpen GitHub script URL to update now?',
            updateFailed: 'Update check failed (network error or timeout)',
            updateUnsupportedConfirm: 'Your userscript manager does not support online update checks.\n\nOpen GitHub repository to check manually?',
        }),
        zh: Object.freeze({
            appTitle: 'B站终极净化引擎',
            closeTitle: '关闭（Esc）',
            dockTitle: '点击打开设置（按住拖动 · Alt+B 开关 · Alt+Z 撤销）',
            tabFilter: '筛选补位',
            tabClean: '净化快捷',
            tabLists: '屏蔽与设置',

            badgePurifyOnly: 'B站纯净化 · 去重{dup} 广{ad}',
            badgeDisabled: 'B站过滤: 已关闭',
            badgeRefilling: '≥{views} · 智能补位中...',
            badgeAnyViews: '不限播',
            badgeMinViews: '≥{views}',
            badgeFiltered: '滤{count}',
            badgeDups: '重{count}',
            badgeCooling: '冷却{sec}秒',

            diagDedup: '已去重',
            diagWbiRefill: '真翻页',
            diagPool: '余数池',
            diagNativeApi: '官方反馈',
            diagAdChargeNonVid: '广/充/非',
            diagShortcuts: '快捷键',

            unlimited: '不限',
            durHours: '{prefix}{n}时',
            durMins: '{prefix}{n}分',
            unitSelectTitle: '选择单位',
            unit10k: '万',
            unit1k: '千',
            unit1: '次',
            viewsPlaceholder: '填0不限',
            btnApply: '应用',
            presetAny: '不限',
            preset5k: '5千',
            preset10k: '1万',
            preset50k: '5万',
            preset100k: '10万',
            preset500k: '50万',

            swMasterTitle: '启用播放量 / 时长过滤与零重复补位',
            swMasterSub: 'WBI 真翻页并发补位 + 五重零重复保护',
            lblMinViews: '最低播放量（0 为不限）',
            lblMinDuration: '最短时长（过滤短水视频）',
            lblMaxDuration: '最长时长（过滤超长录播）',
            swKeepFollowed: '保留「已关注」UP主的视频',
            swFilterVideoPage: '同时过滤播放页右侧推荐',
            btnRollRefresh: '↻ 立即换一换',
            btnRescanSidebar: '↻ 重新扫描侧栏',
            btnClearDedupPool: '🧹 清空去重缓冲池',

            swQuickActionsTitle: '底部显示原生快捷按钮',
            swQuickActionsSub: '直连官方反馈接口，不占 1000 黑名单',
            swDualBtnTitle: '双按钮模式（× 不感兴趣 + ⊘ 不想看此UP主）',
            swDualBtnSub: '关闭则折叠为单按钮 ×（右键屏蔽UP）',
            swSyncUpLocalTitle: '点 ⊘ 同步记入本地无限 UP 过滤表',
            swSyncUpLocalSub: '跨标签页即时生效，突破官方黑名单上限',
            swCollapseMaskTitle: '提交反馈后自动收起卡片',
            swCollapseMaskSub: '消除网格空洞，保持整齐排列',
            swDecommTitle: '内容区去商业化（广告 / 推广 / 侧栏推流）',
            swDecommSub: '严格限定内容区，绝不触碰顶栏',
            swBlockNonVideoTitle: '过滤直播 / 番剧 / 专栏 / 课堂卡片',
            swBlockNonVideoSub: '关闭后可即时恢复显示',
            swBlockChargingTitle: '屏蔽「充电专属」付费视频',
            swHideCarouselTitle: '隐藏首页左上角大轮播图',

            lblKwList: '标题关键词 / 正则屏蔽（点击移除）',
            kwPlaceholder: '关键词或 /正则/i 后回车',
            btnAdd: '添加',
            kwEmpty: '暂无屏蔽词（支持普通文本或 /正则/i 语法）',
            kwChipTitleRegex: '正则规则 · 点击移除',
            kwChipTitleText: '点击移除',

            lblUpList: '本地无限 UP 主过滤表（点击解除）',
            upPlaceholder: '筛选已有 UP 或粘贴主页/UID/昵称 回车添加',
            btnBlock: '拉黑',
            upEmpty: '暂无本地过滤 UP 主（点视频底部 ⊘ 走官方推荐反馈并可选记入此处）',
            upNoMatch: '未找到匹配的 UP 主',
            upChipTitleWithUid: 'UID: {mid} · 点击解除本地过滤',
            upChipTitleNoUid: '点击解除本地过滤',
            upMoreHidden: '… 另有 {count} 位，请输入关键词筛选',

            btnUndo: '↺ 撤销反馈',
            btnUndoCount: '↺ 撤销反馈 ({count})',
            btnUndoTitle: '撤销最近一次 × / ⊘ 反馈（Alt+Z）',
            btnClearHistory: '🗑 清空 × 历史',
            btnExport: '导出备份',
            btnImport: '导入备份',
            btnResetDefaults: '恢复默认',

            lblLanguage: '界面语言',
            langAuto: '跟随系统',
            langActiveAutoEn: '系统: EN',
            langActiveAutoZh: '系统: 中文',
            langActiveEn: 'EN',
            langActiveZh: '中文',

            qbtnNotInterestedAria: '内容不感兴趣',
            qbtnNotInterestedTitle: '一键原生：内容不感兴趣\n（右键或 Shift+点击：不想看此UP主 · Alt+Z 撤销）',
            qbtnMuteUpAria: '不想看此UP主',
            qbtnMuteUpTitle: '一键原生：不想看此UP主（不占1000官方黑名单 · Alt+Z 撤销）',

            toastUndo: '撤销',
            toastUndoTitle: '撤销本次反馈（Alt+Z）',
            toastEmptyBatch: '当前筛选较严，本批暂无新推荐视频，可调低阈值或再次换一换',
            toastNoUndo: '暂无可撤销的反馈操作',
            toastUndoneServer: '↺ 已向 B站 官方撤回反馈',
            toastUndoneLocal: '↺ 已恢复显示该视频',
            labelNotInterested: '内容不感兴趣',
            labelMuteUp: '不想看此UP主',
            labelMuteUpNamed: '不想看此UP主 · {name}',
            toastFeedbackSending: '正在直连官方提交「{label}」...',
            toastFeedbackExtra: '（同屏清理 {count} 条）',
            toastFeedbackOfficialOk: '✓ 已走官方原生「{label}」{extra}',
            toastFeedbackUnauth: '未登录 · 已本地隐藏「{label}」{extra}',
            toastFeedbackLocalOnly: '已本地隐藏「{label}」{extra}',
            toastDockReset: '已重置悬浮胶囊到左下角',
            toastPoolCleared: '已清空去重记录与余数缓冲池',
            backupFilename: 'B站净化引擎配置备份-{date}.json',
            toastExportOk: '✓ 已导出配置与黑名单备份 JSON',
            toastImportOk: '✓ 导入成功（UP {ups} / 关键词 {kws}）',
            toastImportFail: '导入失败：JSON 备份文件格式无效',
            toastUpAdded: '已加入本地过滤：{target}',
            toastSidebarRescanned: '已重新扫描播放页推荐列表',
            toastDismissedCleared: '已清空不感兴趣视频历史',
            toastResetDefaults: '已恢复默认过滤设置（黑名单保留）',
            toastAddFailed: '添加失败',

            kwErrEmpty: '关键词不能为空',
            kwErrRegexTooLong: '正则表达式过长（≤140字符）',
            kwErrRegexSyntax: '正则表达式语法错误',
            kwErrDuplicate: '该屏蔽词已存在',

            apiErrNotLoggedIn: '未登录',
            apiErrMissingAid: '缺少稿件ID',
            apiErrTimeout: '超时',
            apiErrNetwork: '网络异常',

            menuOpenPanel: '⚙ 打开 B站终极净化引擎（Alt+B）',
            menuUndoFeedback: '↺ 撤销上一次 × / ⊘ 反馈（Alt+Z）',
            menuClearDedup: '🧹 清空去重记录与余数池',
            menuResetDock: '📍 重置悬浮胶囊位置',
            menuClearDismissed: '🗑 清空已点 × 屏蔽的视频历史',
            menuCheckUpdates: '🔄 检查更新',
            updateChecking: '正在检查 GitHub 最新版本…',
            updateUpToDate: '当前已是最新版本（v{ver}）',
            updateAvailableToast: '发现新版本 v{latest}（当前 v{current}）',
            updateConfirmInstall: '发现新版本 v{latest}（当前版本 v{current}）。\n\n是否立即打开 GitHub 脚本链接更新？',
            updateFailed: '检查更新失败（网络异常或超时）',
            updateUnsupportedConfirm: '当前脚本管理器不支持在线检查更新。\n\n是否打开 GitHub 仓库手动查看？',
        }),
    });

    function detectSystemLocale() {
        const candidates = (typeof navigator !== 'undefined' && Array.isArray(navigator.languages) && navigator.languages.length > 0)
            ? navigator.languages
            : [typeof navigator !== 'undefined' ? (navigator.language || navigator.userLanguage || '') : ''];
        for (const raw of candidates) {
            const tag = String(raw || '').trim().toLowerCase();
            if (!tag) continue;
            return tag.startsWith('zh') ? 'zh' : 'en';
        }
        return 'en';
    }

    function resolveUiLocale() {
        if (typeof config !== 'undefined' && config && (config.uiLang === 'en' || config.uiLang === 'zh')) {
            return config.uiLang;
        }
        return detectSystemLocale();
    }

    function t(key, vars = null) {
        const locale = resolveUiLocale();
        const dict = I18N[locale] || I18N.en;
        let text = Object.prototype.hasOwnProperty.call(dict, key)
            ? dict[key]
            : (Object.prototype.hasOwnProperty.call(I18N.en, key) ? I18N.en[key] : key);
        if (vars && typeof vars === 'object') {
            for (const [k, v] of Object.entries(vars)) {
                text = text.replaceAll(`{${k}}`, String(v ?? ''));
            }
        }
        return text;
    }

    const VALID_UNITS = new Set([1, 1000, 10000]);
    const ACTIONS_CLASS = 'bili-ult-actions-wrap';
    const BVID_RE = /\/video\/(BV[0-9A-Za-z]{10}|av\d+)/i;
    const NOT_INTERESTED_RE = /^(?:内容)?不感兴趣$/;
    const MUTE_UP_RE = /^(?:不想看|不看|屏蔽).{0,4}(?:此|该)?UP主?$/i;
    const UNDO_TEXT_RE = /^撤销$/;
    const AD_URI_RE = /(?:cm\.bilibili\.com|ad\.bilibili\.com|mall\.bilibili\.com|show\.bilibili\.com|game\.bilibili\.com|\/cheese\/)/i;
    const NON_VIDEO_URI_RE = /(?:live\.bilibili\.com|\/bangumi\/|\/read\/cv|\/opus\/|\/cheese\/)/i;
    const AD_REASON_RE = /^(?:广告|推广|创作推广|商业推广|赞助|活动|课堂|推荐商品|直播推广|游戏推广|软广|带货|电商)$/;
    const CHARGING_RE = /(?:充电专属|包月充电|充电观看|高阶充电)/;
    const REGEX_LITERAL_RE = /^\/(.+)\/([gimsuy]*)$/;

    const REFILL_CONCURRENCY = 2;
    const REFILL_PS = 24;              // WBI 真翻页每页拉取 24 条（B站上限30），大幅提升高播放量筛选命中率
    const MAX_REFILL_ROUNDS = 4;
    const MAX_REFILL_MS = 5400;
    const REQ_TIMEOUT_MS = 4000;
    const FEEDBACK_TIMEOUT_MS = 5000;
    const VIEW_FALLBACK_TIMEOUT_MS = 1800;
    const WBI_CACHE_TTL_MS = 6 * 3600 * 1000;
    const BASE_RATE_LIMIT_MS = 30000;
    const MAX_RATE_LIMIT_MS = 120000;
    const POOL_TTL_MS = 12 * 60 * 1000;
    const MAX_QUALIFIED_POOL = 80;
    const MAX_SESSION_SHOWN = 1500;
    const MAX_RECENT_AIDS = 48;
    const MAX_CARD_META_CACHE = 3000;
    const MAX_DISMISSED_KEYS = 1000;
    const MAX_BLOCKED_UPS = 1000;
    const MAX_BLOCKED_KW = 300;
    const MAX_UNDO_STACK = 20;
    const UNDO_WINDOW_MS = 4500;
    const POPOVER_WAIT_MS = 400;
    const DOM_FALLBACK_TIMEOUT_MS = 780;

    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const hasNonEmptyObj = (o) => Boolean(o && typeof o === 'object' && !Array.isArray(o) && Object.keys(o).length > 0);
    const clampNonNegInt = (val, fallback = 0) => {
        const n = Number(val);
        return Number.isFinite(n) && n >= 0 ? Math.round(n) : fallback;
    };

    function gmReadFirst(keys, fallback) {
        for (const k of keys) {
            try {
                const v = GM_getValue(k, STORAGE_MISSING);
                if (v !== STORAGE_MISSING && v !== undefined && v !== null) return v;
            } catch (_) {}
        }
        return fallback;
    }

    function sanitizeConfig(raw) {
        const src = raw && typeof raw === 'object' ? raw : {};
        const rawUiLang = typeof src.uiLang === 'string' ? src.uiLang.trim().toLowerCase() : '';
        const uiLang = VALID_UI_LANGS.has(rawUiLang) ? rawUiLang : DEFAULT_CONFIG.uiLang;
        const unit = Number(src.unit);
        const minDuration = clampNonNegInt(src.minDuration, DEFAULT_CONFIG.minDuration);
        let maxDuration = clampNonNegInt(src.maxDuration, DEFAULT_CONFIG.maxDuration);
        if (maxDuration > 0 && minDuration > 0 && maxDuration < minDuration) maxDuration = 0;
        return {
            uiLang,
            enabled: src.enabled !== undefined ? Boolean(src.enabled) : DEFAULT_CONFIG.enabled,
            minViews: clampNonNegInt(src.minViews, DEFAULT_CONFIG.minViews),
            unit: VALID_UNITS.has(unit) ? unit : DEFAULT_CONFIG.unit,
            minDuration,
            maxDuration,
            keepFollowed: src.keepFollowed !== undefined ? Boolean(src.keepFollowed) : DEFAULT_CONFIG.keepFollowed,
            filterVideoPage: src.filterVideoPage !== undefined ? Boolean(src.filterVideoPage) : DEFAULT_CONFIG.filterVideoPage,
            decommercialize: src.decommercialize !== undefined ? Boolean(src.decommercialize) : DEFAULT_CONFIG.decommercialize,
            blockNonVideo: src.blockNonVideo !== undefined ? Boolean(src.blockNonVideo) : DEFAULT_CONFIG.blockNonVideo,
            blockCharging: src.blockCharging !== undefined ? Boolean(src.blockCharging) : DEFAULT_CONFIG.blockCharging,
            hideCarousel: src.hideCarousel !== undefined ? Boolean(src.hideCarousel) : DEFAULT_CONFIG.hideCarousel,
            enableQuickActions: src.enableQuickActions !== undefined ? Boolean(src.enableQuickActions) : DEFAULT_CONFIG.enableQuickActions,
            dualButtonMode: src.dualButtonMode !== undefined ? Boolean(src.dualButtonMode) : DEFAULT_CONFIG.dualButtonMode,
            syncMuteUpLocal: src.syncMuteUpLocal !== undefined ? Boolean(src.syncMuteUpLocal) : DEFAULT_CONFIG.syncMuteUpLocal,
            autoCollapseMask: src.autoCollapseMask !== undefined ? Boolean(src.autoCollapseMask) : DEFAULT_CONFIG.autoCollapseMask,
        };
    }

    function loadConfig() {
        const latestRaw = gmReadFirst([KEY_CONFIG, 'bili_ult6_config'], STORAGE_MISSING);
        if (latestRaw !== STORAGE_MISSING) {
            try {
                const parsed = typeof latestRaw === 'string' ? JSON.parse(latestRaw) : latestRaw;
                if (parsed && typeof parsed === 'object') return sanitizeConfig(parsed);
            } catch (_) {}
        }
        const legacy = (k, def, extra = []) => gmReadFirst(
            [`bili_ult5_${k}`, ...extra, `bili_ult4_${k}`, `bili_vf3_${k}`, k],
            def
        );
        return sanitizeConfig({
            uiLang: DEFAULT_CONFIG.uiLang,
            enabled: legacy('enabled', DEFAULT_CONFIG.enabled),
            minViews: legacy('minViews', DEFAULT_CONFIG.minViews),
            unit: legacy('unit', DEFAULT_CONFIG.unit),
            minDuration: legacy('minDuration', DEFAULT_CONFIG.minDuration),
            maxDuration: DEFAULT_CONFIG.maxDuration,
            keepFollowed: legacy('keepFollowed', DEFAULT_CONFIG.keepFollowed),
            filterVideoPage: legacy('filterVideoPage', DEFAULT_CONFIG.filterVideoPage),
            decommercialize: legacy('decommercialize', DEFAULT_CONFIG.decommercialize),
            blockNonVideo: legacy('blockNonVideo', DEFAULT_CONFIG.blockNonVideo),
            blockCharging: legacy('blockCharging', DEFAULT_CONFIG.blockCharging),
            hideCarousel: legacy('hideCarousel', DEFAULT_CONFIG.hideCarousel),
            enableQuickActions: legacy('enableQuickActions', DEFAULT_CONFIG.enableQuickActions, ['bili_ult4_enableQuickDislike']),
            dualButtonMode: legacy('dualButtonMode', DEFAULT_CONFIG.dualButtonMode),
            syncMuteUpLocal: legacy('syncMuteUpLocal', DEFAULT_CONFIG.syncMuteUpLocal),
            autoCollapseMask: legacy('autoCollapseMask', DEFAULT_CONFIG.autoCollapseMask),
        });
    }

    // ==================== 1. 统一视频规范主键（BV ↔ AV 数学归一）与元数据缓存 ====================

    const BV_XOR = 23442827791579n;
    const BV_MASK = 2251799813685247n;
    const BV_BASE = 58n;
    const BV_ALPHABET = 'FcwAPNKTMug3GV5Lj7EJnHpWsx4tb8haYeviqBz6rkCy12mUSDQX9RdoZf';

    function bv2av(bvid) {
        if (!bvid || typeof bvid !== 'string') return '';
        const clean = bvid.trim();
        if (/^av([1-9]\d*)$/i.test(clean)) return clean.slice(2);
        if (!/^BV1[0-9A-Za-z]{9}$/.test(clean)) return '';
        try {
            const arr = Array.from(clean);
            [arr[3], arr[9]] = [arr[9], arr[3]];
            [arr[4], arr[7]] = [arr[7], arr[4]];
            arr.splice(0, 3);
            let tmp = 0n;
            for (const ch of arr) {
                const idx = BV_ALPHABET.indexOf(ch);
                if (idx < 0) return '';
                tmp = tmp * BV_BASE + BigInt(idx);
            }
            return String((tmp & BV_MASK) ^ BV_XOR);
        } catch (_) {
            return '';
        }
    }

    function normalizeVideoId(id) {
        if (!id || typeof id !== 'string') return '';
        const clean = id.trim();
        if (/^av[1-9]\d*$/i.test(clean)) return 'av' + clean.slice(2);
        if (/^BV[0-9A-Za-z]{10}$/.test(clean)) return clean;
        return '';
    }

    // 所有去重层统一采用规范主键：优先 av:<aid>，其次 bv:<bvid>，最后 uri:<uri>
    function toCanonicalKey(bvid, aid, fallbackUri = '') {
        const cleanAid = aid !== undefined && aid !== null ? String(aid).trim() : '';
        if (/^[1-9]\d*$/.test(cleanAid)) return `av:${cleanAid}`;
        const normBv = normalizeVideoId(bvid || '');
        if (normBv) {
            const decoded = bv2av(normBv);
            if (decoded) return `av:${decoded}`;
            return `bv:${normBv}`;
        }
        return fallbackUri ? `uri:${String(fallbackUri).trim()}` : '';
    }

    function getApiItemCanonicalKey(item) {
        if (!item || typeof item !== 'object') return '';
        const bvid = item.bvid ? String(item.bvid) : '';
        const aid = (!item.goto || item.goto === 'av' || bvid) ? (item.aid || item.id || '') : '';
        return toCanonicalKey(bvid, aid, item.uri || '');
    }

    function getApiItemAid(item) {
        if (!item || typeof item !== 'object') return '';
        const raw = (!item.goto || item.goto === 'av' || item.bvid) ? String(item.aid || item.id || '').trim() : '';
        if (/^[1-9]\d*$/.test(raw)) return raw;
        return item.bvid ? bv2av(String(item.bvid)) : '';
    }

    function normalizeUpKey(mid, name) {
        const cleanMid = mid !== undefined && mid !== null ? String(mid).trim() : '';
        if (/^[1-9]\d*$/.test(cleanMid)) return `mid:${cleanMid}`;
        const cleanName = name ? String(name).trim().toLowerCase() : '';
        return cleanName ? `name:${cleanName}` : '';
    }

    function sanitizeBlockedUps(list) {
        if (!Array.isArray(list)) return [];
        const seen = new Set();
        const out = [];
        for (const item of list) {
            if (!item || typeof item !== 'object') continue;
            let mid = item.mid ? String(item.mid).trim() : '';
            const rawKey = typeof item.key === 'string' ? item.key.trim() : '';
            if (!mid && rawKey.startsWith('mid:')) mid = rawKey.slice(4).trim();
            if (!/^[1-9]\d*$/.test(mid)) mid = '';
            const name = typeof item.name === 'string' ? item.name.trim() : '';
            const key = normalizeUpKey(mid, name) || rawKey;
            if (!key || seen.has(key)) continue;
            seen.add(key);
            out.push({ key, mid, name: name || (mid ? `UID:${mid}` : key) });
            if (out.length >= MAX_BLOCKED_UPS) break;
        }
        return out;
    }

    function sanitizeBlockedKeywords(list) {
        if (!Array.isArray(list)) return [];
        const seen = new Set();
        const out = [];
        for (const raw of list) {
            if (typeof raw !== 'string') continue;
            const clean = raw.trim();
            if (!clean) continue;
            const lower = clean.toLowerCase();
            if (seen.has(lower)) continue;
            seen.add(lower);
            out.push(clean);
            if (out.length >= MAX_BLOCKED_KW) break;
        }
        return out;
    }

    function loadList(...keys) {
        const raw = gmReadFirst(keys, STORAGE_MISSING);
        if (raw === STORAGE_MISSING) return [];
        try {
            const arr = typeof raw === 'string' ? JSON.parse(raw) : raw;
            return Array.isArray(arr) ? arr : [];
        } catch (_) {
            return [];
        }
    }

    function loadDismissedKeys() {
        const arr = loadList(KEY_DISMISSED, 'bili_ult6_bvids', 'bili_ult5_bvids', 'bili_ult4_bvids', 'bili_qd_dismissed_bvids');
        const set = new Set();
        const start = Math.max(0, arr.length - MAX_DISMISSED_KEYS);
        for (let i = start; i < arr.length; i++) {
            const raw = String(arr[i] || '').trim();
            if (!raw) continue;
            if (raw.startsWith('av:') || raw.startsWith('bv:')) {
                set.add(raw);
            } else {
                const ckey = toCanonicalKey(raw, '');
                if (ckey) set.add(ckey);
            }
        }
        return set;
    }

    // 核心运行态数据
    let config = loadConfig();
    let blockedUps = sanitizeBlockedUps(loadList(KEY_UPS, 'bili_ult6_ups', 'bili_ult5_ups', 'bili_ult4_ups', 'bili_vf3_blocked_ups'));
    let blockedKeywords = sanitizeBlockedKeywords(loadList(KEY_KW, 'bili_ult6_kw', 'bili_ult5_kw', 'bili_ult4_kw', 'bili_vf3_blocked_kw'));
    let blockedUpLookup = new Set();
    let compiledKeywords = [];
    const dismissedKeys = loadDismissedKeys();

    function rebuildBlockedUpIndex() {
        const next = new Set();
        for (const u of blockedUps) {
            if (u.key) next.add(u.key);
            if (u.mid) next.add(`mid:${u.mid}`);
            if (u.name && !/^UID:\d+$/i.test(u.name)) next.add(`name:${u.name.toLowerCase()}`);
        }
        blockedUpLookup = next;
    }

    function compileKeywordRule(kw) {
        const m = kw.match(REGEX_LITERAL_RE);
        if (m && m[1].length <= 140) {
            const flags = (m[2] || '').replace(/[gy]/g, '') || 'i';
            try {
                return { raw: kw, type: 'regex', regex: new RegExp(m[1], flags) };
            } catch (_) {}
        }
        return { raw: kw, type: 'text', lower: kw.toLowerCase() };
    }

    function rebuildKeywordIndex() {
        compiledKeywords = blockedKeywords.map(compileKeywordRule);
    }

    rebuildBlockedUpIndex();
    rebuildKeywordIndex();

    // canonicalKey (av:<aid>) -> 元数据
    const cardMetaMap = new Map();

    // 五重零重复核心状态
    const qualifiedPool = [];
    const qualifiedPoolKeys = new Set();
    const poolAddedAt = new WeakMap();
    const sessionShownKeys = new Set();   // 本页会话内已展示/已下发的所有视频规范键（LRU 1500）
    const reservedKeys = new Set();       // 并发补位中的原子占位键，防止双请求抢到同一视频
    const recentShownAids = [];           // 最近展示的纯数字 aid 队列，用于喂给 WBI last_showlist
    const recentShownAidSet = new Set();

    // 运行态统计与锁
    let filterVersion = 1;
    let apiInterceptCount = 0;
    let apiFilteredCount = 0;
    let domHiddenCount = 0;
    let dupBlockedCount = 0;
    let adBlockedCount = 0;
    let chargingBlockedCount = 0;
    let nonVideoBlockedCount = 0;
    let nativeApiOkCount = 0;
    let nativeDomOkCount = 0;
    let wbiSignedRefillCount = 0;
    let activeRefillCount = 0;
    let rateLimitUntil = 0;
    let rateLimitStreak = 0;
    let lastEmptyBatchToastTs = 0;
    let lastHarvestTs = 0;
    let domTimer = null;
    let pendingForceRecheck = false;
    let urlSweepTimers = [];
    let resizeTimer = null;
    let stealthClearTimer = null;
    let lastHref = location.href;
    let uiRefs = null;
    let activeTab = 'filter';
    let upSearchQuery = '';
    let toastHost = null;
    let activeToastCtrl = null;
    let domInitialized = false;
    let globalListenersBound = false;
    let allowVideoPageChildInject = true;
    let registeredMenuIds = [];

    const domFallbackQueue = [];
    const inFlightWrappers = new WeakSet();
    const exitTimerMap = new WeakMap();
    const undoStack = [];
    let isFallbackQueueRunning = false;

    function persistConfig() {
        try { GM_setValue(KEY_CONFIG, JSON.stringify(config)); } catch (_) {}
    }

    function persistBlockedUps() {
        rebuildBlockedUpIndex();
        try { GM_setValue(KEY_UPS, JSON.stringify(blockedUps)); } catch (_) {}
    }

    function persistBlockedKeywords() {
        rebuildKeywordIndex();
        try { GM_setValue(KEY_KW, JSON.stringify(blockedKeywords)); } catch (_) {}
    }

    function addDismissedKey(ckey) {
        if (!ckey) return;
        if (dismissedKeys.has(ckey)) dismissedKeys.delete(ckey);
        dismissedKeys.add(ckey);
        while (dismissedKeys.size > MAX_DISMISSED_KEYS) {
            dismissedKeys.delete(dismissedKeys.values().next().value);
        }
        persistDismissedKeys();
    }

    function persistDismissedKeys() {
        try {
            const arr = Array.from(dismissedKeys);
            const trimmed = arr.length > MAX_DISMISSED_KEYS ? arr.slice(arr.length - MAX_DISMISSED_KEYS) : arr;
            GM_setValue(KEY_DISMISSED, trimmed);
        } catch (_) {}
    }

    function recordSessionShown(ckey, aid = '') {
        if (ckey) {
            if (sessionShownKeys.has(ckey)) sessionShownKeys.delete(ckey);
            sessionShownKeys.add(ckey);
            while (sessionShownKeys.size > MAX_SESSION_SHOWN) {
                sessionShownKeys.delete(sessionShownKeys.values().next().value);
            }
        }
        const cleanAid = aid && /^[1-9]\d*$/.test(String(aid))
            ? String(aid)
            : (ckey && ckey.startsWith('av:') ? ckey.slice(3) : '');
        if (cleanAid && !recentShownAidSet.has(cleanAid)) {
            recentShownAidSet.add(cleanAid);
            recentShownAids.push(cleanAid);
            while (recentShownAids.length > MAX_RECENT_AIDS) {
                recentShownAidSet.delete(recentShownAids.shift());
            }
        }
    }

    function isUpBlocked(mid, name) {
        if (blockedUpLookup.size === 0) return false;
        const cleanMid = mid !== undefined && mid !== null ? String(mid).trim() : '';
        if (cleanMid && cleanMid !== '0' && blockedUpLookup.has(`mid:${cleanMid}`)) return true;
        if (name && blockedUpLookup.has(`name:${String(name).trim().toLowerCase()}`)) return true;
        return false;
    }

    function matchesBlockedKeyword(title) {
        if (!title || compiledKeywords.length === 0) return false;
        const lower = title.toLowerCase();
        for (const rule of compiledKeywords) {
            if (rule.type === 'regex') {
                try { if (rule.regex.test(title)) return true; } catch (_) {}
            } else if (rule.lower && lower.includes(rule.lower)) {
                return true;
            }
        }
        return false;
    }

    function isHomePage() {
        return location.pathname === '/' || location.pathname === '/index.html';
    }

    function isVideoPage() {
        return location.pathname.startsWith('/video/');
    }

    function isRcmdApi(url) {
        return typeof url === 'string' && url.includes('/index/top/feed/rcmd');
    }

    function saveConfig(patch, shouldRefreshTop = false) {
        const prevUiLang = config.uiLang;
        const prevLocale = resolveUiLocale();
        config = sanitizeConfig({ ...config, ...patch });
        persistConfig();
        const langChanged = config.uiLang !== prevUiLang || resolveUiLocale() !== prevLocale;
        const patchKeys = patch && typeof patch === 'object' ? Object.keys(patch) : [];
        const onlyUiLang = patchKeys.length > 0 && patchKeys.every((k) => k === 'uiLang');
        if (!onlyUiLang) {
            filterVersion++;
            purgePoolByCurrentRules();
        }
        if (langChanged) {
            refreshUiForLocaleChange();
        }
        if (domInitialized) {
            syncRootClasses();
            syncPanelControls();
            if (!onlyUiLang) {
                runDomSweep(true);
            }
            updateBadgeText();
            if (shouldRefreshTop && config.enabled && isHomePage() && window.scrollY < 450) {
                triggerRollRefresh();
            }
        }
    }

    function setupCrossTabSync() {
        if (typeof GM_addValueChangeListener !== 'function') return;
        try {
            GM_addValueChangeListener(KEY_CONFIG, (_n, _o, newVal, remote) => {
                if (!remote || newVal === undefined) return;
                try {
                    const parsed = typeof newVal === 'string' ? JSON.parse(newVal) : newVal;
                    if (!parsed || typeof parsed !== 'object') return;
                    const prevUiLang = config.uiLang;
                    const prevLocale = resolveUiLocale();
                    config = sanitizeConfig(parsed);
                    const langChanged = config.uiLang !== prevUiLang || resolveUiLocale() !== prevLocale;
                    filterVersion++;
                    purgePoolByCurrentRules();
                    if (langChanged) {
                        refreshUiForLocaleChange();
                    }
                    if (domInitialized) {
                        syncRootClasses();
                        syncPanelControls();
                        scheduleDomSweep(true);
                        updateBadgeText();
                    }
                } catch (_) {}
            });
            GM_addValueChangeListener(KEY_UPS, (_n, _o, newVal, remote) => {
                if (!remote || newVal === undefined) return;
                try {
                    const arr = typeof newVal === 'string' ? JSON.parse(newVal) : newVal;
                    blockedUps = sanitizeBlockedUps(arr);
                    rebuildBlockedUpIndex();
                    filterVersion++;
                    purgePoolByCurrentRules();
                    if (domInitialized) { renderBlacklistUI(); scheduleDomSweep(true); }
                } catch (_) {}
            });
            GM_addValueChangeListener(KEY_KW, (_n, _o, newVal, remote) => {
                if (!remote || newVal === undefined) return;
                try {
                    const arr = typeof newVal === 'string' ? JSON.parse(newVal) : newVal;
                    blockedKeywords = sanitizeBlockedKeywords(arr);
                    rebuildKeywordIndex();
                    filterVersion++;
                    purgePoolByCurrentRules();
                    if (domInitialized) { renderBlacklistUI(); scheduleDomSweep(true); }
                } catch (_) {}
            });
            GM_addValueChangeListener(KEY_DISMISSED, (_n, _o, newVal, remote) => {
                if (!remote || !Array.isArray(newVal)) return;
                dismissedKeys.clear();
                for (const item of newVal) {
                    const s = String(item || '').trim();
                    if (s) dismissedKeys.add(s);
                }
                filterVersion++;
                purgePoolByCurrentRules();
                if (domInitialized) scheduleDomSweep(true);
            });
        } catch (_) {}
    }

    setupCrossTabSync();

    function getBiliJct() {
        const m = document.cookie.match(/(?:^|;\s*)bili_jct=([^;]+)/);
        if (!m) return '';
        try { return decodeURIComponent(m[1]).trim(); } catch (_) { return m[1].trim(); }
    }

    function parseApiViews(item) {
        const raw = item?.stat?.view;
        if (raw === null || raw === undefined || raw === '' || raw === '-' || raw === '--') return null;
        const n = typeof raw === 'number' ? raw : Number(raw);
        return Number.isFinite(n) && n >= 0 ? n : null;
    }

    function isApiItemCharging(item) {
        if (!item || typeof item !== 'object') return false;
        const reasonTxt = String(item.rcmd_reason?.content || '').trim();
        const hasChargingBadge = Array.isArray(item.badge_list) &&
            item.badge_list.some((b) => CHARGING_RE.test(String(b?.text || '')));
        return Boolean(
            item.is_upower_exclusive ||
            item.rights?.arc_pay === 1 ||
            CHARGING_RE.test(reasonTxt) ||
            CHARGING_RE.test(String(item.upower_badge?.text || '')) ||
            hasChargingBadge
        );
    }

    function storeCardMeta(raw) {
        if (!raw || typeof raw !== 'object') return null;
        const bvid = normalizeVideoId(raw.bvid || '');
        const aid = getApiItemAid(raw) || (bvid ? bv2av(bvid) : '');
        const ckey = toCanonicalKey(bvid, aid);
        if (!ckey) return null;

        const prev = cardMetaMap.get(ckey) || {};
        const rawMid = String(raw.owner?.mid || raw.mid || '').trim();
        const mid = /^[1-9]\d*$/.test(rawMid) ? rawMid : (prev.mid || '');
        const upName = String(raw.owner?.name || raw.author || prev.upName || '').trim();
        const trackId = String(raw.track_id || raw.trackId || raw.rcmd_reason?.track_id || prev.trackId || '').trim();
        const goto = String(raw.goto || prev.goto || 'av').trim();
        const views = parseApiViews(raw);
        const dur = parseDurationSeconds(raw.duration);
        const reasonTxt = String(raw.rcmd_reason?.content || '');
        const isFollowed = raw.is_followed === 1 || reasonTxt.includes('已关注') || Boolean(prev.isFollowed);
        const isCharging = isApiItemCharging(raw) || Boolean(prev.isCharging);

        const merged = {
            ckey,
            bvid: bvid || prev.bvid || '',
            aid: aid || prev.aid || '',
            mid,
            upName,
            trackId,
            goto,
            views: views !== null ? views : (prev.views ?? null),
            duration: dur !== null ? dur : (prev.duration ?? null),
            isFollowed,
            isCharging,
        };

        if (cardMetaMap.has(ckey)) cardMetaMap.delete(ckey);
        else if (cardMetaMap.size >= MAX_CARD_META_CACHE) {
            cardMetaMap.delete(cardMetaMap.keys().next().value);
        }
        cardMetaMap.set(ckey, merged);
        return merged;
    }

    function harvestMetaFromObjectTree(root, maxNodes = 600, maxDepth = 7) {
        if (!root || typeof root !== 'object') return;
        const visited = new WeakSet();
        let count = 0;
        const walk = (node, depth) => {
            if (!node || typeof node !== 'object' || depth > maxDepth || count >= maxNodes || visited.has(node)) return;
            visited.add(node);
            count++;
            if (Array.isArray(node)) {
                const lim = Math.min(node.length, 64);
                for (let i = 0; i < lim && count < maxNodes; i++) {
                    const it = node[i];
                    if (it && typeof it === 'object') {
                        if (it.bvid && (it.id || it.aid || it.track_id || it.owner)) storeCardMeta(it);
                        else if (depth < 5) walk(it, depth + 1);
                    }
                }
                return;
            }
            if (node.bvid && (node.id || node.aid || node.track_id || node.owner)) {
                storeCardMeta(node);
                return;
            }
            const keys = Object.keys(node);
            for (let i = 0; i < keys.length && count < maxNodes; i++) {
                const k = keys[i];
                if (k.startsWith('_') || k === 'window' || k === 'document' || k === 'globalThis') continue;
                let val;
                try { val = node[k]; } catch (_) { continue; }
                if (val && typeof val === 'object') walk(val, depth + 1);
            }
        };
        try { walk(root, 0); } catch (_) {}
    }

    function harvestGlobalStateMeta(force = false) {
        const now = Date.now();
        if (!force && now - lastHarvestTs < 2500) return;
        lastHarvestTs = now;
        try {
            const init = win.__INITIAL_STATE__;
            if (init && typeof init === 'object') {
                if (Array.isArray(init.related)) {
                    for (const r of init.related) storeCardMeta(r);
                }
                if (init.videoData) storeCardMeta(init.videoData);
                if (isHomePage()) harvestMetaFromObjectTree(init, 500, 6);
            }
        } catch (_) {}
        if (isHomePage()) {
            try {
                const pinia = win.__pinia;
                if (pinia && typeof pinia === 'object') {
                    let hitHot = false;
                    for (const k of ['home', 'feed', 'recommend', 'rcmd']) {
                        if (pinia[k] && typeof pinia[k] === 'object') {
                            harvestMetaFromObjectTree(pinia[k], 350, 6);
                            hitHot = true;
                        }
                    }
                    if (!hitHot) harvestMetaFromObjectTree(pinia, 550, 6);
                }
            } catch (_) {}
        }
    }

    function extractMetaFromVueCard(card, bvid) {
        const candidates = [card, getCardWrapper(card)];
        for (const node of candidates) {
            if (!node) continue;
            try {
                let comp = node.__vueParentComponent || node.__vnode?.component || node.__vue__;
                for (let hop = 0; hop < 5 && comp; hop++) {
                    const props = comp.props || comp.$props || {};
                    const objs = [props.info, props.item, props.videoInfo, props.videoData, props.data, props.card, props.cardData, props];
                    for (const o of objs) {
                        if (!o || typeof o !== 'object') continue;
                        if ((bvid && o.bvid === bvid) || o.track_id || (o.bvid && (o.id || o.aid || o.owner))) {
                            const stored = storeCardMeta(o);
                            if (stored && (stored.trackId || stored.mid || stored.aid)) return stored;
                        }
                    }
                    comp = comp.parent || comp.$parent;
                }
            } catch (_) {}
        }
        return null;
    }

    function resolveCardMeta(card) {
        const bvid = extractBvid(card);
        const ckey = toCanonicalKey(bvid, '');
        const upDom = extractUpInfo(card);
        let meta = ckey ? cardMetaMap.get(ckey) : null;

        if (!meta || !meta.trackId || !meta.mid) {
            const vueMeta = extractMetaFromVueCard(card, bvid);
            if (vueMeta) meta = vueMeta;
        }
        if (!meta || (isHomePage() && !meta.trackId) || !meta.mid) {
            harvestGlobalStateMeta(false);
            if (ckey) meta = cardMetaMap.get(ckey) || meta;
        }

        const aid = meta?.aid || (bvid ? bv2av(bvid) : '');
        const mid = (meta?.mid && meta.mid !== '0' ? meta.mid : '') || upDom.mid || '0';
        const upName = meta?.upName || upDom.name || '';
        const trackId = meta?.trackId || '';
        const goto = meta?.goto || 'av';

        return {
            ckey: toCanonicalKey(bvid, aid) || ckey,
            bvid,
            aid,
            mid,
            upName,
            trackId,
            goto,
            upKey: normalizeUpKey(mid, upName),
        };
    }

    async function hydrateMissingUpMid(meta) {
        if (!meta || (meta.mid && meta.mid !== '0') || (!meta.bvid && !meta.aid)) return meta;
        const query = meta.bvid ? `bvid=${encodeURIComponent(meta.bvid)}` : `aid=${encodeURIComponent(meta.aid)}`;
        const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const timer = controller ? setTimeout(() => controller.abort(), VIEW_FALLBACK_TIMEOUT_MS) : null;
        try {
            const res = await rawFetch(`https://api.bilibili.com/x/web-interface/view?${query}`, {
                method: 'GET',
                credentials: 'include',
                signal: controller ? controller.signal : undefined,
            });
            if (!res.ok) return meta;
            const json = await res.json();
            const d = json?.code === 0 ? json.data : null;
            if (d) {
                const stored = storeCardMeta(d);
                if (stored) {
                    const nextMid = stored.mid || meta.mid;
                    const nextName = stored.upName || meta.upName;
                    return {
                        ...meta,
                        ckey: stored.ckey || meta.ckey,
                        aid: stored.aid || meta.aid,
                        mid: nextMid,
                        upName: nextName,
                        upKey: normalizeUpKey(nextMid, nextName),
                    };
                }
            }
        } catch (_) {
        } finally {
            if (timer) clearTimeout(timer);
        }
        return meta;
    }

    // ==================== 2. 纯 JS UTF-8 MD5 + B站 WBI 真翻页签名引擎（首页专用） ====================

    const WBI_MIXIN_TAB = [
        46, 47, 18, 2, 53, 8, 23, 32, 15, 50, 10, 31, 58, 3, 45, 35,
        27, 43, 5, 49, 33, 9, 42, 19, 29, 28, 14, 39, 12, 38, 41, 13,
        37, 48, 7, 16, 24, 55, 40, 61, 26, 17, 0, 1, 60, 51, 30, 4,
        22, 25, 54, 21, 56, 59, 6, 63, 57, 62, 11, 36, 20, 34, 44, 52,
    ];
    const MD5_S = [
        7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
        5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
        4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
        6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
    ];
    const MD5_K = new Uint32Array(64);
    for (let i = 0; i < 64; i++) MD5_K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0;

    function md5Utf8(str) {
        const bytes = new TextEncoder().encode(String(str));
        const len = bytes.length;
        const bitLen = len * 8;
        const words = new Uint32Array((((len + 8) >> 6) + 1) * 16);
        for (let i = 0; i < len; i++) words[i >> 2] |= bytes[i] << ((i & 3) * 8);
        words[len >> 2] |= 0x80 << ((len & 3) * 8);
        words[words.length - 2] = bitLen >>> 0;
        words[words.length - 1] = Math.floor(bitLen / 0x100000000) >>> 0;

        let a0 = 0x67452301;
        let b0 = 0xefcdab89;
        let c0 = 0x98badcfe;
        let d0 = 0x10325476;

        for (let i = 0; i < words.length; i += 16) {
            let A = a0;
            let B = b0;
            let C = c0;
            let D = d0;
            for (let j = 0; j < 64; j++) {
                let f;
                let g;
                if (j < 16) { f = (B & C) | (~B & D); g = j; }
                else if (j < 32) { f = (D & B) | (~D & C); g = (5 * j + 1) & 15; }
                else if (j < 48) { f = B ^ C ^ D; g = (3 * j + 5) & 15; }
                else { f = C ^ (B | ~D); g = (7 * j) & 15; }
                const tmp = D;
                D = C;
                C = B;
                const sum = (A + f + MD5_K[j] + words[i + g]) >>> 0;
                B = (B + ((sum << MD5_S[j]) | (sum >>> (32 - MD5_S[j])))) >>> 0;
                A = tmp;
            }
            a0 = (a0 + A) >>> 0;
            b0 = (b0 + B) >>> 0;
            c0 = (c0 + C) >>> 0;
            d0 = (d0 + D) >>> 0;
        }

        const hex = (n) => {
            let out = '';
            for (let i = 0; i < 4; i++) out += ((n >>> (i * 8)) & 0xff).toString(16).padStart(2, '0');
            return out;
        };
        return hex(a0) + hex(b0) + hex(c0) + hex(d0);
    }

    let wbiCache = null;
    let wbiPromise = null;
    let wbiFailStreak = 0;
    let wbiDisabledUntil = 0;
    let wbiFreshCursor = 1;
    let wbiRowCursor = 1;

    function extractWbiKeyFromUrl(url) {
        if (!url || typeof url !== 'string') return '';
        const m = url.match(/\/([0-9a-zA-Z]{32})\.[a-z0-9]+/i);
        return m ? m[1] : '';
    }

    function readWbiKeysFromLocalStorage() {
        try {
            const raw = win.localStorage && win.localStorage.getItem('wbi_img_urls');
            if (!raw) return null;
            const keys = [...raw.matchAll(/\/([0-9a-zA-Z]{32})\.[a-z0-9]+/gi)].map((m) => m[1]);
            if (keys.length >= 2) return { imgKey: keys[0], subKey: keys[1], ts: Date.now() };
        } catch (_) {}
        return null;
    }

    function getWbiKeysSync() {
        if (Date.now() < wbiDisabledUntil) return null;
        if (wbiCache && Date.now() - wbiCache.ts < WBI_CACHE_TTL_MS) return wbiCache;

        // 1. 优先零请求读取 B站官网自身写入的 localStorage.wbi_img_urls
        const lsKeys = readWbiKeysFromLocalStorage();
        if (lsKeys) {
            wbiCache = lsKeys;
            return wbiCache;
        }

        // 2. 次选读取油猴缓存
        const saved = gmReadFirst([KEY_WBI], STORAGE_MISSING);
        if (saved !== STORAGE_MISSING) {
            try {
                const parsed = typeof saved === 'string' ? JSON.parse(saved) : saved;
                if (parsed && parsed.imgKey && parsed.subKey && Date.now() - parsed.ts < WBI_CACHE_TTL_MS) {
                    wbiCache = parsed;
                    return wbiCache;
                }
            } catch (_) {}
        }
        return null;
    }

    async function getWbiKeys() {
        const syncKeys = getWbiKeysSync();
        if (syncKeys) return syncKeys;

        // 3. 后台单次预热 /x/web-interface/nav（并发去重，不阻塞实时补位请求）
        if (!wbiPromise) {
            wbiPromise = (async () => {
                const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
                const timer = controller ? setTimeout(() => controller.abort(), 2500) : null;
                try {
                    const res = await rawFetch('https://api.bilibili.com/x/web-interface/nav', {
                        method: 'GET',
                        credentials: 'include',
                        signal: controller ? controller.signal : undefined,
                    });
                    if (!res.ok) return null;
                    const json = await res.json();
                    const imgKey = extractWbiKeyFromUrl(json?.data?.wbi_img?.img_url);
                    const subKey = extractWbiKeyFromUrl(json?.data?.wbi_img?.sub_url);
                    if (imgKey && subKey) {
                        const pair = { imgKey, subKey, ts: Date.now() };
                        wbiCache = pair;
                        try { GM_setValue(KEY_WBI, JSON.stringify(pair)); } catch (_) {}
                        return pair;
                    }
                } catch (_) {
                } finally {
                    if (timer) clearTimeout(timer);
                    wbiPromise = null;
                }
                return null;
            })();
        }
        return wbiPromise;
    }

    function invalidateWbiKeys() {
        wbiCache = null;
        wbiFailStreak++;
        try { GM_setValue(KEY_WBI, ''); } catch (_) {}
        if (wbiFailStreak >= 2) {
            wbiDisabledUntil = Date.now() + 90000;
            wbiFailStreak = 0;
        }
    }

    function signWbiQuery(paramsObj, imgKey, subKey) {
        const rawKey = imgKey + subKey;
        let mixin = '';
        for (let i = 0; i < 32; i++) mixin += rawKey[WBI_MIXIN_TAB[i]] || '';
        const cleanParams = {};
        const chrFilter = /[!'()*]/g;
        for (const [k, v] of Object.entries(paramsObj)) {
            if (v === undefined || v === null || k === 'w_rid' || k === 'wts') continue;
            cleanParams[k] = String(v).replace(chrFilter, '');
        }
        cleanParams.wts = String(Math.round(Date.now() / 1000));

        const query = Object.keys(cleanParams)
            .sort()
            .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(cleanParams[k])}`)
            .join('&');

        const wRid = md5Utf8(query + mixin);
        return `${query}&w_rid=${wRid}`;
    }

    function buildFreshRefillUrl(originalUrl) {
        try {
            const u = new URL(originalUrl, win.location.href);
            const usesWbi = u.pathname.includes('/wbi/') || u.searchParams.has('w_rid');
            if (!usesWbi) return { url: originalUrl, signed: false };

            const keys = getWbiKeysSync();
            if (!keys) {
                // 无同步密钥时触发后台预热，当前请求 0ms 零阻塞降级放行
                getWbiKeys().catch(() => {});
                return { url: originalUrl, signed: false };
            }

            const params = {};
            for (const [k, v] of u.searchParams.entries()) {
                if (k !== 'w_rid' && k !== 'wts') params[k] = v;
            }

            // 推进真实翻页游标，避免服务器把补位请求当成同一页重复返回
            const origFresh = parseInt(params.fresh_idx || '1', 10) || 1;
            wbiFreshCursor = Math.max(wbiFreshCursor + 1, origFresh + 1);
            params.fresh_idx = String(wbiFreshCursor);
            if ('fresh_idx_1h' in params) params.fresh_idx_1h = String(wbiFreshCursor);
            if ('brush' in params) params.brush = String(wbiFreshCursor);

            if ('fetch_row' in params) {
                const origRow = parseInt(params.fetch_row || '1', 10) || 1;
                wbiRowCursor = Math.max(wbiRowCursor + 1, origRow + 1);
                params.fetch_row = String(wbiRowCursor);
            }

            const origPs = parseInt(params.ps || '12', 10) || 12;
            params.ps = String(Math.min(30, Math.max(origPs, REFILL_PS)));

            // 将当前已曝光的 av_<aid> 写入 last_showlist，让 B站后端推荐算法从源头去重
            if (recentShownAids.length > 0) {
                const existing = params.last_showlist || '';
                const sep = existing.includes(',') ? ',' : '_';
                const merged = [];
                const seen = new Set();
                for (let i = recentShownAids.length - 1; i >= 0 && merged.length < 18; i--) {
                    const tok = `av_${recentShownAids[i]}`;
                    if (!seen.has(tok)) { seen.add(tok); merged.push(tok); }
                }
                if (existing) {
                    for (const m of existing.matchAll(/av_[1-9]\d*/g)) {
                        if (merged.length >= 20) break;
                        if (!seen.has(m[0])) { seen.add(m[0]); merged.push(m[0]); }
                    }
                }
                if (merged.length > 0) params.last_showlist = merged.join(sep);
            }

            const signedQuery = signWbiQuery(params, keys.imgKey, keys.subKey);
            return { url: `${u.origin}${u.pathname}?${signedQuery}`, signed: true };
        } catch (_) {
            return { url: originalUrl, signed: false };
        }
    }

    // ==================== 3. 直连 B 站官方反馈 API（不占 1000 黑名单 + 真撤销） ====================

    async function callOfficialDislikeApi(meta, wantMuteUp, cancel = false) {
        const csrf = getBiliJct();
        if (!csrf) return { ok: false, code: -101, msg: t('apiErrNotLoggedIn') };
        if (!meta || !meta.aid) return { ok: false, code: -400, msg: t('apiErrMissingAid') };

        const reasonId = wantMuteUp ? '4' : '1';
        const path = cancel
            ? '/x/web-interface/feedback/dislike/cancel'
            : '/x/web-interface/feedback/dislike';

        const body = new URLSearchParams({
            app_id: '100',
            platform: '5',
            from_spmid: '',
            spmid: isVideoPage() ? '333.788.0.0' : '333.1007.0.0',
            goto: meta.goto || 'av',
            id: String(meta.aid),
            mid: String(meta.mid || '0'),
            track_id: meta.trackId || '',
            feedback_page: '1',
            reason_id: reasonId,
            csrf,
        });

        const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const timer = controller ? setTimeout(() => controller.abort(), FEEDBACK_TIMEOUT_MS) : null;
        try {
            const res = await rawFetch(`https://api.bilibili.com${path}`, {
                method: 'POST',
                credentials: 'include',
                headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' },
                body,
                signal: controller ? controller.signal : undefined,
            });
            if (!res.ok) return { ok: false, code: res.status, msg: `HTTP_${res.status}` };
            const json = await res.json();
            return { ok: Boolean(json && json.code === 0), code: json?.code ?? -1, msg: json?.message || '' };
        } catch (err) {
            return { ok: false, code: -1, msg: err?.name === 'AbortError' ? t('apiErrTimeout') : (err?.message || t('apiErrNetwork')) };
        } finally {
            if (timer) clearTimeout(timer);
        }
    }

    // ==================== 4. 严格过滤引擎 + 五重零重复并发补位 ====================

    function parseDurationSeconds(text) {
        if (typeof text === 'number' && Number.isFinite(text) && text >= 0) return Math.round(text);
        if (!text || typeof text !== 'string') return null;
        const clean = text.trim();
        if (!/^\d{1,3}(?::\d{1,2}){1,2}$/.test(clean)) return null;
        const parts = clean.split(':').map((n) => parseInt(n, 10));
        if (parts.some((n) => Number.isNaN(n))) return null;
        if (parts.length === 2) return parts[0] * 60 + parts[1];
        if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
        return null;
    }

    function parseViewCount(text) {
        if (!text) return null;
        const cleaned = String(text).replace(/,/g, '').trim();
        if (!cleaned || /^[-—]+$/.test(cleaned) || /^\d+:\d+/.test(cleaned) || /^\d{4}-\d{1,2}-\d{1,2}/.test(cleaned)) {
            return null;
        }
        const match = cleaned.match(/(\d+(?:\.\d+)?)\s*(亿|万|千|[wWkK])?/);
        if (!match) return null;
        let num = parseFloat(match[1]);
        if (!Number.isFinite(num)) return null;
        const unit = match[2];
        if (unit === '亿') num *= 100000000;
        else if (unit === '万' || unit === 'w' || unit === 'W') num *= 10000;
        else if (unit === '千' || unit === 'k' || unit === 'K') num *= 1000;
        return Math.round(num);
    }

    function formatViews(num) {
        if (!num || num <= 0) return t('unlimited');
        if (resolveUiLocale() === 'en') {
            if (num >= 1000000000) return `${+(num / 1000000000).toFixed(2)}B`;
            if (num >= 1000000) return `${+(num / 1000000).toFixed(2)}M`;
            if (num >= 1000) return `${+(num / 1000).toFixed(num % 1000 === 0 ? 0 : 1)}K`;
            return String(num);
        }
        if (num >= 100000000) return +(num / 100000000).toFixed(2) + '亿';
        if (num >= 10000) return +(num / 10000).toFixed(2) + '万';
        if (num >= 1000 && num % 1000 === 0) return (num / 1000) + '千';
        return String(num);
    }

    function formatDurationShort(sec, prefix = '≥') {
        if (!sec || sec <= 0) return t('unlimited');
        if (sec >= 3600 && sec % 3600 === 0) return t('durHours', { prefix, n: sec / 3600 });
        return t('durMins', { prefix, n: Math.round(sec / 60) });
    }

    function toInputNumber(views, unit) {
        if (!views || views <= 0) return 0;
        return Number((views / unit).toFixed(4));
    }

    function evaluateApiItem(item) {
        if (!item || typeof item !== 'object') return { keep: false, reason: 'invalid' };
        storeCardMeta(item);

        const ckey = getApiItemCanonicalKey(item);
        if (ckey && dismissedKeys.has(ckey)) return { keep: false, reason: 'dismissed' };

        const reasonTxt = String(item.rcmd_reason?.content || '').trim();
        const uri = String(item.uri || '');

        const isAd = Boolean(
            item.goto === 'ad' ||
            item.goto === 'cm' ||
            item.is_ad ||
            item.is_ad_loc ||
            hasNonEmptyObj(item.ad_info) ||
            hasNonEmptyObj(item.business_info) ||
            AD_URI_RE.test(uri) ||
            AD_REASON_RE.test(reasonTxt)
        );
        if (isAd) return { keep: !config.decommercialize, reason: 'ad' };

        const isNonVideo = Boolean(
            (item.goto && item.goto !== 'av') ||
            (!item.goto && NON_VIDEO_URI_RE.test(uri))
        );
        if (isNonVideo) return { keep: !config.blockNonVideo, reason: 'nonvideo' };

        if (config.blockCharging && isApiItemCharging(item)) {
            return { keep: false, reason: 'charging' };
        }

        const upMid = item.owner?.mid ? String(item.owner.mid) : '';
        const upName = String(item.owner?.name || '');
        const title = String(item.title || '');
        if (isUpBlocked(upMid, upName)) return { keep: false, reason: 'up' };
        if (matchesBlockedKeyword(title)) return { keep: false, reason: 'kw' };

        if (!config.enabled) return { keep: true };

        const isFollowed = item.is_followed === 1 || reasonTxt.includes('已关注');
        if (config.keepFollowed && isFollowed) return { keep: true };

        if (config.minDuration > 0 || config.maxDuration > 0) {
            const dur = parseDurationSeconds(item.duration);
            if (dur !== null) {
                if (config.minDuration > 0 && dur < config.minDuration) return { keep: false, reason: 'dur' };
                if (config.maxDuration > 0 && dur > config.maxDuration) return { keep: false, reason: 'dur' };
            }
        }

        if (config.minViews > 0) {
            const views = parseApiViews(item);
            if (views !== null && views < config.minViews) return { keep: false, reason: 'views' };
        }

        return { keep: true };
    }

    function purgePoolByCurrentRules() {
        const now = Date.now();
        for (let i = qualifiedPool.length - 1; i >= 0; i--) {
            const item = qualifiedPool[i];
            const ckey = getApiItemCanonicalKey(item);
            const addedAt = poolAddedAt.get(item) || 0;
            const expired = addedAt > 0 && (now - addedAt > POOL_TTL_MS);
            if (expired || (ckey && (sessionShownKeys.has(ckey) || reservedKeys.has(ckey))) || !evaluateApiItem(item).keep) {
                if (ckey) qualifiedPoolKeys.delete(ckey);
                qualifiedPool.splice(i, 1);
            }
        }
    }

    function countRejection(reason) {
        if (reason === 'ad') adBlockedCount++;
        else if (reason === 'charging') chargingBlockedCount++;
        else if (reason === 'nonvideo') nonVideoBlockedCount++;
    }

    function markRateLimited() {
        rateLimitStreak = Math.min(rateLimitStreak + 1, 3);
        const cooldown = Math.min(MAX_RATE_LIMIT_MS, BASE_RATE_LIMIT_MS * (2 ** (rateLimitStreak - 1)));
        rateLimitUntil = Date.now() + cooldown;
        setTimeout(() => { if (domInitialized) updateBadgeText(); }, cooldown + 80);
    }

    // 扫描当前页面所有可见视频卡片，确保首屏 SSR 与已滚动渲染的卡片 100% 纳入去重黑盒
    function collectOnScreenCanonicalKeys() {
        const active = new Set();
        if (!document.body || !isHomePage()) return active;
        const cards = document.querySelectorAll('.bili-video-card');
        for (const card of cards) {
            if (card.closest('#biliMainHeader, .bili-header, .bili-footer')) continue;
            const wrapper = getCardWrapper(card);
            if (
                wrapper.classList.contains('bili-ult-hidden') ||
                wrapper.classList.contains('bili-ult-dismissed') ||
                wrapper.classList.contains('bili-ult-dup-hidden')
            ) {
                continue;
            }
            const bvid = extractBvid(card);
            const ckey = toCanonicalKey(bvid, '');
            if (ckey) {
                active.add(ckey);
                recordSessionShown(ckey);
            }
        }
        return active;
    }

    // ==================== 5. 首页专属网络拦截 + WBI 真翻页并发补位（播放页严格 0 钩子） ====================

    function shouldInterceptApi() {
        return config.enabled || config.decommercialize || config.blockNonVideo || config.blockCharging ||
            blockedUpLookup.size > 0 || compiledKeywords.length > 0 || dismissedKeys.size > 0;
    }

    if (isHomePage()) {
        const OrigXHR = win.XMLHttpRequest;
        const origOpen = OrigXHR.prototype.open;
        const origSend = OrigXHR.prototype.send;
        const origAbort = OrigXHR.prototype.abort;
        const origAddEventListener = OrigXHR.prototype.addEventListener;
        const origRemoveEventListener = OrigXHR.prototype.removeEventListener;

        const schedulePostDeliverySweep = () => {
            if (!domInitialized) return;
            setTimeout(() => scheduleDomSweep(false), 90);
            setTimeout(() => scheduleDomSweep(false), 360);
        };

        const fetchExtraRcmdOnce = async (originalUrl, parentSignal) => {
            if (parentSignal && parentSignal.aborted) return null;
            const { url: targetUrl, signed } = buildFreshRefillUrl(originalUrl);
            if (parentSignal && parentSignal.aborted) return null;

            const doRequest = async (reqUrl, isSigned) => {
                const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
                const onParentAbort = () => { if (controller) controller.abort(); };
                if (parentSignal && controller) parentSignal.addEventListener('abort', onParentAbort, { once: true });
                const timer = controller ? setTimeout(() => controller.abort(), REQ_TIMEOUT_MS) : null;
                try {
                    const res = await rawFetch(reqUrl, {
                        method: 'GET',
                        credentials: 'include',
                        cache: 'no-store',
                        signal: controller ? controller.signal : undefined,
                    });
                    if (res.status === 412 || res.status === 429) {
                        markRateLimited();
                        return { items: null, wbiRejected: false };
                    }
                    if (!res.ok) return { items: null, wbiRejected: false };
                    const json = await res.json();
                    if (!json || json.code !== 0) {
                        if (isSigned && (json?.code === -352 || json?.code === -403)) {
                            invalidateWbiKeys();
                            return { items: null, wbiRejected: true };
                        }
                        if (json && (json.code === -352 || json.code === -412 || json.code === -403)) {
                            markRateLimited();
                        }
                        return { items: null, wbiRejected: false };
                    }
                    rateLimitStreak = 0;
                    if (isSigned) {
                        wbiFailStreak = 0;
                        wbiSignedRefillCount++;
                    }
                    return { items: Array.isArray(json.data?.item) ? json.data.item : null, wbiRejected: false };
                } catch (_) {
                    return { items: null, wbiRejected: false };
                } finally {
                    if (timer) clearTimeout(timer);
                    if (parentSignal && controller) parentSignal.removeEventListener('abort', onParentAbort);
                }
            };

            const first = await doRequest(targetUrl, signed);
            if (first.wbiRejected && targetUrl !== originalUrl && !(parentSignal && parentSignal.aborted)) {
                const fallback = await doRequest(originalUrl, false);
                return fallback.items;
            }
            return first.items;
        };

        const refillRcmdData = async (json, requestUrl, parentSignal) => {
            if (!json || json.code !== 0 || !json.data || !Array.isArray(json.data.item)) {
                return { json, modified: false };
            }
            // 无损采集元数据
            for (const it of json.data.item) storeCardMeta(it);

            // 同步当前屏幕 SSR / 已渲染卡片到去重表（即使未开启播放量过滤，也执行零重复保护）
            const onScreenKeys = collectOnScreenCanonicalKeys();
            const filterActive = shouldInterceptApi();

            const originalItems = json.data.item;
            const targetCount = originalItems.length;
            if (targetCount === 0) return { json, modified: false };

            apiInterceptCount++;

            const batchSeen = new Set();
            const batchReserved = [];
            const result = [];
            let droppedThisBatch = 0;
            let dupsThisBatch = 0;
            const nowTs = Date.now();

            const reserveAndPush = (item, ckey) => {
                if (ckey) {
                    reservedKeys.add(ckey);
                    batchReserved.push(ckey);
                    recordSessionShown(ckey, getApiItemAid(item));
                }
                result.push(item);
            };

            const ingestItems = (items) => {
                let freshUniqueCount = 0;
                for (const item of items) {
                    const ckey = getApiItemCanonicalKey(item);
                    if (ckey && batchSeen.has(ckey)) {
                        dupsThisBatch++;
                        continue;
                    }
                    if (ckey) batchSeen.add(ckey);

                    // 严格零重复闸门：凡是屏幕已有 / 本会话已展示 / 并发请求已占位，一律硬拒绝，绝不回填！
                    if (ckey && (onScreenKeys.has(ckey) || sessionShownKeys.has(ckey) || reservedKeys.has(ckey))) {
                        dupsThisBatch++;
                        continue;
                    }

                    freshUniqueCount++;

                    if (filterActive) {
                        const verdict = evaluateApiItem(item);
                        if (!verdict.keep) {
                            droppedThisBatch++;
                            countRejection(verdict.reason);
                            continue;
                        }
                    }

                    if (result.length < targetCount) {
                        reserveAndPush(item, ckey);
                    } else if (ckey && !qualifiedPoolKeys.has(ckey) && qualifiedPool.length < MAX_QUALIFIED_POOL) {
                        qualifiedPoolKeys.add(ckey);
                        poolAddedAt.set(item, nowTs);
                        qualifiedPool.push(item);
                    }
                }
                return freshUniqueCount;
            };

            try {
                ingestItems(originalItems);

                // 通道 1：余数缓冲池 0ms 秒出（同样严格校验零重复 + 未过期 + 符合当前规则）
                while (result.length < targetCount && qualifiedPool.length > 0) {
                    const cached = qualifiedPool.shift();
                    const ckey = getApiItemCanonicalKey(cached);
                    if (ckey) qualifiedPoolKeys.delete(ckey);
                    const addedAt = poolAddedAt.get(cached) || 0;
                    if (addedAt > 0 && nowTs - addedAt > POOL_TTL_MS) continue;
                    if (ckey && (batchSeen.has(ckey) || onScreenKeys.has(ckey) || sessionShownKeys.has(ckey) || reservedKeys.has(ckey))) {
                        dupsThisBatch++;
                        continue;
                    }
                    if (filterActive && !evaluateApiItem(cached).keep) continue;
                    if (ckey) batchSeen.add(ckey);
                    reserveAndPush(cached, ckey);
                }

                // 通道 2：WBI 真翻页 2 路并发补位（每次递增 fresh_idx / brush + ps=24 + last_showlist）
                if (result.length < targetCount && Date.now() >= rateLimitUntil && !(parentSignal && parentSignal.aborted)) {
                    activeRefillCount++;
                    updateBadgeText();
                    const deadline = Date.now() + MAX_REFILL_MS;

                    try {
                        for (
                            let round = 0;
                            round < MAX_REFILL_ROUNDS && result.length < targetCount && Date.now() < deadline;
                            round++
                        ) {
                            if (Date.now() < rateLimitUntil || (parentSignal && parentSignal.aborted)) break;
                            const need = targetCount - result.length;
                            const parallelCount = need <= 2 ? 1 : REFILL_CONCURRENCY;
                            const tasks = Array.from({ length: parallelCount }, () => fetchExtraRcmdOnce(requestUrl, parentSignal));
                            const settled = await Promise.allSettled(tasks);
                            if (parentSignal && parentSignal.aborted) break;

                            let totalFresh = 0;
                            for (const r of settled) {
                                if (r.status === 'fulfilled' && Array.isArray(r.value) && r.value.length > 0) {
                                    totalFresh += ingestItems(r.value);
                                }
                            }
                            if (totalFresh === 0) break;
                        }
                    } catch (_) {
                    } finally {
                        activeRefillCount = Math.max(0, activeRefillCount - 1);
                    }
                }
            } finally {
                for (const ckey of batchReserved) reservedKeys.delete(ckey);
            }

            // 注意：绝不回填重复视频！若极严条件下新视频不足 targetCount，只交付真实不重复的视频
            apiFilteredCount += droppedThisBatch;
            dupBlockedCount += dupsThisBatch;
            updateBadgeText();

            if (result.length === 0 && (droppedThisBatch > 0 || dupsThisBatch > 0) && domInitialized && Date.now() - lastEmptyBatchToastTs > 15000) {
                lastEmptyBatchToastTs = Date.now();
                showToast(t('toastEmptyBatch'), { tone: 'warn', duration: 3000 });
            }

            // 若既无过滤又无重复且条数不变，则零拷贝返回原始响应
            const unchanged = droppedThisBatch === 0 && dupsThisBatch === 0 && result.length === originalItems.length;
            if (unchanged) return { json, modified: false };

            json.data.item = result;
            return { json, modified: true };
        };

        win.fetch = async function (input, init) {
            const url = typeof input === 'string'
                ? input
                : (input instanceof URL ? input.href : (input && input.url) || '');
            const response = await rawFetch(input, init);
            if (isRcmdApi(url) && response.ok) {
                try {
                    const json = await response.clone().json();
                    const fullUrl = new URL(url, win.location.href).href;
                    const parentSignal = init?.signal || (input && typeof input === 'object' && 'signal' in input ? input.signal : null);
                    const { json: newJson, modified } = await refillRcmdData(json, fullUrl, parentSignal);
                    if (!modified) {
                        schedulePostDeliverySweep();
                        return response;
                    }
                    const headers = new win.Headers(response.headers);
                    headers.delete('content-length');
                    headers.delete('content-encoding');
                    schedulePostDeliverySweep();
                    return new win.Response(JSON.stringify(newJson), {
                        status: response.status,
                        statusText: response.statusText,
                        headers,
                    });
                } catch (_) {}
            }
            return response;
        };

        const createEventSafe = (type) => {
            try { return new ProgressEvent(type); } catch (_) { return new Event(type); }
        };

        const restoreXhrInstanceHooks = (xhr) => {
            if (!xhr._biliUltPropsHooked) return;
            xhr._biliUltPropsHooked = false;
            try { delete xhr.onreadystatechange; } catch (_) {}
            try { delete xhr.onload; } catch (_) {}
            try { delete xhr.onloadend; } catch (_) {}
            try { delete xhr.addEventListener; } catch (_) {}
            try { delete xhr.removeEventListener; } catch (_) {}
            try { delete xhr.responseText; } catch (_) {}
            try { delete xhr.response; } catch (_) {}
        };

        OrigXHR.prototype.open = function (method, url, async = true, ...rest) {
            this._biliUltRcmd = false;
            this._biliUltAborted = false;
            this._biliUltAbortCtrl = null;
            try { delete this.responseText; } catch (_) {}
            try { delete this.response; } catch (_) {}

            const urlStr = typeof url === 'string' ? url : (url instanceof URL ? url.href : String(url || ''));
            if (isRcmdApi(urlStr) && async !== false) {
                this._biliUltRcmd = true;
                this._biliUltUrl = new URL(urlStr, win.location.href).href;

                if (!this._biliUltPropsHooked) {
                    this._biliUltPropsHooked = true;
                    this._biliUltProps = {
                        onreadystatechange: typeof this.onreadystatechange === 'function' ? this.onreadystatechange : null,
                        onload: typeof this.onload === 'function' ? this.onload : null,
                        onloadend: typeof this.onloadend === 'function' ? this.onloadend : null,
                    };
                    this._biliUltListeners = { readystatechange: [], load: [], loadend: [] };

                    ['onreadystatechange', 'onload', 'onloadend'].forEach((prop) => {
                        Object.defineProperty(this, prop, {
                            configurable: true,
                            get: () => this._biliUltProps[prop],
                            set: (fn) => { this._biliUltProps[prop] = typeof fn === 'function' ? fn : null; },
                        });
                    });

                    this.addEventListener = (type, listener, options) => {
                        if (this._biliUltRcmd && this._biliUltListeners[type]) {
                            this._biliUltListeners[type].push({ listener, options });
                        } else {
                            origAddEventListener.call(this, type, listener, options);
                        }
                    };

                    this.removeEventListener = (type, listener, options) => {
                        if (this._biliUltListeners[type]) {
                            this._biliUltListeners[type] = this._biliUltListeners[type].filter((x) => x.listener !== listener);
                        }
                        origRemoveEventListener.call(this, type, listener, options);
                    };
                }
            } else {
                restoreXhrInstanceHooks(this);
            }
            return origOpen.call(this, method, url, async, ...rest);
        };

        OrigXHR.prototype.abort = function () {
            if (this._biliUltRcmd) {
                this._biliUltAborted = true;
                if (this._biliUltAbortCtrl) { try { this._biliUltAbortCtrl.abort(); } catch (_) {} }
            }
            return origAbort.call(this);
        };

        OrigXHR.prototype.send = function (body) {
            if (this._biliUltRcmd) {
                const abortCtrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
                this._biliUltAbortCtrl = abortCtrl;

                const fire = (type, evt) => {
                    const propFn = this._biliUltProps['on' + type];
                    if (typeof propFn === 'function') {
                        try { propFn.call(this, evt); } catch (e) { console.error(e); }
                    }
                    const list = [...this._biliUltListeners[type]];
                    for (const { listener, options } of list) {
                        try {
                            if (typeof listener === 'function') listener.call(this, evt);
                            else if (listener && typeof listener.handleEvent === 'function') listener.handleEvent(evt);
                        } catch (e) { console.error(e); }
                        if (options && typeof options === 'object' && options.once) {
                            this.removeEventListener(type, listener, options);
                        }
                    }
                };

                let handledDone = false;
                let loadendFired = false;
                const fireLoadEndOnce = () => {
                    if (loadendFired) return;
                    loadendFired = true;
                    fire('loadend', createEventSafe('loadend'));
                };

                origAddEventListener.call(this, 'abort', () => {
                    this._biliUltAborted = true;
                    if (abortCtrl) { try { abortCtrl.abort(); } catch (_) {} }
                    fireLoadEndOnce();
                }, { once: true });
                origAddEventListener.call(this, 'error', () => setTimeout(fireLoadEndOnce, 0), { once: true });
                origAddEventListener.call(this, 'timeout', () => setTimeout(fireLoadEndOnce, 0), { once: true });

                origAddEventListener.call(this, 'readystatechange', async (evt) => {
                    if (this.readyState < 4) { fire('readystatechange', evt); return; }
                    if (handledDone) return;
                    handledDone = true;

                    if (this._biliUltAborted) {
                        fire('readystatechange', evt);
                        fireLoadEndOnce();
                        return;
                    }

                    const validType = this.responseType === '' || this.responseType === 'text' || this.responseType === 'json';
                    if (this.status === 200 && validType) {
                        try {
                            const rawData = this.responseType === 'json' ? this.response : JSON.parse(this.responseText);
                            const { json: newData, modified } = await refillRcmdData(rawData, this._biliUltUrl, abortCtrl ? abortCtrl.signal : null);
                            if (this._biliUltAborted) { fireLoadEndOnce(); return; }
                            if (modified) {
                                const newText = JSON.stringify(newData);
                                Object.defineProperty(this, 'responseText', { value: newText, configurable: true });
                                Object.defineProperty(this, 'response', {
                                    value: this.responseType === 'json' ? newData : newText,
                                    configurable: true,
                                });
                            }
                        } catch (_) {}
                    }

                    if (this._biliUltAborted) { fireLoadEndOnce(); return; }

                    fire('readystatechange', evt);
                    if (this.status >= 200 && this.status < 400) {
                        fire('load', createEventSafe('load'));
                        fireLoadEndOnce();
                        schedulePostDeliverySweep();
                    } else if (this.status > 0) {
                        fireLoadEndOnce();
                    }
                });
            }
            return origSend.call(this, body);
        };
    }

    // ==================== 6. 隐形原生菜单兜底引擎（仅已登录且直连未通过时触发） ====================

    function safeClick(node) {
        if (!node || !node.isConnected) return false;
        try {
            if (typeof node.click === 'function') { node.click(); return true; }
            node.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, composed: true, view: window, button: 0 }));
            return true;
        } catch (_) {
            return false;
        }
    }

    function dispatchHover(node) {
        if (!node || !node.isConnected) return;
        for (const type of ['pointerenter', 'mouseenter', 'mouseover']) {
            try { node.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, view: window })); } catch (_) {}
        }
    }

    function getCardWrapper(card) {
        if (!card) return card;
        return card.closest('.feed-card') || card.closest('.bili-feed-card') || card;
    }

    function extractBvid(card) {
        const link = card.querySelector('a[href*="/video/"]');
        if (!link) return '';
        const m = (link.getAttribute('href') || '').match(BVID_RE);
        return m ? normalizeVideoId(m[1]) : '';
    }

    function extractUpInfo(card) {
        const link = card.querySelector('.bili-video-card__info--owner, a[href*="space.bilibili.com"]');
        const href = link ? (link.getAttribute('href') || '') : '';
        const midMatch = href.match(/space\.bilibili\.com\/(\d+)/);
        const mid = midMatch && midMatch[1] !== '0' ? midMatch[1] : '';
        const authorEl = card.querySelector('.bili-video-card__info--author, .upname .name, .upname');
        const rawText = authorEl ? authorEl.textContent : (link ? link.textContent : '');
        const name = String(rawText || '').replace(/\s*[·\u00b7].*$/, '').trim();
        return { mid, name, key: normalizeUpKey(mid, name) };
    }

    function extractTitleText(card) {
        const titleEl = card.querySelector('.bili-video-card__info--tit a, .bili-video-card__info--tit, .title');
        return titleEl ? (titleEl.getAttribute('title') || titleEl.textContent || '').trim() : '';
    }

    function getAllPageCards() {
        const list = [];
        if (isHomePage()) {
            document.querySelectorAll('.bili-video-card').forEach((c) => {
                if (!c.closest('#biliMainHeader, .bili-header, .bili-footer')) list.push(c);
            });
        } else if (isVideoPage()) {
            document.querySelectorAll('.right-container .video-page-card-small, #reco_list .video-page-card-small').forEach((c) => list.push(c));
        }
        return list;
    }

    function isGeometryActive(node) {
        if (!node || !node.isConnected) return false;
        const cs = window.getComputedStyle(node);
        if (cs.display === 'none' || cs.visibility === 'hidden') return false;
        const rect = node.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0;
    }

    function isInsideFeedbackMask(node) {
        let cur = node;
        for (let i = 0; i < 6 && cur && cur !== document.body; i++) {
            const cls = typeof cur.className === 'string' ? cur.className : '';
            if (/mask|feedback-box|no-interest-box/i.test(cls)) return true;
            if (cur.classList && (cur.classList.contains('bili-video-card') || cur.classList.contains('feed-card'))) break;
            const txt = cur.textContent || '';
            if (txt.includes('将减少此类内容推荐') || txt.includes('将减少类似内容推荐') || txt.includes('已反馈')) return true;
            cur = cur.parentElement;
        }
        return false;
    }

    function collectPopoverScopes(cardRoot) {
        const scopes = new Set();
        if (cardRoot && cardRoot.isConnected) scopes.add(cardRoot);
        document.querySelectorAll(
            '.v-popover-content, .v-popover, .bili-popover, [class*="no-interest"], [class*="dislike"], [class*="popover"], [role="tooltip"], [role="menu"]'
        ).forEach((node) => {
            if (!node.closest('#biliMainHeader, .bili-header, #bili-ult-root, #bili-ult-toast-host')) scopes.add(node);
        });
        if (document.body) {
            for (const child of document.body.children) {
                const tag = child.tagName;
                if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'LINK' || tag === 'NOSCRIPT') continue;
                const id = child.id || '';
                if (id === 'app' || id === 'i_cecream' || id === 'biliMainHeader' || id === 'bili-ult-root' || id === 'bili-ult-toast-host') continue;
                if (child.querySelectorAll('.bili-video-card').length > 2) continue;
                scopes.add(child);
            }
        }
        return scopes;
    }

    function findTargetOptionInPopovers(card, wantMuteUp) {
        const cardRoot = getCardWrapper(card);
        const cardRect = card.getBoundingClientRect();
        if (cardRect.width === 0 || cardRect.height === 0) return null;
        const cardCx = cardRect.left + cardRect.width / 2;
        const cardCy = cardRect.top + cardRect.height / 2;

        const scopes = collectPopoverScopes(cardRoot);
        const matches = [];
        const seen = new Set();

        for (const scope of scopes) {
            const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
            let tNode;
            while ((tNode = walker.nextNode())) {
                const txt = tNode.nodeValue ? tNode.nodeValue.trim() : '';
                if (!txt || txt.length > 20) continue;
                const hit = wantMuteUp
                    ? MUTE_UP_RE.test(txt)
                    : (NOT_INTERESTED_RE.test(txt) || (txt.includes('不感兴趣') && !txt.includes('UP') && txt.length <= 12));
                if (!hit) continue;

                const node = tNode.parentElement;
                if (!node || seen.has(node) || node.closest(`.${ACTIONS_CLASS}`)) continue;
                seen.add(node);

                if (!isGeometryActive(node) || isInsideFeedbackMask(node)) continue;
                const elCard = node.closest('.feed-card, .bili-feed-card, .bili-video-card');
                if (elCard && elCard !== cardRoot && !cardRoot.contains(elCard)) continue;

                const rect = node.getBoundingClientRect();
                const dx = Math.max(cardRect.left - rect.right, rect.left - cardRect.right, 0);
                const dy = Math.max(cardRect.top - rect.bottom, rect.top - cardRect.bottom, 0);
                if (dx > 260 || dy > 260) continue;

                const dist = Math.hypot(rect.left + rect.width / 2 - cardCx, rect.top + rect.height / 2 - cardCy);
                matches.push({ el: node, dist, inside: cardRoot.contains(node) });
            }
        }
        if (matches.length === 0) return null;
        matches.sort((a, b) => (a.inside !== b.inside ? (a.inside ? -1 : 1) : a.dist - b.dist));
        return matches[0].el;
    }

    function findNativeTriggers(card) {
        const result = [];
        const pushUnique = (node) => {
            if (!node || !node.isConnected) return;
            if (node.closest(`.${ACTIONS_CLASS}`) || node.closest('.bili-video-card__info--owner')) return;
            if (!result.includes(node)) result.push(node);
        };
        for (const sel of [
            '.bili-video-card__info--no-interest',
            '.bili-video-card__no-interest',
            '.bili-video-card__info--more',
            '.bili-video-card__info .v-popover-wrap',
            '.bili-video-card__info--bottom .v-popover-wrap',
            '[class*="no-interest"]',
            '[class*="dislike"]',
        ]) {
            card.querySelectorAll(sel).forEach((node) => {
                if (node instanceof SVGElement && node.parentElement && !node.parentElement.classList.contains('bili-video-card__info--bottom')) {
                    pushUnique(node.parentElement);
                }
                pushUnique(node);
            });
        }
        if (result.length === 0) {
            const infoArea = card.querySelector('.bili-video-card__info--bottom, .bili-video-card__info');
            if (infoArea) {
                const svgs = infoArea.querySelectorAll('svg');
                for (let i = svgs.length - 1; i >= 0; i--) {
                    const svg = svgs[i];
                    if (svg.closest(`.${ACTIONS_CLASS}`) || svg.closest('a')) continue;
                    if (svg.parentElement && svg.parentElement !== infoArea) pushUnique(svg.parentElement);
                    pushUnique(svg);
                    break;
                }
            }
        }
        return result.slice(0, 3);
    }

    function waitForOptionFast(card, wantMuteUp, token, timeoutMs = POPOVER_WAIT_MS) {
        if (token && token.cancelled) return Promise.resolve(null);
        const immediate = findTargetOptionInPopovers(card, wantMuteUp);
        if (immediate) return Promise.resolve(immediate);
        return new Promise((resolve) => {
            let done = false;
            let pollId = null;
            let timeoutId = null;
            const finish = (val) => {
                if (done) return;
                done = true;
                obs.disconnect();
                clearInterval(pollId);
                clearTimeout(timeoutId);
                resolve(val);
            };
            const obs = new MutationObserver(() => {
                if (token && token.cancelled) { finish(null); return; }
                const opt = findTargetOptionInPopovers(card, wantMuteUp);
                if (opt) finish(opt);
            });
            obs.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class'] });
            pollId = setInterval(() => {
                if (token && token.cancelled) { finish(null); return; }
                const opt = findTargetOptionInPopovers(card, wantMuteUp);
                if (opt) finish(opt);
            }, 35);
            timeoutId = setTimeout(() => finish(null), timeoutMs);
        });
    }

    function findNativeUndoButton(card) {
        const root = getCardWrapper(card);
        if (!root || !root.isConnected) return null;
        for (const node of root.querySelectorAll('button, a, span, div')) {
            if (node.children.length <= 1 && UNDO_TEXT_RE.test((node.textContent || '').trim())) return node;
        }
        return null;
    }

    function enqueueStealthDomFallback(card, wantMuteUp) {
        return new Promise((resolve) => {
            domFallbackQueue.push({ card, wantMuteUp, resolve });
            if (!isFallbackQueueRunning) drainFallbackQueue();
        });
    }

    async function drainFallbackQueue() {
        if (isFallbackQueueRunning) return;
        isFallbackQueueRunning = true;
        clearTimeout(stealthClearTimer);
        document.documentElement.classList.add('bili-ult-stealth');
        try {
            while (domFallbackQueue.length > 0) {
                const { card, wantMuteUp, resolve } = domFallbackQueue.shift();
                const token = { cancelled: false };
                let timeoutId = null;
                const ok = await Promise.race([
                    runStealthDomClick(card, wantMuteUp, token),
                    new Promise((r) => { timeoutId = setTimeout(() => { token.cancelled = true; r(false); }, DOM_FALLBACK_TIMEOUT_MS); }),
                ]);
                clearTimeout(timeoutId);
                resolve(Boolean(ok));
            }
        } finally {
            isFallbackQueueRunning = false;
            clearTimeout(stealthClearTimer);
            stealthClearTimer = setTimeout(() => {
                if (!isFallbackQueueRunning && domFallbackQueue.length === 0) {
                    document.documentElement.classList.remove('bili-ult-stealth');
                }
            }, 90);
        }
    }

    async function runStealthDomClick(card, wantMuteUp, token) {
        if (!isHomePage() || !card || !card.isConnected || token.cancelled) return false;
        try {
            dispatchHover(card);
            await sleep(16);
            if (token.cancelled) return false;

            let opt = findTargetOptionInPopovers(card, wantMuteUp);
            if (opt) { safeClick(opt); return true; }

            const triggers = findNativeTriggers(card);
            if (triggers.length === 0 || token.cancelled) return false;

            dispatchHover(triggers[0]);
            opt = await waitForOptionFast(card, wantMuteUp, token, 90);
            if (token.cancelled) return false;
            if (opt) { safeClick(opt); return true; }

            for (const trig of triggers) {
                if (token.cancelled) return false;
                safeClick(trig);
                opt = await waitForOptionFast(card, wantMuteUp, token, triggers.length > 1 ? 210 : POPOVER_WAIT_MS);
                if (token.cancelled) return false;
                if (opt) { safeClick(opt); return true; }
            }
            if (!token.cancelled) safeClick(document.body);
            return false;
        } catch (_) {
            return false;
        }
    }

    // ==================== 7. 双引擎快捷反馈主流程与多步撤销栈 ====================

    function addBlockedUp(mid, name, silent = false) {
        const cleanMid = mid !== undefined && mid !== null && /^[1-9]\d*$/.test(String(mid).trim()) ? String(mid).trim() : '';
        const cleanName = String(name || '').trim();
        const key = normalizeUpKey(cleanMid, cleanName);
        if (!key) return '';
        if (blockedUps.some((x) => x.key === key)) return key;
        blockedUps.unshift({ key, mid: cleanMid, name: cleanName || (cleanMid ? `UID:${cleanMid}` : key) });
        if (blockedUps.length > MAX_BLOCKED_UPS) blockedUps.length = MAX_BLOCKED_UPS;
        persistBlockedUps();
        filterVersion++;
        purgePoolByCurrentRules();
        renderBlacklistUI();
        if (!silent) runDomSweep(true);
        return key;
    }

    function removeBlockedUp(key) {
        blockedUps = blockedUps.filter((x) => x.key !== key);
        persistBlockedUps();
        filterVersion++;
        renderBlacklistUI();
        runDomSweep(true);
    }

    function addBlockedKeyword(kw) {
        const clean = String(kw || '').trim();
        if (!clean) return { ok: false, reason: t('kwErrEmpty') };
        const rm = clean.match(REGEX_LITERAL_RE);
        if (rm) {
            if (rm[1].length > 140) return { ok: false, reason: t('kwErrRegexTooLong') };
            try { new RegExp(rm[1], (rm[2] || '').replace(/[gy]/g, '') || 'i'); }
            catch (_) { return { ok: false, reason: t('kwErrRegexSyntax') }; }
        }
        if (blockedKeywords.some((x) => x.toLowerCase() === clean.toLowerCase())) {
            return { ok: false, reason: t('kwErrDuplicate') };
        }
        blockedKeywords.unshift(clean);
        if (blockedKeywords.length > MAX_BLOCKED_KW) blockedKeywords.length = MAX_BLOCKED_KW;
        persistBlockedKeywords();
        filterVersion++;
        purgePoolByCurrentRules();
        renderBlacklistUI();
        runDomSweep(true);
        return { ok: true };
    }

    function removeBlockedKeyword(kw) {
        blockedKeywords = blockedKeywords.filter((x) => x !== kw);
        persistBlockedKeywords();
        filterVersion++;
        renderBlacklistUI();
        runDomSweep(true);
    }

    function exitAndHideWrapper(wrapper) {
        if (!wrapper || !wrapper.isConnected) return;
        const prevTimer = exitTimerMap.get(wrapper);
        if (prevTimer) clearTimeout(prevTimer);
        wrapper.classList.remove('bili-ult-pending', 'bili-ult-restored');
        wrapper.classList.add('bili-ult-exiting');
        const tid = setTimeout(() => {
            exitTimerMap.delete(wrapper);
            if (!wrapper.isConnected) return;
            if (wrapper.classList.contains('bili-ult-exiting')) {
                wrapper.classList.remove('bili-ult-exiting');
                wrapper.classList.add('bili-ult-dismissed');
            }
        }, 145);
        exitTimerMap.set(wrapper, tid);
    }

    function restoreWrapper(wrapper) {
        if (!wrapper || !wrapper.isConnected) return;
        const prevTimer = exitTimerMap.get(wrapper);
        if (prevTimer) { clearTimeout(prevTimer); exitTimerMap.delete(wrapper); }
        wrapper.classList.remove('bili-ult-pending', 'bili-ult-exiting', 'bili-ult-dismissed', 'bili-ult-hidden');
        wrapper.classList.add('bili-ult-restored');
        setTimeout(() => { if (wrapper.isConnected) wrapper.classList.remove('bili-ult-restored'); }, 240);
    }

    function pushUndoStack(record) {
        undoStack.push(record);
        if (undoStack.length > MAX_UNDO_STACK) undoStack.shift();
        updateUndoBtnState();
    }

    function undoLatestFromStack() {
        for (let i = undoStack.length - 1; i >= 0; i--) {
            if (!undoStack[i].undone) {
                undoRecord(undoStack[i]);
                return true;
            }
        }
        showToast(t('toastNoUndo'), { tone: 'warn', duration: 1600 });
        return false;
    }

    async function undoRecord(record) {
        if (!record || record.undone) return;
        record.undone = true;
        updateUndoBtnState();

        if (record.meta.ckey) {
            dismissedKeys.delete(record.meta.ckey);
            persistDismissedKeys();
        }
        if (record.addedLocalUpKey) removeBlockedUp(record.addedLocalUpKey);

        for (const w of record.affectedWrappers) {
            inFlightWrappers.delete(w);
            restoreWrapper(w);
        }
        if (record.toast) record.toast.close();

        let serverUndone = false;
        if (record.channel === 'api') {
            const r = await callOfficialDislikeApi(record.meta, record.wantMuteUp, true);
            serverUndone = r.ok;
        } else if (record.channel === 'dom' && record.primaryCard && record.primaryCard.isConnected) {
            const nu = findNativeUndoButton(record.primaryCard);
            if (nu) { safeClick(nu); serverUndone = true; }
        }
        showToast(serverUndone ? t('toastUndoneServer') : t('toastUndoneLocal'), { tone: 'success', duration: 2000 });
    }

    async function triggerNativeQuickFeedback(card, btn, wantMuteUp) {
        const wrapper = getCardWrapper(card);
        if (
            !wrapper ||
            btn.classList.contains('is-busy') ||
            wrapper.classList.contains('bili-ult-dismissed') ||
            wrapper.classList.contains('bili-ult-exiting') ||
            wrapper.classList.contains('bili-ult-pending')
        ) {
            return;
        }

        let meta = resolveCardMeta(card);
        const affectedWrappers = [wrapper];

        inFlightWrappers.add(wrapper);
        wrapper.classList.add('bili-ult-pending');
        btn.classList.add('is-busy');

        if (meta.ckey) addDismissedKey(meta.ckey);

        const initLabel = wantMuteUp
            ? (meta.upName ? t('labelMuteUpNamed', { name: meta.upName }) : t('labelMuteUp'))
            : t('labelNotInterested');

        const record = {
            meta,
            wantMuteUp,
            addedLocalUpKey: '',
            primaryCard: card,
            affectedWrappers,
            channel: 'none',
            undone: false,
            toast: null,
        };

        pushUndoStack(record);
        record.toast = showToast(t('toastFeedbackSending', { label: initLabel }), {
            tone: 'normal',
            duration: UNDO_WINDOW_MS,
            onUndo: () => undoRecord(record),
        });

        try {
            if (wantMuteUp && (!meta.mid || meta.mid === '0') && getBiliJct()) {
                meta = await hydrateMissingUpMid(meta);
                record.meta = meta;
            }

            if (wantMuteUp && meta.upKey && !record.undone) {
                if (config.syncMuteUpLocal && !isUpBlocked(meta.mid, meta.upName)) {
                    record.addedLocalUpKey = addBlockedUp(meta.mid, meta.upName, true);
                }
                for (const other of getAllPageCards()) {
                    if (other === card) continue;
                    const ow = getCardWrapper(other);
                    if (!ow || ow.classList.contains('bili-ult-dismissed') || ow.classList.contains('bili-ult-hidden')) continue;
                    const oup = extractUpInfo(other);
                    const sameMid = meta.mid && meta.mid !== '0' && oup.mid === meta.mid;
                    const sameName = meta.upName && oup.name && oup.name.toLowerCase() === meta.upName.toLowerCase();
                    if (sameMid || sameName || (oup.key && oup.key === meta.upKey)) {
                        affectedWrappers.push(ow);
                        inFlightWrappers.add(ow);
                        ow.classList.add('bili-ult-pending');
                    }
                }
            }

            if (record.undone) return;

            const apiRes = await callOfficialDislikeApi(meta, wantMuteUp, false);
            if (record.undone) {
                if (apiRes.ok) callOfficialDislikeApi(meta, wantMuteUp, true).catch(() => {});
                return;
            }

            if (apiRes.ok) {
                record.channel = 'api';
                nativeApiOkCount++;
            } else if (apiRes.code === -101) {
                record.channel = 'unauth';
            } else if (isHomePage()) {
                const domOk = await enqueueStealthDomFallback(card, wantMuteUp);
                if (record.undone) {
                    if (domOk) {
                        await sleep(100);
                        const nu = findNativeUndoButton(card);
                        if (nu) safeClick(nu);
                    }
                    return;
                }
                if (domOk) {
                    record.channel = 'dom';
                    nativeDomOkCount++;
                    await sleep(80);
                } else {
                    record.channel = 'local';
                }
            } else {
                record.channel = 'local';
            }
        } catch (_) {
            record.channel = 'local';
        } finally {
            for (const w of affectedWrappers) inFlightWrappers.delete(w);
            if (btn && btn.isConnected) btn.classList.remove('is-busy');

            if (!record.undone) {
                const finalLabel = wantMuteUp
                    ? (meta.upName ? t('labelMuteUpNamed', { name: meta.upName }) : t('labelMuteUp'))
                    : t('labelNotInterested');

                if (record.channel !== 'dom' || config.autoCollapseMask) {
                    for (const w of affectedWrappers) exitAndHideWrapper(w);
                } else {
                    wrapper.classList.remove('bili-ult-pending');
                    for (const w of affectedWrappers) {
                        if (w !== wrapper) exitAndHideWrapper(w);
                    }
                }

                const extra = affectedWrappers.length > 1 ? t('toastFeedbackExtra', { count: affectedWrappers.length }) : '';
                if (record.toast) {
                    if (record.channel === 'api' || record.channel === 'dom') {
                        record.toast.setText(t('toastFeedbackOfficialOk', { label: finalLabel, extra }), 'success');
                    } else if (record.channel === 'unauth') {
                        record.toast.setText(t('toastFeedbackUnauth', { label: finalLabel, extra }), 'warn');
                    } else {
                        record.toast.setText(t('toastFeedbackLocalOnly', { label: finalLabel, extra }), 'warn');
                    }
                }
                updateBadgeText();
            }
        }
    }

    // ==================== 8. 快捷按钮挂载 + DOM 扫描 + 物理去重终极防线 ====================

    function syncRootClasses() {
        const root = document.documentElement;
        if (!root) return;
        root.classList.toggle('bili-ult-decomm', Boolean(config.decommercialize));
        root.classList.toggle('bili-ult-block-nonvideo', Boolean(config.blockNonVideo));
        root.classList.toggle('bili-ult-hide-carousel', Boolean(config.hideCarousel));
        root.classList.toggle('bili-ult-show-actions', Boolean(config.enableQuickActions));
        root.classList.toggle('bili-ult-dual-btn', Boolean(config.dualButtonMode));
    }

    function createSvgIcon(kind) {
        const NS = 'http://www.w3.org/2000/svg';
        const svg = document.createElementNS(NS, 'svg');
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('width', '12.5');
        svg.setAttribute('height', '12.5');
        svg.setAttribute('fill', 'none');
        svg.setAttribute('stroke', 'currentColor');
        svg.setAttribute('stroke-width', '2.15');
        svg.setAttribute('stroke-linecap', 'round');
        svg.setAttribute('aria-hidden', 'true');

        if (kind === 'up') {
            const c = document.createElementNS(NS, 'circle');
            c.setAttribute('cx', '12'); c.setAttribute('cy', '12'); c.setAttribute('r', '9');
            const l = document.createElementNS(NS, 'line');
            l.setAttribute('x1', '5.6'); l.setAttribute('y1', '5.6'); l.setAttribute('x2', '18.4'); l.setAttribute('y2', '18.4');
            svg.appendChild(c); svg.appendChild(l);
        } else {
            const l1 = document.createElementNS(NS, 'line');
            l1.setAttribute('x1', '6'); l1.setAttribute('y1', '6'); l1.setAttribute('x2', '18'); l1.setAttribute('y2', '18');
            const l2 = document.createElementNS(NS, 'line');
            l2.setAttribute('x1', '18'); l2.setAttribute('y1', '6'); l2.setAttribute('x2', '6'); l2.setAttribute('y2', '18');
            svg.appendChild(l1); svg.appendChild(l2);
        }
        return svg;
    }

    function createActionButtons(card) {
        const wrap = document.createElement('span');
        wrap.className = ACTIONS_CLASS;

        const stopOnly = (e) => {
            e.preventDefault();
            e.stopPropagation();
            e.stopImmediatePropagation();
        };

        const btnContent = document.createElement('button');
        btnContent.type = 'button';
        btnContent.className = 'bili-ult-qbtn bili-ult-qbtn-content';
        btnContent.setAttribute('aria-label', t('qbtnNotInterestedAria'));
        btnContent.title = t('qbtnNotInterestedTitle');
        btnContent.appendChild(createSvgIcon('x'));

        btnContent.addEventListener('pointerdown', stopOnly, true);
        btnContent.addEventListener('mousedown', stopOnly, true);
        btnContent.addEventListener('click', (e) => { stopOnly(e); triggerNativeQuickFeedback(card, btnContent, Boolean(e.shiftKey)); });
        btnContent.addEventListener('contextmenu', (e) => { stopOnly(e); triggerNativeQuickFeedback(card, btnContent, true); });

        const btnUp = document.createElement('button');
        btnUp.type = 'button';
        btnUp.className = 'bili-ult-qbtn bili-ult-qbtn-up';
        btnUp.setAttribute('aria-label', t('qbtnMuteUpAria'));
        btnUp.title = t('qbtnMuteUpTitle');
        btnUp.appendChild(createSvgIcon('up'));

        btnUp.addEventListener('pointerdown', stopOnly, true);
        btnUp.addEventListener('mousedown', stopOnly, true);
        btnUp.addEventListener('click', (e) => { stopOnly(e); triggerNativeQuickFeedback(card, btnUp, true); });

        wrap.appendChild(btnContent);
        wrap.appendChild(btnUp);
        return wrap;
    }

    function refreshInjectedActionLabels() {
        document.querySelectorAll('.bili-ult-qbtn-content').forEach((btn) => {
            btn.setAttribute('aria-label', t('qbtnNotInterestedAria'));
            btn.title = t('qbtnNotInterestedTitle');
        });
        document.querySelectorAll('.bili-ult-qbtn-up').forEach((btn) => {
            btn.setAttribute('aria-label', t('qbtnMuteUpAria'));
            btn.title = t('qbtnMuteUpTitle');
        });
    }

    function mountQuickActions(card) {
        if (!config.enableQuickActions || card.querySelector(`.${ACTIONS_CLASS}`)) return;

        if (card.classList.contains('bili-video-card')) {
            const bottomBar = card.querySelector('.bili-video-card__info--bottom');
            if (!bottomBar) return;
            bottomBar.classList.add('bili-ult-card-row');
            bottomBar.appendChild(createActionButtons(card));
            return;
        }
        if (card.classList.contains('video-page-card-small')) {
            if (!allowVideoPageChildInject) return;
            const playInfo = card.querySelector('.playinfo');
            if (!playInfo) return;
            playInfo.classList.add('bili-ult-side-row');
            playInfo.appendChild(createActionButtons(card));
        }
    }

    function evaluateDomVideoCard(card, isSideCard) {
        const bvid = extractBvid(card);
        const ckey = toCanonicalKey(bvid, '');
        const cached = ckey ? cardMetaMap.get(ckey) : null;
        const up = extractUpInfo(card);
        const upMid = up.mid || cached?.mid || '';
        const upName = up.name || cached?.upName || '';
        const title = extractTitleText(card);

        if (ckey && dismissedKeys.has(ckey)) return { keep: false, ckey, upName, title };

        const iconTextEl = card.querySelector('.bili-video-card__info--icon-text');
        const iconText = iconTextEl ? iconTextEl.textContent.trim() : '';

        const isAd = Boolean(
            card.querySelector(
                '.bili-video-card__info--ad, .bili-video-card__info--creative-ad, .ad-tag, a[href*="cm.bilibili.com"], a[href*="ad.bilibili.com"], a[href*="mall.bilibili.com"], a[href*="show.bilibili.com"], a[href*="/cheese/"]'
            ) ||
            card.classList.contains('video-card-ad-small') ||
            (iconText && AD_REASON_RE.test(iconText))
        );
        if (isAd && config.decommercialize) return { keep: false, ckey, upName, title };

        if (config.blockCharging) {
            const badgeText = card.querySelector('.bili-video-card__info--icon-text, .bili-video-card__mask, .charge-tag, [class*="upower"]')?.textContent || '';
            if (cached?.isCharging || CHARGING_RE.test(badgeText) || card.querySelector('img[alt*="充电"]')) {
                return { keep: false, ckey, upName, title };
            }
        }

        if (isUpBlocked(upMid, upName)) return { keep: false, ckey, upName, title };
        if (matchesBlockedKeyword(title)) return { keep: false, ckey, upName, title };

        if (!config.enabled) return { keep: true, ckey, upName, title };
        if (isSideCard && !config.filterVideoPage) return { keep: true, ckey, upName, title };

        if (config.keepFollowed) {
            if (cached?.isFollowed || iconText.includes('已关注')) return { keep: true, ckey, upName, title };
        }

        if (config.minDuration > 0 || config.maxDuration > 0) {
            let dur = cached?.duration ?? null;
            if (dur === null) {
                const durEl = card.querySelector('.bili-video-card__stats__duration, .duration');
                dur = durEl ? parseDurationSeconds(durEl.textContent) : null;
            }
            if (dur !== null) {
                if (config.minDuration > 0 && dur < config.minDuration) return { keep: false, ckey, upName, title };
                if (config.maxDuration > 0 && dur > config.maxDuration) return { keep: false, ckey, upName, title };
            }
        }

        if (config.minViews > 0) {
            let views = cached?.views ?? null;
            if (views === null) {
                const statEl = isSideCard
                    ? card.querySelector('.playinfo')
                    : (card.querySelector('.bili-video-card__stats--left .bili-video-card__stats--item span') ||
                       card.querySelector('.bili-video-card__stats--item span'));
                views = statEl ? parseViewCount(statEl.textContent) : null;
            }
            if (views !== null && views < config.minViews) return { keep: false, ckey, upName, title };
        }

        return { keep: true, ckey, upName, title };
    }

    function runDomSweep(forceRecheck = false) {
        if (!domInitialized) return;
        syncRootClasses();
        const ver = String(filterVersion);
        let hiddenCount = 0;

        // 每次扫描均以文档顺序建立本页物理去重集合，确保同屏绝对零重复
        const seenKeysInDom = new Set();
        const seenFpsInDom = new Set();

        const processCards = (cards, isSideCard) => {
            for (const card of cards) {
                if (!isSideCard && card.closest('#biliMainHeader, .bili-header, .bili-footer')) continue;
                const wrapper = isSideCard ? card : getCardWrapper(card);
                if (inFlightWrappers.has(wrapper)) continue;

                const curBvid = extractBvid(card);
                const curCkey = toCanonicalKey(curBvid, '');
                const prevKey = wrapper.dataset.biliUltKey || '';
                const keyChanged = Boolean(curCkey && prevKey !== curCkey);

                if (keyChanged) {
                    wrapper.classList.remove(
                        'bili-ult-dismissed',
                        'bili-ult-exiting',
                        'bili-ult-pending',
                        'bili-ult-hidden',
                        'bili-ult-dup-hidden'
                    );
                    delete wrapper.dataset.biliUltDupKey;
                }

                // 若曾标记为该视频的重复卡片且槽位未换新视频，则维持隐藏防止页面跳动
                if (curCkey && wrapper.dataset.biliUltDupKey === curCkey) {
                    wrapper.classList.add('bili-ult-dup-hidden');
                    hiddenCount++;
                    continue;
                }

                let keep = true;
                let upName = '';
                let title = '';

                if (!forceRecheck && !keyChanged && curCkey && card.dataset.biliUltVer === ver) {
                    keep = !wrapper.classList.contains('bili-ult-hidden') && !wrapper.classList.contains('bili-ult-dismissed');
                    if (keep) {
                        upName = extractUpInfo(card).name;
                        title = extractTitleText(card);
                    }
                } else {
                    const res = evaluateDomVideoCard(card, isSideCard);
                    keep = res.keep;
                    upName = res.upName;
                    title = res.title;
                    if (curCkey) {
                        wrapper.dataset.biliUltKey = curCkey;
                        card.dataset.biliUltVer = ver;
                    }
                    wrapper.classList.toggle('bili-ult-hidden', !keep);
                }

                if (!keep || wrapper.classList.contains('bili-ult-dismissed')) {
                    hiddenCount++;
                    continue;
                }

                // 物理 DOM 去重墙（主匹配：av:<aid> 规范主键；辅匹配：同 UP + 同标题）
                const fp = title && upName ? `fp:${upName.toLowerCase()}::${title.toLowerCase()}` : '';
                const isDup = Boolean((curCkey && seenKeysInDom.has(curCkey)) || (fp && seenFpsInDom.has(fp)));

                if (isDup) {
                    if (!wrapper.classList.contains('bili-ult-dup-hidden')) dupBlockedCount++;
                    wrapper.classList.add('bili-ult-dup-hidden');
                    if (curCkey) wrapper.dataset.biliUltDupKey = curCkey;
                    hiddenCount++;
                    continue;
                }

                wrapper.classList.remove('bili-ult-dup-hidden');
                if (curCkey) {
                    seenKeysInDom.add(curCkey);
                    if (!isSideCard) recordSessionShown(curCkey);
                }
                if (fp) seenFpsInDom.add(fp);

                mountQuickActions(card);
            }
        };

        if (isHomePage()) {
            const hideNonVideo = Boolean(config.blockNonVideo);
            document.querySelectorAll(
                '.bili-feed4-layout .floor-single-card, .bili-feed4-layout .bili-live-card, .feed2 .floor-single-card, .feed2 .bili-live-card'
            ).forEach((node) => {
                getCardWrapper(node).classList.toggle('bili-ult-nonvideo-hidden', hideNonVideo);
            });
            processCards(document.querySelectorAll('.bili-video-card'), false);
        } else if (isVideoPage()) {
            processCards(document.querySelectorAll('.right-container .video-page-card-small, #reco_list .video-page-card-small'), true);
        }

        domHiddenCount = hiddenCount;
        updateBadgeText();
    }

    function scheduleDomSweep(forceRecheck = false) {
        if (forceRecheck) pendingForceRecheck = true;
        clearTimeout(domTimer);
        domTimer = setTimeout(() => {
            const force = pendingForceRecheck;
            pendingForceRecheck = false;
            runDomSweep(force);
        }, pendingForceRecheck ? 30 : 110);
    }

    function triggerRollRefresh() {
        const rollBtn = document.querySelector('.feed-roll-btn .roll-btn, .primary-btn.roll-btn, .roll-btn');
        if (rollBtn) { safeClick(rollBtn); return true; }
        return false;
    }

    // ==================== 9. 悬停暂停倒计时毛玻璃 Toast ====================

    function showToast(text, opts = {}) {
        if (!document.body) return null;
        if (!toastHost || !document.contains(toastHost)) {
            toastHost = document.createElement('div');
            toastHost.id = 'bili-ult-toast-host';
            document.body.appendChild(toastHost);
        }
        if (activeToastCtrl) activeToastCtrl.destroyImmediate();

        const { tone = 'normal', duration = 2400, onUndo = null } = opts;
        const bar = document.createElement('div');
        bar.className = `bili-ult-toast bili-ult-tone-${tone}`;
        const msg = document.createElement('span');
        msg.textContent = text;
        bar.appendChild(msg);

        if (typeof onUndo === 'function') {
            const undoBtn = document.createElement('button');
            undoBtn.type = 'button';
            undoBtn.className = 'bili-ult-toast-undo';
            undoBtn.textContent = t('toastUndo');
            undoBtn.title = t('toastUndoTitle');
            undoBtn.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); onUndo(); });
            bar.appendChild(undoBtn);
        }

        const prog = document.createElement('div');
        prog.className = 'bili-ult-toast-prog';
        prog.style.animationDuration = `${duration}ms`;
        bar.appendChild(prog);

        toastHost.appendChild(bar);
        requestAnimationFrame(() => bar.classList.add('show'));

        let closed = false;
        let remaining = duration;
        let startedAt = Date.now();
        let timer = null;

        const close = () => {
            if (closed) return;
            closed = true;
            clearTimeout(timer);
            bar.classList.remove('show');
            setTimeout(() => { if (bar.parentElement === toastHost) bar.remove(); }, 180);
            if (activeToastCtrl === ctrl) activeToastCtrl = null;
        };
        const destroyImmediate = () => {
            if (closed) return;
            closed = true;
            clearTimeout(timer);
            if (bar.parentElement === toastHost) bar.remove();
            if (activeToastCtrl === ctrl) activeToastCtrl = null;
        };
        const arm = (ms) => {
            clearTimeout(timer);
            startedAt = Date.now();
            timer = setTimeout(close, Math.max(120, ms));
        };

        bar.addEventListener('mouseenter', () => {
            if (closed) return;
            clearTimeout(timer);
            remaining = Math.max(250, remaining - (Date.now() - startedAt));
            bar.classList.add('is-paused');
        });
        bar.addEventListener('mouseleave', () => {
            if (closed) return;
            bar.classList.remove('is-paused');
            arm(remaining);
        });
        arm(duration);

        const ctrl = {
            setText(nextText, nextTone) {
                if (closed) return;
                msg.textContent = nextText;
                if (nextTone) {
                    bar.classList.remove('bili-ult-tone-normal', 'bili-ult-tone-success', 'bili-ult-tone-warn', 'bili-ult-tone-error');
                    bar.classList.add(`bili-ult-tone-${nextTone}`);
                }
            },
            close,
            destroyImmediate,
        };
        activeToastCtrl = ctrl;
        return ctrl;
    }

    // ==================== 10. 安全作用域商业级 CSS ====================

    function injectStyles() {
        if (!document.head || document.getElementById('bili-ult-style')) return;
        const style = document.createElement('style');
        style.id = 'bili-ult-style';
        style.textContent = `
            .bili-ult-hidden,
            .bili-ult-nonvideo-hidden,
            .bili-ult-dup-hidden,
            .bili-ult-dismissed { display: none !important; }
            .bili-ult-pending { opacity: 0.42 !important; pointer-events: none !important; transition: opacity 0.12s ease !important; }
            .bili-ult-exiting { opacity: 0 !important; transform: scale(0.95) !important; transition: opacity 0.14s ease, transform 0.14s ease !important; pointer-events: none !important; }
            @keyframes bili-ult-popin { from { opacity: 0; transform: scale(0.96); } to { opacity: 1; transform: scale(1); } }
            .bili-ult-restored { animation: bili-ult-popin 0.22s ease-out; }
            @keyframes bili-ult-spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
            @keyframes bili-ult-pulse { 0%, 100% { opacity: 1; transform: scale(1); } 50% { opacity: 0.48; transform: scale(0.82); } }

            /* 隐形兜底（仅隐藏内容区弹出菜单，绝不碰顶栏） */
            html.bili-ult-stealth .v-popover:not(#biliMainHeader *),
            html.bili-ult-stealth .v-popover-content:not(#biliMainHeader *),
            html.bili-ult-stealth .bili-popover:not(#biliMainHeader *),
            html.bili-ult-stealth [class*="no-interest-popover"],
            html.bili-ult-stealth [class*="dislike-popover"] {
                opacity: 0 !important; transition: none !important; animation: none !important;
            }

            /* 内容区去商业化（绝不触碰顶栏） */
            html.bili-ult-decomm .bili-feed4-layout .bili-video-card:has(.bili-video-card__info--ad),
            html.bili-ult-decomm .bili-feed4-layout .feed-card:has(.bili-video-card__info--ad),
            html.bili-ult-decomm .bili-feed4-layout .feed-card:has(.bili-video-card__info--creative-ad),
            html.bili-ult-decomm .bili-feed4-layout .feed-card:has(a[href*="cm.bilibili.com"]),
            html.bili-ult-decomm .bili-feed4-layout .bili-feed-card:has(.bili-video-card__info--ad),
            html.bili-ult-decomm .bili-feed4-layout .bili-feed-card:has(a[href*="cm.bilibili.com"]),
            html.bili-ult-decomm .feed2 .feed-card:has(.bili-video-card__info--ad),
            html.bili-ult-decomm .feed2 .feed-card:has(a[href*="cm.bilibili.com"]),
            html.bili-ult-decomm .right-container .video-page-special-card-small,
            html.bili-ult-decomm .right-container .video-page-operator-card-small,
            html.bili-ult-decomm .right-container .video-page-game-card-small,
            html.bili-ult-decomm .right-container .video-card-ad-small,
            html.bili-ult-decomm .right-container .ad-report,
            html.bili-ult-decomm .right-container .slide-ad-exp,
            html.bili-ult-decomm .right-container .video-ad-creative-card,
            html.bili-ult-decomm .right-container .ad-floor-exp,
            html.bili-ult-decomm .right-container .pop-live-small-mode,
            html.bili-ult-decomm .right-container #right-bottom-banner,
            html.bili-ult-decomm .right-container .eva-banner,
            html.bili-ult-decomm .right-container .activity-m-v1,
            html.bili-ult-decomm .right-container .vcd,
            html.bili-ult-decomm #reco_list .video-page-special-card-small,
            html.bili-ult-decomm #reco_list .video-page-operator-card-small,
            html.bili-ult-decomm #reco_list .video-page-game-card-small,
            html.bili-ult-decomm #reco_list .video-card-ad-small { display: none !important; }

            html.bili-ult-block-nonvideo .bili-feed4-layout .floor-single-card,
            html.bili-ult-block-nonvideo .bili-feed4-layout .bili-live-card,
            html.bili-ult-block-nonvideo .bili-feed4-layout .feed-card:has(.floor-single-card),
            html.bili-ult-block-nonvideo .bili-feed4-layout .feed-card:has(.bili-live-card),
            html.bili-ult-block-nonvideo .bili-feed4-layout .bili-feed-card:has(.floor-single-card),
            html.bili-ult-block-nonvideo .bili-feed4-layout .bili-feed-card:has(.bili-live-card),
            html.bili-ult-block-nonvideo .feed2 .floor-single-card,
            html.bili-ult-block-nonvideo .feed2 .bili-live-card,
            html.bili-ult-block-nonvideo .feed2 .feed-card:has(.floor-single-card),
            html.bili-ult-block-nonvideo .feed2 .feed-card:has(.bili-live-card) { display: none !important; }

            html.bili-ult-hide-carousel .bili-feed4-layout .recommended-swipe,
            html.bili-ult-hide-carousel .feed2 .recommended-swipe { display: none !important; }

            /* 视频卡片底部信息行与双快捷按钮 */
            .bili-video-card__info--bottom.bili-ult-card-row { display: flex !important; align-items: center !important; flex-wrap: nowrap !important; min-width: 0 !important; }
            .bili-video-card__info--bottom.bili-ult-card-row .bili-video-card__info--owner { min-width: 0 !important; overflow: hidden !important; flex: 0 1 auto !important; }
            .video-page-card-small .playinfo.bili-ult-side-row { display: flex !important; align-items: center !important; flex-wrap: nowrap !important; }

            .${ACTIONS_CLASS} { display: none !important; align-items: center !important; gap: 4px !important; margin-left: 6px !important; flex-shrink: 0 !important; position: relative !important; z-index: 10 !important; }
            html.bili-ult-show-actions .${ACTIONS_CLASS} { display: inline-flex !important; }
            .bili-ult-qbtn {
                display: inline-flex !important; align-items: center !important; justify-content: center !important;
                width: 19px !important; height: 19px !important; padding: 0 !important;
                border: 1px solid rgba(148, 153, 160, 0.26) !important; border-radius: 50% !important;
                background: transparent !important; color: var(--text3, #9499A0) !important;
                cursor: pointer !important; flex-shrink: 0 !important; opacity: 0.72;
                transition: color 0.14s, border-color 0.14s, background-color 0.14s, opacity 0.14s, transform 0.1s, box-shadow 0.14s !important;
                user-select: none !important; outline: none !important;
            }
            html:not(.bili-ult-dual-btn) .bili-ult-qbtn-up { display: none !important; }
            .bili-video-card:hover .bili-ult-qbtn, .video-page-card-small:hover .bili-ult-qbtn { opacity: 0.94; }
            .bili-ult-qbtn-content:hover { opacity: 1 !important; color: #FB7299 !important; border-color: #FB7299 !important; background: rgba(251, 114, 153, 0.14) !important; box-shadow: 0 0 0 2px rgba(251, 114, 153, 0.12) !important; }
            .bili-ult-qbtn-up:hover { opacity: 1 !important; color: #ef4444 !important; border-color: #ef4444 !important; background: rgba(239, 68, 68, 0.14) !important; box-shadow: 0 0 0 2px rgba(239, 68, 68, 0.12) !important; }
            .bili-ult-qbtn:active { transform: scale(0.86) !important; }
            .bili-ult-qbtn.is-busy { pointer-events: none !important; color: #FB7299 !important; border-color: #FB7299 !important; animation: bili-ult-spin 0.6s linear infinite !important; }

            /* 悬浮胶囊 + 四象限自适应绝对定位三标签面板 */
            #bili-ult-root {
                position: fixed; left: 18px; bottom: 18px; z-index: 2147483647;
                font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
                font-size: 12.5px; color: #f3f4f6; display: inline-block; box-sizing: border-box;
            }
            #bili-ult-root *, #bili-ult-root *::before, #bili-ult-root *::after { box-sizing: border-box; }
            #bili-ult-badge {
                display: inline-flex; align-items: center; gap: 7px; padding: 6.5px 13px;
                background: rgba(20, 21, 26, 0.92); border: 1px solid rgba(255, 255, 255, 0.15); border-radius: 999px;
                cursor: pointer; box-shadow: 0 6px 20px rgba(0, 0, 0, 0.36);
                backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px);
                user-select: none; white-space: nowrap; transition: border-color 0.18s, background 0.18s, transform 0.12s; touch-action: none;
            }
            #bili-ult-badge:hover { border-color: rgba(251, 114, 153, 0.85); background: rgba(28, 30, 38, 0.98); }
            #bili-ult-badge:active { transform: scale(0.97); }
            #bili-ult-badge .bili-ult-dot { width: 7px; height: 7px; border-radius: 50%; background: #fb7299; box-shadow: 0 0 6px rgba(251, 114, 153, 0.6); flex-shrink: 0; }
            #bili-ult-badge.disabled .bili-ult-dot { background: #6b7280; box-shadow: none; }
            #bili-ult-badge.cooling .bili-ult-dot { background: #f59e0b; box-shadow: 0 0 7px rgba(245, 158, 11, 0.7); }
            #bili-ult-badge.refilling .bili-ult-dot { background: #38bdf8; box-shadow: 0 0 8px #38bdf8; animation: bili-ult-pulse 0.9s ease-in-out infinite; }

            @keyframes bili-ult-panel-in-up { from { opacity: 0; transform: translateY(8px) scale(0.97); } to { opacity: 1; transform: translateY(0) scale(1); } }
            @keyframes bili-ult-panel-in-down { from { opacity: 0; transform: translateY(-8px) scale(0.97); } to { opacity: 1; transform: translateY(0) scale(1); } }

            #bili-ult-panel {
                position: absolute; left: 0; bottom: calc(100% + 9px);
                width: 348px; max-width: calc(100vw - 24px); max-height: calc(100vh - 96px); overflow-y: auto;
                padding: 14px; background: rgba(20, 21, 26, 0.97); border: 1px solid rgba(255, 255, 255, 0.14); border-radius: 14px;
                box-shadow: 0 18px 44px rgba(0, 0, 0, 0.58), 0 0 0 1px rgba(255, 255, 255, 0.04) inset;
                backdrop-filter: blur(18px); -webkit-backdrop-filter: blur(18px); display: none;
            }
            #bili-ult-root.align-right #bili-ult-panel { left: auto; right: 0; }
            #bili-ult-root.open-down #bili-ult-panel { bottom: auto; top: calc(100% + 9px); }
            #bili-ult-panel.open { display: block; animation: bili-ult-panel-in-up 0.16s ease-out both; }
            #bili-ult-root.open-down #bili-ult-panel.open { animation: bili-ult-panel-in-down 0.16s ease-out both; }
            #bili-ult-panel::-webkit-scrollbar { width: 5px; }
            #bili-ult-panel::-webkit-scrollbar-thumb { background: rgba(255, 255, 255, 0.16); border-radius: 999px; }

            .bili-ult-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; }
            .bili-ult-title-group { display: flex; align-items: center; gap: 7px; font-weight: 600; font-size: 13.5px; color: #fff; }
            .bili-ult-ver { font-size: 10px; font-weight: 600; padding: 1.5px 6px; border-radius: 999px; background: rgba(251, 114, 153, 0.18); color: #fda4af; border: 1px solid rgba(251, 114, 153, 0.34); }
            .bili-ult-close { width: 24px; height: 24px; border: none; border-radius: 6px; background: transparent; color: #9ca3af; font-size: 17px; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; transition: background 0.14s, color 0.14s; }
            .bili-ult-close:hover { background: rgba(255, 255, 255, 0.08); color: #fff; }

            .bili-ult-tabs { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4px; margin-bottom: 12px; padding: 3px; border-radius: 9px; background: rgba(255, 255, 255, 0.06); }
            .bili-ult-tab { padding: 5.5px 4px; border: none; border-radius: 7px; background: transparent; color: #9ca3af; font-size: 12px; font-weight: 500; cursor: pointer; white-space: nowrap; transition: all 0.14s; }
            .bili-ult-tab:hover { color: #e5e7eb; }
            .bili-ult-tab.active { background: rgba(255, 255, 255, 0.14); color: #fff; box-shadow: 0 1px 4px rgba(0, 0, 0, 0.25); }

            .bili-ult-pane { display: none; }
            .bili-ult-pane.active { display: block; }
            .bili-ult-field-row { margin-bottom: 10px; }
            .bili-ult-label-row { display: flex; align-items: center; justify-content: space-between; margin-bottom: 5px; }
            .bili-ult-label { display: block; color: #9ca3af; font-size: 11.5px; }
            .bili-ult-count-pill { font-size: 10.5px; padding: 0.5px 6px; border-radius: 999px; background: rgba(255, 255, 255, 0.08); color: #d1d5db; }
            .bili-ult-input-group { display: flex; gap: 6px; }
            .bili-ult-number-wrap { display: flex; flex: 1; min-width: 0; border-radius: 7px; border: 1px solid rgba(255, 255, 255, 0.16); background: rgba(12, 13, 17, 0.9); overflow: hidden; transition: border-color 0.15s; }
            .bili-ult-number-wrap:focus-within { border-color: #fb7299; }
            .bili-ult-text-input { flex: 1; min-width: 0; padding: 5.5px 8px; border: none; background: transparent; color: #fff; outline: none; font-size: 12.5px; }
            .bili-ult-text-input::placeholder { color: #6b7280; }
            #bili-ult-unit { padding: 0 7px; border: none; border-left: 1px solid rgba(255, 255, 255, 0.14); background: rgba(255, 255, 255, 0.06); color: #fff; outline: none; font-size: 12px; cursor: pointer; }
            #bili-ult-unit option { background: #18191c; color: #fff; }
            .bili-ult-btn { padding: 5.5px 12px; border: none; border-radius: 7px; background: #fb7299; color: #fff; font-weight: 500; font-size: 12px; cursor: pointer; white-space: nowrap; transition: background 0.14s, transform 0.1s; }
            .bili-ult-btn:hover { background: #fc8bab; }
            .bili-ult-btn:active { transform: scale(0.96); }
            .bili-ult-seg-5 { display: grid; grid-template-columns: repeat(5, 1fr); gap: 5px; }
            .bili-ult-seg-3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 5px; }
            .bili-ult-seg-btn { padding: 4.5px 2px; border-radius: 7px; border: 1px solid rgba(255, 255, 255, 0.13); background: rgba(255, 255, 255, 0.04); color: #d1d5db; font-size: 11.5px; cursor: pointer; transition: all 0.14s; }
            .bili-ult-seg-btn:hover { border-color: #fb7299; color: #fff; }
            .bili-ult-seg-btn.active { background: #fb7299; border-color: #fb7299; color: #fff; font-weight: 600; }
            .bili-ult-presets { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 6px; }
            .bili-ult-preset { padding: 2.5px 8.5px; border-radius: 5px; border: 1px solid rgba(255, 255, 255, 0.13); background: rgba(255, 255, 255, 0.05); color: #d1d5db; font-size: 11.5px; cursor: pointer; transition: all 0.14s; }
            .bili-ult-preset:hover { border-color: #fb7299; color: #fff; background: rgba(251, 114, 153, 0.14); }
            .bili-ult-actions { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
            .bili-ult-actions-3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
            .bili-ult-btn-ghost { padding: 6px 8px; border-radius: 7px; border: 1px solid rgba(255, 255, 255, 0.14); background: rgba(255, 255, 255, 0.05); color: #e5e7eb; font-size: 11.5px; cursor: pointer; transition: all 0.14s; white-space: nowrap; }
            .bili-ult-btn-ghost:hover:not(:disabled) { border-color: #fb7299; color: #fff; background: rgba(251, 114, 153, 0.1); }
            .bili-ult-btn-ghost:disabled { opacity: 0.45; cursor: not-allowed; }
            .bili-ult-btn-danger:hover:not(:disabled) { border-color: #ef4444; color: #fca5a5; background: rgba(239, 68, 68, 0.12); }

            .bili-ult-switch-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 4.5px 0; cursor: pointer; user-select: none; color: #e5e7eb; font-size: 12px; }
            .bili-ult-switch-row.is-master { padding: 7px 9px; margin-bottom: 10px; border-radius: 9px; background: rgba(251, 114, 153, 0.09); border: 1px solid rgba(251, 114, 153, 0.24); font-weight: 500; color: #fff; }
            .bili-ult-switch-sub { display: block; font-size: 10.5px; color: #9ca3af; font-weight: 400; margin-top: 1px; }
            .bili-ult-switch { position: relative; width: 32px; height: 18px; flex-shrink: 0; }
            .bili-ult-switch input { position: absolute; opacity: 0; width: 0; height: 0; }
            .bili-ult-slider { position: absolute; inset: 0; border-radius: 999px; background: rgba(255, 255, 255, 0.18); transition: background 0.16s ease; }
            .bili-ult-slider::before { content: ""; position: absolute; left: 2px; top: 2px; width: 14px; height: 14px; border-radius: 50%; background: #fff; box-shadow: 0 1px 3px rgba(0, 0, 0, 0.35); transition: transform 0.16s ease; }
            .bili-ult-switch input:checked + .bili-ult-slider { background: #fb7299; }
            .bili-ult-switch input:checked + .bili-ult-slider::before { transform: translateX(14px); }
            .bili-ult-divider { height: 1px; background: rgba(255, 255, 255, 0.09); margin: 8px 0; }

            .bili-ult-chips { max-height: 82px; overflow-y: auto; display: flex; flex-wrap: wrap; gap: 5px; padding: 6px; border-radius: 7px; background: rgba(255, 255, 255, 0.035); border: 1px solid rgba(255, 255, 255, 0.08); }
            .bili-ult-chips::-webkit-scrollbar { width: 4px; }
            .bili-ult-chips::-webkit-scrollbar-thumb { background: rgba(255, 255, 255, 0.16); border-radius: 999px; }
            .bili-ult-chip { display: inline-flex; align-items: center; padding: 2px 7.5px; border-radius: 999px; background: rgba(251, 114, 153, 0.15); border: 1px solid rgba(251, 114, 153, 0.35); color: #fbcfe8; font-size: 11px; cursor: pointer; transition: background 0.14s, color 0.14s; }
            .bili-ult-chip.is-regex { background: rgba(56, 189, 248, 0.14); border-color: rgba(56, 189, 248, 0.36); color: #bae6fd; }
            .bili-ult-chip:hover { background: rgba(251, 114, 153, 0.34); color: #fff; }
            .bili-ult-empty { color: #71717a; font-size: 11px; line-height: 1.4; }

            .bili-ult-diag { margin-top: 10px; padding-top: 8px; border-top: 1px solid rgba(255, 255, 255, 0.09); color: #9ca3af; font-size: 11px; line-height: 1.5; display: flex; flex-wrap: wrap; gap: 4px 8px; }
            .bili-ult-stat-item { white-space: nowrap; }
            .bili-ult-stat-val { color: #e5e7eb; font-weight: 500; }

            #bili-ult-toast-host { position: fixed; left: 50%; bottom: 26px; transform: translateX(-50%); z-index: 2147483647; pointer-events: none; }
            @keyframes bili-ult-shrink { from { transform: scaleX(1); } to { transform: scaleX(0); } }
            .bili-ult-toast {
                position: relative; display: inline-flex; align-items: center; gap: 12px; padding: 9.5px 15px 11.5px;
                max-width: calc(100vw - 32px);
                border-radius: 11px; overflow: hidden; background: rgba(20, 21, 26, 0.95); border: 1px solid rgba(255, 255, 255, 0.16);
                color: #f3f4f6; font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
                font-size: 13px; line-height: 1.3; box-shadow: 0 12px 30px rgba(0, 0, 0, 0.52);
                backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px);
                pointer-events: auto; opacity: 0; transform: translateY(10px) scale(0.98);
                transition: opacity 0.18s ease, transform 0.18s ease; white-space: normal;
            }
            .bili-ult-toast.show { opacity: 1; transform: translateY(0) scale(1); }
            .bili-ult-toast.bili-ult-tone-success { border-color: rgba(52, 211, 153, 0.36); }
            .bili-ult-toast.bili-ult-tone-warn { border-color: rgba(250, 204, 21, 0.42); color: #fde68a; }
            .bili-ult-toast.bili-ult-tone-error { border-color: rgba(248, 113, 113, 0.46); color: #fecaca; }
            .bili-ult-toast-undo { padding: 3px 10px; border: none; border-radius: 6px; background: rgba(251, 114, 153, 0.22); color: #fda4af; font-size: 12.5px; font-weight: 600; cursor: pointer; flex-shrink: 0; white-space: nowrap; transition: background 0.14s, color 0.14s; }
            .bili-ult-toast-undo:hover { background: rgba(251, 114, 153, 0.38); color: #fff; }
            .bili-ult-toast-prog { position: absolute; left: 0; right: 0; bottom: 0; height: 2.5px; background: linear-gradient(90deg, #FB7299, #f472b6); transform-origin: left center; animation-name: bili-ult-shrink; animation-timing-function: linear; animation-fill-mode: forwards; }
            .bili-ult-toast.is-paused .bili-ult-toast-prog { animation-play-state: paused; }
            .bili-ult-toast.bili-ult-tone-success .bili-ult-toast-prog { background: linear-gradient(90deg, #34d399, #10b981); }
            .bili-ult-toast.bili-ult-tone-warn .bili-ult-toast-prog { background: #facc15; }
            .bili-ult-toast.bili-ult-tone-error .bili-ult-toast-prog { background: #f87171; }
        `;
        document.head.appendChild(style);
        syncRootClasses();
    }

    // ==================== 11. 商业级可拖拽三标签控制面板 ====================

    function el(tag, attrs = {}, children = []) {
        const node = document.createElement(tag);
        for (const [k, v] of Object.entries(attrs)) {
            if (k === 'className') node.className = v;
            else if (k === 'textContent') node.textContent = v;
            else if (k === 'style' && typeof v === 'object') Object.assign(node.style, v);
            else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2).toLowerCase(), v);
            else if (v !== null && v !== undefined && v !== false) node.setAttribute(k, v === true ? '' : String(v));
        }
        for (const c of children) {
            if (typeof c === 'string') node.appendChild(document.createTextNode(c));
            else if (c) node.appendChild(c);
        }
        return node;
    }

    function makeSwitchRow(labelText, subText, checkboxEl, isMaster = false) {
        return el('label', { className: isMaster ? 'bili-ult-switch-row is-master' : 'bili-ult-switch-row' }, [
            el('span', {}, [
                el('span', { textContent: labelText }),
                subText ? el('span', { className: 'bili-ult-switch-sub', textContent: subText }) : null,
            ]),
            el('span', { className: 'bili-ult-switch' }, [checkboxEl, el('span', { className: 'bili-ult-slider' })]),
        ]);
    }

    function updateUndoBtnState() {
        if (!uiRefs || !uiRefs.undoLastBtn) return;
        const avail = undoStack.filter((r) => !r.undone).length;
        uiRefs.undoLastBtn.disabled = avail === 0;
        uiRefs.undoLastBtn.textContent = avail > 0 ? t('btnUndoCount', { count: avail }) : t('btnUndo');
    }

    function renderBlacklistUI() {
        if (!uiRefs) return;
        const { kwBox, upBox, kwCount, upCount } = uiRefs;
        if (kwCount) kwCount.textContent = `${blockedKeywords.length}`;
        if (upCount) upCount.textContent = `${blockedUps.length}`;

        while (kwBox.firstChild) kwBox.removeChild(kwBox.firstChild);
        if (blockedKeywords.length === 0) {
            kwBox.appendChild(el('span', { className: 'bili-ult-empty', textContent: t('kwEmpty') }));
        } else {
            for (const kw of blockedKeywords) {
                const isRegex = REGEX_LITERAL_RE.test(kw);
                kwBox.appendChild(el('span', {
                    className: isRegex ? 'bili-ult-chip is-regex' : 'bili-ult-chip',
                    title: isRegex ? t('kwChipTitleRegex') : t('kwChipTitleText'),
                    textContent: `${kw} ×`,
                    onClick: () => removeBlockedKeyword(kw),
                }));
            }
        }

        while (upBox.firstChild) upBox.removeChild(upBox.firstChild);
        const q = upSearchQuery.trim().toLowerCase();
        const filteredUps = q ? blockedUps.filter((u) => u.name.toLowerCase().includes(q) || u.mid.includes(q)) : blockedUps;

        if (blockedUps.length === 0) {
            upBox.appendChild(el('span', { className: 'bili-ult-empty', textContent: t('upEmpty') }));
        } else if (filteredUps.length === 0) {
            upBox.appendChild(el('span', { className: 'bili-ult-empty', textContent: t('upNoMatch') }));
        } else {
            const limit = Math.min(filteredUps.length, 120);
            for (let i = 0; i < limit; i++) {
                const u = filteredUps[i];
                upBox.appendChild(el('span', {
                    className: 'bili-ult-chip',
                    title: u.mid ? t('upChipTitleWithUid', { mid: u.mid }) : t('upChipTitleNoUid'),
                    textContent: `${u.name} ×`,
                    onClick: () => removeBlockedUp(u.key),
                }));
            }
            if (filteredUps.length > limit) {
                upBox.appendChild(el('span', { className: 'bili-ult-empty', textContent: t('upMoreHidden', { count: filteredUps.length - limit }) }));
            }
        }
    }

    function syncPanelControls() {
        if (!uiRefs) return;
        uiRefs.enabledCheck.checked = config.enabled;
        uiRefs.followCheck.checked = config.keepFollowed;
        uiRefs.videoPageCheck.checked = config.filterVideoPage;
        uiRefs.decommCheck.checked = config.decommercialize;
        uiRefs.nonVideoCheck.checked = config.blockNonVideo;
        uiRefs.chargingCheck.checked = config.blockCharging;
        uiRefs.carouselCheck.checked = config.hideCarousel;
        uiRefs.quickActionsCheck.checked = config.enableQuickActions;
        uiRefs.dualBtnCheck.checked = config.dualButtonMode;
        uiRefs.syncUpLocalCheck.checked = config.syncMuteUpLocal;
        uiRefs.collapseMaskCheck.checked = config.autoCollapseMask;
        uiRefs.unitSelect.value = String(config.unit);
        uiRefs.input.value = String(toInputNumber(config.minViews, config.unit));
        uiRefs.minDurBtns.forEach((b) => b.classList.toggle('active', Number(b.dataset.sec) === config.minDuration));
        uiRefs.maxDurBtns.forEach((b) => b.classList.toggle('active', Number(b.dataset.sec) === config.maxDuration));
        if (uiRefs.langBtns) {
            uiRefs.langBtns.forEach((b) => b.classList.toggle('active', b.dataset.lang === config.uiLang));
        }
        if (uiRefs.langStatusPill) {
            const resolved = resolveUiLocale();
            uiRefs.langStatusPill.textContent = config.uiLang === 'auto'
                ? t(resolved === 'zh' ? 'langActiveAutoZh' : 'langActiveAutoEn')
                : t(resolved === 'zh' ? 'langActiveZh' : 'langActiveEn');
        }
        updateUndoBtnState();
    }

    function updateBadgeText() {
        if (!uiRefs) return;
        const { badge, badgeText, diagText } = uiRefs;
        const isRefilling = activeRefillCount > 0;
        const coolingMs = Math.max(0, rateLimitUntil - Date.now());
        const cooling = coolingMs > 0;

        badge.classList.toggle('disabled', !config.enabled && !config.decommercialize);
        badge.classList.toggle('refilling', isRefilling);
        badge.classList.toggle('cooling', !isRefilling && cooling);

        const totalFiltered = apiFilteredCount + domHiddenCount;
        if (!config.enabled) {
            badgeText.textContent = config.decommercialize
                ? t('badgePurifyOnly', { dup: dupBlockedCount, ad: adBlockedCount })
                : t('badgeDisabled');
        } else if (isRefilling) {
            badgeText.textContent = t('badgeRefilling', { views: formatViews(config.minViews) });
        } else {
            const parts = [config.minViews > 0 ? t('badgeMinViews', { views: formatViews(config.minViews) }) : t('badgeAnyViews')];
            if (config.minDuration > 0) parts.push(formatDurationShort(config.minDuration, '≥'));
            if (config.maxDuration > 0) parts.push(formatDurationShort(config.maxDuration, '≤'));
            parts.push(t('badgeFiltered', { count: totalFiltered }));
            if (dupBlockedCount > 0) parts.push(t('badgeDups', { count: dupBlockedCount }));
            if (cooling) parts.push(t('badgeCooling', { sec: Math.ceil(coolingMs / 1000) }));
            badgeText.textContent = parts.join(' · ');
        }

        if (diagText) {
            while (diagText.firstChild) diagText.removeChild(diagText.firstChild);
            const items = [
                [t('diagDedup'), String(dupBlockedCount)],
                [t('diagWbiRefill'), String(wbiSignedRefillCount)],
                [t('diagPool'), String(qualifiedPool.length)],
                [t('diagNativeApi'), String(nativeApiOkCount)],
                [t('diagAdChargeNonVid'), `${adBlockedCount}/${chargingBlockedCount}/${nonVideoBlockedCount}`],
                [t('diagShortcuts'), 'Alt+B / Alt+Z'],
            ];
            for (const [k, v] of items) {
                diagText.appendChild(el('span', { className: 'bili-ult-stat-item' }, [
                    `${k} `,
                    el('span', { className: 'bili-ult-stat-val', textContent: v }),
                ]));
            }
        }
    }

    function updatePanelDirection() {
        if (!uiRefs) return;
        const { root, badge } = uiRefs;
        const r = badge.getBoundingClientRect();
        root.classList.toggle('align-right', r.left + 356 > window.innerWidth && r.right >= 356);
        root.classList.toggle('open-down', r.top < 460 && (window.innerHeight - r.bottom) > r.top);
    }

    function clampDockPosition() {
        if (!uiRefs || !uiRefs.root || !uiRefs.badge) return;
        const { root, badge } = uiRefs;
        const r = badge.getBoundingClientRect();
        const curLeft = parseFloat(root.style.left);
        const curBottom = parseFloat(root.style.bottom);
        if (!Number.isFinite(curLeft) || !Number.isFinite(curBottom)) return;
        const maxLeft = Math.max(8, window.innerWidth - Math.max(120, r.width) - 8);
        const maxBottom = Math.max(8, window.innerHeight - Math.max(36, r.height) - 8);
        root.style.left = `${Math.round(Math.max(8, Math.min(maxLeft, curLeft)))}px`;
        root.style.bottom = `${Math.round(Math.max(8, Math.min(maxBottom, curBottom)))}px`;
    }

    function resetDockPosition() {
        if (uiRefs && uiRefs.root) {
            uiRefs.root.style.left = '18px';
            uiRefs.root.style.bottom = '18px';
            updatePanelDirection();
        }
        try { GM_setValue(KEY_DOCK, JSON.stringify({ left: 18, bottom: 18 })); } catch (_) {}
        showToast(t('toastDockReset'), { tone: 'success', duration: 1800 });
    }

    function openPanel() {
        if (!domInitialized) return;
        if (!uiRefs) createUI();
        if (!uiRefs) return;
        syncPanelControls();
        renderBlacklistUI();
        updatePanelDirection();
        uiRefs.panel.classList.add('open');
        if (activeTab === 'filter') { uiRefs.input.focus(); uiRefs.input.select(); }
    }

    function closePanel() {
        if (uiRefs && uiRefs.panel) uiRefs.panel.classList.remove('open');
    }

    function applySavedDockPos(root) {
        try {
            const raw = gmReadFirst([KEY_DOCK, 'bili_ult6_dockPos', 'bili_ult5_dockPos', 'bili_ult4_dockPos'], '');
            if (!raw) return;
            const pos = typeof raw === 'string' ? JSON.parse(raw) : raw;
            if (typeof pos.left === 'number' && typeof pos.bottom === 'number') {
                root.style.left = `${Math.max(8, Math.min(window.innerWidth - 150, pos.left))}px`;
                root.style.bottom = `${Math.max(8, Math.min(window.innerHeight - 52, pos.bottom))}px`;
            }
        } catch (_) {}
    }

    function bindDrag(root, badge, onClick) {
        let dragging = false;
        let moved = false;
        let sx = 0; let sy = 0; let sl = 18; let sb = 18;

        const finishDrag = (e, triggerClick) => {
            if (!dragging) return;
            dragging = false;
            try { badge.releasePointerCapture(e.pointerId); } catch (_) {}
            if (moved) {
                const r = root.getBoundingClientRect();
                try { GM_setValue(KEY_DOCK, JSON.stringify({ left: Math.round(r.left), bottom: Math.round(window.innerHeight - r.bottom) })); } catch (_) {}
                updatePanelDirection();
            } else if (triggerClick) {
                onClick();
            }
        };

        badge.addEventListener('pointerdown', (e) => {
            if (e.button !== 0) return;
            dragging = true; moved = false; sx = e.clientX; sy = e.clientY;
            const r = root.getBoundingClientRect();
            sl = r.left; sb = window.innerHeight - r.bottom;
            try { badge.setPointerCapture(e.pointerId); } catch (_) {}
        });
        badge.addEventListener('pointermove', (e) => {
            if (!dragging) return;
            const dx = e.clientX - sx; const dy = e.clientY - sy;
            if (!moved && Math.hypot(dx, dy) < 5) return;
            moved = true;
            root.style.left = `${Math.max(8, Math.min(window.innerWidth - 150, Math.round(sl + dx)))}px`;
            root.style.bottom = `${Math.max(8, Math.min(window.innerHeight - 52, Math.round(sb - dy)))}px`;
        });
        badge.addEventListener('pointerup', (e) => finishDrag(e, true));
        badge.addEventListener('pointercancel', (e) => finishDrag(e, false));
    }

    function clearDedupAndPool() {
        sessionShownKeys.clear();
        recentShownAids.length = 0;
        recentShownAidSet.clear();
        qualifiedPool.length = 0;
        qualifiedPoolKeys.clear();
        rateLimitUntil = 0;
        rateLimitStreak = 0;
        document.querySelectorAll('.bili-ult-dup-hidden').forEach((n) => {
            n.classList.remove('bili-ult-dup-hidden');
            delete n.dataset.biliUltDupKey;
        });
        runDomSweep(true);
        updateBadgeText();
        showToast(t('toastPoolCleared'), { tone: 'success', duration: 1800 });
    }

    function clearDismissedHistory() {
        dismissedKeys.clear();
        persistDismissedKeys();
        document.querySelectorAll('.bili-ult-dismissed').forEach((n) => n.classList.remove('bili-ult-dismissed'));
        runDomSweep(true);
        showToast(t('toastDismissedCleared'), { tone: 'success', duration: 1900 });
    }

    function exportBackupJson() {
        const payload = {
            app: 'bilibili-ultimate-purifier',
            version: VERSION,
            exportedAt: new Date().toISOString(),
            config,
            blockedUps,
            blockedKeywords,
        };
        const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = t('backupFilename', { date: new Date().toISOString().slice(0, 10).replace(/-/g, '') });
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        showToast(t('toastExportOk'), { tone: 'success', duration: 2200 });
    }

    function importBackupJsonFile(file) {
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
            try {
                const parsed = JSON.parse(String(reader.result || ''));
                if (!parsed || typeof parsed !== 'object') throw new Error('invalid');
                const prevUiLang = config.uiLang;
                const prevLocale = resolveUiLocale();
                if (parsed.config && typeof parsed.config === 'object') {
                    const incoming = parsed.config.uiLang === undefined ? { ...parsed.config, uiLang: config.uiLang } : parsed.config;
                    config = sanitizeConfig(incoming);
                    persistConfig();
                }
                if (Array.isArray(parsed.blockedUps)) { blockedUps = sanitizeBlockedUps(parsed.blockedUps); persistBlockedUps(); }
                if (Array.isArray(parsed.blockedKeywords)) { blockedKeywords = sanitizeBlockedKeywords(parsed.blockedKeywords); persistBlockedKeywords(); }
                const langChanged = config.uiLang !== prevUiLang || resolveUiLocale() !== prevLocale;
                filterVersion++;
                purgePoolByCurrentRules();
                if (langChanged) refreshUiForLocaleChange();
                syncRootClasses();
                syncPanelControls();
                renderBlacklistUI();
                runDomSweep(true);
                updateBadgeText();
                showToast(t('toastImportOk', { ups: blockedUps.length, kws: blockedKeywords.length }), { tone: 'success', duration: 2600 });
            } catch (_) {
                showToast(t('toastImportFail'), { tone: 'error', duration: 2600 });
            }
        };
        reader.readAsText(file, 'utf-8');
    }

    function createUI() {
        if (!document.body) return;
        injectStyles();
        if (uiRefs && uiRefs.root) {
            if (!document.contains(uiRefs.root)) document.body.appendChild(uiRefs.root);
            return;
        }
        const old = document.getElementById('bili-ult-root');
        if (old) old.remove();

        const enabledCheck = el('input', { type: 'checkbox' });
        const followCheck = el('input', { type: 'checkbox' });
        const videoPageCheck = el('input', { type: 'checkbox' });
        const decommCheck = el('input', { type: 'checkbox' });
        const nonVideoCheck = el('input', { type: 'checkbox' });
        const chargingCheck = el('input', { type: 'checkbox' });
        const carouselCheck = el('input', { type: 'checkbox' });
        const quickActionsCheck = el('input', { type: 'checkbox' });
        const dualBtnCheck = el('input', { type: 'checkbox' });
        const syncUpLocalCheck = el('input', { type: 'checkbox' });
        const collapseMaskCheck = el('input', { type: 'checkbox' });

        const input = el('input', { id: 'bili-ult-input', className: 'bili-ult-text-input', type: 'number', min: '0', step: 'any', placeholder: t('viewsPlaceholder') });
        const unitSelect = el('select', { id: 'bili-ult-unit', title: t('unitSelectTitle') }, [
            el('option', { value: '10000', textContent: t('unit10k') }),
            el('option', { value: '1000', textContent: t('unit1k') }),
            el('option', { value: '1', textContent: t('unit1') }),
        ]);

        const applyViewInput = () => {
            const raw = parseFloat(input.value);
            const unit = Number(unitSelect.value);
            if (Number.isNaN(raw) || raw < 0) { input.focus(); return; }
            saveConfig({ minViews: Math.round(raw * unit), unit }, true);
        };
        input.addEventListener('keydown', (e) => { if (e.key === 'Enter') applyViewInput(); if (e.key === 'Escape') closePanel(); });
        unitSelect.addEventListener('change', applyViewInput);

        const presetBtns = [
            { label: t('presetAny'), val: 0, unit: 10000 },
            { label: t('preset5k'), val: 5, unit: 1000 },
            { label: t('preset10k'), val: 1, unit: 10000 },
            { label: t('preset50k'), val: 5, unit: 10000 },
            { label: t('preset100k'), val: 10, unit: 10000 },
            { label: t('preset500k'), val: 50, unit: 10000 },
        ].map((p) => el('button', {
            type: 'button', className: 'bili-ult-preset', textContent: p.label,
            onClick: () => saveConfig({ minViews: Math.round(p.val * p.unit), unit: p.unit }, true),
        }));

        const minDurBtns = [
            { sec: 0, label: t('unlimited') },
            { sec: 60, label: formatDurationShort(60, '≥') },
            { sec: 180, label: formatDurationShort(180, '≥') },
            { sec: 300, label: formatDurationShort(300, '≥') },
            { sec: 600, label: formatDurationShort(600, '≥') },
        ].map((d) => el('button', {
            type: 'button', className: 'bili-ult-seg-btn', 'data-sec': String(d.sec), textContent: d.label,
            onClick: () => saveConfig({ minDuration: d.sec }, true),
        }));

        const maxDurBtns = [
            { sec: 0, label: t('unlimited') },
            { sec: 600, label: formatDurationShort(600, '≤') },
            { sec: 1800, label: formatDurationShort(1800, '≤') },
            { sec: 3600, label: formatDurationShort(3600, '≤') },
            { sec: 7200, label: formatDurationShort(7200, '≤') },
        ].map((d) => el('button', {
            type: 'button', className: 'bili-ult-seg-btn', 'data-sec': String(d.sec), textContent: d.label,
            onClick: () => saveConfig({ maxDuration: d.sec }, true),
        }));

        const langStatusPill = el('span', { className: 'bili-ult-count-pill' });
        const langBtns = [
            { val: 'auto', label: t('langAuto') },
            { val: 'en', label: 'English' },
            { val: 'zh', label: '简体中文' },
        ].map((item) => el('button', {
            type: 'button', className: 'bili-ult-seg-btn', 'data-lang': item.val, textContent: item.label,
            onClick: () => saveConfig({ uiLang: item.val }, false),
        }));

        const kwInput = el('input', { className: 'bili-ult-text-input', type: 'text', placeholder: t('kwPlaceholder') });
        const submitKw = () => {
            const val = kwInput.value.trim();
            if (!val) return;
            const res = addBlockedKeyword(val);
            if (!res.ok) { showToast(res.reason || t('toastAddFailed'), { tone: 'warn', duration: 2200 }); return; }
            kwInput.value = '';
        };
        kwInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') submitKw(); });

        const upInput = el('input', { className: 'bili-ult-text-input', type: 'text', placeholder: t('upPlaceholder') });
        upInput.value = upSearchQuery;
        upInput.addEventListener('input', () => { upSearchQuery = upInput.value; renderBlacklistUI(); });
        const submitUp = () => {
            const val = upInput.value.trim();
            if (!val) return;
            const spaceMatch = val.match(/space\.bilibili\.com\/([1-9]\d*)/i);
            const uid = spaceMatch ? spaceMatch[1] : (/^[1-9]\d{2,}$/.test(val) ? val : '');
            addBlockedUp(uid, uid ? '' : val);
            upInput.value = '';
            upSearchQuery = '';
            renderBlacklistUI();
            showToast(t('toastUpAdded', { target: uid ? `UID:${uid}` : val }), { tone: 'success', duration: 1800 });
        };
        upInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') submitUp(); });

        const importInput = el('input', {
            type: 'file', accept: 'application/json,.json', style: { display: 'none' },
            onChange: () => { if (importInput.files && importInput.files[0]) { importBackupJsonFile(importInput.files[0]); importInput.value = ''; } },
        });

        const kwCount = el('span', { className: 'bili-ult-count-pill', textContent: '0' });
        const upCount = el('span', { className: 'bili-ult-count-pill', textContent: '0' });
        const kwBox = el('div', { className: 'bili-ult-chips' });
        const upBox = el('div', { className: 'bili-ult-chips' });
        const undoLastBtn = el('button', {
            type: 'button', className: 'bili-ult-btn-ghost', textContent: t('btnUndo'),
            title: t('btnUndoTitle'), onClick: () => undoLatestFromStack(),
        });
        const diagText = el('div', { className: 'bili-ult-diag' });

        const paneFilter = el('div', { className: 'bili-ult-pane' }, [
            makeSwitchRow(t('swMasterTitle'), t('swMasterSub'), enabledCheck, true),
            el('div', { className: 'bili-ult-field-row' }, [
                el('div', { className: 'bili-ult-label-row' }, [el('label', { className: 'bili-ult-label', for: 'bili-ult-input', textContent: t('lblMinViews') })]),
                el('div', { className: 'bili-ult-input-group' }, [
                    el('div', { className: 'bili-ult-number-wrap' }, [input, unitSelect]),
                    el('button', { type: 'button', className: 'bili-ult-btn', textContent: t('btnApply'), onClick: applyViewInput }),
                ]),
                el('div', { className: 'bili-ult-presets' }, presetBtns),
            ]),
            el('div', { className: 'bili-ult-field-row' }, [
                el('div', { className: 'bili-ult-label-row' }, [el('span', { className: 'bili-ult-label', textContent: t('lblMinDuration') })]),
                el('div', { className: 'bili-ult-seg-5' }, minDurBtns),
            ]),
            el('div', { className: 'bili-ult-field-row' }, [
                el('div', { className: 'bili-ult-label-row' }, [el('span', { className: 'bili-ult-label', textContent: t('lblMaxDuration') })]),
                el('div', { className: 'bili-ult-seg-5' }, maxDurBtns),
            ]),
            makeSwitchRow(t('swKeepFollowed'), '', followCheck),
            makeSwitchRow(t('swFilterVideoPage'), '', videoPageCheck),
            el('div', { className: 'bili-ult-divider' }),
            el('div', { className: 'bili-ult-actions' }, [
                el('button', {
                    type: 'button', className: 'bili-ult-btn-ghost',
                    textContent: isHomePage() ? t('btnRollRefresh') : t('btnRescanSidebar'),
                    onClick: () => {
                        closePanel();
                        if (isHomePage()) { if (!triggerRollRefresh()) runDomSweep(true); }
                        else { harvestGlobalStateMeta(true); runDomSweep(true); showToast(t('toastSidebarRescanned'), { tone: 'success', duration: 1600 }); }
                    },
                }),
                el('button', { type: 'button', className: 'bili-ult-btn-ghost', textContent: t('btnClearDedupPool'), onClick: clearDedupAndPool }),
            ]),
        ]);

        const paneClean = el('div', { className: 'bili-ult-pane' }, [
            makeSwitchRow(t('swQuickActionsTitle'), t('swQuickActionsSub'), quickActionsCheck),
            makeSwitchRow(t('swDualBtnTitle'), t('swDualBtnSub'), dualBtnCheck),
            makeSwitchRow(t('swSyncUpLocalTitle'), t('swSyncUpLocalSub'), syncUpLocalCheck),
            makeSwitchRow(t('swCollapseMaskTitle'), t('swCollapseMaskSub'), collapseMaskCheck),
            el('div', { className: 'bili-ult-divider' }),
            makeSwitchRow(t('swDecommTitle'), t('swDecommSub'), decommCheck),
            makeSwitchRow(t('swBlockNonVideoTitle'), t('swBlockNonVideoSub'), nonVideoCheck),
            makeSwitchRow(t('swBlockChargingTitle'), '', chargingCheck),
            makeSwitchRow(t('swHideCarouselTitle'), '', carouselCheck),
        ]);

        const paneLists = el('div', { className: 'bili-ult-pane' }, [
            el('div', { className: 'bili-ult-field-row' }, [
                el('div', { className: 'bili-ult-label-row' }, [el('span', { className: 'bili-ult-label', textContent: t('lblKwList') }), kwCount]),
                el('div', { className: 'bili-ult-input-group', style: { marginBottom: '6px' } }, [
                    el('div', { className: 'bili-ult-number-wrap' }, [kwInput]),
                    el('button', { type: 'button', className: 'bili-ult-btn', textContent: t('btnAdd'), onClick: submitKw }),
                ]),
                kwBox,
            ]),
            el('div', { className: 'bili-ult-field-row' }, [
                el('div', { className: 'bili-ult-label-row' }, [el('span', { className: 'bili-ult-label', textContent: t('lblUpList') }), upCount]),
                el('div', { className: 'bili-ult-input-group', style: { marginBottom: '6px' } }, [
                    el('div', { className: 'bili-ult-number-wrap' }, [upInput]),
                    el('button', { type: 'button', className: 'bili-ult-btn', textContent: t('btnBlock'), onClick: submitUp }),
                ]),
                upBox,
            ]),
            el('div', { className: 'bili-ult-divider' }),
            el('div', { className: 'bili-ult-field-row' }, [
                el('div', { className: 'bili-ult-label-row' }, [
                    el('span', { className: 'bili-ult-label', textContent: t('lblLanguage') }),
                    langStatusPill,
                ]),
                el('div', { className: 'bili-ult-seg-3' }, langBtns),
            ]),
            el('div', { className: 'bili-ult-actions', style: { marginBottom: '6px' } }, [
                undoLastBtn,
                el('button', {
                    type: 'button', className: 'bili-ult-btn-ghost', textContent: t('btnClearHistory'),
                    onClick: clearDismissedHistory,
                }),
            ]),
            el('div', { className: 'bili-ult-actions-3' }, [
                el('button', { type: 'button', className: 'bili-ult-btn-ghost', textContent: t('btnExport'), onClick: exportBackupJson }),
                el('button', { type: 'button', className: 'bili-ult-btn-ghost', textContent: t('btnImport'), onClick: () => importInput.click() }),
                el('button', {
                    type: 'button', className: 'bili-ult-btn-ghost bili-ult-btn-danger', textContent: t('btnResetDefaults'),
                    onClick: () => { saveConfig({ ...DEFAULT_CONFIG, uiLang: config.uiLang }, false); showToast(t('toastResetDefaults'), { tone: 'success', duration: 2200 }); },
                }),
            ]),
            importInput,
        ]);

        const switchTab = (tabName) => {
            activeTab = tabName;
            tabFilter.classList.toggle('active', tabName === 'filter');
            tabClean.classList.toggle('active', tabName === 'clean');
            tabLists.classList.toggle('active', tabName === 'lists');
            paneFilter.classList.toggle('active', tabName === 'filter');
            paneClean.classList.toggle('active', tabName === 'clean');
            paneLists.classList.toggle('active', tabName === 'lists');
            if (tabName === 'lists') renderBlacklistUI();
        };

        const tabFilter = el('button', { type: 'button', className: 'bili-ult-tab', textContent: t('tabFilter'), onClick: () => switchTab('filter') });
        const tabClean = el('button', { type: 'button', className: 'bili-ult-tab', textContent: t('tabClean'), onClick: () => switchTab('clean') });
        const tabLists = el('button', { type: 'button', className: 'bili-ult-tab', textContent: t('tabLists'), onClick: () => switchTab('lists') });

        const panel = el('div', { id: 'bili-ult-panel' }, [
            el('div', { className: 'bili-ult-header' }, [
                el('div', { className: 'bili-ult-title-group' }, [
                    el('span', { textContent: t('appTitle') }),
                    el('span', { className: 'bili-ult-ver', textContent: `v${VERSION}` }),
                ]),
                el('button', { type: 'button', className: 'bili-ult-close', title: t('closeTitle'), textContent: '×', onClick: closePanel }),
            ]),
            el('div', { className: 'bili-ult-tabs' }, [tabFilter, tabClean, tabLists]),
            paneFilter, paneClean, paneLists, diagText,
        ]);

        const badgeText = el('span', { id: 'bili-ult-badge-text' });
        const badge = el('div', { id: 'bili-ult-badge', title: t('dockTitle') }, [
            el('span', { className: 'bili-ult-dot' }), badgeText,
        ]);
        const root = el('div', { id: 'bili-ult-root' }, [panel, badge]);
        applySavedDockPos(root);
        document.body.appendChild(root);

        bindDrag(root, badge, () => { if (panel.classList.contains('open')) closePanel(); else openPanel(); });

        enabledCheck.addEventListener('change', () => saveConfig({ enabled: enabledCheck.checked }, enabledCheck.checked));
        followCheck.addEventListener('change', () => saveConfig({ keepFollowed: followCheck.checked }, true));
        videoPageCheck.addEventListener('change', () => saveConfig({ filterVideoPage: videoPageCheck.checked }, false));
        decommCheck.addEventListener('change', () => saveConfig({ decommercialize: decommCheck.checked }, decommCheck.checked));
        nonVideoCheck.addEventListener('change', () => saveConfig({ blockNonVideo: nonVideoCheck.checked }, nonVideoCheck.checked));
        chargingCheck.addEventListener('change', () => saveConfig({ blockCharging: chargingCheck.checked }, chargingCheck.checked));
        carouselCheck.addEventListener('change', () => saveConfig({ hideCarousel: carouselCheck.checked }, false));
        quickActionsCheck.addEventListener('change', () => saveConfig({ enableQuickActions: quickActionsCheck.checked }, false));
        dualBtnCheck.addEventListener('change', () => saveConfig({ dualButtonMode: dualBtnCheck.checked }, false));
        syncUpLocalCheck.addEventListener('change', () => saveConfig({ syncMuteUpLocal: syncUpLocalCheck.checked }, false));
        collapseMaskCheck.addEventListener('change', () => saveConfig({ autoCollapseMask: collapseMaskCheck.checked }, false));

        uiRefs = {
            root, panel, badge, badgeText, diagText, input, unitSelect,
            kwBox, upBox, kwCount, upCount, undoLastBtn,
            enabledCheck, followCheck, videoPageCheck, decommCheck, nonVideoCheck,
            chargingCheck, carouselCheck, quickActionsCheck, dualBtnCheck, syncUpLocalCheck, collapseMaskCheck,
            minDurBtns, maxDurBtns, langBtns, langStatusPill,
        };
        switchTab(activeTab);
        syncPanelControls();
        renderBlacklistUI();
        updateBadgeText();
    }

    function refreshUiForLocaleChange() {
        registerMenuCommands();
        if (!domInitialized) return;
        const wasOpen = Boolean(uiRefs && uiRefs.panel && uiRefs.panel.classList.contains('open'));
        const prevLeft = uiRefs && uiRefs.root ? uiRefs.root.style.left : '';
        const prevBottom = uiRefs && uiRefs.root ? uiRefs.root.style.bottom : '';
        if (uiRefs && uiRefs.root && uiRefs.root.parentNode) {
            uiRefs.root.remove();
        }
        uiRefs = null;
        createUI();
        if (uiRefs && uiRefs.root) {
            if (prevLeft) uiRefs.root.style.left = prevLeft;
            if (prevBottom) uiRefs.root.style.bottom = prevBottom;
            if (wasOpen) {
                updatePanelDirection();
                uiRefs.panel.classList.add('open');
            }
        }
        refreshInjectedActionLabels();
        if (toastHost) {
            toastHost.querySelectorAll('.bili-ult-toast-undo').forEach((btn) => {
                btn.textContent = t('toastUndo');
                btn.title = t('toastUndoTitle');
            });
        }
    }

    // ==================== 12. 真水合闸门 + 零开销作用域监听 + 启动 ====================

    function isRelevantAddedNode(n) {
        if (!n || n.nodeType !== 1) return false;
        if (n.id === 'bili-ult-root' || n.id === 'bili-ult-toast-host' || n.classList.contains(ACTIONS_CLASS)) return false;
        if (n.matches && n.matches('.bili-video-card, .feed-card, .bili-feed-card, .video-page-card-small, .floor-single-card, .bili-live-card')) return true;
        if (n.querySelector && n.querySelector('.bili-video-card, .video-page-card-small, .floor-single-card, .bili-live-card')) return true;
        return false;
    }

    function isEditableElement(node) {
        if (!node) return false;
        const tag = node.tagName;
        return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || Boolean(node.isContentEditable);
    }

    function triggerUrlChangeRescan() {
        for (const t of urlSweepTimers) clearTimeout(t);
        urlSweepTimers = [
            setTimeout(() => { harvestGlobalStateMeta(true); runDomSweep(true); }, 450),
            setTimeout(() => { harvestGlobalStateMeta(false); runDomSweep(false); }, 1150),
        ];
    }

    function bindGlobalListenersOnce() {
        if (globalListenersBound) return;
        globalListenersBound = true;

        window.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && uiRefs && uiRefs.panel.classList.contains('open')) { closePanel(); return; }
            if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
                if (isEditableElement(document.activeElement)) return;
                const k = e.key.toLowerCase();
                if (k === 'b') {
                    e.preventDefault();
                    if (uiRefs && uiRefs.panel.classList.contains('open')) closePanel(); else openPanel();
                } else if (k === 'z') {
                    e.preventDefault();
                    undoLatestFromStack();
                }
            }
        });

        document.addEventListener('click', (e) => {
            if (uiRefs && uiRefs.panel.classList.contains('open') && !uiRefs.root.contains(e.target)) closePanel();
            if (e.target && e.target.closest && e.target.closest('.feed-roll-btn, .roll-btn')) {
                setTimeout(() => runDomSweep(false), 320);
                setTimeout(() => runDomSweep(false), 950);
            }
        }, true);

        window.addEventListener('popstate', triggerUrlChangeRescan);
        window.addEventListener('hashchange', triggerUrlChangeRescan);
        window.addEventListener('resize', () => {
            clearTimeout(resizeTimer);
            resizeTimer = setTimeout(() => {
                clampDockPosition();
                if (uiRefs && uiRefs.panel.classList.contains('open')) updatePanelDirection();
            }, 120);
        }, { passive: true });
    }

    function isVueAppMounted() {
        try {
            const app = (win.document || document).querySelector('#app');
            return Boolean(app && (app.__vue_app__ || app.__vue__ || app._vnode));
        } catch (_) {
            return false;
        }
    }

    function isRealVideoHeaderMounted() {
        const h = document.querySelector('#biliMainHeader');
        if (!h) return false;
        const hasSearch = Boolean(h.querySelector('input, .nav-search-input'));
        const hasNav = Boolean(h.querySelector('.left-entry a, .right-entry'));
        return hasSearch && hasNav && h.getBoundingClientRect().height >= 40;
    }

    function setupScopedObserver() {
        let observedTarget = null;
        let headerEl = document.querySelector('#biliMainHeader');
        let playerEl = document.querySelector('#bilibili-player');
        let commentEl = document.querySelector('#comment, #commentapp');

        const observer = new MutationObserver((mutations) => {
            if (location.href !== lastHref) {
                lastHref = location.href;
                triggerUrlChangeRescan();
                return;
            }
            for (const m of mutations) {
                const target = m.target;
                if (!target || target.nodeType !== 1) continue;
                if (
                    (headerEl && headerEl.contains(target)) ||
                    (playerEl && playerEl.contains(target)) ||
                    (commentEl && commentEl.contains(target)) ||
                    (uiRefs && uiRefs.root && uiRefs.root.contains(target)) ||
                    (toastHost && toastHost.contains(target))
                ) continue;
                if (m.addedNodes && m.addedNodes.length > 0) {
                    for (const n of m.addedNodes) {
                        if (isRelevantAddedNode(n)) { scheduleDomSweep(false); return; }
                    }
                }
            }
        });

        const attach = () => {
            let preferred = null;
            if (isVideoPage()) preferred = document.querySelector('.right-container') || document.querySelector('#reco_list');
            else if (isHomePage()) preferred = document.querySelector('.bili-feed4-layout') || document.querySelector('#i_cecream');
            const nextTarget = preferred || document.body;
            if (!nextTarget || nextTarget === observedTarget) return;
            observer.disconnect();
            observedTarget = nextTarget;
            headerEl = document.querySelector('#biliMainHeader');
            playerEl = document.querySelector('#bilibili-player');
            commentEl = document.querySelector('#comment, #commentapp');
            observer.observe(observedTarget, { childList: true, subtree: true });
        };

        attach();

        if (isVideoPage()) {
            setInterval(() => {
                if (location.href !== lastHref) { lastHref = location.href; triggerUrlChangeRescan(); }
                if (!observedTarget || !observedTarget.isConnected || observedTarget === document.body) attach();
            }, 900);
        }
    }

    function startEngine() {
        if (domInitialized) return;
        domInitialized = true;

        setTimeout(() => harvestGlobalStateMeta(true), 120);
        if (isHomePage()) setTimeout(() => { getWbiKeys().catch(() => {}); }, 220);

        injectStyles();
        createUI();
        bindGlobalListenersOnce();
        runDomSweep(true);
        setTimeout(() => runDomSweep(false), 500);
        setupScopedObserver();

        if (isHomePage()) {
            setTimeout(() => {
                if (config.enabled && apiInterceptCount === 0 && domHiddenCount > 0 && window.scrollY < 200 && !isEditableElement(document.activeElement)) {
                    if (!triggerRollRefresh()) {
                        setTimeout(() => {
                            if (config.enabled && apiInterceptCount === 0 && domHiddenCount > 0 && window.scrollY < 200) triggerRollRefresh();
                        }, 800);
                    }
                }
            }, 720);
        }
    }

    function bootVideoPageSafely() {
        const beginWait = () => {
            const startTs = Date.now();
            const poll = () => {
                if (domInitialized) return;
                const vueReady = isVueAppMounted();
                const headerReady = isRealVideoHeaderMounted();
                if (vueReady && headerReady) {
                    allowVideoPageChildInject = true;
                    setTimeout(startEngine, 400);
                    return;
                }
                if (Date.now() - startTs >= 4500) {
                    allowVideoPageChildInject = headerReady;
                    startEngine();
                    return;
                }
                setTimeout(poll, 150);
            };
            poll();
        };
        if (document.readyState === 'complete') beginWait();
        else window.addEventListener('load', beginWait, { once: true });
    }

    function bootHomePageSafely() {
        const begin = () => {
            const startTs = Date.now();
            const poll = () => {
                if (domInitialized) return;
                if (isVueAppMounted() || Date.now() - startTs >= 600) { startEngine(); return; }
                setTimeout(poll, 80);
            };
            poll();
        };
        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', begin, { once: true });
        else begin();
    }

    let updateCheckInFlight = false;

    function compareSemverStrings(a, b) {
        const pa = String(a || '').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
        const pb = String(b || '').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
        const len = Math.max(pa.length, pb.length, 3);
        for (let i = 0; i < len; i++) {
            const va = pa[i] || 0;
            const vb = pb[i] || 0;
            if (va !== vb) return va > vb ? 1 : -1;
        }
        return 0;
    }

    function parseRemoteUserscriptVersion(sourceText) {
        if (typeof sourceText !== 'string' || !sourceText) return null;
        const match = sourceText.slice(0, 4096).match(/^\s*\/\/\s*@version\s+v?(\d+(?:\.\d+){1,3})\b/mi);
        return match ? match[1] : null;
    }

    function openUpdateUrl(url) {
        try {
            if (typeof GM_openInTab === 'function') {
                GM_openInTab(url, { active: true, insert: true, setParent: true });
                return;
            }
        } catch (_) {}
        try { window.open(url, '_blank', 'noopener,noreferrer'); } catch (_) {}
    }

    function checkForScriptUpdates() {
        if (updateCheckInFlight) {
            showToast(t('updateChecking'), { tone: 'normal', duration: 1800 });
            return;
        }
        if (typeof GM_xmlhttpRequest !== 'function') {
            if (window.confirm(t('updateUnsupportedConfirm'))) {
                openUpdateUrl(UPDATE_HOMEPAGE_URL);
            }
            return;
        }
        updateCheckInFlight = true;
        showToast(t('updateChecking'), { tone: 'normal', duration: 2200 });
        try {
            GM_xmlhttpRequest({
                method: 'GET',
                url: `${UPDATE_SCRIPT_URL}?t=${Date.now()}`,
                timeout: 10000,
                headers: { 'Cache-Control': 'no-cache' },
                onload(resp) {
                    updateCheckInFlight = false;
                    const remoteVer = (resp && resp.status >= 200 && resp.status < 300)
                        ? parseRemoteUserscriptVersion(resp.responseText)
                        : null;
                    if (!remoteVer) {
                        showToast(t('updateFailed'), { tone: 'warn', duration: 3200 });
                        return;
                    }
                    if (compareSemverStrings(remoteVer, VERSION) > 0) {
                        showToast(t('updateAvailableToast', { latest: remoteVer, current: VERSION }), { tone: 'success', duration: 5000 });
                        setTimeout(() => {
                            if (window.confirm(t('updateConfirmInstall', { latest: remoteVer, current: VERSION }))) {
                                openUpdateUrl(UPDATE_SCRIPT_URL);
                            }
                        }, 80);
                    } else {
                        showToast(t('updateUpToDate', { ver: VERSION }), { tone: 'success', duration: 2800 });
                    }
                },
                onerror() {
                    updateCheckInFlight = false;
                    showToast(t('updateFailed'), { tone: 'warn', duration: 3200 });
                },
                ontimeout() {
                    updateCheckInFlight = false;
                    showToast(t('updateFailed'), { tone: 'warn', duration: 3200 });
                },
            });
        } catch (_) {
            updateCheckInFlight = false;
            showToast(t('updateFailed'), { tone: 'warn', duration: 3200 });
        }
    }

    function registerMenuCommands() {
        if (typeof GM_unregisterMenuCommand === 'function') {
            for (const id of registeredMenuIds) {
                try { GM_unregisterMenuCommand(id); } catch (_) {}
            }
        }
        registeredMenuIds = [];
        if (typeof GM_registerMenuCommand !== 'function') return;
        const addCmd = (label, fn) => {
            try {
                const id = GM_registerMenuCommand(label, fn);
                if (id !== undefined && id !== null) registeredMenuIds.push(id);
            } catch (_) {}
        };
        addCmd(t('menuOpenPanel'), openPanel);
        addCmd(t('menuUndoFeedback'), undoLatestFromStack);
        addCmd(t('menuClearDedup'), clearDedupAndPool);
        addCmd(t('menuResetDock'), resetDockPosition);
        addCmd(t('menuClearDismissed'), clearDismissedHistory);
        addCmd(t('menuCheckUpdates'), checkForScriptUpdates);
    }

    registerMenuCommands();

    try {
        window.addEventListener('languagechange', () => {
            if (config.uiLang === 'auto') {
                refreshUiForLocaleChange();
            }
        });
    } catch (_) {}

    if (isVideoPage()) bootVideoPageSafely();
    else bootHomePageSafely();
})();
