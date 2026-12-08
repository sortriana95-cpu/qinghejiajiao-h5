export const cities = [
  { slug: "nantong", name: "南通市", areas: [
    ["320682", "如皋市"], ["320623", "如东县"], ["320685", "海安市"], ["320681", "启东市"],
    ["320613", "崇川区"], ["320612", "通州区"], ["320614", "海门区"],
  ] },
  { slug: "nanjing", name: "南京市", areas: [
    ["320102", "玄武区"], ["320104", "秦淮区"], ["320105", "建邺区"], ["320106", "鼓楼区"],
    ["320111", "浦口区"], ["320113", "栖霞区"], ["320114", "雨花台区"], ["320115", "江宁区"],
    ["320116", "六合区"], ["320117", "溧水区"], ["320118", "高淳区"],
  ] },
  { slug: "suzhou", name: "苏州市", areas: [
    ["320505", "虎丘区"], ["320506", "吴中区"], ["320507", "相城区"], ["320508", "姑苏区"],
    ["320509", "吴江区"], ["320581", "常熟市"], ["320582", "张家港市"], ["320583", "昆山市"], ["320585", "太仓市"],
  ] },
  { slug: "wuxi", name: "无锡市", areas: [
    ["320205", "锡山区"], ["320206", "惠山区"], ["320211", "滨湖区"], ["320213", "梁溪区"],
    ["320214", "新吴区"], ["320281", "江阴市"], ["320282", "宜兴市"],
  ] },
  { slug: "xuzhou", name: "徐州市", areas: [
    ["320302", "鼓楼区"], ["320303", "云龙区"], ["320305", "贾汪区"], ["320311", "泉山区"],
    ["320312", "铜山区"], ["320321", "丰县"], ["320322", "沛县"], ["320324", "睢宁县"],
    ["320381", "新沂市"], ["320382", "邳州市"],
  ] },
  { slug: "changzhou", name: "常州市", areas: [
    ["320402", "天宁区"], ["320404", "钟楼区"], ["320411", "新北区"], ["320412", "武进区"],
    ["320413", "金坛区"], ["320481", "溧阳市"],
  ] },
  { slug: "lianyungang", name: "连云港市", areas: [
    ["320703", "连云区"], ["320706", "海州区"], ["320707", "赣榆区"],
    ["320722", "东海县"], ["320723", "灌云县"], ["320724", "灌南县"],
  ] },
  { slug: "huaian", name: "淮安市", areas: [
    ["320803", "淮安区"], ["320804", "淮阴区"], ["320812", "清江浦区"], ["320813", "洪泽区"],
    ["320826", "涟水县"], ["320830", "盱眙县"], ["320831", "金湖县"],
  ] },
  { slug: "yancheng", name: "盐城市", areas: [
    ["320902", "亭湖区"], ["320903", "盐都区"], ["320904", "大丰区"], ["320921", "响水县"],
    ["320922", "滨海县"], ["320923", "阜宁县"], ["320924", "射阳县"], ["320925", "建湖县"], ["320981", "东台市"],
  ] },
  { slug: "yangzhou", name: "扬州市", areas: [
    ["321002", "广陵区"], ["321003", "邗江区"], ["321012", "江都区"],
    ["321023", "宝应县"], ["321081", "仪征市"], ["321084", "高邮市"],
  ] },
  { slug: "zhenjiang", name: "镇江市", areas: [
    ["321102", "京口区"], ["321111", "润州区"], ["321112", "丹徒区"],
    ["321181", "丹阳市"], ["321182", "扬中市"], ["321183", "句容市"],
  ] },
  { slug: "taizhou", name: "泰州市", areas: [
    ["321202", "海陵区"], ["321203", "高港区"], ["321204", "姜堰区"],
    ["321281", "兴化市"], ["321282", "靖江市"], ["321283", "泰兴市"],
  ] },
  { slug: "suqian", name: "宿迁市", areas: [
    ["321302", "宿城区"], ["321311", "宿豫区"], ["321322", "沭阳县"], ["321323", "泗阳县"], ["321324", "泗洪县"],
  ] },
];

export const areas = cities.flatMap(city =>
  city.areas.map(([id, name]) => ({ id, name, city })),
);

export const sevenDays = 7 * 24 * 60 * 60 * 1000;

export function groupStatus(group, now = Date.now()) {
  if (!group) return "empty";
  if (!group.published) return "offline";
  const remaining = Date.parse(group.expiresAt) - now;
  if (remaining <= 0) return "expired";
  return remaining <= sevenDays ? "soon" : "active";
}

export function isLive(group, now = Date.now()) {
  return Boolean(group?.published && Date.parse(group.expiresAt) > now);
}

export function validImagePath(areaId, path) {
  return typeof path === "string" &&
    new RegExp("^qr/" + areaId + "-[0-9a-f-]{36}\\.(png|jpg|webp|gif)$").test(path);
}

export function readCatalog(payload) {
  const groups = payload?.groups;
  if (payload?.version !== 1 || !groups || typeof groups !== "object" || Array.isArray(groups)) {
    throw new Error("二维码数据格式不正确。");
  }
  const entries = Object.entries(groups);
  for (const [areaId, group] of entries) {
    if (!areas.some(area => area.id === areaId) || !group ||
        !validImagePath(areaId, group.image) || !Number.isFinite(Date.parse(group.expiresAt)) ||
        typeof group.published !== "boolean" || typeof group.title !== "string" ||
        typeof group.description !== "string") {
      throw new Error("二维码记录格式不正确，请检查区县 " + areaId + "。");
    }
  }
  return Object.fromEntries(entries);
}

export function route(city, areaId) {
  if (!city) return "./";
  const params = new URLSearchParams({ city: city.slug });
  if (areaId) params.set("area", areaId);
  return "./?" + params;
}
