import type { IndexEntry } from './data';
import { currentLang } from './i18n';

/* 胡锦涛, kept as 寻寻 is (lib/xunxun.ts): not in the catalogue's files, but
   a search finds him from the first letters of a name ("hu", "胡", "hjt"),
   as a row like any other, and the row opens a page set out as a
   substance's is (pages/Hujintao.tsx), with his portrait where a structure
   is drawn. Added on his birthday, 21 December 2026, at the site owner's
   ask, with the portrait she gave.

   What the page says is plain fact, in three sections: his birthday (and,
   on the day itself, how old he turns), his life, and the offices he held.
   Each line is a whole sentence with no full stop, as the rest of the
   site's copy is. One language to a reader: 简体中文, 正體中文 or English. */

export const HU_ID = 'hujintao';

/** The square portrait drawn where a structure would be, and the whole one that closes the page. */
export const HU_PICTURE = '/hujintao.webp';
export const HU_PORTRAIT = '/hujintao-portrait.webp';

const BORN = { y: 1942, m: 11, d: 21 };

type Said<T> = { zhHans: T; zhHant: T; en: T };

const said = <T,>(x: Said<T>): T => {
    const l = currentLang();
    return l === 'zh-Hans' ? x.zhHans : l === 'zh-Hant' ? x.zhHant : x.en;
};

const NAME: Said<string> = { zhHans: '胡锦涛', zhHant: '胡錦濤', en: 'Hu Jintao' };

const ALIASES: Said<string> = {
    zhHans: '胡錦濤, Hu Jintao',
    zhHant: '胡锦涛, Hu Jintao',
    en: '胡锦涛, 胡錦濤',
};

const WHAT: Said<string> = {
    zhHans: '中华人民共和国前国家主席，中共中央前总书记',
    zhHant: '中華人民共和國前國家主席，中共中央前總書記',
    en: 'Former President of the People’s Republic of China and former General Secretary of the Chinese Communist Party',
};

/** Whether a date is his birthday, by the device's own calendar. */
export const isHuBirthday = (d: Date = new Date()) => d.getMonth() === BORN.m && d.getDate() === BORN.d;

/** How old he is on a date. */
const ageOn = (d: Date) => d.getFullYear() - BORN.y - (d.getMonth() < BORN.m || (d.getMonth() === BORN.m && d.getDate() < BORN.d) ? 1 : 0);

function birthday(d: Date): Said<string[]> {
    const today = isHuBirthday(d);
    const age = ageOn(d);
    return {
        zhHans: ['他于 1942 年 12 月 21 日生于江苏泰州，祖籍安徽绩溪', ...(today ? [`今天是他的 ${age} 岁生日，祝他生日快乐`] : [])],
        zhHant: ['他於 1942 年 12 月 21 日生於江蘇泰州，祖籍安徽績溪', ...(today ? [`今天是他的 ${age} 歲生日，祝他生日快樂`] : [])],
        en: ['He was born on 21 December 1942 in Taizhou, Jiangsu, and his family comes from Jixi, Anhui', ...(today ? [`Today is his ${age}th birthday, and we wish him a happy one`] : [])],
    };
}

const LIFE: Said<string[]> = {
    zhHans: [
        '他 1959 年考入清华大学水利工程系，1964 年加入中国共产党，1965 年毕业后留校工作',
        '他 1968 年起在甘肃从事水利建设和地方工作',
        '他 1985 年任贵州省委书记，1988 年任西藏自治区党委书记',
        '他 1992 年进入中共中央政治局常委会，1998 年任国家副主席',
    ],
    zhHant: [
        '他 1959 年考入清華大學水利工程系，1964 年加入中國共產黨，1965 年畢業後留校工作',
        '他 1968 年起在甘肅從事水利建設和地方工作',
        '他 1985 年任貴州省委書記，1988 年任西藏自治區黨委書記',
        '他 1992 年進入中共中央政治局常委會，1998 年任國家副主席',
    ],
    en: [
        'He entered the hydraulic engineering department of Tsinghua University in 1959, joined the Communist Party in 1964 and stayed on at the university after graduating in 1965',
        'From 1968 he worked in Gansu on water projects and then in local government',
        'He became Party Secretary of Guizhou in 1985 and of the Tibet Autonomous Region in 1988',
        'He joined the Politburo Standing Committee in 1992 and became Vice President in 1998',
    ],
};

const OFFICES: Said<string[]> = {
    zhHans: [
        '他 2002 年至 2012 年任中共中央总书记',
        '他 2003 年至 2013 年任中华人民共和国主席',
        '他 2004 年至 2012 年任中共中央军事委员会主席',
        '他在任期间提出科学发展观，倡导构建社会主义和谐社会',
    ],
    zhHant: [
        '他 2002 年至 2012 年任中共中央總書記',
        '他 2003 年至 2013 年任中華人民共和國主席',
        '他 2004 年至 2012 年任中共中央軍事委員會主席',
        '他在任期間提出科學發展觀，倡導構建社會主義和諧社會',
    ],
    en: [
        'He was General Secretary of the Communist Party from 2002 to 2012',
        'He was President of the People’s Republic of China from 2003 to 2013',
        'He chaired the Party’s Central Military Commission from 2004 to 2012',
        'In office he put forward the Scientific Outlook on Development and called for a harmonious socialist society',
    ],
};

const TITLES: Said<[string, string, string]> = {
    zhHans: ['生日', '生平', '任职'],
    zhHant: ['生日', '生平', '任職'],
    en: ['Birthday', 'Life', 'Offices'],
};

export const huName = () => said(NAME);
export const huWhat = () => said(WHAT);
export const huAliases = () => said(ALIASES);

/** The sections of the page, each with its lines, as of a date. */
export function huSections(d: Date = new Date()): { title: string; lines: string[] }[] {
    const [b, l, o] = said(TITLES);
    return [
        { title: b, lines: said(birthday(d)) },
        { title: l, lines: said(LIFE) },
        { title: o, lines: said(OFFICES) },
    ];
}

/** The row a search, Saved and "Looked at lately" show for him. */
export function huEntry(): IndexEntry {
    return {
        id: HU_ID,
        name: NAME.en,
        zh: NAME.zhHant,
        zhHans: NAME.zhHans,
        aliases: 'hjt',
        category: 'Other',
        form: 'capsule',
        status: '',
        chemicalClass: '',
        primaryBand: null,
        primaryDuration: null,
        richness: 0,
        says: huWhat(),
    };
}
