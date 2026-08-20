const PRODUCT_IMAGE = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630" role="img" aria-labelledby="title description">
  <title id="title">Meridian Field Pack in Alpine Sage</title>
  <desc id="description">Northstar Supply's sage day pack against a layered mountain landscape.</desc>
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#f6f0df"/><stop offset="1" stop-color="#b9c6af"/></linearGradient>
    <linearGradient id="bag" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#81977d"/><stop offset="1" stop-color="#4b6654"/></linearGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#sky)"/>
  <circle cx="950" cy="125" r="66" fill="#fff6bd" opacity=".9"/>
  <path d="M0 430 265 215l190 170 160-130 260 210 150-135 175 130v170H0Z" fill="#8aa087"/>
  <path d="M0 500 310 310l210 175 225-155 230 155 225-120v265H0Z" fill="#526b59" opacity=".72"/>
  <g transform="translate(410 92)">
    <path d="M122 90c7-59 48-82 79-82h78c31 0 72 23 79 82" fill="none" stroke="#33483b" stroke-width="28" stroke-linecap="round"/>
    <rect x="70" y="68" width="340" height="455" rx="108" fill="url(#bag)" stroke="#314638" stroke-width="8"/>
    <path d="M84 176h312" stroke="#c7d0bc" stroke-width="6" opacity=".55"/>
    <rect x="130" y="324" width="220" height="130" rx="34" fill="#637d68" stroke="#9cad96" stroke-width="5"/>
    <path d="M240 70v252" stroke="#c7d0bc" stroke-width="5" opacity=".45"/>
    <text x="240" y="405" text-anchor="middle" fill="#f7f4e9" font-family="Arial, sans-serif" font-size="34" font-weight="700" letter-spacing="8">N/S</text>
  </g>
  <text x="54" y="70" fill="#24352b" font-family="Arial, sans-serif" font-size="27" font-weight="700" letter-spacing="5">NORTHSTAR SUPPLY</text>
  <text x="54" y="595" fill="#f8f6ea" font-family="Georgia, serif" font-size="39">Meridian Field Pack · Alpine Sage · 18 L</text>
</svg>`;

export function GET() {
  return new Response(PRODUCT_IMAGE, {
    headers: {
      "Content-Type": "image/svg+xml; charset=utf-8",
      "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
