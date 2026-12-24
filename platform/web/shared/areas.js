// Print areas of a garment. Shared by the browser and the server: the single source of truth for
// which areas exist, how big they are and what they are called.
// A configuration keeps its layers in config.sides[<area id>].layers; old configurations only have front/back.
// Layer positions are cm from the centre of their own area.
// w, h = size in cm; max = how many layers fit; min = the smallest layer width allowed, in cm.

export const AREAS = [
  { id: 'front', w: 30, h: 38, max: 6, min: 1, group: 'body', ar: 'الأمام', en: 'Front' },
  { id: 'back', w: 30, h: 38, max: 6, min: 1, group: 'body', ar: 'الضهر', en: 'Back' },
  // left / right are the wearer's own left and right
  { id: 'sleeve_l', w: 10, h: 10, max: 2, min: 0.3, group: 'sleeve', ar: 'الكم الشمال', en: 'Left sleeve' },
  { id: 'sleeve_r', w: 10, h: 10, max: 2, min: 0.3, group: 'sleeve', ar: 'الكم اليمين', en: 'Right sleeve' },
  { id: 'cuff_l', w: 10, h: 2.5, max: 2, min: 0.3, group: 'cuff', ar: 'طرف الكم الشمال', en: 'Left sleeve edge' },
  { id: 'cuff_r', w: 10, h: 2.5, max: 2, min: 0.3, group: 'cuff', ar: 'طرف الكم اليمين', en: 'Right sleeve edge' },
  { id: 'collar', w: 10, h: 2, max: 2, min: 0.3, group: 'collar', ar: 'الياقة', en: 'Collar' },
];
export const AREA_IDS = AREAS.map((a) => a.id);
const BY_ID = Object.fromEntries(AREAS.map((a) => [a.id, a]));
export const areaOf = (id) => BY_ID[id];

/** Layers of one area; [] when the configuration predates that area. */
export const layersOf = (config, id) => config?.sides?.[id]?.layers || [];
/** Areas that carry at least one layer, in display order. */
export const usedAreas = (config) => AREA_IDS.filter((id) => layersOf(config, id).length > 0);
/** Every layer of the configuration, whatever its area. */
export const allLayers = (config) => AREA_IDS.flatMap((id) => layersOf(config, id));
/** A sides object with every area present. */
export const fullSides = (sides = {}) => Object.fromEntries(AREA_IDS.map((id) => [id, { layers: [...(sides?.[id]?.layers || [])] }]));

/** The pictures of the garment, in slideshow order, and the areas each one is meant to show. */
export const VIEWS = [
  { id: 'front', ar: 'من قدام', en: 'Front', areas: ['front', 'collar'] },
  { id: 'left', ar: 'الجنب الشمال', en: 'Left side', areas: ['sleeve_l', 'cuff_l'] },
  { id: 'back', ar: 'من ورا', en: 'Back', areas: ['back'] },
  { id: 'right', ar: 'الجنب اليمين', en: 'Right side', areas: ['sleeve_r', 'cuff_r'] },
];
export const VIEW_IDS = VIEWS.map((v) => v.id);
/** The picture that shows an area best. */
export const viewOfArea = (id) => VIEWS.find((v) => v.areas.includes(id))?.id || 'front';
