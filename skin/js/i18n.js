// Complete Simplified Chinese / English dictionary for 映杯 · 鎏金 (CremaGlass · NakedFlow)

export const DICT = {
  zh: {
    brandFull: '映杯 · 鎏金',
    brandCrema: '映杯 · CremaGlass',
    brandNaked: '鎏金 · NakedFlow',
    readyIdle: '已就绪',
    extracting: '萃取中',
    steaming: '打奶中',
    demoTag: '演示模式',
    liveTag: '真机连接',
    back: '返回',
    activeProfile: '当前冲煮方案',
    profiles: '方案库',
    profilesLink: '切换方案 →',
    favoriteSlots: '常用自选方案',
    emptySlot: '自选空位',
    assignSlotHint: (n) => `正在为「自选位 ${n}」选择方案`,
    slotAssigned: (n) => `已绑定到自选位 ${n}`,
    roastDays: (d) => `养豆第 ${d} 天`,
    remaining: (g) => `余量 ${g}g`,
    dose: '粉量',
    yield: '目标出液',
    ratio: '粉液比',
    temp: '冲煮水温',
    pressure: '压力',
    flow: '进水流速',
    weight: '当前出液',
    cupFlow: '杯流',
    time: '经过时间',
    ghost: '鬼影曲线',
    ghostOn: '参考线 ✓',
    ghostOff: '参考线',
    searchProfiles: '搜索方案名称…',
    profileCount: (n) => `共 ${n} 个方案`,
    startBrew: '开始萃取',
    demoBrew: '模拟萃取演示',
    pressGhc: '或按冲煮头实体按键开始',
    stop: '停止',
    steam: '蒸汽',
    hotWater: '热水',
    flush: '冲洗',
    tare: '去皮',
    history: '品鉴历史',
    settings: '设置',
    stagePrefix: (index, total) => `阶段 ${index}/${total || '—'}`,
    preinfusionMark: (s) => `${s}s 预浸泡`,
    standbyPressure: '待机 · 0.0 BAR',
    // Steam & Hot water
    milkTexturing: '蒸汽打奶',
    milkSub: '丝滑绵密微奶泡 · 定时自动停机',
    steamTemp: '蒸汽温度',
    steamFlow: '蒸汽流速',
    steamDuration: '打奶时长',
    purgeWand: '吹扫蒸汽管',
    purging: '吹扫中…',
    startSteam: '开始打奶',
    stopSteam: '停止蒸汽',
    hotWaterTab: '热水模式',
    steamTab: '蒸汽打奶',
    waterTemp: '热水温度',
    waterVol: '目标出水量',
    startWater: '开始出水',
    stopWater: '停止出水',
    hotWaterSub: '精准控温定量 · 一键温杯 / 美式兑水',
    dispensing: '出水中',
    // Profiles
    profilesTitle: '冲煮方案库',
    profilesSub: '选择方案立即同步至 Decaid 当前冲煮参数',
    applyProfile: '选用此方案',
    currentActive: '当前已选用',
    // History & Taste
    historyTitle: '品鉴与历史记录',
    historySub: '点击曲线任意位置可查看当时精确读数',
    tastingNotes: '这一杯的风味感受',
    like: '喜欢',
    ok: '还好',
    dislike: '偏酸/苦',
    acidity: '酸度',
    sweetness: '甜感',
    bitterness: '苦度',
    notePlaceholder: '记录一句风味笔记，例如：白桃香气、甜感清晰…',
    saveNote: '保存评价',
    savedToast: '评价已保存',
    brewAgain: '照这杯再做',
    // Settings
    settingsTitle: '系统设置',
    navAppearance: '外观与语言',
    navDevices: '设备与蓝牙秤',
    navMachine: '机器与偏好',
    navAbout: '演示与关于',
    themeLabel: '视觉主题',
    themeCremaName: '映杯 · CremaGlass',
    themeCremaDesc: '温润石膏浅色 · 白瓷杯实时注液',
    themeNakedName: '鎏金 · NakedFlow',
    themeNakedDesc: '深空炭黑香槟金 · 无底手柄 3D 剖面',
    languageLabel: '界面语言',
    extractionDisplay: '萃取显示选项',
    ghostToggle: '萃取参考线（用虚线显示参考杯）',
    ghcToggle: '冲煮头实体按键模式（GHC 提示）',
    autoRefillToggle: '自动上水套件图标显示',
    connectedDevices: '已连接设备',
    scanScale: '扫描蓝牙秤',
    scanning: '扫描中…',
    connected: '已连接',
    demoModeLabel: '离线演示模式',
    demoModeDesc: '模拟萃取、打奶泡和热水，不控制咖啡机。关闭后重新连接 Decaid。',
    sleepMachine: '机器休眠',
    versionLabel: '皮肤版本',
    decaidEndpoint: 'Decaid 网关地址'
  },
  en: {
    brandFull: 'CremaGlass · NakedFlow',
    brandCrema: 'CremaGlass',
    brandNaked: 'NakedFlow',
    readyIdle: 'READY',
    extracting: 'BREWING',
    steaming: 'STEAMING',
    demoTag: 'DEMO',
    liveTag: 'LIVE',
    back: 'Back',
    activeProfile: 'ACTIVE PROFILE',
    profiles: 'Profiles',
    profilesLink: 'Profiles →',
    favoriteSlots: 'FAVORITE SLOTS',
    emptySlot: 'Empty Slot',
    assignSlotHint: (n) => `Pick a profile for Slot #${n}`,
    slotAssigned: (n) => `Pinned to Slot #${n}`,
    roastDays: (d) => `Roasted ${d}d ago`,
    remaining: (g) => `${g}g left`,
    dose: 'DOSE',
    yield: 'YIELD',
    ratio: 'RATIO',
    temp: 'TEMP',
    pressure: 'PRESSURE',
    flow: 'FLOW',
    weight: 'WEIGHT',
    cupFlow: 'CUP FLOW',
    time: 'TIME',
    ghost: 'Ghost',
    ghostOn: 'Reference ✓',
    ghostOff: 'Reference',
    searchProfiles: 'Search profiles…',
    profileCount: (n) => `${n} profiles`,
    startBrew: 'START BREW',
    demoBrew: 'RUN LIVE DEMO',
    pressGhc: 'Or press GHC button to brew',
    stop: 'STOP',
    steam: 'Steam',
    hotWater: 'Hot Water',
    flush: 'Flush',
    tare: 'Tare',
    history: 'History',
    settings: 'Settings',
    stagePrefix: (index, total) => `STAGE ${index}/${total || '—'}`,
    preinfusionMark: (s) => `${s}s PREINFUSION`,
    standbyPressure: 'STANDBY · 0.0 BAR',
    milkTexturing: 'Milk Texturing',
    milkSub: 'Silky Microfoam · Auto-Stop Timer',
    steamTemp: 'STEAM TEMP',
    steamFlow: 'STEAM FLOW',
    steamDuration: 'DURATION',
    purgeWand: 'PURGE WAND',
    purging: 'PURGING…',
    startSteam: 'START STEAM',
    stopSteam: 'STOP STEAM',
    hotWaterTab: 'Hot Water',
    steamTab: 'Steam Milk',
    waterTemp: 'WATER TEMP',
    waterVol: 'TARGET VOLUME',
    startWater: 'DISPENSE WATER',
    stopWater: 'STOP WATER',
    hotWaterSub: 'Precision Temp & Volume · Americano / Cup Pre-Warm',
    dispensing: 'HOT WATER',
    profilesTitle: 'Profile Library',
    profilesSub: 'Select a profile to sync immediately with Decaid workflow',
    applyProfile: 'Use Profile',
    currentActive: 'Active',
    historyTitle: 'Tasting & Shot History',
    historySub: 'Tap or drag anywhere on the curve to inspect exact telemetry',
    tastingNotes: 'Tasting Notes',
    like: 'Loved',
    ok: 'Good',
    dislike: 'Off',
    acidity: 'Acidity',
    sweetness: 'Sweetness',
    bitterness: 'Bitterness',
    notePlaceholder: 'Add a quick tasting note, e.g. white peach, floral finish…',
    saveNote: 'Save Note',
    savedToast: 'Saved',
    brewAgain: 'Brew Again',
    settingsTitle: 'Settings',
    navAppearance: 'Appearance & Language',
    navDevices: 'Devices & Scale',
    navMachine: 'Machine & Display',
    navAbout: 'Demo & About',
    themeLabel: 'VISUAL THEME',
    themeCremaName: 'CREMA GLASS (Day)',
    themeCremaDesc: 'Warm Alabaster · White porcelain',
    themeNakedName: 'NAKED FLOW (Night)',
    themeNakedDesc: 'Obsidian & Gold · 3D Cutaway Portafilter',
    languageLabel: 'LANGUAGE',
    extractionDisplay: 'EXTRACTION DISPLAY',
    ghostToggle: 'Reference Curve Overlay (dotted previous shot)',
    ghcToggle: 'Physical GHC Start Prompt',
    autoRefillToggle: 'Auto Water Refill Indicator',
    connectedDevices: 'CONNECTED DEVICES',
    scanScale: 'Scan Scale',
    scanning: 'Scanning…',
    connected: 'Connected',
    demoModeLabel: 'Offline Demo Simulator (Live Animations)',
    demoModeDesc: 'Simulate espresso, steam and hot water without controlling the machine. Turn off to reconnect to Decaid.',
    sleepMachine: 'Sleep DE1',
    versionLabel: 'Skin Version',
    decaidEndpoint: 'Decaid Gateway'
  }
};

const S2T_PAIRS =
  '带帶专專丢丟个個厌厭参參双雙发發变變叠疊号號后後唤喚围圍处處够夠头頭实實对對将將层層属屬帧幀并並库庫应應弃棄弹彈归歸当當态態总總条條来來槟檳湿濕满滿烫燙绍紹范範荐薦踪蹤鉴鑒阈閾队隊与與业業东東丝絲严嚴丰豐临臨为為丽麗举舉义義乐樂习習乡鄉书書买買乱亂争爭于於亏虧云雲亚亞产產亩畝亲親亿億仅僅从從仓倉仪儀们們价價众眾优優伙夥会會伟偉传傳伤傷伦倫伪偽体體余餘佣傭侠俠侣侶侦偵侧側侨僑俭儉债債倾傾偿償储儲儿兒兑兌党黨兰蘭关關兴興养養兽獸内內冈岡册冊写寫军軍农農冲沖决決况況冻凍净淨准準凉涼减減凑湊凛凜几幾凤鳳凭憑凯凱击擊凿鑿划劃则則刚剛创創删刪别別制製剂劑剑劍剧劇劝勸办辦务務动動励勵劲勁劳勞势勢勋勳匀勻启啟员員响響哑啞哗嘩单單喻喻喷噴嚣囂国國图圖圆圓圣聖场場坏壞块塊坚堅坛壇坝壩坞塢坟墳坠墜垒壘垦墾垫墊执執扩擴扫掃扬揚扰擾压壓抚撫抛拋抠摳抢搶护護报報担擔拟擬拥擁拦攔拧擰拨撥择擇挝撾挡擋挣掙挤擠挥揮损損捡撿换換捣搗据據掷擲搅攪摇搖摆擺摊攤撑撐摄攝撵攆撼撼攒攢敌敵敛斂数數断斷无無旧舊时時旷曠显顯晋晉晒曬晓曉晕暈暂暫术術机機杀殺杂雜权權杆桿杰傑极極构構枢樞枪槍枫楓柜櫃柠檸标標栈棧栋棟栏欄树樹栖棲样樣档檔桥橋桨槳桩樁梦夢检檢椭橢楼樓概概榄欖横橫樱櫻欢歡欧歐残殘毁毀气氣氢氫氧氧汇匯汉漢汤湯沟溝没沒沥瀝沦淪沧滄泪淚泽澤洁潔浅淺浆漿浇澆浊濁测測济濟浏瀏浑渾浓濃涂塗涌湧润潤涧澗涨漲涩澀淀澱温溫湾灣滤濾滥濫滨濱滩灘潜潛灭滅灯燈灵靈灾災灿燦炉爐点點炼煉炽熾烂爛烧燒热熱爱愛爷爺牵牽牺犧状狀犹猶独獨狭狹狮獅狱獄猎獵猪豬猫貓献獻环環现現琐瑣产產电電画畫畅暢疗療疯瘋皱皺盐鹽监監盖蓋盗盜盘盤睁睜矫矯矿礦码碼砖磚硅硅硕碩确確礼禮禅禪离離种種税稅稳穩穷窮窃竊窝窩竞競笔筆笼籠筑築筛篩简簡篮籃筹籌签簽类類粮糧紧緊纠糾红紅纤纖约約级級纪紀纬緯纯純纱紗纲綱纳納纵縱纷紛纸紙纹紋纺紡纽紐线線练練组組绅紳细細织織终終绊絆经經绑綁绒絨结結绕繞绘繪给給络絡绝絕统統继繼绩績绪緒续續维維绵綿综綜绿綠缓緩编編缘緣缝縫缩縮缴繳网網罗羅罚罰罢罷联聯聪聰肠腸肤膚胜勝胶膠脉脈脏臟脑腦脚腳脱脫脸臉腊臘腾騰艺藝节節苍蒼苏蘇苹蘋范范茎莖荣榮药藥获獲营營萧蕭萨薩蓝藍虑慮虚虛虽雖虾蝦蚁蟻蚂螞蜡蠟袭襲装裝裤褲补補里裡复複见見观觀规規视視览覽觉覺触觸计計订訂认認讨討让讓训訓议議讯訊记記讲講讳諱讶訝许許论論讼訟讽諷设設访訪诀訣证證评評识識诉訴诊診词詞译譯试試诗詩诚誠话話诞誕询詢该該详詳语語误誤说說请請诸諸诺諾读讀课課谁誰调調谅諒谈談谊誼谋謀谍諜谎謊谐諧谓謂谜謎谢謝谨謹谱譜贝貝贞貞负負贡貢财財责責贤賢败敗账賬货貨质質贩販贪貧购購贯貫贱賤贴貼贵貴贷貸贸貿费費贺賀贼賊资資赋賦赌賭赏賞赐賜赔賠赖賴赚賺赛賽赞贊赠贈赢贏趋趨跃躍车車轨軌轩軒转轉轮輪软軟轰轟轻輕载載较較辅輔辆輛辈輩辉輝辑輯输輸辞辭辩辯边邊辽遼达達迁遷迅迅过過迈邁迎迎运運还還这這进進远远违違连連迟遲迫迫迷迷追追退退送送逃逃逆逆选選逊遜透透逐逐递遞途途通通逛逛逝逝速速造造逢逢逻邏逼逼遇遇遍遍遗遺遥遙遭遭遮遮避避邀邀邮郵邻鄰酿釀酝醞释釋钟鐘钢鋼钠鈉钥鑰钦欽钩鉤钮鈕钱錢钳鉗钻鑽铁鐵铃鈴铅鉛铜銅铝鋁铭銘铬鉻铲鏟银銀铸鑄铺鋪链鏈销銷锁鎖锅鍋锋鋒错錯锡錫锦錦键鍵锯鋸镇鎮镜鏡长長门門闪閃闭閉问問闯闖闰閏闲閒间間闷悶闹鬧闻聞阀閥阁閣阅閱阐闡阳陽阴陰阵陣阶階际際陆陸陈陳降降限限院院除除险險随隨隐隱难難雾霧静靜韵韻页頁顶頂项項顺順须須顽頑顾顧顿頓颁頒颂頌预預领領颇頗颈頸频頻颗顆题題额額颜顏风風飘飄飞飛餐餐饭飯饮飲饰飾饱飽饲飼饼餅饿餓馆館马馬驱驅驳駁驶駛驻駐驼駝驾駕骂罵骄驕验驗骑騎骗騙骚騷骤驟鱼魚鲁魯鲜鮮鸟鳥鸡雞鸣鳴鸭鴨鸿鴻鹅鵝鹤鶴鹰鷹麦麥齐齊齿齒龄齡龙龍龟龜备備开開录錄声聲听聽导導称稱历歷';
const S2T_MAP = new Map();
const T2S_MAP = new Map();
for (let i = 0; i + 1 < S2T_PAIRS.length; i += 2) {
  const s = S2T_PAIRS[i];
  const tr = S2T_PAIRS[i + 1];
  if (s !== tr) {
    S2T_MAP.set(s, tr);
    if (!T2S_MAP.has(tr)) T2S_MAP.set(tr, s);
  }
}

export function toTrad(text) {
  if (typeof text !== 'string' || !text) return text;
  let out = '';
  for (const ch of text.replaceAll("周末","週末")) out += S2T_MAP.get(ch) ?? ch;
  return out.replaceAll('控製','控制').replaceAll('恢複','恢復');
}

export function toSimp(text) {
  if (typeof text !== 'string' || !text) return text;
  let out = '';
  for (const ch of text) out += T2S_MAP.get(ch) ?? ch;
  return out;
}

export function t(lang, key, ...args) {
  if (lang === 'zh-TW') {
    const val = DICT.zh[key] ?? key;
    const resolved = typeof val === 'function' ? val(...args) : val;
    return typeof resolved === 'string' ? toTrad(resolved) : resolved;
  }
  const table = DICT[lang] || DICT.zh;
  const val = table[key] ?? DICT.zh[key] ?? key;
  return typeof val === 'function' ? val(...args) : val;
}
