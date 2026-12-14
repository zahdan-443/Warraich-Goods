import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const lightningcss = require('lightningcss');

const distAssets = path.resolve('dist/assets');

const TAILWIND_COLORS_RGB = {
  'slate-50': '248,250,252', 'slate-100': '241,245,249', 'slate-200': '226,232,240', 'slate-300': '203,213,225',
  'slate-400': '148,163,184', 'slate-500': '100,116,139', 'slate-600': '71,85,105', 'slate-700': '51,65,85',
  'slate-800': '30,41,59', 'slate-900': '15,23,42', 'slate-950': '2,6,23',
  'gray-50': '249,250,251', 'gray-100': '243,244,246', 'gray-200': '229,231,235', 'gray-300': '209,213,219',
  'gray-400': '156,163,175', 'gray-500': '107,114,128', 'gray-600': '75,85,99', 'gray-700': '55,65,81',
  'gray-800': '31,41,55', 'gray-900': '17,24,39', 'gray-950': '3,7,18',
  'red-50': '254,242,242', 'red-100': '254,226,226', 'red-200': '254,202,202', 'red-300': '252,165,165',
  'red-400': '248,113,113', 'red-500': '239,68,68', 'red-600': '220,38,38', 'red-700': '185,28,28',
  'red-800': '153,27,27', 'red-900': '127,29,29', 'red-950': '69,10,10',
  'orange-50': '255,247,237', 'orange-100': '255,237,213', 'orange-200': '254,215,170', 'orange-300': '253,186,116',
  'orange-400': '251,146,60', 'orange-500': '249,115,22', 'orange-600': '234,88,12', 'orange-700': '194,65,12',
  'orange-800': '154,52,18', 'orange-900': '124,45,18', 'orange-950': '67,20,7',
  'amber-50': '255,251,235', 'amber-100': '254,243,199', 'amber-200': '253,230,138', 'amber-300': '252,211,77',
  'amber-400': '251,191,36', 'amber-500': '245,158,11', 'amber-600': '217,119,6', 'amber-700': '180,83,9',
  'amber-800': '146,64,14', 'amber-900': '120,53,15', 'amber-950': '69,26,3',
  'yellow-50': '254,252,232', 'yellow-100': '254,249,195', 'yellow-200': '254,240,138', 'yellow-300': '253,224,71',
  'yellow-400': '250,204,21', 'yellow-500': '234,179,8', 'yellow-600': '202,138,4', 'yellow-700': '161,98,7',
  'yellow-800': '133,77,14', 'yellow-900': '113,63,18', 'yellow-950': '66,32,6',
  'green-50': '240,253,244', 'green-100': '220,252,231', 'green-200': '187,247,208', 'green-300': '134,239,172',
  'green-400': '74,222,128', 'green-500': '34,197,94', 'green-600': '22,163,74', 'green-700': '21,128,61',
  'green-800': '22,101,52', 'green-900': '20,83,45', 'green-950': '5,46,22',
  'emerald-50': '236,253,245', 'emerald-100': '209,250,229', 'emerald-200': '167,243,208', 'emerald-300': '110,231,183',
  'emerald-400': '52,211,153', 'emerald-500': '16,185,129', 'emerald-600': '5,150,105', 'emerald-700': '4,120,87',
  'emerald-800': '6,95,70', 'emerald-900': '6,78,59', 'emerald-950': '2,44,34',
  'teal-50': '240,253,250', 'teal-100': '204,251,241', 'teal-200': '153,246,228', 'teal-300': '94,234,212',
  'teal-400': '45,212,191', 'teal-500': '20,184,166', 'teal-600': '13,148,136', 'teal-700': '15,118,110',
  'teal-800': '17,94,89', 'teal-900': '19,78,74', 'teal-950': '4,47,46',
  'cyan-50': '236,254,255', 'cyan-100': '207,250,254', 'cyan-200': '165,243,252', 'cyan-300': '103,232,249',
  'cyan-400': '34,211,238', 'cyan-500': '6,182,212', 'cyan-600': '8,145,178', 'cyan-700': '14,116,144',
  'cyan-800': '21,94,117', 'cyan-900': '22,78,99', 'cyan-950': '8,51,68',
  'sky-50': '240,249,255', 'sky-100': '224,242,254', 'sky-200': '186,230,253', 'sky-300': '125,211,252',
  'sky-400': '56,189,248', 'sky-500': '14,165,233', 'sky-600': '2,132,199', 'sky-700': '3,105,161',
  'sky-800': '7,89,133', 'sky-900': '12,74,110', 'sky-950': '8,47,73',
  'blue-50': '239,246,255', 'blue-100': '219,234,254', 'blue-200': '191,219,254', 'blue-300': '147,197,253',
  'blue-400': '96,165,250', 'blue-500': '59,130,246', 'blue-600': '37,99,235', 'blue-700': '29,78,216',
  'blue-800': '30,64,175', 'blue-900': '30,58,138', 'blue-950': '23,37,84',
  'indigo-50': '238,242,255', 'indigo-100': '224,231,255', 'indigo-200': '199,210,254', 'indigo-300': '165,180,252',
  'indigo-400': '129,140,248', 'indigo-500': '99,102,241', 'indigo-600': '79,70,229', 'indigo-700': '67,56,202',
  'indigo-800': '55,48,163', 'indigo-900': '49,46,129', 'indigo-950': '30,27,75',
  'violet-50': '245,243,255', 'violet-100': '237,233,254', 'violet-200': '221,214,254', 'violet-300': '196,181,253',
  'violet-400': '167,139,250', 'violet-500': '139,92,246', 'violet-600': '124,58,237', 'violet-700': '109,40,217',
  'violet-800': '91,33,182', 'violet-900': '76,29,149', 'violet-950': '46,16,101',
  'purple-50': '250,245,255', 'purple-100': '243,232,255', 'purple-200': '233,213,255', 'purple-300': '216,180,254',
  'purple-400': '192,132,252', 'purple-500': '168,85,247', 'purple-600': '147,51,234', 'purple-700': '126,34,206',
  'purple-800': '107,33,168', 'purple-900': '88,28,135', 'purple-950': '59,7,100',
  'rose-50': '255,241,242', 'rose-100': '255,228,230', 'rose-200': '254,205,211', 'rose-300': '253,164,175',
  'rose-400': '251,113,133', 'rose-500': '244,63,94', 'rose-600': '225,29,72', 'rose-700': '190,18,60',
  'rose-800': '159,18,57', 'rose-900': '136,19,55', 'rose-950': '76,5,25',
  'black': '0,0,0', 'white': '255,255,255'
};

if (fs.existsSync(distAssets)) {
  const cssFiles = fs.readdirSync(distAssets).filter(f => f.endsWith('.css'));
  console.log(`[CSS Compat] Transforming ${cssFiles.length} CSS files for Chrome 80+ WebView compatibility...`);

  for (const file of cssFiles) {
    const filePath = path.join(distAssets, file);
    const sourceCode = fs.readFileSync(filePath);
    const originalOklch = (sourceCode.toString().match(/oklch\(/g) || []).length;
    const originalColorMix = (sourceCode.toString().match(/color-mix\(/g) || []).length;

    try {
      const transformed = lightningcss.transform({
        filename: file,
        code: sourceCode,
        targets: {
          chrome: (80 << 16) // Target Chrome 80+ WebView
        },
        minify: true
      });

      let outputCode = transformed.code.toString();

      // Provide solid rgba() fallbacks for translucent overlays and color-mix declarations (for Chrome 100-110 WebViews)
      let fallbacksAdded = 0;
      outputCode = outputCode.replace(/([a-z-]+):\s*color-mix\(in oklab,\s*var\(--color-([a-z0-9-]+)\)\s*(\d+)%,\s*transparent\)/g, (full, prop, colorName, pct) => {
        fallbacksAdded++;
        const rgb = TAILWIND_COLORS_RGB[colorName];
        const alpha = (parseInt(pct, 10) / 100).toFixed(2);
        const fallback = rgb ? `${prop}:rgba(${rgb},${alpha})` : `${prop}:var(--color-${colorName})`;
        return `${fallback};${full}`;
      });

      outputCode = outputCode.replace(/([a-z-]+):\s*color-mix\(in oklab,\s*currentcolor\s*(\d+)%,\s*transparent\)/gi, (full, prop, pct) => {
        fallbacksAdded++;
        const alpha = (parseInt(pct, 10) / 100).toFixed(2);
        return `${prop}:rgba(100,116,139,${alpha});${full}`;
      });

      outputCode = outputCode.replace(/(--tw-(?:shadow|ring)-color):\s*color-mix\(in oklab,\s*color-mix\(in oklab,\s*var\(--color-([a-z0-9-]+)\)\s*(\d+)%,\s*transparent\)\s*var\(--tw-[^)]+\),\s*transparent\)/g, (full, prop, colorName, pct) => {
        const rgb = TAILWIND_COLORS_RGB[colorName];
        if (!rgb) return full;
        fallbacksAdded++;
        const alpha = (parseInt(pct, 10) / 100).toFixed(2);
        return `${prop}:rgba(${rgb},${alpha});${full}`;
      });

      fs.writeFileSync(filePath, outputCode);

      const remainingOklch = (outputCode.match(/oklch\(/g) || []).length;
      const remainingColorMix = (outputCode.match(/color-mix\(/g) || []).length;

      console.log(`✅ [CSS Compat] ${file}: oklch ${originalOklch} -> ${remainingOklch}, color-mix ${originalColorMix} (added ${fallbacksAdded} rgba fallbacks for Chrome 100-110)`);
    } catch (err) {
      console.warn(`[CSS Compat] Failed to transform ${file}:`, err);
    }
  }
} else {
  console.warn('[CSS Compat] dist/assets not found, skipping transform.');
}
