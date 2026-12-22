/**
 * crystallography.js
 * Complete, mathematically exact database of the 6 Crystal Systems and 32 Point Groups
 * (Klein & Dutrow Table 6.3), Taiwanese mineralogy lab wooden-block numbering ("俗投 Tips"),
 * symmetry group generators, and curated 3D crystal form presets.
 */
(function (global) {
  'use strict';

  const { Vec3, Mat3, buildLatticeBasis, generatePointGroup, extractSymmetryElements, buildPolyhedronFromPlanes } = global.Math3D;

  // Common Cartesian symmetry generator matrices
  const I = Mat3.identity();
  const INV = Mat3.negIdentity();

  const C2x = [-1, 0, 0, 0, -1, 0, 0, 0, 1]; // wait: C2x keeps x, flips y,z!
  const ROT_2X = [1, 0, 0, 0, -1, 0, 0, 0, -1];
  const ROT_2Y = [-1, 0, 0, 0, 1, 0, 0, 0, -1];
  const ROT_2Z = [-1, 0, 0, 0, -1, 0, 0, 0, 1];

  const MIR_X = [-1, 0, 0, 0, 1, 0, 0, 0, 1];
  const MIR_Y = [1, 0, 0, 0, -1, 0, 0, 0, 1];
  const MIR_Z = [1, 0, 0, 0, 1, 0, 0, 0, -1];

  const ROT_4Z = Mat3.rotAxis([0, 0, 1], Math.PI / 2);
  const BAR_4Z = Mat3.scale(ROT_4Z, -1);

  const ROT_3Z = Mat3.rotAxis([0, 0, 1], (2 * Math.PI) / 3);
  const BAR_3Z = Mat3.scale(ROT_3Z, -1);

  const ROT_6Z = Mat3.rotAxis([0, 0, 1], Math.PI / 3);
  const BAR_6Z = Mat3.scale(ROT_6Z, -1);

  // Isometric [1,1,1] 3-fold rotation: (x,y,z) -> (y,z,x)
  const ROT_3D = [0, 1, 0, 0, 0, 1, 1, 0, 0];

  // --- 6 Crystal Systems ---
  const CRYSTAL_SYSTEMS = [
    {
      id: 'isometric',
      nameEn: 'Isometric',
      nameZh: '等軸晶系',
      codeRange: '1 ~ 60、92',
      codeMatcher: (n) => (n >= 1 && n <= 60) || n === 92,
      axesDesc: 'a₁ = a₂ = a₃；α = β = γ = 90°',
      keyFeature: '必有 4 支 A₃（或 Ā₃）沿對角線方向',
      color: '#e07a5f',
      defaultLattice: { a: 1, b: 1, c: 1, alpha: 90, beta: 90, gamma: 90 },
      isHex: false,
    },
    {
      id: 'tetragonal',
      nameEn: 'Tetragonal',
      nameZh: '正方晶系',
      codeRange: '61 ~ 90、95、169',
      codeMatcher: (n) => (n >= 61 && n <= 90) || n === 95 || n === 169,
      axesDesc: 'a₁ = a₂ ≠ c；α = β = γ = 90°',
      keyFeature: '唯一主軸為 1 支 A₄（或 Ā₄）沿 c 軸',
      color: '#3d85c6',
      defaultLattice: { a: 1, b: 1, c: 1.42, alpha: 90, beta: 90, gamma: 90 },
      isHex: false,
    },
    {
      id: 'hexagonal',
      nameEn: 'Hexagonal*',
      nameZh: '六方晶系（含三方）',
      codeRange: '96 ~ 144',
      codeMatcher: (n) => n >= 96 && n <= 144,
      axesDesc: 'a₁ = a₂ = a₃ ≠ c；a 軸間 120°，⊥ c 軸',
      keyFeature: '唯一主軸為 1 支 A₆ / Ā₆ 或 1 支 A₃ / Ā₃',
      color: '#2a9d8f',
      defaultLattice: { a: 1, b: 1, c: 1.38, alpha: 90, beta: 90, gamma: 120 },
      isHex: true,
    },
    {
      id: 'orthorhombic',
      nameEn: 'Orthorhombic',
      nameZh: '斜方晶系',
      codeRange: '146 ~ 167',
      codeMatcher: (n) => n >= 146 && n <= 167,
      axesDesc: 'a ≠ b ≠ c；α = β = γ = 90°',
      keyFeature: '無 3/4/6 次軸；具 3 支互垂 A₂ 或 1A₂ + 2m',
      color: '#8f65d4',
      defaultLattice: { a: 0.78, b: 1.04, c: 1.38, alpha: 90, beta: 90, gamma: 90 },
      isHex: false,
    },
    {
      id: 'monoclinic',
      nameEn: 'Monoclinic',
      nameZh: '單斜晶系',
      codeRange: '170 ~ 184',
      codeMatcher: (n) => n >= 170 && n <= 184,
      axesDesc: 'a ≠ b ≠ c；α = γ = 90°，β > 90°',
      keyFeature: '僅有 1 支 A₂（沿 b 軸）或 1 個鏡面 m（⊥ b 軸）',
      color: '#d99b26',
      defaultLattice: { a: 0.92, b: 1.0, c: 1.24, alpha: 90, beta: 108, gamma: 90 },
      isHex: false,
    },
    {
      id: 'triclinic',
      nameEn: 'Triclinic',
      nameZh: '三斜晶系',
      codeRange: '186 ~ 192',
      codeMatcher: (n) => n >= 186 && n <= 192,
      axesDesc: 'a ≠ b ≠ c；α ≠ β ≠ γ ≠ 90°',
      keyFeature: '完全沒有任何旋轉軸，也沒有鏡面（最多只有 i）',
      color: '#c95c7c',
      defaultLattice: { a: 0.84, b: 1.0, c: 1.20, alpha: 98, beta: 107, gamma: 81 },
      isHex: false,
    },
  ];

  // --- All 32 Point Groups (Table 6.3 exact order & metadata) ---
  const POINT_GROUPS = [
    // ======================== TRICLINIC ========================
    {
      id: '1',
      systemId: 'triclinic',
      hm: '1',
      hmHTML: '1',
      nameZh: '單面晶族',
      nameEn: 'Pedial',
      isBold19: false,
      expectedOrder: 1,
      tableSymmetryHTML: 'none',
      noteNumbers: [],
      generators: [I],
      minerals: '高嶺石 (Kaolinite)、斧石變種',
      grabTips: '翻遍整塊積木都找不到任何 A₂ 或鏡面 m；平放任一面到桌面，正上方絕對沒有平行且全等的對面（無 i）。',
      presets: [
        {
          nameZh: '不對稱單面組合 (Pedions)',
          nameEn: 'Asymmetric Pedions',
          mineral: '高嶺石 (Kaolinite)',
          color: '#d8b78e',
          forms: [
            { hkl: [1, 0, 0], d: 0.86, nameZh: '正單面 {100}' },
            { hkl: [-1, 0, 0], d: 1.02, nameZh: '負單面 {-100}' },
            { hkl: [0, 1, 0], d: 0.90, nameZh: '側單面 {010}' },
            { hkl: [0, -1, 0], d: 1.06, nameZh: '負側單面 {0-10}' },
            { hkl: [0, 0, 1], d: 0.92, nameZh: '頂單面 {001}' },
            { hkl: [0, 0, -1], d: 1.08, nameZh: '底單面 {00-1}' },
            { hkl: [1, 1, 1], d: 1.06, nameZh: '斜單面 {111}' },
            { hkl: [-1, 1, -1], d: 1.15, nameZh: '斜單面 {-11-1}' },
          ],
        },
      ],
    },
    {
      id: '-1',
      systemId: 'triclinic',
      hm: '-1',
      hmHTML: '<span class="bar">1</span>',
      nameZh: '平行雙面晶族',
      nameEn: 'Pinacoidal',
      isBold19: true,
      expectedOrder: 2,
      tableSymmetryHTML: '<i>i</i>',
      noteNumbers: [190, 191],
      generators: [INV],
      minerals: '斜長石 (Plagioclase)、微斜長石 (Microcline)、藍晶石 (Kyanite)、薔薇輝石',
      grabTips: '整塊積木歪斜沒有直角、沒有鏡面 m 也沒有 A₂，但「每一個面都有正對面的平行全等面」→ 只有對稱中心 i！',
      presets: [
        {
          nameZh: '斜長石晶形 (平行雙面組合)',
          nameEn: 'Plagioclase Pinacoids',
          mineral: '斜長石 / 鈉長石 (Albite)',
          color: '#c9a982',
          forms: [
            { hkl: [0, 1, 0], d: 0.78, nameZh: '側軸面 {010}' },
            { hkl: [1, 1, 0], d: 0.94, nameZh: '平行雙面 {110}' },
            { hkl: [1, -1, 0], d: 0.96, nameZh: '平行雙面 {1-10}' },
            { hkl: [0, 0, 1], d: 0.98, nameZh: '底面 {001}' },
            { hkl: [-1, 0, 1], d: 1.05, nameZh: '斜軸面 {-101}' },
          ],
        },
        {
          nameZh: '典型三斜歪六面體',
          nameEn: 'Triclinic Pinacoid Block',
          mineral: '薔薇輝石 (Rhodonite)',
          color: '#d48d9a',
          forms: [
            { hkl: [1, 0, 0], d: 0.90, nameZh: '前軸面 {100}' },
            { hkl: [0, 1, 0], d: 0.96, nameZh: '側軸面 {010}' },
            { hkl: [0, 0, 1], d: 1.04, nameZh: '底面 {001}' },
            { hkl: [1, 1, 1], d: 1.24, nameZh: '斜雙面 {111}' },
          ],
        },
      ],
    },

    // ======================== MONOCLINIC ========================
    {
      id: '2',
      systemId: 'monoclinic',
      hm: '2',
      hmHTML: '2',
      nameZh: '軸面晶族 (雙面)',
      nameEn: 'Sphenoidal',
      isBold19: false,
      expectedOrder: 2,
      tableSymmetryHTML: '1A<sub>2</sub>',
      noteNumbers: [184],
      generators: [ROT_2Y],
      minerals: '蔗糖晶體、酒石酸 (Tartaric acid)',
      grabTips: '左右兩端（b 軸兩端）長得不一樣（極性！），所以沒有垂直 b 軸的鏡面 m，也無 i；唯一對稱是繞 b 軸轉 180° 重合（1A₂）。',
      presets: [
        {
          nameZh: '單斜楔形體組合 (Sphenoid)',
          nameEn: 'Monoclinic Sphenoid + Pedion',
          mineral: '酒石酸晶體',
          color: '#d8b78e',
          forms: [
            { hkl: [1, 0, 0], d: 0.92, nameZh: '前平行雙面 {100}' },
            { hkl: [0, 0, 1], d: 0.95, nameZh: '底平行雙面 {001}' },
            { hkl: [1, 1, 0], d: 0.96, nameZh: '正楔面 {110}' },
            { hkl: [-1, 1, 1], d: 1.06, nameZh: '斜楔面 {-111}' },
            { hkl: [0, -1, 0], d: 0.86, nameZh: '負單面 {0-10}' },
          ],
        },
      ],
    },
    {
      id: 'm',
      systemId: 'monoclinic',
      hm: 'm',
      hmHTML: 'm',
      nameZh: '反映晶族 (坡面)',
      nameEn: 'Domatic',
      isBold19: false,
      expectedOrder: 2,
      tableSymmetryHTML: '1m',
      noteNumbers: [],
      generators: [MIR_Y],
      minerals: '斜矽鎂石變種、紅矽鈣錳礦',
      grabTips: '積木可以左右對切出唯一一個鏡面 m，但沿著鏡面內看前後上下完全不對稱，轉 180° 也不重合（無 A₂、無 i）。',
      presets: [
        {
          nameZh: '單斜坡面組合 (Dome)',
          nameEn: 'Monoclinic Dome + Pedions',
          mineral: '坡面晶類標準積木',
          color: '#d8b78e',
          forms: [
            { hkl: [0, 1, 0], d: 0.88, nameZh: '平行雙面 {010}' },
            { hkl: [1, 0, 0], d: 0.88, nameZh: '正單面 {100}' },
            { hkl: [-1, 0, 0], d: 1.02, nameZh: '負單面 {-100}' },
            { hkl: [0, 0, 1], d: 0.92, nameZh: '頂單面 {001}' },
            { hkl: [0, 0, -1], d: 1.05, nameZh: '底單面 {00-1}' },
            { hkl: [1, 1, 1], d: 1.02, nameZh: '坡面 {111}' },
            { hkl: [-1, 0, 1], d: 1.08, nameZh: '斜單面 {-101}' },
          ],
        },
      ],
    },
    {
      id: '2/m',
      systemId: 'monoclinic',
      hm: '2/m',
      hmHTML: '2/m',
      nameZh: '單斜柱晶族',
      nameEn: 'Prismatic',
      isBold19: true,
      expectedOrder: 4,
      tableSymmetryHTML: '<i>i</i>, 1A<sub>2</sub>, 1m',
      noteNumbers: [173, 175, 177],
      generators: [ROT_2Y, MIR_Y],
      minerals: '正長石 (Orthoclase)、石膏 (Gypsum)、角閃石、輝石、黑雲母',
      grabTips: '單斜晶系最常考！像歪斜的長方柱：先找把積木左右對切的唯一鏡面 m，垂直該鏡面的軸就是唯一 1A₂，且每面都有平行對面（有 i）！',
      presets: [
        {
          nameZh: '正長石晶形 (Orthoclase)',
          nameEn: 'Orthoclase Prismatic Habit',
          mineral: '正長石 (Orthoclase)',
          color: '#e0b097',
          forms: [
            { hkl: [0, 1, 0], d: 0.82, nameZh: '側軸面 {010}' },
            { hkl: [1, 1, 0], d: 0.94, nameZh: '斜方柱 {110}' },
            { hkl: [0, 0, 1], d: 0.96, nameZh: '底面 {001}' },
            { hkl: [-2, 0, 1], d: 1.02, nameZh: '斜軸面 {-201}' },
          ],
        },
        {
          nameZh: '石膏晶形 (Gypsum)',
          nameEn: 'Gypsum Tabular Habit',
          mineral: '石膏 (Gypsum)',
          color: '#dce2e8',
          forms: [
            { hkl: [0, 1, 0], d: 0.62, nameZh: '側軸面 {010}' },
            { hkl: [1, 1, 0], d: 0.96, nameZh: '斜方柱 {110}' },
            { hkl: [1, 1, 1], d: 1.08, nameZh: '斜方柱 {111}' },
            { hkl: [-1, 1, 1], d: 1.15, nameZh: '斜方柱 {-111}' },
          ],
        },
      ],
    },

    // ======================== ORTHORHOMBIC ========================
    {
      id: '222',
      systemId: 'orthorhombic',
      hm: '222',
      hmHTML: '222',
      nameZh: '斜方楔晶族',
      nameEn: 'Rhombic-disphenoidal',
      isBold19: true,
      expectedOrder: 4,
      tableSymmetryHTML: '3A<sub>2</sub>',
      noteNumbers: [],
      generators: [ROT_2X, ROT_2Y],
      minerals: '瀉利鹽 (Epsomite)、菱鋅礦變種',
      grabTips: '沿三個互相垂直的軸轉 180° 都會重合（3A₂），但四個斜角面像扭轉過一樣左右不對稱→沒有鏡面 m，也沒有對稱中心 i！',
      presets: [
        {
          nameZh: '斜方雙楔體 + 柱面 (Epsomite)',
          nameEn: 'Rhombic Disphenoid + Prism',
          mineral: '瀉利鹽 (Epsomite)',
          color: '#d2c2e0',
          forms: [
            { hkl: [1, 1, 0], d: 0.90, nameZh: '斜方柱 {110}' },
            { hkl: [1, 1, 1], d: 0.98, nameZh: '斜方雙楔體 {111}' },
            { hkl: [0, 0, 1], d: 1.12, nameZh: '底軸面 {001}' },
          ],
        },
      ],
    },
    {
      id: 'mm2',
      systemId: 'orthorhombic',
      hm: 'mm2',
      hmHTML: 'mm2',
      nameZh: '斜方錐晶族',
      nameEn: 'Rhombic-pyramidal',
      isBold19: true,
      expectedOrder: 4,
      tableSymmetryHTML: '1A<sub>2</sub>, 2m',
      noteNumbers: [],
      generators: [MIR_X, MIR_Y],
      minerals: '異極礦 (Hemimorphite)、紅柱石變種',
      grabTips: '超級好認的「上下異極」！上方尖尖的有斜方錐，下方是平的單面（無水平鏡面、無 i），只有 2 個互相垂直的鉛直鏡面交會出 1A₂。',
      presets: [
        {
          nameZh: '異極礦晶形 (斜方錐 + 單面)',
          nameEn: 'Hemimorphite Polar Habit',
          mineral: '異極礦 (Hemimorphite)',
          color: '#9ec5d6',
          forms: [
            { hkl: [1, 1, 0], d: 0.92, nameZh: '斜方柱 {110}' },
            { hkl: [0, 1, 0], d: 0.88, nameZh: '側軸面 {010}' },
            { hkl: [1, 0, 1], d: 1.00, nameZh: '斜方坡面 {101}' },
            { hkl: [0, 1, 1], d: 1.04, nameZh: '斜方坡面 {011}' },
            { hkl: [0, 0, -1], d: 0.82, nameZh: '底單面 {00-1}' },
          ],
        },
      ],
    },
    {
      id: '2/m2/m2/m',
      systemId: 'orthorhombic',
      hm: '2/m2/m2/m',
      hmHTML: '2/m2/m2/m',
      nameZh: '斜方雙錐晶族',
      nameEn: 'Rhombic-dipyramidal',
      isBold19: true,
      expectedOrder: 8,
      tableSymmetryHTML: '<i>i</i>, 3A<sub>2</sub>, 3m',
      noteNumbers: [151, 155, 163],
      generators: [MIR_X, MIR_Y, MIR_Z],
      minerals: '橄欖石 (Olivine)、黃玉 (Topaz)、重晶石 (Barite)、硫磺 (Sulfur)、霰石 (Aragonite)',
      grabTips: '就像「長寬高都不一樣的對稱火柴盒」：前後、左右、上下三個正交方向都是鏡面（3m）且同時是 2 次軸（3A₂），具對稱中心 i，但沒有任何 4 次軸！',
      presets: [
        {
          nameZh: '橄欖石 / 重晶石晶形',
          nameEn: 'Olivine / Barite Habit',
          mineral: '橄欖石 (Olivine)',
          color: '#88b378',
          forms: [
            { hkl: [0, 1, 0], d: 0.82, nameZh: '側軸面 {010}' },
            { hkl: [1, 1, 0], d: 0.94, nameZh: '斜方柱 {110}' },
            { hkl: [0, 2, 1], d: 1.02, nameZh: '斜方柱 {021}' },
            { hkl: [1, 0, 1], d: 1.04, nameZh: '斜方柱 {101}' },
            { hkl: [0, 0, 1], d: 1.05, nameZh: '底面 {001}' },
          ],
        },
        {
          nameZh: '斜方雙錐 (硫磺晶形)',
          nameEn: 'Rhombic Dipyramid',
          mineral: '自然硫 (Sulfur)',
          color: '#e5d466',
          forms: [
            { hkl: [1, 1, 1], d: 0.92, nameZh: '斜方雙錐 {111}' },
            { hkl: [0, 0, 1], d: 1.06, nameZh: '底面 {001}' },
          ],
        },
      ],
    },

    // ======================== TETRAGONAL ========================
    {
      id: '4',
      systemId: 'tetragonal',
      hm: '4',
      hmHTML: '4',
      nameZh: '四方錐晶族',
      nameEn: 'Tetragonal-pyramidal',
      isBold19: false,
      expectedOrder: 4,
      tableSymmetryHTML: '1A<sub>4</sub>',
      noteNumbers: [],
      generators: [ROT_4Z],
      minerals: '罕見（部分鉬鉛礦變種）',
      grabTips: '從 c 軸往下看，每轉 90° 重合一次（1A₄），但斜錐面全部往同一個方向偏轉（無鏡面 m），且上下端不同（極性、無 i）。',
      presets: [
        {
          nameZh: '四方偏錐 + 四方柱 + 底單面',
          nameEn: 'Tetragonal Pyramid + Pedion',
          mineral: '四方錐晶類標準積木',
          color: '#d8b78e',
          forms: [
            { hkl: [1, 0, 0], d: 0.86, nameZh: '四方柱 {100}' },
            { hkl: [2, 1, 1], d: 1.02, nameZh: '第三四方錐 {211}' },
            { hkl: [0, 0, 1], d: 1.08, nameZh: '頂單面 {001}' },
            { hkl: [0, 0, -1], d: 0.82, nameZh: '底單面 {00-1}' },
          ],
        },
      ],
    },
    {
      id: '-4',
      systemId: 'tetragonal',
      hm: '-4',
      hmHTML: '<span class="bar">4</span>',
      nameZh: '四方雙楔晶族',
      nameEn: 'Tetragonal-disphenoidal',
      isBold19: false,
      expectedOrder: 4,
      tableSymmetryHTML: '1<span class="bar">A</span><sub>4</sub>',
      noteNumbers: [],
      generators: [BAR_4Z],
      minerals: '鈣鐵輝石變種、罕見礦物',
      grabTips: '繞 c 軸轉 180° 可重合，但轉 90° 要「再上下倒反」才會重合（1Ā₄）；而且楔面略微扭偏，連通過 c 軸的鏡面都沒有！',
      presets: [
        {
          nameZh: '扭偏四方雙楔體 (Disphenoid)',
          nameEn: 'Third-Order Tetragonal Disphenoid',
          mineral: '四方雙楔晶類積木',
          color: '#d8b78e',
          forms: [
            { hkl: [2, 1, 1], d: 0.90, nameZh: '第三四方雙楔體 {211}' },
            { hkl: [1, 0, 0], d: 1.06, nameZh: '四方柱 {100}' },
            { hkl: [0, 0, 1], d: 1.15, nameZh: '底面 {001}' },
          ],
        },
      ],
    },
    {
      id: '4/m',
      systemId: 'tetragonal',
      hm: '4/m',
      hmHTML: '4/m',
      nameZh: '四方雙錐晶族',
      nameEn: 'Tetragonal-dipyramidal',
      isBold19: true,
      expectedOrder: 8,
      tableSymmetryHTML: '<i>i</i>, 1A<sub>4</sub>, m',
      noteNumbers: [],
      generators: [ROT_4Z, MIR_Z],
      minerals: '白鎢礦 (Scheelite)、方柱石 (Scapolite)、鉬鉛礦 (Wulfenite)',
      grabTips: '有一支明顯的 1A₄ 與一個水平鏡面 m（所以具 i），但仔細看上下雙錐的側邊小切面：它們像風車葉片一樣向同側偏移→所以沒有任何鉛直鏡面！',
      presets: [
        {
          nameZh: '白鎢礦 / 方柱石晶形',
          nameEn: 'Scheelite / Scapolite Habit',
          mineral: '白鎢礦 (Scheelite)',
          color: '#e6be8a',
          forms: [
            { hkl: [1, 0, 0], d: 0.88, nameZh: '四方柱 {100}' },
            { hkl: [2, 1, 1], d: 1.00, nameZh: '第三四方雙錐 {211}' },
            { hkl: [0, 0, 1], d: 1.06, nameZh: '底面 {001}' },
          ],
        },
      ],
    },
    {
      id: '422',
      systemId: 'tetragonal',
      hm: '422',
      hmHTML: '422',
      nameZh: '四方偏方面體晶族',
      nameEn: 'Tetragonal-trapezohedral',
      isBold19: false,
      expectedOrder: 8,
      tableSymmetryHTML: '1A<sub>4</sub>, 4A<sub>2</sub>',
      noteNumbers: [],
      generators: [ROT_4Z, ROT_2X],
      minerals: '方矽石 (Cristobalite 高溫變體)',
      grabTips: '具有 1A₄ 與水平面上的 4A₂，但上半部的斜面與下半部的斜面是「錯開扭轉」的（像手掌一樣具手性），所以完全沒有鏡面 m 也無 i！',
      presets: [
        {
          nameZh: '四方偏方面體 (Trapezohedron)',
          nameEn: 'Tetragonal Trapezohedron',
          mineral: '四方偏方面體積木',
          color: '#d8b78e',
          forms: [
            { hkl: [2, 1, 1], d: 0.94, nameZh: '四方偏方面體 {211}' },
            { hkl: [1, 0, 0], d: 0.96, nameZh: '四方柱 {100}' },
            { hkl: [0, 0, 1], d: 1.06, nameZh: '底面 {001}' },
          ],
        },
      ],
    },
    {
      id: '4mm',
      systemId: 'tetragonal',
      hm: '4mm',
      hmHTML: '4mm',
      nameZh: '複四方錐晶族',
      nameEn: 'Ditetragonal-pyramidal',
      isBold19: false,
      expectedOrder: 8,
      tableSymmetryHTML: '1A<sub>4</sub>, 4m',
      noteNumbers: [80],
      generators: [ROT_4Z, MIR_X],
      minerals: '角鉛礦 (Diaboleite)',
      grabTips: '像一座四方形尖塔！繞直立主軸轉 90° 重合（1A₄），從上方看有「十字 + 叉叉」共 4 個鉛直鏡面（4m），但底部平切沒有水平鏡面！',
      presets: [
        {
          nameZh: '四方柱 + 四方錐 + 底單面',
          nameEn: 'Tetragonal Pyramid Tower',
          mineral: '角鉛礦 (Diaboleite)',
          color: '#6ca0dc',
          forms: [
            { hkl: [1, 0, 0], d: 0.84, nameZh: '第一四方柱 {100}' },
            { hkl: [1, 1, 0], d: 0.96, nameZh: '第二四方柱 {110}' },
            { hkl: [1, 0, 1], d: 0.98, nameZh: '四方錐 {101}' },
            { hkl: [0, 0, -1], d: 0.84, nameZh: '底單面 {00-1}' },
          ],
        },
      ],
    },
    {
      id: '-42m',
      systemId: 'tetragonal',
      hm: '-42m',
      hmHTML: '<span class="bar">4</span>2m',
      nameZh: '四方偏三角面體晶族',
      nameEn: 'Tetragonal-scalenohedral',
      isBold19: true,
      expectedOrder: 8,
      tableSymmetryHTML: '1<span class="bar">A</span><sub>4</sub>, 2A<sub>2</sub>, 2m',
      noteNumbers: [],
      generators: [BAR_4Z, ROT_2X],
      minerals: '黃銅礦 (Chalcopyrite)、黝錫礦 (Stannite)',
      grabTips: '超經典考題！很像正四面體，但仔細看被拉長或壓扁（只有 1 支 Ā₄，沒有 4 支 A₃！）。上方兩個大面與下方兩個大面「交錯 90°」，另有 2A₂ 與 2 個對角鏡面 m。',
      presets: [
        {
          nameZh: '黃銅礦四方雙楔體 (Chalcopyrite)',
          nameEn: 'Tetragonal Disphenoid (Chalcopyrite)',
          mineral: '黃銅礦 (Chalcopyrite)',
          color: '#d4af37',
          forms: [
            { hkl: [1, 1, 1], d: 0.84, nameZh: '正四方雙楔體 {111}' },
            { hkl: [1, -1, 1], d: 1.18, nameZh: '負四方雙楔體 {1-11}' },
          ],
        },
        {
          nameZh: '四方偏三角面體 (Scalenohedron)',
          nameEn: 'Tetragonal Scalenohedron',
          mineral: '黃銅礦變種',
          color: '#c9a236',
          forms: [
            { hkl: [2, 1, 1], d: 0.92, nameZh: '四方偏三角面體 {211}' },
            { hkl: [1, 0, 0], d: 1.06, nameZh: '四方柱 {100}' },
          ],
        },
      ],
    },
    {
      id: '4/m2/m2/m',
      systemId: 'tetragonal',
      hm: '4/m2/m2/m',
      hmHTML: '4/m2/m2/m',
      nameZh: '複四方雙錐晶族',
      nameEn: 'Ditetragonal-dipyramidal',
      isBold19: true,
      expectedOrder: 16,
      tableSymmetryHTML: '<i>i</i>, 1A<sub>4</sub>, 4A<sub>2</sub>, 5m',
      noteNumbers: [64, 75],
      generators: [ROT_4Z, ROT_2X, INV],
      minerals: '鋯石 (Zircon)、金紅石 (Rutile)、錫石 (Cassiterite)、符山石 (Vesuvianite)、魚眼石',
      grabTips: '正方晶系最高對稱！斷面是正方形或正八邊形（唯一 1A₄），上下完全對稱（水平鏡面 + 4 個鉛直鏡面 = 5m），水平腰部還有 4A₂ 與對稱中心 i。',
      presets: [
        {
          nameZh: '鋯石晶形 (四方柱 + 四方雙錐)',
          nameEn: 'Zircon (Prism + Dipyramid)',
          mineral: '鋯石 (Zircon)',
          color: '#c67d53',
          forms: [
            { hkl: [1, 0, 0], d: 0.80, nameZh: '四方柱 {100}' },
            { hkl: [1, 0, 1], d: 1.00, nameZh: '四方雙錐 {101}' },
          ],
        },
        {
          nameZh: '符山石 / 金紅石晶形 (複柱+底面)',
          nameEn: 'Vesuvianite Habit',
          mineral: '符山石 (Vesuvianite)',
          color: '#7da162',
          forms: [
            { hkl: [1, 0, 0], d: 0.84, nameZh: '第一四方柱 {100}' },
            { hkl: [1, 1, 0], d: 0.90, nameZh: '第二四方柱 {110}' },
            { hkl: [1, 0, 1], d: 1.02, nameZh: '四方雙錐 {101}' },
            { hkl: [0, 0, 1], d: 1.05, nameZh: '底面 {001}' },
          ],
        },
      ],
    },

    // ======================== HEXAGONAL* (TRIGONAL + HEXAGONAL) ========================
    {
      id: '3',
      systemId: 'hexagonal',
      hm: '3',
      hmHTML: '3',
      nameZh: '三方錐晶族',
      nameEn: 'Trigonal-pyramidal',
      isBold19: false,
      expectedOrder: 3,
      tableSymmetryHTML: '1A<sub>3</sub>',
      noteNumbers: [],
      generators: [ROT_3Z],
      minerals: '罕見（部分水磷鋁石變種）',
      grabTips: '唯一對稱是直立的 1A₃（轉 120° 重合），斷面呈三角形且頂部錐面扭偏，無鏡面 m、無 A₂、無 i。',
      presets: [
        {
          nameZh: '三方柱 + 偏三方錐 + 底單面',
          nameEn: 'Trigonal Pyramid + Pedion',
          mineral: '三方錐晶類積木',
          color: '#d8b78e',
          forms: [
            { hkl: [1, 0, 0], d: 0.84, nameZh: '三方柱 {10-10}' },
            { hkl: [-1, 0, 0], d: 1.06, nameZh: '負三方柱 {-1010}' },
            { hkl: [2, 1, 1], d: 1.00, nameZh: '偏三方錐 {21-31}' },
            { hkl: [0, 0, -1], d: 0.84, nameZh: '底單面 {000-1}' },
            { hkl: [0, 0, 1], d: 1.08, nameZh: '頂單面 {0001}' },
          ],
        },
      ],
    },
    {
      id: '-3',
      systemId: 'hexagonal',
      hm: '-3',
      hmHTML: '<span class="bar">3</span>',
      nameZh: '菱面體晶族',
      nameEn: 'Rhombohedral',
      isBold19: true,
      expectedOrder: 6,
      tableSymmetryHTML: '1<span class="bar">A</span><sub>3</sub> (= <i>i</i> + 1A<sub>3</sub>)',
      noteNumbers: [137, 138],
      generators: [BAR_3Z],
      minerals: '白雲石 (Dolomite)、鈦鐵礦 (Ilmenite)、透視石 (Dioptase)',
      grabTips: '只有 1 支 Ā₃（= 1A₃ + i）：上 3 個面與下 3 個面錯開 60° 且互相平行（有 i！），但側邊斜切面偏扭導致沒有鏡面 m 也沒有水平 A₂。',
      presets: [
        {
          nameZh: '白雲石 / 透視石晶形 (雙菱面體)',
          nameEn: 'Dolomite / Dioptase Habit',
          mineral: '白雲石 (Dolomite)',
          color: '#e5d4c5',
          forms: [
            { hkl: [1, 0, 1], d: 0.92, nameZh: '正菱面體 {10-11}' },
            { hkl: [2, 1, 1], d: 1.02, nameZh: '第三菱面體 {21-31}' },
            { hkl: [1, 1, 0], d: 1.02, nameZh: '六方柱 {11-20}' },
          ],
        },
      ],
    },
    {
      id: '32',
      systemId: 'hexagonal',
      hm: '32',
      hmHTML: '32',
      nameZh: '三方偏方面體晶族',
      nameEn: 'Trigonal-trapezohedral',
      isBold19: true,
      expectedOrder: 6,
      tableSymmetryHTML: '1A<sub>3</sub>, 3A<sub>2</sub>',
      noteNumbers: [],
      generators: [ROT_3Z, ROT_2Y],
      minerals: '低溫石英 (α-Quartz)、辰砂 (Cinnabar)',
      grabTips: '石英最有名！主軸是 1A₃，腰部有 3A₂；頂部常見大面 r 與小面 z 交錯，若帶有偏方面體小切面 x（只在右上或左上），就能立刻看出它「無鏡面、無 i」！',
      presets: [
        {
          nameZh: '石英晶形 (含右旋偏方面體 x 面)',
          nameEn: 'Quartz with Trapezohedron',
          mineral: '石英 (α-Quartz)',
          color: '#d8e3ec',
          forms: [
            { hkl: [1, 0, 0], d: 0.80, nameZh: '六方柱 m {10-10}' },
            { hkl: [1, 0, 1], d: 0.95, nameZh: '正菱面體 r {10-11}' },
            { hkl: [0, 1, 1], d: 1.02, nameZh: '負菱面體 z {01-11}' },
            { hkl: [2, 1, 1], d: 1.10, nameZh: '三方偏方面體 x {21-31}' },
          ],
        },
        {
          nameZh: '三方偏方面體 (純手性晶形)',
          nameEn: 'Trigonal Trapezohedron',
          mineral: '三方偏方面體積木',
          color: '#d8b78e',
          forms: [
            { hkl: [2, 1, 1], d: 0.92, nameZh: '三方偏方面體 {21-31}' },
            { hkl: [0, 0, 1], d: 1.12, nameZh: '底面 {0001}' },
          ],
        },
      ],
    },
    {
      id: '3m',
      systemId: 'hexagonal',
      hm: '3m',
      hmHTML: '3m',
      nameZh: '複三方錐晶族',
      nameEn: 'Ditrigonal-pyramidal',
      isBold19: true,
      expectedOrder: 6,
      tableSymmetryHTML: '1A<sub>3</sub>, 3m',
      noteNumbers: [126, 136],
      generators: [ROT_3Z, MIR_Y],
      minerals: '電氣石 / 碧璽 (Tourmaline)、淡紅銀礦 (Proustite)',
      grabTips: '「圓弧三角形柱身 + 上下不對稱（異極）」就是電氣石！從 c 軸看下去是 1A₃ 與 3 個通過頂角的鉛直鏡面（3m），底面常為平切單面（無 i、無水平鏡面）。',
      presets: [
        {
          nameZh: '電氣石晶形 (三方柱 + 異極錐)',
          nameEn: 'Tourmaline Polar Habit',
          mineral: '電氣石 (Tourmaline)',
          color: '#3f7a68',
          forms: [
            { hkl: [1, 0, 0], d: 0.80, nameZh: '三方柱 {10-10}' },
            { hkl: [1, 1, 0], d: 0.93, nameZh: '六方柱 {11-20}' },
            { hkl: [1, 0, 1], d: 0.98, nameZh: '三方錐 {10-11}' },
            { hkl: [0, 0, -1], d: 0.85, nameZh: '底單面 {000-1}' },
          ],
        },
      ],
    },
    {
      id: '-32/m',
      systemId: 'hexagonal',
      hm: '-32/m',
      hmHTML: '<span class="bar">3</span>2/m',
      nameZh: '六方偏三角面體晶族',
      nameEn: 'Hexagonal-scalenohedral',
      isBold19: true,
      expectedOrder: 12,
      tableSymmetryHTML: '1<span class="bar">A</span><sub>3</sub>, 3A<sub>2</sub>, 3m<br><small>(1<span class="bar">A</span><sub>3</sub> = <i>i</i> + 1A<sub>3</sub>)</small>',
      noteNumbers: [118],
      generators: [BAR_3Z, ROT_2Y],
      minerals: '方解石 (Calcite)、菱鎂礦、赤鐵礦 (Hematite)、剛玉 (Corundum)、菱鐵礦',
      grabTips: '方解石菱面體是必考王！先抓「上 3 面、下 3 面錯開 60°」而且每面都有平行對面（這就是 1Ā₃ = A₃ + i），再找 3 個鉛直鏡面 m 與 3 支水平 A₂！',
      presets: [
        {
          nameZh: '方解石菱面體 (Rhombohedron)',
          nameEn: 'Calcite Rhombohedron',
          mineral: '方解石 (Calcite)',
          color: '#e8e2d5',
          forms: [
            { hkl: [1, 0, 1], d: 0.92, nameZh: '菱面體 {10-11}' },
          ],
        },
        {
          nameZh: '方解石狗牙晶 (六方偏三角面體)',
          nameEn: 'Calcite Scalenohedron',
          mineral: '方解石 (Calcite)',
          color: '#ede6d6',
          forms: [
            { hkl: [2, 1, 1], d: 0.92, nameZh: '六方偏三角面體 {21-31}' },
          ],
        },
        {
          nameZh: '菱面體 + 六方柱 (方解石柱狀)',
          nameEn: 'Calcite Prism + Rhombohedron',
          mineral: '方解石 / 剛玉',
          color: '#c97b84',
          forms: [
            { hkl: [1, 0, 0], d: 0.80, nameZh: '六方柱 {10-10}' },
            { hkl: [1, 0, 1], d: 0.98, nameZh: '菱面體 {10-11}' },
            { hkl: [0, 0, 1], d: 1.08, nameZh: '底面 {0001}' },
          ],
        },
      ],
    },
    {
      id: '6',
      systemId: 'hexagonal',
      hm: '6',
      hmHTML: '6',
      nameZh: '六方錐晶族',
      nameEn: 'Hexagonal-pyramidal',
      isBold19: false,
      expectedOrder: 6,
      tableSymmetryHTML: '1A<sub>6</sub>',
      noteNumbers: [],
      generators: [ROT_6Z],
      minerals: '霞石 (Nepheline)',
      grabTips: '正六邊形柱身具 1A₆，但頂部斜面偏扭沒有任何鉛直鏡面，且上下兩端不同（無水平鏡面、無 i）。',
      presets: [
        {
          nameZh: '霞石晶形 (六方柱 + 偏六方錐)',
          nameEn: 'Hexagonal Pyramid + Pedion',
          mineral: '霞石 (Nepheline)',
          color: '#d8b78e',
          forms: [
            { hkl: [1, 0, 0], d: 0.84, nameZh: '六方柱 {10-10}' },
            { hkl: [2, 1, 1], d: 1.02, nameZh: '第三六方錐 {21-31}' },
            { hkl: [0, 0, 1], d: 1.08, nameZh: '頂單面 {0001}' },
            { hkl: [0, 0, -1], d: 0.84, nameZh: '底單面 {000-1}' },
          ],
        },
      ],
    },
    {
      id: '-6',
      systemId: 'hexagonal',
      hm: '-6',
      hmHTML: '<span class="bar">6</span>',
      nameZh: '三方雙錐晶族',
      nameEn: 'Trigonal-dipyramidal',
      isBold19: false,
      expectedOrder: 6,
      tableSymmetryHTML: '1<span class="bar">A</span><sub>6</sub> (= 1A<sub>3</sub> + m)',
      noteNumbers: [],
      generators: [BAR_6Z],
      minerals: '極罕見（自然界幾乎未見）',
      grabTips: '切記 Ā₆ 等價於「1A₃ + 1 個水平鏡面 m」！斷面為三角形，上下兩半像照鏡子直接對齊（不是錯開 60°！），且側面偏扭無鉛直鏡面。',
      presets: [
        {
          nameZh: '偏三方雙錐 + 三方柱',
          nameEn: 'Third-Order Trigonal Dipyramid',
          mineral: '三方雙錐晶類積木',
          color: '#d8b78e',
          forms: [
            { hkl: [1, 0, 0], d: 0.86, nameZh: '三方柱 {10-10}' },
            { hkl: [2, 1, 1], d: 1.02, nameZh: '第三三方雙錐 {21-31}' },
            { hkl: [0, 0, 1], d: 1.05, nameZh: '底面 {0001}' },
          ],
        },
      ],
    },
    {
      id: '6/m',
      systemId: 'hexagonal',
      hm: '6/m',
      hmHTML: '6/m',
      nameZh: '六方雙錐晶族',
      nameEn: 'Hexagonal-dipyramidal',
      isBold19: true,
      expectedOrder: 12,
      tableSymmetryHTML: '<i>i</i>, 1A<sub>6</sub>, 1m',
      noteNumbers: [106],
      generators: [ROT_6Z, MIR_Z],
      minerals: '磷灰石 (Apatite)、釩鉛礦 (Vanadinite)、氯鉛礦 (Pyromorphite)',
      grabTips: '典型磷灰石！有 1A₆ 與水平鏡面 m（具 i），但仔細看六方柱和雙錐之間的小切面：只在每一條稜的一側出現（像齒輪順時針偏轉），因此沒有鉛直鏡面！',
      presets: [
        {
          nameZh: '磷灰石晶形 (六方柱 + 第三雙錐)',
          nameEn: 'Apatite Habit',
          mineral: '磷灰石 (Apatite)',
          color: '#5ca4a9',
          forms: [
            { hkl: [1, 0, 0], d: 0.82, nameZh: '六方柱 {10-10}' },
            { hkl: [2, 1, 1], d: 1.02, nameZh: '第三六方雙錐 {21-31}' },
            { hkl: [0, 0, 1], d: 1.00, nameZh: '底面 {0001}' },
          ],
        },
      ],
    },
    {
      id: '622',
      systemId: 'hexagonal',
      hm: '622',
      hmHTML: '622',
      nameZh: '六方偏方面體晶族',
      nameEn: 'Hexagonal-trapezohedral',
      isBold19: false,
      expectedOrder: 12,
      tableSymmetryHTML: '1A<sub>6</sub>, 6A<sub>2</sub>',
      noteNumbers: [],
      generators: [ROT_6Z, ROT_2Y],
      minerals: '高溫石英 (β-Quartz)、六方 kalsilite',
      grabTips: '有 1A₆ 和 6 支水平 A₂，但上下斜面彼此扭轉錯位，完全沒有鏡面 m 也無 i。',
      presets: [
        {
          nameZh: '六方偏方面體 (Hexagonal Trapezohedron)',
          nameEn: 'Hexagonal Trapezohedron',
          mineral: '高溫石英 (β-Quartz)',
          color: '#d8b78e',
          forms: [
            { hkl: [2, 1, 1], d: 0.95, nameZh: '六方偏方面體 {21-31}' },
            { hkl: [1, 0, 0], d: 0.94, nameZh: '六方柱 {10-10}' },
            { hkl: [0, 0, 1], d: 1.06, nameZh: '底面 {0001}' },
          ],
        },
      ],
    },
    {
      id: '6mm',
      systemId: 'hexagonal',
      hm: '6mm',
      hmHTML: '6mm',
      nameZh: '複六方錐晶族',
      nameEn: 'Dihexagonal-pyramidal',
      isBold19: true,
      expectedOrder: 12,
      tableSymmetryHTML: '1A<sub>6</sub>, 6m',
      noteNumbers: [],
      generators: [ROT_6Z, MIR_Y],
      minerals: '纖鋅礦 (Wurtzite)、紅鋅礦 (Zincite)、硫鎘礦 (Greenockite)',
      grabTips: '六角形尖塔！具有 1A₆ 與 6 個鉛直鏡面（6m），但上尖下平（異極性），所以沒有水平鏡面，也沒有 i 與水平 A₂。',
      presets: [
        {
          nameZh: '纖鋅礦晶形 (六方柱 + 六方錐 + 單面)',
          nameEn: 'Wurtzite Polar Habit',
          mineral: '纖鋅礦 (Wurtzite)',
          color: '#a36a4f',
          forms: [
            { hkl: [1, 0, 0], d: 0.84, nameZh: '六方柱 {10-10}' },
            { hkl: [1, 0, 1], d: 0.98, nameZh: '六方錐 {10-11}' },
            { hkl: [0, 0, -1], d: 0.84, nameZh: '底單面 {000-1}' },
          ],
        },
      ],
    },
    {
      id: '-6m2',
      systemId: 'hexagonal',
      hm: '-6m2',
      hmHTML: '<span class="bar">6</span>m2',
      nameZh: '複三方雙錐晶族',
      nameEn: 'Ditrigonal-dipyramidal',
      isBold19: true,
      expectedOrder: 12,
      tableSymmetryHTML: '1<span class="bar">A</span><sub>6</sub>, 3A<sub>2</sub>, 3m<br><small>(1<span class="bar">A</span><sub>6</sub> = 1A<sub>3</sub> + m)</small>',
      noteNumbers: [],
      generators: [BAR_6Z, MIR_Y],
      minerals: '藍錐礦 (Benitoite)',
      grabTips: '拿來和方解石 (-32/m) 對照最清楚！一樣是 3 倍對稱，但這裡有「水平鏡面 m」讓上下三角形直接對齊（無對稱中心 i！），所以是 Ā₆ 而不是 Ā₃！',
      presets: [
        {
          nameZh: '藍錐礦晶形 (三方雙錐 + 三方柱)',
          nameEn: 'Benitoite (Trigonal Dipyramid)',
          mineral: '藍錐礦 (Benitoite)',
          color: '#4a7ec7',
          forms: [
            { hkl: [1, 0, 1], d: 0.94, nameZh: '三方雙錐 {10-11}' },
            { hkl: [1, 0, 0], d: 0.92, nameZh: '三方柱 {10-10}' },
            { hkl: [0, 0, 1], d: 1.05, nameZh: '底面 {0001}' },
          ],
        },
      ],
    },
    {
      id: '6/m2/m2/m',
      systemId: 'hexagonal',
      hm: '6/m2/m2/m',
      hmHTML: '6/m2/m2/m',
      nameZh: '複六方雙錐晶族',
      nameEn: 'Dihexagonal-dipyramidal',
      isBold19: true,
      expectedOrder: 24,
      tableSymmetryHTML: '<i>i</i>, 1A<sub>6</sub>, 6A<sub>2</sub>, 7m',
      noteNumbers: [],
      generators: [ROT_6Z, ROT_2Y, INV],
      minerals: '綠柱石 / 海藍寶 / 祖母綠 (Beryl)、石墨 (Graphite)、輝鉬礦 (Molybdenite)',
      grabTips: '六方晶系最高對稱（像削好的六角鉛筆兩端對稱）！1A₆、6 支水平 A₂、7 個鏡面（6 鉛直 + 1 水平），且具對稱中心 i。',
      presets: [
        {
          nameZh: '綠柱石晶形 (六方柱 + 底面 + 雙錐)',
          nameEn: 'Beryl Habit',
          mineral: '綠柱石 (Beryl)',
          color: '#5db7a4',
          forms: [
            { hkl: [1, 0, 0], d: 0.78, nameZh: '六方柱 {10-10}' },
            { hkl: [0, 0, 1], d: 0.96, nameZh: '底面 {0001}' },
            { hkl: [1, 0, 1], d: 1.02, nameZh: '六方雙錐 {10-11}' },
          ],
        },
        {
          nameZh: '六方雙錐 (Hexagonal Dipyramid)',
          nameEn: 'Hexagonal Dipyramid',
          mineral: '六方雙錐標準積木',
          color: '#7ac7b7',
          forms: [
            { hkl: [1, 0, 1], d: 0.95, nameZh: '六方雙錐 {10-11}' },
            { hkl: [1, 0, 0], d: 0.94, nameZh: '六方柱 {10-10}' },
          ],
        },
      ],
    },

    // ======================== ISOMETRIC ========================
    {
      id: '23',
      systemId: 'isometric',
      hm: '23',
      hmHTML: '23',
      nameZh: '五角三四面體晶族',
      nameEn: 'Tetartoidal',
      isBold19: false,
      expectedOrder: 12,
      tableSymmetryHTML: '3A<sub>2</sub>, 4A<sub>3</sub>',
      noteNumbers: [54],
      generators: [ROT_2Z, ROT_3D],
      minerals: '輝鈷礦變種、氯酸鈉 (NaClO₃)',
      grabTips: '等軸晶系最低對稱！能抓到 4 支斜對角 A₃（確認是等軸），但三個正交軸只有 A₂（不是 A₄），且完全沒有鏡面 m 也沒有對稱中心 i！',
      presets: [
        {
          nameZh: '五角三四面體組合 (Tetartoid)',
          nameEn: 'Tetartoid + Tetrahedron',
          mineral: '五角三四面體積木 (#54)',
          color: '#d8b78e',
          forms: [
            { hkl: [1, 1, 1], d: 0.92, nameZh: '四面體 {111}' },
            { hkl: [2, 1, 0], d: 0.94, nameZh: '五角十二面體 {210}' },
            { hkl: [3, 2, 1], d: 0.98, nameZh: '五角三四面體 {321}' },
          ],
        },
      ],
    },
    {
      id: '2/m-3',
      systemId: 'isometric',
      hm: '2/m-3',
      hmHTML: '2/m<span class="bar">3</span>',
      nameZh: '偏方二十四面體晶族',
      nameEn: 'Diploidal',
      isBold19: true,
      expectedOrder: 24,
      tableSymmetryHTML: '3A<sub>2</sub>, 3m, 4<span class="bar">A</span><sub>3</sub><br><small>(1<span class="bar">A</span><sub>3</sub> = 1A<sub>3</sub> + <i>i</i>)</small>',
      noteNumbers: [37, 38],
      generators: [ROT_2Z, ROT_3D, INV],
      minerals: '黃鐵礦 (Pyrite)、輝鈷礦 (Cobaltite)',
      grabTips: '黃鐵礦五角十二面體是經典必考！看似圓滾滾，但三個正交軸各被一條「單獨的稜線」切過去，所以轉 90° 不重合（只是 3A₂ 不是 3A₄！），另配 3m 與 4Ā₃（具 i）。',
      presets: [
        {
          nameZh: '黃鐵礦－五角十二面體 (Pyritohedron)',
          nameEn: 'Pyritohedron {210}',
          mineral: '黃鐵礦 (Pyrite)',
          color: '#d9c06c',
          forms: [
            { hkl: [2, 1, 0], d: 0.95, nameZh: '五角十二面體 {210}' },
          ],
        },
        {
          nameZh: '五角十二面體 + 立方體 (#37/#38)',
          nameEn: 'Pyritohedron + Cube',
          mineral: '黃鐵礦 (Pyrite)',
          color: '#ccb158',
          forms: [
            { hkl: [2, 1, 0], d: 0.96, nameZh: '五角十二面體 {210}' },
            { hkl: [1, 0, 0], d: 0.95, nameZh: '立方體 {100}' },
          ],
        },
        {
          nameZh: '偏方二十四面體 (Diploid)',
          nameEn: 'Diploid {321}',
          mineral: '輝鈷礦 (Cobaltite)',
          color: '#b8b0c4',
          forms: [
            { hkl: [3, 2, 1], d: 0.96, nameZh: '偏方二十四面體 {321}' },
            { hkl: [1, 0, 0], d: 1.00, nameZh: '立方體 {100}' },
          ],
        },
      ],
    },
    {
      id: '432',
      systemId: 'isometric',
      hm: '432',
      hmHTML: '432',
      nameZh: '五角三八面體晶族',
      nameEn: 'Gyroidal',
      isBold19: false,
      expectedOrder: 24,
      tableSymmetryHTML: '3A<sub>4</sub>, 4A<sub>3</sub>, 6A<sub>2</sub>',
      noteNumbers: [],
      generators: [ROT_4Z, ROT_3D],
      minerals: '自然界極少（曾誤認赤銅礦）',
      grabTips: '所有的純旋轉軸都齊全（3A₄、4A₃、6A₂），但立方體角上的小切面像螺旋槳一樣扭轉偏斜，導致完全沒有任何鏡面 m 也沒有 i！',
      presets: [
        {
          nameZh: '五角三八面體 + 立方體 (Gyroid)',
          nameEn: 'Gyroid {321} + Cube',
          mineral: '五角三八面體積木',
          color: '#d8b78e',
          forms: [
            { hkl: [3, 2, 1], d: 0.98, nameZh: '五角三八面體 {321}' },
            { hkl: [1, 0, 0], d: 0.94, nameZh: '立方體 {100}' },
            { hkl: [1, 1, 1], d: 1.04, nameZh: '八面體 {111}' },
          ],
        },
      ],
    },
    {
      id: '-43m',
      systemId: 'isometric',
      hm: '-43m',
      hmHTML: '<span class="bar">4</span>3m',
      nameZh: '六四面體晶族',
      nameEn: 'Hextetrahedral',
      isBold19: true,
      expectedOrder: 24,
      tableSymmetryHTML: '3<span class="bar">A</span><sub>4</sub>, 4A<sub>3</sub>, 6m',
      noteNumbers: [],
      generators: [BAR_4Z, ROT_3D],
      minerals: '閃鋅礦 (Sphalerite)、黝銅礦 (Tetrahedrite)、硼酸鎂石 (Boracite)',
      grabTips: '正四面體代表！抓著「頂點對面中心」能找到 4 支 A₃（確定是等軸！），但底面平放桌面時上方是「尖頂」不是平行面（無 i！），通過對稜中心的是 3 支 Ā₄，搭配 6 個對角鏡面 m。',
      presets: [
        {
          nameZh: '正四面體 (Tetrahedron)',
          nameEn: 'Tetrahedron {111}',
          mineral: '黝銅礦 / 閃鋅礦',
          color: '#8f6b53',
          forms: [
            { hkl: [1, 1, 1], d: 0.84, nameZh: '正四面體 {111}' },
          ],
        },
        {
          nameZh: '四面體 + 立方體 (去角四面體)',
          nameEn: 'Tetrahedron + Cube',
          mineral: '閃鋅礦 (Sphalerite)',
          color: '#7b5842',
          forms: [
            { hkl: [1, 1, 1], d: 0.88, nameZh: '正四面體 {111}' },
            { hkl: [1, 0, 0], d: 0.98, nameZh: '立方體 {100}' },
          ],
        },
        {
          nameZh: '三角三四面體 (Tristetrahedron)',
          nameEn: 'Tristetrahedron {211}',
          mineral: '閃鋅礦變種',
          color: '#a37758',
          forms: [
            { hkl: [2, 1, 1], d: 0.94, nameZh: '三角三四面體 {211}' },
          ],
        },
      ],
    },
    {
      id: '4/m-32/m',
      systemId: 'isometric',
      hm: '4/m-32/m',
      hmHTML: '4/m<span class="bar">3</span>2/m',
      nameZh: '六八面體晶族',
      nameEn: 'Hexoctahedral',
      isBold19: true,
      expectedOrder: 48,
      tableSymmetryHTML: '3A<sub>4</sub>, 4<span class="bar">A</span><sub>3</sub>, 6A<sub>2</sub>, 9m<br><small>(1<span class="bar">A</span><sub>3</sub> = 1A<sub>3</sub> + <i>i</i>)</small>',
      noteNumbers: [2],
      generators: [ROT_4Z, ROT_3D, INV],
      minerals: '螢石 (Fluorite)、石鹽 (Halite)、方鉛礦 (Galena)、鑽石 (Diamond)、石榴子石 (Garnet)、磁鐵礦',
      grabTips: '全礦物界最高對稱（48 個對稱操作）！先抓 3 支互垂的 A₄，再確認斜對角有 4 支 Ā₃（具對稱中心 i）、6 支過稜的 A₂、以及 3 個正交 + 6 個對角共 9 個鏡面！',
      presets: [
        {
          nameZh: '立方體 + 八面體 (Cube + Octahedron)',
          nameEn: 'Cube + Octahedron (Cuboctahedron)',
          mineral: '方鉛礦 / 螢石 (#2)',
          color: '#8899ad',
          forms: [
            { hkl: [1, 0, 0], d: 0.88, nameZh: '立方體 {100}' },
            { hkl: [1, 1, 1], d: 1.02, nameZh: '八面體 {111}' },
          ],
        },
        {
          nameZh: '立方體 (Cube)',
          nameEn: 'Cube {100}',
          mineral: '螢石 / 石鹽 (Fluorite / Halite)',
          color: '#9c83c9',
          forms: [
            { hkl: [1, 0, 0], d: 0.86, nameZh: '立方體 {100}' },
          ],
        },
        {
          nameZh: '八面體 (Octahedron)',
          nameEn: 'Octahedron {111}',
          mineral: '鑽石 / 磁鐵礦 / 螢石',
          color: '#6bb0c9',
          forms: [
            { hkl: [1, 1, 1], d: 0.94, nameZh: '八面體 {111}' },
          ],
        },
        {
          nameZh: '菱形十二面體 (Rhombic Dodecahedron)',
          nameEn: 'Rhombic Dodecahedron {110}',
          mineral: '石榴子石 (Garnet)',
          color: '#b54a4a',
          forms: [
            { hkl: [1, 1, 0], d: 0.95, nameZh: '菱形十二面體 {110}' },
          ],
        },
        {
          nameZh: '偏方三八面體 (Trapezohedron)',
          nameEn: 'Trapezohedron {211}',
          mineral: '石榴子石 / 白榴石 (Leucite)',
          color: '#c45b4f',
          forms: [
            { hkl: [2, 1, 1], d: 0.96, nameZh: '偏方三八面體 {211}' },
          ],
        },
      ],
    },
  ];

  // Precompute group matrices and exact symmetry elements for all 32 point groups
  const POINT_GROUP_MAP = {};
  const SYSTEM_MAP = {};
  for (const sys of CRYSTAL_SYSTEMS) {
    SYSTEM_MAP[sys.id] = sys;
  }

  for (const pg of POINT_GROUPS) {
    const group = generatePointGroup(pg.generators);
    const symmetry = extractSymmetryElements(group);
    pg.group = group;
    pg.symmetry = symmetry;
    POINT_GROUP_MAP[pg.id] = pg;
  }

  /**
   * Build the exact 3D crystal polyhedron for a given pointGroupId, presetIndex, and optional custom form distances.
   */
  function buildCrystalModel(pointGroupId, presetIndex = 0, customDistances = null) {
    const pg = POINT_GROUP_MAP[pointGroupId] || POINT_GROUP_MAP['4/m-32/m'];
    const sys = SYSTEM_MAP[pg.systemId];
    const preset = pg.presets[presetIndex] || pg.presets[0];
    const latticeParams = preset.lattice || sys.defaultLattice;
    const basis = buildLatticeBasis(latticeParams);

    const planes = [];
    const formDefs = preset.forms.map((f, idx) => ({
      ...f,
      d: customDistances && customDistances[idx] != null ? customDistances[idx] : f.d,
    }));

    // For every generating form {hkl}, compute Cartesian normal n0 = B * [h,k,l]^T,
    // then apply every Cartesian symmetry matrix R in pg.group!
    // For face Miller index labeling, map back via hkl' = round(M^T * n')
    const MT = Mat3.transpose(basis.M);

    formDefs.forEach((form, fIdx) => {
      const n0Raw = Mat3.mulVec(basis.B, form.hkl);
      const n0Len = Vec3.len(n0Raw);
      if (n0Len < 1e-8) return;
      const n0 = Vec3.scale(n0Raw, 1 / n0Len);

      for (const R of pg.group) {
        const nRot = Vec3.norm(Mat3.mulVec(R, n0));
        // Recover fractional Miller indices (proportional to M^T * nRot * n0Len)
        const hklFloat = Mat3.mulVec(MT, Vec3.scale(nRot, n0Len));
        const hklInt = hklFloat.map((v) => {
          const r = Math.round(v);
          return Math.abs(v - r) < 0.08 ? r : Math.round(v * 10) / 10;
        });
        planes.push({
          normal: nRot,
          d: form.d,
          formIndex: fIdx,
          hkl: hklInt,
          label: form.nameZh,
        });
      }
    });

    const poly = buildPolyhedronFromPlanes(planes);

    return {
      pointGroup: pg,
      system: sys,
      preset,
      presetIndex,
      formDefs,
      basis,
      symmetry: pg.symmetry,
      poly,
    };
  }

  /**
   * Look up a wooden block code number (1..192) from the user's "俗投 Tips" & Table 6.3 notes.
   */
  function lookupBlockNumber(num) {
    const n = parseInt(num, 10);
    if (isNaN(n) || n < 1 || n > 200) return null;
    const sys = CRYSTAL_SYSTEMS.find((s) => s.codeMatcher(n)) || null;
    const exactPg = POINT_GROUPS.find((pg) => pg.noteNumbers.includes(n)) || null;
    return { number: n, system: sys, exactPointGroup: exactPg };
  }

  global.Crystallography = {
    CRYSTAL_SYSTEMS,
    SYSTEM_MAP,
    POINT_GROUPS,
    POINT_GROUP_MAP,
    buildCrystalModel,
    lookupBlockNumber,
  };
})(window);
