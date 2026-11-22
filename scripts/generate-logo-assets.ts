import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const outputDir = path.resolve(process.cwd(), 'public/mrs-logo');
if (!fs.existsSync(outputDir)) {
  fs.mkdirSync(outputDir, { recursive: true });
}

// Brand Colors
const NAVY_DARK = '#101C35';
const NEAR_BLACK = '#111827';
const ELECTRIC_BLUE = '#2563EB';
const CYAN = '#22D3EE';
const WHITE = '#FFFFFF';
const SOFT_WHITE = '#F8FAFC';
const SLATE = '#64748B';

/**
 * Geometric M-R-S Shield Monogram SVG snippet
 * Centered around (cx, cy) with radius r.
 * Features:
 * - Hexagonal shield outline with gradient (Cyan -> Electric Blue)
 * - M structure formed by left wings and central chevron
 * - R structure formed by top loop and downward diagonal stroke
 * - S flow integrated into the lower interlocking bends
 * - Connection nodes at vertex intersections
 */
function getMonogramSvg({ cx, cy, size = 300, glow = false }: { cx: number; cy: number; size?: number; glow?: boolean }) {
  const scale = size / 300;
  return `
  <g transform="translate(${cx}, ${cy}) scale(${scale})">
    <defs>
      <linearGradient id="mrsGrad1" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${CYAN}" />
        <stop offset="100%" stop-color="${ELECTRIC_BLUE}" />
      </linearGradient>
      <linearGradient id="mrsGrad2" x1="0%" y1="100%" x2="100%" y2="0%">
        <stop offset="0%" stop-color="${ELECTRIC_BLUE}" />
        <stop offset="100%" stop-color="${CYAN}" />
      </linearGradient>
      <linearGradient id="shieldBorder" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stop-color="${CYAN}" stop-opacity="0.9" />
        <stop offset="50%" stop-color="${ELECTRIC_BLUE}" stop-opacity="0.8" />
        <stop offset="100%" stop-color="${CYAN}" stop-opacity="0.9" />
      </linearGradient>
      <filter id="subtleGlow" x="-20%" y="-20%" width="140%" height="140%">
        <feGaussianBlur stdDeviation="3" result="blur" />
        <feComposite in="SourceGraphic" in2="blur" operator="over" />
      </filter>
    </defs>

    <!-- Outer Hexagonal Shield Crest -->
    <path d="M 0 -135
             L 95 -80
             L 95 65
             L 0 135
             L -95 65
             L -95 -80
             Z"
          fill="none"
          stroke="url(#shieldBorder)"
          stroke-width="12"
          stroke-linejoin="round"
          stroke-linecap="round"
          ${glow ? 'filter="url(#subtleGlow)"' : ''} />

    <!-- Inner Shield Accent Geometry -->
    <path d="M 0 -115
             L 78 -70
             L 78 55
             L 0 115
             L -78 55
             L -78 -70
             Z"
          fill="none"
          stroke="${CYAN}"
          stroke-opacity="0.25"
          stroke-width="3"
          stroke-linejoin="round" />

    <!-- "M" Geometry: Left upright, central apex, right upright -->
    <path d="M -68 55
             L -68 -50
             L -20 0
             L 20 -45
             L 68 -45
             L 68 55"
          fill="none"
          stroke="url(#mrsGrad1)"
          stroke-width="16"
          stroke-linecap="round"
          stroke-linejoin="round" />

    <!-- "R" Geometry: Central spine with top rounded loop and diagonal leg -->
    <path d="M -18 -85
             L -18 35
             M -18 -85
             C 32 -85 32 -25 -18 -25
             L 38 75"
          fill="none"
          stroke="url(#mrsGrad2)"
          stroke-width="16"
          stroke-linecap="round"
          stroke-linejoin="round" />

    <!-- "S" Interlocking Swathe & Cyber Connection Core -->
    <path d="M 40 -15
             C 10 -35 -40 -15 -35 25
             C -30 65 30 50 35 85
             C 38 105 -10 115 -42 95"
          fill="none"
          stroke="${CYAN}"
          stroke-width="10"
          stroke-linecap="round"
          stroke-linejoin="round"
          stroke-dasharray="140 10" />

    <!-- Security Network Connection Nodes (Verification Points) -->
    <circle cx="0" cy="-135" r="7" fill="${CYAN}" />
    <circle cx="95" cy="-80" r="7" fill="${ELECTRIC_BLUE}" />
    <circle cx="95" cy="65" r="7" fill="${CYAN}" />
    <circle cx="0" cy="135" r="7" fill="${ELECTRIC_BLUE}" />
    <circle cx="-95" cy="65" r="7" fill="${CYAN}" />
    <circle cx="-95" cy="-80" r="7" fill="${ELECTRIC_BLUE}" />

    <!-- Inner node anchor -->
    <circle cx="-18" cy="-85" r="5" fill="${WHITE}" />
    <circle cx="38" cy="75" r="6" fill="${CYAN}" />
    <circle cx="0" cy="0" r="6" fill="${WHITE}" />
  </g>
  `;
}

// 1. Primary Horizontal Logo SVG (1600 x 500)
export function createPrimarySvg(theme: 'dark' | 'light' = 'dark') {
  const isDark = theme === 'dark';
  const textColor = isDark ? WHITE : NAVY_DARK;
  const tagColor = isDark ? SLATE : '#475569';
  const dividerColor = ELECTRIC_BLUE;

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 500" width="1600" height="500">
  <defs>
    <style>
      @import url('https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@700;800;900&amp;family=Space+Grotesk:wght@500;600;700&amp;display=swap');
      .brand-title {
        font-family: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif;
        font-weight: 900;
        letter-spacing: 24px;
        fill: ${textColor};
      }
      .brand-tagline {
        font-family: 'Space Grotesk', system-ui, -apple-system, sans-serif;
        font-weight: 700;
        letter-spacing: 11px;
        fill: ${tagColor};
        font-size: 26px;
      }
    </style>
  </defs>

  ${getMonogramSvg({ cx: 280, cy: 250, size: 340 })}

  <!-- Divider Line -->
  <line x1="480" y1="130" x2="480" y2="370" stroke="${dividerColor}" stroke-opacity="0.35" stroke-width="2.5" stroke-linecap="round" />

  <!-- Typography Block -->
  <g transform="translate(540, 235)">
    <text x="0" y="0" class="brand-title" font-size="112">M R S</text>
    
    <!-- Accent Line under MRS -->
    <rect x="4" y="24" width="160" height="4.5" rx="2.25" fill="${CYAN}" />
    <rect x="174" y="24" width="40" height="4.5" rx="2.25" fill="${ELECTRIC_BLUE}" />

    <!-- Tagline -->
    <text x="4" y="78" class="brand-tagline">PRIVATE COMMUNICATION NETWORK</text>
  </g>
</svg>`;
}

// 2. Compact Square Logo SVG (1000 x 1000)
export function createCompactSvg(theme: 'dark' | 'light' = 'dark') {
  const isDark = theme === 'dark';
  const textColor = isDark ? WHITE : NAVY_DARK;
  const tagColor = isDark ? SLATE : '#475569';

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000" width="1000" height="1000">
  <defs>
    <style>
      @import url('https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@700;800;900&amp;family=Space+Grotesk:wght@600;700&amp;display=swap');
      .compact-title {
        font-family: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif;
        font-weight: 900;
        letter-spacing: 26px;
        fill: ${textColor};
        text-anchor: middle;
      }
      .compact-tagline {
        font-family: 'Space Grotesk', system-ui, -apple-system, sans-serif;
        font-weight: 700;
        letter-spacing: 9px;
        fill: ${tagColor};
        font-size: 24px;
        text-anchor: middle;
      }
    </style>
  </defs>

  ${getMonogramSvg({ cx: 500, cy: 400, size: 480 })}

  <!-- Centered Typography -->
  <g transform="translate(500, 750)">
    <text x="13" y="0" class="compact-title" font-size="124">M R S</text>
    
    <!-- Decorative Center Node Line -->
    <line x1="-140" y1="34" x2="140" y2="34" stroke="${ELECTRIC_BLUE}" stroke-width="3" stroke-linecap="round" />
    <circle cx="0" cy="34" r="5" fill="${CYAN}" />

    <text x="5" y="86" class="compact-tagline">PRIVATE COMMUNICATION NETWORK</text>
  </g>
</svg>`;
}

// 3. Symbol Monogram Only SVG (512 x 512)
export function createSymbolSvg() {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  ${getMonogramSvg({ cx: 256, cy: 256, size: 420, glow: true })}
</svg>`;
}

async function buildAllAssets() {
  console.log('Generating vector SVGs and raster assets...');

  const primaryDarkSvg = createPrimarySvg('dark');
  const primaryLightSvg = createPrimarySvg('light');
  const compactDarkSvg = createCompactSvg('dark');
  const symbolSvg = createSymbolSvg();

  // Save SVG files
  fs.writeFileSync(path.join(outputDir, 'mrs-logo-primary.svg'), primaryDarkSvg);
  fs.writeFileSync(path.join(outputDir, 'mrs-logo-compact.svg'), compactDarkSvg);
  fs.writeFileSync(path.join(outputDir, 'mrs-logo-symbol.svg'), symbolSvg);
  fs.writeFileSync(path.join(outputDir, 'mrs-logo-dark.svg'), primaryDarkSvg);
  fs.writeFileSync(path.join(outputDir, 'mrs-logo-light.svg'), primaryLightSvg);

  console.log('SVGs saved. Generating high-resolution PNG & JPG rasters with Sharp...');

  // 1. mrs-logo-primary.png: 1600 × 500, PNG, Transparent
  await sharp(Buffer.from(primaryDarkSvg))
    .resize(1600, 500, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png({ compressionLevel: 9 })
    .toFile(path.join(outputDir, 'mrs-logo-primary.png'));

  // 2. mrs-logo-primary.jpg: 1600 × 500, JPG, White #FFFFFF bg, 95% quality (light version for white bg)
  await sharp(Buffer.from(primaryLightSvg))
    .resize(1600, 500, { fit: 'contain', background: { r: 255, g: 255, b: 255, alpha: 1 } })
    .flatten({ background: { r: 255, g: 255, b: 255 } })
    .jpeg({ quality: 95 })
    .toFile(path.join(outputDir, 'mrs-logo-primary.jpg'));

  // 3. mrs-logo-compact.png: 1000 × 1000, PNG, Transparent
  await sharp(Buffer.from(compactDarkSvg))
    .resize(1000, 1000, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png({ compressionLevel: 9 })
    .toFile(path.join(outputDir, 'mrs-logo-compact.png'));

  // 4. mrs-logo-symbol.png: 512 × 512, PNG, Transparent
  await sharp(Buffer.from(symbolSvg))
    .resize(512, 512, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png({ compressionLevel: 9 })
    .toFile(path.join(outputDir, 'mrs-logo-symbol.png'));

  // 5. mrs-favicon-512.png: 512 × 512, PNG, Transparent
  await sharp(Buffer.from(symbolSvg))
    .resize(512, 512, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png({ compressionLevel: 9 })
    .toFile(path.join(outputDir, 'mrs-favicon-512.png'));

  // 6. mrs-pwa-icon-512.png: 512 × 512, PNG, Opaque #101C35 Deep Navy bg
  await sharp(Buffer.from(symbolSvg))
    .resize(410, 410, { fit: 'contain', background: { r: 16, g: 28, b: 53, alpha: 0 } })
    .extend({
      top: 51,
      bottom: 51,
      left: 51,
      right: 51,
      background: { r: 16, g: 28, b: 53, alpha: 1 }
    })
    .flatten({ background: { r: 16, g: 28, b: 53 } })
    .png()
    .toFile(path.join(outputDir, 'mrs-pwa-icon-512.png'));

  // 7. mrs-pwa-icon-192.png: 192 × 192, PNG, Opaque #101C35 Deep Navy bg
  await sharp(Buffer.from(symbolSvg))
    .resize(154, 154, { fit: 'contain', background: { r: 16, g: 28, b: 53, alpha: 0 } })
    .extend({
      top: 19,
      bottom: 19,
      left: 19,
      right: 19,
      background: { r: 16, g: 28, b: 53, alpha: 1 }
    })
    .flatten({ background: { r: 16, g: 28, b: 53 } })
    .png()
    .toFile(path.join(outputDir, 'mrs-pwa-icon-192.png'));

  // Also sync root public PWA icons so any default browser service-worker references resolve perfectly
  fs.copyFileSync(path.join(outputDir, 'mrs-pwa-icon-512.png'), path.resolve(process.cwd(), 'public/pwa-512x512.png'));
  fs.copyFileSync(path.join(outputDir, 'mrs-pwa-icon-192.png'), path.resolve(process.cwd(), 'public/pwa-192x192.png'));

  // 8. mrs-logo-authentication.png: 1200 × 1200, PNG, Transparent
  await sharp(Buffer.from(compactDarkSvg))
    .resize(1200, 1200, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png({ compressionLevel: 9 })
    .toFile(path.join(outputDir, 'mrs-logo-authentication.png'));

  // 9. mrs-logo-dark.png: 1600 × 500, PNG, Transparent (for dark backgrounds)
  await sharp(Buffer.from(primaryDarkSvg))
    .resize(1600, 500, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png({ compressionLevel: 9 })
    .toFile(path.join(outputDir, 'mrs-logo-dark.png'));

  // 10. mrs-logo-light.png: 1600 × 500, PNG, Transparent (for light backgrounds)
  await sharp(Buffer.from(primaryLightSvg))
    .resize(1600, 500, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png({ compressionLevel: 9 })
    .toFile(path.join(outputDir, 'mrs-logo-light.png'));

  console.log('All 12 assets generated successfully in /public/mrs-logo/!');
}

buildAllAssets().catch((err) => {
  console.error('Error generating assets:', err);
  process.exit(1);
});
