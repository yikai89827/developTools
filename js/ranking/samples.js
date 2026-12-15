/** 示例数据仅供动画演示，非权威统计 */

const SAMPLES = {
  electricity: {
    id: 'electricity',
    label: '全球用电量排名（16条翻页）',
    data: {
      theme: {
        badge: '能源统计',
        title: '全球用电量',
        subtitle: 'TOP 16 国家/地区',
        tagline: '示例数据 · 演示用',
        accent: '#7dffb3',
        accent2: '#67e8f9',
        badgeFrom: '#059669',
        badgeTo: '#047857',
      },
      format: { suffix: ' TWh', compact: true },
      options: { pageSize: 8, pageHoldMs: 2000, minPageMs: 7000, loop: true },
      items: [
        { name: '中国', value: 9200, desc: '全球用电第一大户', icon: '🇨🇳' },
        { name: '美国', value: 4300, desc: '人均用电领先', icon: '🇺🇸' },
        { name: '印度', value: 1800, desc: '增速最快之一', icon: '🇮🇳' },
        { name: '俄罗斯', value: 1100, desc: '能源出口大国', icon: '🇷🇺' },
        { name: '日本', value: 950, desc: '高效用电经济体', icon: '🇯🇵' },
        { name: '巴西', value: 620, desc: '水电占比较高', icon: '🇧🇷' },
        { name: '韩国', value: 580, desc: '制造业用电密集', icon: '🇰🇷' },
        { name: '加拿大', value: 560, desc: '人均用电很高', icon: '🇨🇦' },
        { name: '德国', value: 520, desc: '欧洲工业核心', icon: '🇩🇪' },
        { name: '法国', value: 450, desc: '核电占比突出', icon: '🇫🇷' },
        { name: '沙特', value: 380, desc: '油气经济体', icon: '🇸🇦' },
        { name: '英国', value: 300, desc: '服务业为主', icon: '🇬🇧' },
        { name: '意大利', value: 290, desc: '南欧工业国', icon: '🇮🇹' },
        { name: '墨西哥', value: 280, desc: '北美制造链条', icon: '🇲🇽' },
        { name: '西班牙', value: 250, desc: '可再生增长快', icon: '🇪🇸' },
        { name: '澳大利亚', value: 240, desc: '矿产与能源', icon: '🇦🇺' },
      ],
    },
  },
  phones: {
    id: 'phones',
    label: '全球手机销量排名',
    data: {
      theme: {
        badge: '消费电子',
        title: '全球手机销量',
        subtitle: 'TOP 8 品牌',
        tagline: '示例数据 · 演示用',
        accent: '#7dd3fc',
        accent2: '#c4b5fd',
        badgeFrom: '#2563eb',
        badgeTo: '#1d4ed8',
      },
      format: { suffix: ' 万台', compact: false },
      options: { pageSize: 8, pageHoldMs: 2000, minPageMs: 7000, loop: true },
      items: [
        { name: 'Samsung', value: 22600, desc: '安卓阵营龙头', icon: '📱' },
        { name: 'Apple', value: 20100, desc: '高端机型主导', icon: '🍎' },
        { name: 'Xiaomi', value: 14500, desc: '性价比路线', icon: '⚡' },
        { name: 'OPPO', value: 9200, desc: '影像与设计', icon: '🟢' },
        { name: 'vivo', value: 8700, desc: '年轻消费群体', icon: '🔵' },
        { name: 'Transsion', value: 8100, desc: '新兴市场强势', icon: '🌍' },
        { name: 'Honor', value: 5600, desc: '独立后回升', icon: '🏅' },
        { name: 'Motorola', value: 4200, desc: '北美与拉美', icon: '📟' },
      ],
    },
  },
  cars: {
    id: 'cars',
    label: '全球汽车销量排名',
    data: {
      theme: {
        badge: '汽车产业',
        title: '全球汽车销量',
        subtitle: 'TOP 8 车企集团',
        tagline: '示例数据 · 演示用',
        accent: '#fdba74',
        accent2: '#f9a8d4',
        badgeFrom: '#c2410c',
        badgeTo: '#9a3412',
      },
      format: { suffix: ' 万辆', compact: false },
      options: { pageSize: 8, pageHoldMs: 2000, minPageMs: 7000, loop: true },
      items: [
        { name: 'Toyota', value: 1120, desc: '全球销量常年领先', icon: '🚗' },
        { name: 'Volkswagen', value: 920, desc: '欧洲最大车企', icon: '🇩🇪' },
        { name: 'Hyundai-Kia', value: 730, desc: '韩系双品牌', icon: '🚙' },
        { name: 'GM', value: 590, desc: '北美传统巨头', icon: '🇺🇸' },
        { name: 'Stellantis', value: 560, desc: '多品牌联合集团', icon: '🔧' },
        { name: 'Ford', value: 420, desc: '皮卡与商用车', icon: '🛻' },
        { name: 'Honda', value: 380, desc: '可靠与混动', icon: '🏍️' },
        { name: 'BYD', value: 350, desc: '新能源增长迅猛', icon: '🔋' },
      ],
    },
  },
  gdp: {
    id: 'gdp',
    label: '全球 GDP 排名',
    data: {
      theme: {
        badge: '宏观经济',
        title: '全球 GDP',
        subtitle: 'TOP 8 经济体',
        tagline: '示例数据 · 演示用',
        accent: '#ffe566',
        accent2: '#fde68a',
        badgeFrom: '#ca8a04',
        badgeTo: '#a16207',
      },
      format: { suffix: ' 万亿美元', compact: false },
      options: { pageSize: 8, pageHoldMs: 2000, minPageMs: 7000, loop: true },
      items: [
        { name: '美国', value: 27.4, desc: '全球第一大经济体', icon: '🇺🇸' },
        { name: '中国', value: 17.8, desc: '制造业与出口', icon: '🇨🇳' },
        { name: '德国', value: 4.5, desc: '欧洲最大经济体', icon: '🇩🇪' },
        { name: '日本', value: 4.2, desc: '高技术产业', icon: '🇯🇵' },
        { name: '印度', value: 3.7, desc: '增速突出', icon: '🇮🇳' },
        { name: '英国', value: 3.3, desc: '金融与服务业', icon: '🇬🇧' },
        { name: '法国', value: 3.0, desc: '欧元区核心', icon: '🇫🇷' },
        { name: '意大利', value: 2.2, desc: '制造业与旅游', icon: '🇮🇹' },
      ],
    },
  },
};

const SCHEMA_HINT = `{
  "theme": {
    "badge": "分类标签",
    "title": "主标题",
    "subtitle": "副标题 / TOP N",
    "tagline": "右上角小字",
    "accent": "#7dffb3",
    "accent2": "#b794ff",
    "badgeFrom": "#7c3aed",
    "badgeTo": "#5b21b6"
  },
  "format": { "prefix": "", "suffix": " 单位", "compact": true },
  "options": { "pageSize": 8, "pageHoldMs": 2000, "minPageMs": 7000, "loop": true },
  "items": [
    { "name": "名称", "value": 100, "desc": "一句话说明", "icon": "🏆", "metric": "可选覆盖显示" }
  ]
}`;

function listSamples() {
  return Object.values(SAMPLES).map((s) => ({ id: s.id, label: s.label }));
}

function getSample(id) {
  return SAMPLES[id] ? SAMPLES[id].data : null;
}

module.exports = { SAMPLES, SCHEMA_HINT, listSamples, getSample };
