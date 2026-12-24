// Puts what scripts/fetch-zh.mjs fetched into public/data: each substance's
// name in 正體中文 and in 简体中文, the other names people search for it by
// (in Taiwan's, Hong Kong's and mainland China's writing, so a search in
// either finds it), and the opening of its zh.wikipedia article as
// Wikipedia writes it for each.
//
//   node scripts/zh-data.mjs
//
// index.json entries gain `zh` and `zhHans` (the names) and `zhAliases`; a
// substance's file gains those, `zhOther`/`zhHansOther` (the other names
// its page shows), `summaryZh`/`summaryZhHans` and a link to its
// zh.wikipedia article in each writing.
// Run again after sync-wikidata.mjs, which takes them out.

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { writtenByHand } from './lib/hand.mjs';
import { mendPairs } from './lib/pairs.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = path.join(ROOT, 'public/data');
const SUBS = path.join(DATA, 'substances');
const { byId: qidOf = {}, items, wiki } = JSON.parse(await fs.readFile(path.join(ROOT, 'scripts/data/zh-wiki.json'), 'utf8'));
// Taiwan's and the mainland's writing of each name (scripts/fetch-zh-variants.mjs).
let variants = { tw: {}, cn: {} };
try {
    variants = JSON.parse(await fs.readFile(path.join(ROOT, 'scripts/data/zh-variants.json'), 'utf8'));
} catch {
    console.warn('no scripts/data/zh-variants.json: run scripts/fetch-zh-variants.mjs for Taiwan\'s wording');
}
/** A name in Taiwan's writing, in the mainland's, and in both for
 *  searching by, so a search in either writing finds the substance. */
const twForm = n => (n && variants.tw[n]) || n;
const cnForm = n => (n && variants.cn[n]) || n;
const bothForms = n => [n, variants.tw[n], variants.cn[n]].filter(Boolean);

/* What Taiwan actually calls a handful of substances, where Wikipedia's
   converter leaves the mainland's pharmacological name standing (it writes
   氯胺酮 for ketamine in every variant, though Taiwan's own control lists
   and news say 愷他命), or where the botanical or chemical name is not the
   one anybody reading a harm-reduction page is looking for. The name it
   displaces stays searchable, so 氯胺酮 still finds ketamine.

   Each line is a substance's id in public/data/substances. */
const TAIWAN = {
    ketamine: '愷他命',
    methamphetamine: '甲基安非他命',
    amphetamine: '安非他命',
    cannabis: '大麻',
    alcohol: '酒精',
    // "N2O" is the catalogue's name for it; here it is the balloons.
    nitrous: '笑氣',
    nicotine: '尼古丁',
    zolpidem: '佐沛眠',
    methylphenidate: '派醋甲酯',
    buprenorphine: '丁基原啡因',
    water: '水',
    oxygen: '氧氣',
    air: '空氣',
    glucose: '葡萄糖',
    sugar: '白砂糖',
    starch: '澱粉',
    // The vitamins, written by hand (scripts/lib/vitamins.mjs).
    'vitamin-a': '維生素A',
    'vitamin-b1': '維生素B1',
    'vitamin-b3': '維生素B3',
    'vitamin-b6': '維生素B6',
    'vitamin-c': '維生素C',
    'vitamin-d3': '維生素D3',
    'vitamin-e': '維生素E',
    'vitamin-k2': '維生素K2',
    folate: '葉酸',
    ginkgo: '銀杏',
    ginseng: '人參',
    rhodiola: '紅景天',
    reishi: '靈芝',
    'lions-mane': '猴頭菇',
    'holy-basil': '聖羅勒',
    metformin: '二甲雙胍',
    avizafone: '阿維扎封',
    chlorphenamine: '氯苯那敏',
    guaifenesin: '愈創甘油醚',
    isrib: 'ISRIB',
    'black-tea': '紅茶',
    // The mood stabiliser, which no Wikidata label gave a Chinese name.
    lithium: '鋰鹽',
    // Wikidata and Wikipedia title it 米塞林; 米安色林 is the standard name (and 米塞林 stays searchable).
    mianserin: '米安色林',
    'green-tea': '綠茶',
    coffee: '咖啡',
    'monster-energy': '魔爪',
    // Wikidata's label is in 简体 characters, which 正體中文 doesn't write.
    'vitamin-b12': '維生素B12',
    hydroxybupropion: '羥基安非他酮',
    // The estradiol family that Wikidata has no item for, or names as plain
    // estradiol (the spray), by what each one is (scripts/sync-substances.mjs)
    estradiol: '雌二醇',
    'estradiol-benzoate': '苯甲酸雌二醇',
    'estradiol-gel': '雌二醇凝膠',
    'estradiol-patch': '雌二醇貼片',
    'estradiol-spray': '雌二醇噴霧',
    // Medicines for blood pressure and the heart (scripts/lib/heart-medicines.mjs)
    metoprolol: '美托洛爾',
    atenolol: '阿替洛爾',
    bisoprolol: '畢索洛爾',
    carvedilol: '卡維地洛',
    nebivolol: '耐比洛',
    labetalol: '拉貝洛爾',
    arotinolol: '阿羅洛爾',
    amlodipine: '氨氯地平',
    nifedipine: '硝苯地平',
    felodipine: '非洛地平',
    diltiazem: '地爾硫䓬',
    verapamil: '維拉帕米',
    captopril: '卡托普利',
    enalapril: '依那普利',
    lisinopril: '賴諾普利',
    ramipril: '雷米普利',
    perindopril: '培哚普利',
    benazepril: '貝那普利',
    losartan: '氯沙坦',
    valsartan: '纈沙坦',
    telmisartan: '替米沙坦',
    candesartan: '坎地沙坦',
    olmesartan: '奧美沙坦',
    hydrochlorothiazide: '氫氯噻嗪',
    chlortalidone: '氯噻酮',
    indapamide: '吲達帕胺',
    spironolactone: '螺內酯',
    furosemide: '呋塞米',
    doxazosin: '多沙唑嗪',
    methyldopa: '甲基多巴',
    hydralazine: '肼屈嗪',
    minoxidil: '米諾地爾',
    digoxin: '地高辛',
};

/* And what the mainland calls them, where the same holds: Wikidata's label
   is the botanical genus (大麻屬 for cannabis) or the chemical (乙醇 for
   alcohol) rather than the word anybody uses. Its pharmacological names
   (氯胺酮, 甲基苯丙胺, 苯丙胺) are already the ones used there, so they
   are not listed here. */
const MAINLAND = {
    cannabis: '大麻',
    alcohol: '酒精',
    nitrous: '笑气',
    nicotine: '尼古丁',
    water: '水',
    oxygen: '氧气',
    air: '空气',
    glucose: '葡萄糖',
    sugar: '白砂糖',
    starch: '淀粉',
    'vitamin-a': '维生素A',
    'vitamin-b1': '维生素B1',
    'vitamin-b3': '维生素B3',
    'vitamin-b6': '维生素B6',
    'vitamin-b12': '维生素B12',
    'vitamin-c': '维生素C',
    'vitamin-d3': '维生素D3',
    'vitamin-e': '维生素E',
    'vitamin-k2': '维生素K2',
    folate: '叶酸',
    ginkgo: '银杏',
    ginseng: '人参',
    rhodiola: '红景天',
    reishi: '灵芝',
    'lions-mane': '猴头菇',
    'holy-basil': '圣罗勒',
    metformin: '二甲双胍',
    avizafone: '阿维扎封',
    chlorphenamine: '氯苯那敏',
    guaifenesin: '愈创甘油醚',
    isrib: 'ISRIB',
    'black-tea': '红茶',
    lithium: '锂盐',
    mianserin: '米安色林',
    'green-tea': '绿茶',
    coffee: '咖啡',
    'monster-energy': '魔爪',
    hydroxybupropion: '羟基安非他酮',
    // The estradiol family
    estradiol: '雌二醇',
    'estradiol-benzoate': '苯甲酸雌二醇',
    'estradiol-gel': '雌二醇凝胶',
    'estradiol-patch': '雌二醇贴片',
    'estradiol-spray': '雌二醇喷雾',
    // Medicines for blood pressure and the heart
    metoprolol: '美托洛尔',
    atenolol: '阿替洛尔',
    bisoprolol: '比索洛尔',
    carvedilol: '卡维地洛',
    nebivolol: '奈必洛尔',
    labetalol: '拉贝洛尔',
    arotinolol: '阿罗洛尔',
    amlodipine: '氨氯地平',
    nifedipine: '硝苯地平',
    felodipine: '非洛地平',
    diltiazem: '地尔硫䓬',
    verapamil: '维拉帕米',
    captopril: '卡托普利',
    enalapril: '依那普利',
    lisinopril: '赖诺普利',
    ramipril: '雷米普利',
    perindopril: '培哚普利',
    benazepril: '贝那普利',
    losartan: '氯沙坦',
    valsartan: '缬沙坦',
    telmisartan: '替米沙坦',
    candesartan: '坎地沙坦',
    olmesartan: '奥美沙坦',
    hydrochlorothiazide: '氢氯噻嗪',
    chlortalidone: '氯噻酮',
    indapamide: '吲达帕胺',
    spironolactone: '螺内酯',
    furosemide: '呋塞米',
    doxazosin: '多沙唑嗪',
    methyldopa: '甲基多巴',
    hydralazine: '肼屈嗪',
    minoxidil: '米诺地尔',
    digoxin: '地高辛',
};

/* Names Wikidata has that are simply wrong, which are neither shown nor
   searched by: 枪机安非他酮 ("gun bolt" bupropion) is a mistranslation of
   hydroxy (羟基), issue #29. */
const WRONG = new Set(['枪机安非他酮', '槍機安非他酮']);

/* The other names, by hand, of an entry Wikidata isn't asked about (one
   written by hand in scripts/sync-substances.mjs): what a search finds it
   by, and what its page names under the one it leads with. */
const HAND_OTHER = {
    // The vitamins (scripts/lib/vitamins.mjs): what each is called on a
    // bottle, in Taiwan (維他命) and on the mainland (维生素) alike.
    ginkgo: {
        search: '銀杏, 银杏, 銀杏葉, 银杏叶, 白果, 公孫樹, 公孙树, 銀杏葉萃取物, 银杏叶提取物, 金納多, 金纳多',
        hant: '銀杏葉, 白果',
        hans: '银杏叶, 白果',
    },
    ginseng: {
        search: '人參, 人参, 高麗參, 高丽参, 紅參, 红参, 白參, 白参, 亞洲人參, 亚洲人参, 人參皂苷, 人参皂苷',
        hant: '高麗參, 紅參',
        hans: '高丽参, 红参',
    },
    rhodiola: {
        search: '紅景天, 红景天, 玫瑰紅景天, 玫瑰红景天, 黃金根, 黄金根, 北極根, 北极根, 大花紅景天, 大花红景天, 紅景天苷, 红景天苷',
        hant: '玫瑰紅景天, 黃金根',
        hans: '玫瑰红景天, 黄金根',
    },
    reishi: {
        search: '靈芝, 灵芝, 赤芝, 靈芝孢子粉, 灵芝孢子粉, 破壁孢子粉, 靈芝多醣, 灵芝多糖',
        hant: '赤芝, 靈芝孢子粉',
        hans: '赤芝, 灵芝孢子粉',
    },
    'lions-mane': {
        search: '猴頭菇, 猴头菇, 猴頭菌, 猴头菌, 山伏茸, 獅鬃菇, 狮鬃菇',
        hant: '猴頭菌, 獅鬃菇',
        hans: '猴头菌, 狮鬃菇',
    },
    'holy-basil': {
        search: '聖羅勒, 圣罗勒, 圖爾西, 图尔西, 打拋葉, 打抛叶, 嘎拋, 嘎抛, 神聖羅勒, 神圣罗勒, 九層塔, 九层塔',
        hant: '圖爾西, 打拋葉',
        hans: '图尔西, 打抛叶',
    },
    'vitamin-a': {
        search: '維他命A, 维他命A, 維生素A, 维生素A, 視黃醇, 视黄醇, 視網醇, 维A, 維A, 胡蘿蔔素, 胡萝卜素, β-胡蘿蔔素, β-胡萝卜素, 魚肝油, 鱼肝油, 夜盲',
        hant: '維他命A, 視黃醇',
        hans: '维A, 视黄醇',
    },
    'vitamin-b1': {
        search: '維他命B1, 维他命B1, 維生素B1, 维生素B1, 硫胺, 硫胺素, 噻胺, 苯磷硫胺, 腳氣病, 脚气病, 韋尼克腦病, 韦尼克脑病, B群, B族',
        hant: '維他命B1, 硫胺',
        hans: '硫胺素',
    },
    'vitamin-b3': {
        search: '維他命B3, 维他命B3, 維生素B3, 维生素B3, 菸鹼酸, 烟酸, 菸鹼醯胺, 烟酰胺, 尼克酸, 維生素PP, 维生素PP, 癩皮病, 糙皮病, B群, B族',
        hant: '維他命B3, 菸鹼酸, 菸鹼醯胺',
        hans: '烟酸, 烟酰胺',
    },
    'vitamin-b6': {
        search: '維他命B6, 维他命B6, 維生素B6, 维生素B6, 吡哆醇, 吡哆醛, 吡哆胺, 磷酸吡哆醛, P5P, B群, B族',
        hant: '維他命B6, 吡哆醇',
        hans: '吡哆醇',
    },
    'vitamin-b12': {
        search: '維他命B12, 维他命B12, 維生素B12, 维生素B12, 鈷胺素, 钴胺素, 氰鈷胺, 氰钴胺, 甲鈷胺, 甲钴胺, 羥鈷胺, 羟钴胺, 腺苷鈷胺, 腺苷钴胺, 彌可保, 弥可保, 惡性貧血, 恶性贫血, B群, B族',
        hant: '維他命B12, 鈷胺素, 甲鈷胺',
        hans: '钴胺素, 甲钴胺',
    },
    'vitamin-c': {
        search: '維他命C, 维他命C, 維生素C, 维生素C, 抗壞血酸, 抗坏血酸, 维C, 維C, VC, 泡騰片, 泡腾片, 壞血病, 坏血病',
        hant: '維他命C, 抗壞血酸',
        hans: '维C, 抗坏血酸',
    },
    'vitamin-d3': {
        search: '維他命D3, 维他命D3, 維生素D3, 维生素D3, 維他命D, 维他命D, 維生素D, 维生素D, 膽鈣化醇, 胆钙化醇, 膽促鈣醇, 维D, 維D, 陽光維生素, 阳光维生素, 佝僂病, 佝偻病, 軟骨症, 软骨病',
        hant: '維他命D3, 膽鈣化醇',
        hans: '维D, 胆钙化醇',
    },
    'vitamin-e': {
        search: '維他命E, 维他命E, 維生素E, 维生素E, 生育酚, 生育醇, α-生育酚, 三烯生育酚, 生育三烯酚, 维E, 維E',
        hant: '維他命E, 生育醇',
        hans: '维E, 生育酚',
    },
    'vitamin-k2': {
        search: '維他命K2, 维他命K2, 維生素K2, 维生素K2, 維他命K, 维他命K, 維生素K, 维生素K, 甲萘醌, 甲基萘醌, 四烯甲萘醌, MK-7, MK-4, 納豆, 纳豆',
        hant: '維他命K2, 甲萘醌',
        hans: '甲萘醌, MK-7',
    },
    folate: {
        search: '葉酸, 叶酸, 維生素B9, 维生素B9, 維他命B9, 维他命B9, 葉酸片, 叶酸片, 斯利安, 甲基葉酸, 甲基叶酸, 活性葉酸, 活性叶酸, 備孕, 备孕, 神經管缺陷, 神经管缺陷',
        hant: '維他命B9, 葉酸片',
        hans: '维生素B9, 叶酸片',
    },
    oxygen: {
        search: '氧, 醫用氧, 医用氧, 罐裝氧氣, 罐装氧气, 氧氣瓶, 氧气瓶, 製氧機, 制氧机, 吸氧, 氧吧',
        hant: '氧, 醫用氧, 罐裝氧氣',
        hans: '氧, 医用氧, 罐装氧气',
    },
    air: {
        search: '大氣, 大气, 新鮮空氣, 新鲜空气',
        hant: '大氣',
        hans: '大气',
    },
    glucose: {
        search: '右旋糖, 血糖, 葡萄糖片, 葡萄糖粉, 葡萄糖水, 葡萄糖凝膠, 葡萄糖凝胶, 口服葡萄糖, 低血糖, 糖, 單糖, 单糖, 玉米糖',
        hant: '右旋糖, 血糖, 葡萄糖片',
        hans: '右旋糖, 血糖, 葡萄糖片',
    },
    sugar: {
        search: '蔗糖, 砂糖, 白糖, 白砂糖, 細砂糖, 细砂糖, 幼砂糖, 綿白糖, 绵白糖, 糖粉, 方糖, 冰糖, 紅糖, 红糖, 黑糖, 赤砂糖, 黃糖, 黄糖, 食糖, 糖, 雙醣, 双糖, 二糖',
        hant: '蔗糖, 砂糖, 方糖',
        hans: '蔗糖, 白糖, 方糖',
    },
    starch: {
        search: '澱粉, 淀粉, 玉米澱粉, 玉米淀粉, 太白粉, 生粉, 地瓜粉, 木薯粉, 馬鈴薯澱粉, 马铃薯淀粉, 直鏈澱粉, 直链淀粉, 支鏈澱粉, 支链淀粉, 抗性澱粉, 抗性淀粉, 碳水, 碳水化合物, 米飯, 米饭, 主食',
        hant: '太白粉, 玉米澱粉, 碳水化合物',
        hans: '生粉, 玉米淀粉, 碳水化合物',
    },
    'black-tea': {
        search: '濃茶, 浓茶, 濃紅茶, 浓红茶, 奶茶, 港式奶茶, 檸檬茶, 柠檬茶, 英式紅茶, 英式红茶, 伯爵茶, 錫蘭紅茶, 锡兰红茶, 阿薩姆, 阿萨姆, 大吉嶺, 大吉岭, 祁門紅茶, 祁门红茶, 正山小種, 正山小种, 滇紅, 滇红, 金駿眉, 金骏眉, 茶, 茶葉, 茶叶',
        hant: '濃茶, 奶茶, 伯爵茶, 阿薩姆, 祁門紅茶',
        hans: '浓茶, 奶茶, 伯爵茶, 阿萨姆, 祁门红茶',
    },
    coffee: {
        search: '咖啡因飲料, 咖啡因饮料, 黑咖啡, 美式咖啡, 美式, 拿鐵, 拿铁, 拿鐵咖啡, 拿铁咖啡, 卡布奇諾, 卡布奇诺, 濃縮咖啡, 浓缩咖啡, 義式濃縮, 意式浓缩, 特濃咖啡, 特浓咖啡, 澳白, 摩卡, 瑪奇朵, 玛奇朵, 手沖咖啡, 手冲咖啡, 滴濾咖啡, 滴滤咖啡, 即溶咖啡, 速溶咖啡, 冷萃, 冷萃咖啡, 冰咖啡, 法壓壺, 法压壶, 摩卡壺, 摩卡壶, 土耳其咖啡, 阿拉比卡, 羅布斯塔, 罗布斯塔, 咖啡豆',
        hant: '濃縮咖啡, 美式咖啡, 拿鐵, 卡布奇諾, 即溶咖啡',
        hans: '浓缩咖啡, 美式咖啡, 拿铁, 卡布奇诺, 速溶咖啡',
    },
    'green-tea': {
        search: '濃綠茶, 浓绿茶, 濃茶, 浓茶, 抹茶, 煎茶, 玉露, 龍井, 龙井, 西湖龍井, 西湖龙井, 碧螺春, 毛尖, 信陽毛尖, 信阳毛尖, 黃山毛峰, 黄山毛峰, 茉莉花茶, 香片, 珠茶, 綠茶萃取物, 绿茶提取物, 茶多酚, 兒茶素, 儿茶素, 茶, 茶葉, 茶叶',
        hant: '抹茶, 煎茶, 龍井, 碧螺春, 茉莉花茶',
        hans: '抹茶, 煎茶, 龙井, 碧螺春, 茉莉花茶',
    },
    'monster-energy': {
        search: '魔爪能量飲料, 魔爪能量饮料, 魔爪能量風味飲料, 魔爪能量风味饮料, 魔爪超越, 魔爪無糖, 魔爪无糖, 魔爪果汁, 魔爪咖啡, 怪獸, 怪兽, 怪獸飲料, 怪兽饮料, 能量飲料, 能量饮料, 功能飲料, 功能饮料, 提神飲料, 提神饮料, 牛磺酸',
        hant: '魔爪能量飲料, 魔爪超越, 能量飲料',
        hans: '魔爪能量饮料, 魔爪超越, 能量饮料',
    },
    chlorphenamine: {
        search: '氯苯那敏, 馬來酸氯苯那敏, 马来酸氯苯那敏, 撲爾敏, 扑尔敏, 氯苯吡胺, 氯菲安明, 抗組織胺, 抗组胺, 抗過敏藥, 抗过敏药, 感冒藥, 感冒药, 白兔, 白兔糖漿, 白兔糖浆, 白兔口服液',
        hant: '撲爾敏, 馬來酸氯苯那敏',
        hans: '扑尔敏, 马来酸氯苯那敏',
    },
    guaifenesin: {
        search: '愈創甘油醚, 愈创甘油醚, 愈創木酚甘油醚, 愈创木酚甘油醚, 甘油愈創木酯, 甘油愈创木酯, 祛痰藥, 祛痰药, 化痰藥, 化痰药, 止咳糖漿, 止咳糖浆, 白兔, 白兔糖漿, 白兔糖浆, 白兔口服液',
        hant: '愈創木酚甘油醚, 甘油愈創木酯',
        hans: '愈创木酚甘油醚, 甘油愈创木酯',
    },
    isrib: {
        search: 'ISRIB, 整合壓力反應抑制劑, 综合应激反应抑制剂, 壓力反應抑制劑, 应激反应抑制剂, 反式 ISRIB, A15, ISRIB-A15, eIF2B, eIF2α, 益智藥, 益智药, 聰明藥, 聪明药, 腦霧, 脑雾, 腦損傷, 脑损伤, 腦外傷, 脑外伤, 腦震盪, 脑震荡, 記憶增強, 记忆增强, 認知增強, 认知增强',
        hant: '整合壓力反應抑制劑, 反式 ISRIB',
        hans: '综合应激反应抑制剂, 反式 ISRIB',
    },
    avizafone: {
        search: '阿維扎封, 阿维扎封, 前藥, 前药, 地西泮前藥, 地西泮前药, 安定前藥, 安定前药, 水溶性地西泮, 賴氨酸地西泮, 赖氨酸地西泮, 神經毒劑, 神经毒剂, 神經性毒劑, 神经性毒剂, 沙林, 索曼, 塔崩, 自動注射器, 自动注射器, 解毒劑, 解毒剂, 阿托平, 阿托品, 氯解磷定, 苯二氮平類, 苯二氮䓬类',
        hant: '地西泮前藥, 水溶性地西泮',
        hans: '地西泮前药, 水溶性地西泮',
    },
    metformin: {
        search: '甲福明, 格華止, 格华止, 庫魯化, 库鲁化, 鹽酸二甲雙胍, 盐酸二甲双胍, 二甲雙胍緩釋片, 二甲双胍缓释片, 降糖藥, 降糖药',
        hant: '甲福明, 庫魯化, 格華止',
        hans: '甲福明, 格华止',
    // The estradiol family (scripts/sync-substances.mjs): brand names, and
    // the words a search for hormone therapy uses.
    estradiol: {
        search: '雌二醇片, 半水合雌二醇, 諾坤復, 诺坤复, 芬嗎通, 芬吗通, 雌激素, 女性荷爾蒙, 女性激素',
        hant: '半水合雌二醇, 諾坤復',
        hans: '诺坤复, 芬吗通',
    },
    'estradiol-benzoate': {
        search: '苯甲雌二醇, 雌激素針劑, 雌激素针剂, 雌激素',
        hant: '',
        hans: '',
    },
    'estradiol-gel': {
        search: '愛斯妥, 爱斯妥, 健民雌二醇凝膠, 健民雌二醇凝胶, 雌激素凝膠, 雌激素凝胶, 雌激素',
        hant: '愛斯妥',
        hans: '爱斯妥',
    },
    'estradiol-patch': {
        search: '雌二醇貼, 雌二醇贴, 雌激素貼片, 雌激素贴片, 雌激素',
        hant: '',
        hans: '',
    },
    },
    // Medicines for blood pressure and the heart: brand names and the older
    // names people still say (心得安, 速尿, 双氢克尿噻), and the kind of
    // medicine, so a search for 降压药 finds them all.
    metoprolol: {
        search: '倍他樂克, 倍他乐克, 酒石酸美托洛爾, 酒石酸美托洛尔, 琥珀酸美托洛爾, 琥珀酸美托洛尔, 美多心安, β受體阻斷劑, β受体阻滞剂, 乙型阻斷劑, β阻滞剂, 降壓藥, 降压药, 降血壓藥, 降血压药, 高血壓藥, 高血压药, 降心率藥, 降心率药',
        hant: '酒石酸美托洛爾, 琥珀酸美托洛爾',
        hans: '倍他乐克, 美多心安',
    },
    atenolol: {
        search: '天諾敏, 天诺敏, 氨醯心安, 氨酰心安, β受體阻斷劑, β受体阻滞剂, 乙型阻斷劑, β阻滞剂, 降壓藥, 降压药, 降血壓藥, 降血压药, 高血壓藥, 高血压药, 降心率藥, 降心率药',
        hant: '天諾敏',
        hans: '氨酰心安',
    },
    bisoprolol: {
        search: '比索洛爾, 毕索洛尔, 康肯, 康忻, 富馬酸比索洛爾, 富马酸比索洛尔, β受體阻斷劑, β受体阻滞剂, 乙型阻斷劑, β阻滞剂, 降壓藥, 降压药, 降血壓藥, 降血压药, 高血壓藥, 高血压药, 降心率藥, 降心率药',
        hant: '康肯',
        hans: '康忻',
    },
    carvedilol: {
        search: '達利全, 达利全, β受體阻斷劑, β受体阻滞剂, 乙型阻斷劑, β阻滞剂, 降壓藥, 降压药, 降血壓藥, 降血压药, 高血壓藥, 高血压药, 降心率藥, 降心率药',
        hant: '達利全',
        hans: '达利全',
    },
    nebivolol: {
        search: '奈必洛爾, 耐比洛爾, β受體阻斷劑, β受体阻滞剂, 乙型阻斷劑, β阻滞剂, 降壓藥, 降压药, 降血壓藥, 降血压药, 高血壓藥, 高血压药, 降心率藥, 降心率药',
        hant: '',
        hans: '',
    },
    labetalol: {
        search: '柳胺苄心定, 柳胺芐心定, 鹽酸拉貝洛爾, 盐酸拉贝洛尔, β受體阻斷劑, β受体阻滞剂, 乙型阻斷劑, β阻滞剂, 降壓藥, 降压药, 降血壓藥, 降血压药, 高血壓藥, 高血压药',
        hant: '',
        hans: '柳胺苄心定',
    },
    arotinolol: {
        search: '阿爾馬爾, 阿尔马尔, 鹽酸阿羅洛爾, 盐酸阿罗洛尔, 阿羅洛爾片, 阿罗洛尔片, 原發性震顫, 原发性震颤, 特發性震顫, 特发性震颤, β受體阻斷劑, β受体阻滞剂, 乙型阻斷劑, β阻滞剂, 降壓藥, 降压药, 降血壓藥, 降血压药, 高血壓藥, 高血压药, 降心率藥, 降心率药',
        hant: '阿爾馬爾',
        hans: '阿尔马尔',
    },
    amlodipine: {
        search: '脈優, 脉优, 絡活喜, 络活喜, 苯磺酸氨氯地平, 苯磺酸氨氯地平片, 地平類, 地平类, 鈣離子通道阻斷劑, 钙通道阻滞剂, 鈣通道阻斷劑, 钙拮抗剂, 降壓藥, 降压药, 降血壓藥, 降血压药, 高血壓藥, 高血压药',
        hant: '脈優',
        hans: '络活喜',
    },
    nifedipine: {
        search: '心痛定, 拜新同, 冠達悅, 冠达悦, 硝苯地平緩釋片, 硝苯地平缓释片, 硝苯地平控釋片, 硝苯地平控释片, 地平類, 地平类, 鈣離子通道阻斷劑, 钙通道阻滞剂, 鈣通道阻斷劑, 钙拮抗剂, 降壓藥, 降压药, 降血壓藥, 降血压药, 高血壓藥, 高血压药',
        hant: '冠達悅',
        hans: '拜新同, 心痛定',
    },
    felodipine: {
        search: '波依定, 普心寧, 普心宁, 非洛地平緩釋片, 非洛地平缓释片, 地平類, 地平类, 鈣離子通道阻斷劑, 钙通道阻滞剂, 鈣通道阻斷劑, 钙拮抗剂, 降壓藥, 降压药, 降血壓藥, 降血压药, 高血壓藥, 高血压药',
        hant: '普心寧',
        hans: '波依定',
    },
    diltiazem: {
        search: '地爾硫卓, 地尔硫卓, 合心爽, 鹽酸地爾硫䓬, 盐酸地尔硫䓬, 鈣離子通道阻斷劑, 钙通道阻滞剂, 鈣通道阻斷劑, 钙拮抗剂, 降壓藥, 降压药, 降血壓藥, 降血压药, 高血壓藥, 高血压药, 降心率藥, 降心率药',
        hant: '地爾硫卓',
        hans: '合心爽, 地尔硫卓',
    },
    verapamil: {
        search: '異搏定, 异搏定, 鹽酸維拉帕米, 盐酸维拉帕米, 鈣離子通道阻斷劑, 钙通道阻滞剂, 鈣通道阻斷劑, 钙拮抗剂, 降壓藥, 降压药, 降血壓藥, 降血压药, 高血壓藥, 高血压药, 降心率藥, 降心率药',
        hant: '',
        hans: '异搏定',
    },
    captopril: {
        search: '開博通, 开博通, 巰甲丙脯酸, 巯甲丙脯酸, 血管張力素轉化酶抑制劑, 血管紧张素转换酶抑制剂, ACEI, 普利類, 普利类, 降壓藥, 降压药, 降血壓藥, 降血压药, 高血壓藥, 高血压药',
        hant: '',
        hans: '开博通',
    },
    enalapril: {
        search: '悅寧定, 悦宁定, 馬來酸依那普利, 马来酸依那普利, 血管張力素轉化酶抑制劑, 血管紧张素转换酶抑制剂, ACEI, 普利類, 普利类, 降壓藥, 降压药, 降血壓藥, 降血压药, 高血壓藥, 高血压药',
        hant: '',
        hans: '悦宁定',
    },
    lisinopril: {
        search: '捷賜瑞, 捷赐瑞, 血管張力素轉化酶抑制劑, 血管紧张素转换酶抑制剂, ACEI, 普利類, 普利类, 降壓藥, 降压药, 降血壓藥, 降血压药, 高血壓藥, 高血压药',
        hant: '捷賜瑞',
        hans: '捷赐瑞',
    },
    ramipril: {
        search: '瑞泰, 血管張力素轉化酶抑制劑, 血管紧张素转换酶抑制剂, ACEI, 普利類, 普利类, 降壓藥, 降压药, 降血壓藥, 降血压药, 高血壓藥, 高血压药',
        hant: '',
        hans: '瑞泰',
    },
    perindopril: {
        search: '雅施達, 雅施达, 培哚普利叔丁胺, 精氨酸培哚普利, 培哚普利精胺酸, 血管張力素轉化酶抑制劑, 血管紧张素转换酶抑制剂, ACEI, 普利類, 普利类, 降壓藥, 降压药, 降血壓藥, 降血压药, 高血壓藥, 高血压药',
        hant: '雅施達',
        hans: '雅施达',
    },
    benazepril: {
        search: '洛汀新, 鹽酸貝那普利, 盐酸贝那普利, 血管張力素轉化酶抑制劑, 血管紧张素转换酶抑制剂, ACEI, 普利類, 普利类, 降壓藥, 降压药, 降血壓藥, 降血压药, 高血壓藥, 高血压药',
        hant: '',
        hans: '洛汀新',
    },
    losartan: {
        search: '可悅您, 可悦您, 科素亞, 科素亚, 氯沙坦鉀, 氯沙坦钾, 血管張力素受體阻斷劑, 血管紧张素受体拮抗剂, ARB, 沙坦類, 沙坦类, 降壓藥, 降压药, 降血壓藥, 降血压药, 高血壓藥, 高血压药',
        hant: '可悅您',
        hans: '科素亚',
    },
    valsartan: {
        search: '得安穩, 得安稳, 代文, 血管張力素受體阻斷劑, 血管紧张素受体拮抗剂, ARB, 沙坦類, 沙坦类, 降壓藥, 降压药, 降血壓藥, 降血压药, 高血壓藥, 高血压药',
        hant: '得安穩',
        hans: '代文',
    },
    telmisartan: {
        search: '美卡素, 血管張力素受體阻斷劑, 血管紧张素受体拮抗剂, ARB, 沙坦類, 沙坦类, 降壓藥, 降压药, 降血壓藥, 降血压药, 高血壓藥, 高血压药',
        hant: '',
        hans: '美卡素',
    },
    candesartan: {
        search: '必洛斯, 博脈舒, 博脉舒, 坎地沙坦酯, 血管張力素受體阻斷劑, 血管紧张素受体拮抗剂, ARB, 沙坦類, 沙坦类, 降壓藥, 降压药, 降血壓藥, 降血压药, 高血壓藥, 高血压药',
        hant: '',
        hans: '必洛斯, 坎地沙坦酯',
    },
    olmesartan: {
        search: '傲坦, 雅脈, 雅脉, 奧美沙坦酯, 奥美沙坦酯, 血管張力素受體阻斷劑, 血管紧张素受体拮抗剂, ARB, 沙坦類, 沙坦类, 降壓藥, 降压药, 降血壓藥, 降血压药, 高血壓藥, 高血压药',
        hant: '',
        hans: '傲坦, 奥美沙坦酯',
    },
    hydrochlorothiazide: {
        search: '雙氫克尿噻, 双氢克尿噻, 氫氯噻𠯤, 噻嗪類利尿劑, 噻嗪类利尿剂, 利尿劑, 利尿剂, 排尿劑, 利尿藥, 利尿药, 降壓藥, 降压药, 降血壓藥, 降血压药, 高血壓藥, 高血压药',
        hant: '',
        hans: '双氢克尿噻',
    },
    chlortalidone: {
        search: '氯酞酮, 利尿劑, 利尿剂, 排尿劑, 利尿藥, 利尿药, 降壓藥, 降压药, 降血壓藥, 降血压药, 高血壓藥, 高血压药',
        hant: '氯酞酮',
        hans: '氯酞酮',
    },
    indapamide: {
        search: '納催離, 纳催离, 壽比山, 寿比山, 吲達帕胺緩釋片, 吲达帕胺缓释片, 利尿劑, 利尿剂, 排尿劑, 利尿藥, 利尿药, 降壓藥, 降压药, 降血壓藥, 降血压药, 高血壓藥, 高血压药',
        hant: '',
        hans: '纳催离',
    },
    spironolactone: {
        search: '安體舒通, 安体舒通, 安達通, 安达通, 螺旋內酯, 螺旋内酯, 抗雄, 抗雄激素, 利尿劑, 利尿剂, 排尿劑, 利尿藥, 利尿药, 降壓藥, 降压药, 降血壓藥, 降血压药, 高血壓藥, 高血压药',
        hant: '安達通',
        hans: '安体舒通',
    },
    furosemide: {
        search: '速尿, 來適泄, 来适泄, 呋喃苯胺酸, 利尿劑, 利尿剂, 排尿劑, 利尿藥, 利尿药, 降壓藥, 降压药, 降血壓藥, 降血压药, 高血壓藥, 高血压药',
        hant: '來適泄',
        hans: '速尿',
    },
    doxazosin: {
        search: '可多華, 可多华, 甲磺酸多沙唑嗪, α阻斷劑, α受体阻滞剂, 降壓藥, 降压药, 降血壓藥, 降血压药, 高血壓藥, 高血压药',
        hant: '',
        hans: '可多华',
    },
    methyldopa: {
        search: '愛道美, 爱道美, α-甲基多巴, 降壓藥, 降压药, 降血壓藥, 降血压药, 高血壓藥, 高血压药',
        hant: '',
        hans: '爱道美',
    },
    hydralazine: {
        search: '肼苯噠嗪, 肼苯哒嗪, 鹽酸肼屈嗪, 盐酸肼屈嗪, 降壓藥, 降压药, 降血壓藥, 降血压药, 高血壓藥, 高血压药',
        hant: '肼苯噠嗪',
        hans: '肼苯哒嗪',
    },
    minoxidil: {
        search: '落健, 長壓定, 长压定, 生髮藥, 生发药, 口服米諾地爾, 口服米诺地尔, 降壓藥, 降压药, 降血壓藥, 降血压药, 高血壓藥, 高血压药',
        hant: '落健',
        hans: '长压定',
    },
    digoxin: {
        search: '狄戈辛, 毛地黃, 毛地黄, 洋地黃, 洋地黄, 強心苷, 强心苷, 降心率藥, 降心率药',
        hant: '',
        hans: '',
    },
};

/* Names to search an entry by that Wikidata doesn't give, beside the ones
   it does: brand names, mostly. */
const MORE_SEARCH = {
    // Concerta, its extended-release tablet: 专注达 on the mainland, 專思達
    // in Taiwan; and Ritalin, 利他林 and 利他能.
    methylphenidate: '专注达, 專注達, 專思達, 专思达, 盐酸哌甲酯缓释片, 鹽酸哌甲酯緩釋片, 哌甲酯缓释片, 哌甲酯緩釋片, 盐酸哌甲酯, 鹽酸哌甲酯, 鹽酸派醋甲酯, 派醋甲酯長效錠, 利他林, 利他能',
    zolpidem: '思诺思, 思諾思, 使蒂諾斯, 使蒂诺斯, 酒石酸唑吡坦, 酒石酸唑吡坦片',
    // 愈美片 is guaifenesin with DXM; it's the DXM that's the drug here.
    dextromethorphan: '愈美片, 愈美, 氢溴酸右美沙芬, 氫溴酸右美沙芬, 右美沙芬片',
    // The estradiol family that Wikidata names: brand names, and the words
    // a search for hormone therapy uses.
    'estradiol-valerate': '補佳樂, 补佳乐, 仙靜, 仙静, 克齡蒙, 克龄蒙, 戊酸雌二醇片, 富士日雌, 雌激素, 女性荷爾蒙, 女性激素',
    'estradiol-cypionate': '雌激素針劑, 雌激素针剂, 雌激素',
    'estradiol-enanthate': '雌激素針劑, 雌激素针剂, 雌激素',
    'estradiol-spray': '雌激素噴霧, 雌激素喷雾, 雌激素',
    // Medicines for blood pressure and the heart that Wikidata names
    propranolol: '心得安, 恩特來, 恩特来, 鹽酸普萘洛爾, 盐酸普萘洛尔, β受體阻斷劑, β受体阻滞剂, 乙型阻斷劑, β阻滞剂, 降壓藥, 降压药, 降血壓藥, 降血压药, 高血壓藥, 高血压药, 降心率藥, 降心率药',
    irbesartan: '安博維, 安博维, 安普諾維, 安普诺维, 血管張力素受體阻斷劑, 血管紧张素受体拮抗剂, ARB, 沙坦類, 沙坦类, 降壓藥, 降压药, 降血壓藥, 降血压药, 高血壓藥, 高血压药',
    prazosin: '脈寧平, 脉宁平, 鹽酸哌唑嗪, 盐酸哌唑嗪, α阻斷劑, α受体阻滞剂, 降壓藥, 降压药, 降血壓藥, 降血压药, 高血壓藥, 高血压药',
    guanfacine: '樂兒靜, 乐儿静, 鹽酸胍法辛, 盐酸胍法辛, 胍法新, 降壓藥, 降压药, 降血壓藥, 降血压药, 高血壓藥, 高血压药',
    // 酸奶葡萄 is what tianeptine goes by among people who take it.
    tianeptine: '酸奶葡萄',
    ivabradine: '可蘭特, 可兰特, 鹽酸伊伐布雷定, 盐酸伊伐布雷定, 降心率藥, 降心率药',
};

const CJK = /[㐀-鿿]/;
const cjkShare = s => [...s].filter(c => CJK.test(c)).length / Math.max(1, [...s].length);
// A title's disambiguation: "鴉片 (藥物)".
const bare = t => t?.replace(/\s*[（(][^）)]*[）)]\s*$/, '').trim();

/** A name worth showing: mostly Chinese and short. A systematic name a
 *  line long ("3,4-亞甲二氧基甲基苯丙胺") reads worse than the catalogue's own. */
const showable = n => n && !WRONG.has(n) && cjkShare(n) >= 0.5 && [...n].length <= 10 && !/[,，]/.test(n);
/** A name worth searching by: has Chinese in it at all. */
const searchable = n => n && !WRONG.has(n) && CJK.test(n) && [...n].length <= 40;

/** An opening of up to about 160 characters, cut after a full sentence. */
function opening(text) {
    if (!text) return '';
    // Wikipedia's plain text can leave a bracket of a template it didn't
    // print; mended first, so the bracket taken out below takes its pair.
    const para = mendPairs(text.split('\n').map(s => s.trim()).find(s => CJK.test(s)) ?? '');
    const clean = para
        .replace(/[（(][^（()）]*[）)]/g, m => (CJK.test(m) && m.length < 30 ? m : ''))
        .replace(/\s{2,}/g, ' ')
        .trim();
    const sentences = clean.match(/[^。！？]+[。！？]?/g) ?? [clean];
    let out = '';
    for (const s of sentences) {
        if (out && (out + s).length > 160) break;
        out += s;
    }
    return mendPairs(out.trim());
}

const index = JSON.parse(await fs.readFile(path.join(DATA, 'index.json'), 'utf8'));
let named = 0;
let summarised = 0;
for (const e of index) {
    delete e.zh;
    delete e.zhHans;
    delete e.zhAliases;
    const file = path.join(SUBS, `${e.id}.json`);
    let d;
    try {
        d = JSON.parse(await fs.readFile(file, 'utf8'));
    } catch {
        continue;
    }
    delete d.zh;
    delete d.zhHans;
    delete d.summaryZh;
    delete d.summaryZhHans;
    delete d.zhOther;
    delete d.zhHansOther;
    // Its links to zh.wikipedia from before go, unless it was written by
    // hand with them (lib/hand.mjs); the article found now adds its own.
    if (!writtenByHand(d)) d.helpfulLinks = (d.helpfulLinks ?? []).filter(l => !/zh\.wikipedia\.org/.test(l.url));
    const qid = d.wikidata ?? qidOf[e.id];
    const it = qid && items[qid];
    if (it) {
        const w = it.zhwiki ? wiki[it.zhwiki] : undefined;
        const t = w?.titles ?? {};
        const L = it.labels;
        // Taiwan's name first, then Hong Kong's, then any traditional one,
        // then any Chinese name put into Taiwan's writing by Wikipedia's own
        // converter; and the same for the mainland's.
        const hant = [L['zh-tw'], bare(t['zh-tw']), L['zh-hant'], L['zh-hk'], bare(t['zh-hk']), twForm(L['zh']), twForm(bare(t['zh']))].find(showable);
        const hans = [L['zh-cn'], bare(t['zh-cn']), L['zh-hans'], cnForm(L['zh']), cnForm(bare(t['zh'])), cnForm(hant)].find(showable);
        // An acronym or a code ("LSD", "2C-B", "MDMA") is what people call it here too.
        const keepLatin = /^[A-Z0-9αβγ][A-Za-z0-9αβγ,()\-]{0,9}$/.test(e.name) && /[A-Z0-9]{2}/.test(e.name);
        // A hand-kept name stands whatever the converter said; otherwise the
        // writing's own name, unless the catalogue's is what people say.
        const chosen = TAIWAN[e.id] ?? (keepLatin ? '' : hant);
        const chosenHans = MAINLAND[e.id] ?? (keepLatin ? '' : hans) ?? (TAIWAN[e.id] ? cnForm(TAIWAN[e.id]) : '');
        if (chosen) {
            e.zh = d.zh = chosen;
            named++;
        }
        if (chosenHans) e.zhHans = d.zhHans = chosenHans;
        // Searched by any of its Chinese names, in either writing, so
        // 愷他命 and 氯胺酮 both find ketamine whichever one is being read.
        // The names the hand-kept ones displaced are among them.
        const all = new Set(
            [...Object.values(L), ...Object.values(t).map(bare), ...Object.values(it.aliases).flat(), hant, hans, ...(MORE_SEARCH[e.id]?.split(', ') ?? [])]
                .filter(Boolean)
                .flatMap(bothForms)
                .filter(searchable),
        );
        for (const n of [e.zh, e.zhHans]) if (n) all.delete(n);
        if (all.size) e.zhAliases = [...all].join(', ');
        // The few of those a page is worth naming under the one it leads
        // with: short, in that writing, and not the other writing's form of
        // one already named, so 愷他命's page names 氯胺酮 and K他命.
        const others = (own, otherOwn, form, other) => {
            const shown = [];
            // The other writing's own name is one of these, where it reads
            // in this writing too: Taiwan sees 氯胺酮 on a packet as well.
            for (const n of [otherOwn, ...all]) {
                if (!n) continue;
                if (!showable(n) || form(n) !== n || n === own || shown.some(s => other(s) === n)) continue;
                shown.push(n);
                if (shown.length === 4) break;
            }
            return shown.join(', ');
        };
        /* A hand-kept name is written in its own writing by hand, so it
           doesn't belong on the other's page (愷他命 keeps a character
           简体中文 doesn't use); one the converter gave does. */
        if (e.zh) d.zhOther = others(e.zh, MAINLAND[e.id] ? '' : e.zhHans, twForm, cnForm) || undefined;
        if (e.zhHans) d.zhHansOther = others(e.zhHans, TAIWAN[e.id] ? '' : e.zh, cnForm, twForm) || undefined;
        const summary = opening(w?.['zh-tw']);
        if (summary) {
            d.summaryZh = summary;
            summarised++;
        }
        const summaryHans = opening(w?.['zh-cn']);
        if (summaryHans) d.summaryZhHans = summaryHans;
        if (it.zhwiki) {
            // The same article, served in each writing (Substance.tsx shows
            // a reader the one in theirs).
            const title = encodeURIComponent(it.zhwiki.replace(/ /g, '_'));
            d.helpfulLinks.push(
                { title: '維基百科', description: 'zh:Encyclopedia article', url: `https://zh.wikipedia.org/zh-tw/${title}` },
                { title: '维基百科', description: 'zh:Encyclopedia article', url: `https://zh.wikipedia.org/zh-cn/${title}` },
            );
        }
    } else if (TAIWAN[e.id] || MAINLAND[e.id]) {
        // A hand-kept name stands even where Wikidata knows nothing of it.
        if (TAIWAN[e.id]) {
            e.zh = d.zh = TAIWAN[e.id];
            named++;
        }
        const h = MAINLAND[e.id] ?? (TAIWAN[e.id] && cnForm(TAIWAN[e.id]));
        if (h) e.zhHans = d.zhHans = h;
        const other = HAND_OTHER[e.id];
        if (other) {
            e.zhAliases = other.search;
            d.zhOther = other.hant;
            d.zhHansOther = other.hans;
        }
    }
    await fs.writeFile(file, JSON.stringify(d));
}
await fs.writeFile(path.join(DATA, 'index.json'), JSON.stringify(index));
console.log(
    `${named} names in 正體中文 and ${index.filter(e => e.zhHans).length} in 简体中文, ` +
        `${index.filter(e => e.zhAliases).length} with Chinese names to search by, ${summarised} openings`,
);
