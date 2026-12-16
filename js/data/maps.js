/**
 * 内置地图与自定义地图存取
 */
(function (global) {
  const STORAGE_KEY = "dual_tactical_custom_maps_v1";

  const BUILTIN_MAPS = [
    {
      id: "arena_7x7",
      name: "标准竞技场 (7×7)",
      width: 7,
      height: 7,
      tiles: [
        ["floor", "floor", "floor", "floor", "floor", "floor", "floor"],
        ["floor", "spawn1", "floor", "wall", "floor", "spawn3", "floor"],
        ["floor", "floor", "mud", "floor", "mud", "floor", "floor"],
        ["floor", "wall", "floor", "hazard", "floor", "wall", "floor"],
        ["floor", "floor", "mud", "floor", "mud", "floor", "floor"],
        ["floor", "spawn4", "floor", "wall", "floor", "spawn2", "floor"],
        ["floor", "floor", "floor", "floor", "floor", "floor", "floor"]
      ]
    },
    {
      id: "pillars_7x5",
      name: "石柱迷阵 (7×5)",
      width: 7,
      height: 5,
      tiles: [
        ["floor", "floor", "wall", "floor", "wall", "floor", "floor"],
        ["spawn1", "floor", "floor", "hazard", "floor", "floor", "spawn2"],
        ["floor", "wall", "floor", "floor", "floor", "wall", "floor"],
        ["spawn3", "floor", "floor", "mud", "floor", "floor", "spawn4"],
        ["floor", "floor", "wall", "floor", "wall", "floor", "floor"]
      ]
    },
    {
      id: "bridge_8x5",
      name: "狭路相逢 (8×5)",
      width: 8,
      height: 5,
      tiles: [
        ["wall", "wall", "floor", "hazard", "hazard", "floor", "wall", "wall"],
        ["spawn1", "floor", "floor", "floor", "floor", "floor", "floor", "spawn2"],
        ["floor", "floor", "wall", "floor", "floor", "wall", "floor", "floor"],
        ["spawn3", "floor", "floor", "mud", "mud", "floor", "floor", "spawn4"],
        ["wall", "wall", "floor", "hazard", "hazard", "floor", "wall", "wall"]
      ]
    }
  ];

  function loadCustomMaps() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      return [];
    }
  }

  function saveCustomMap(mapObj) {
    const list = loadCustomMaps().filter(m => m.id !== mapObj.id);
    list.push(mapObj);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  }

  function getAllMaps() {
    return [...BUILTIN_MAPS, ...loadCustomMaps()];
  }

  global.GameData = global.GameData || {};
  global.GameData.BUILTIN_MAPS = BUILTIN_MAPS;
  global.GameData.getAllMaps = getAllMaps;
  global.GameData.saveCustomMap = saveCustomMap;
})(window);
