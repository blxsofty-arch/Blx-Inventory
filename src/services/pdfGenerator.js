import { jsPDF } from 'jspdf';
import { BLX_LOGO_BASE64 } from '../assets/logoBase64.js';
import { BLX_WHITE_LOGO_BASE64 } from '../assets/whiteLogoBase64.js';
import { getPropertyGoogleMapsUrl } from './googleMaps.js';

// Global cache for loaded font binary data
let fontBinaryCache = null;

/**
 * Loads authentic Lato TrueType fonts (Regular & Bold) with full Indian Rupee (₹) symbol support.
 */
async function loadFonts() {
  if (fontBinaryCache) return fontBinaryCache;
  try {
    let regBuf, boldBuf;

    if (typeof window === 'undefined') {
      const fsMod = 'fs';
      const pathMod = 'path';
      const fs = await import(/* @vite-ignore */ fsMod);
      const path = await import(/* @vite-ignore */ pathMod);
      
      const latoRegPath = path.resolve('public/fonts/Lato-Regular.ttf');
      const latoBoldPath = path.resolve('public/fonts/Lato-Bold.ttf');
      
      if (fs.existsSync(latoRegPath) && fs.existsSync(latoBoldPath)) {
        regBuf = fs.readFileSync(latoRegPath);
        boldBuf = fs.readFileSync(latoBoldPath);
      } else {
        const arialPath = path.resolve('public/fonts/Arial.ttf');
        const arialBoldPath = path.resolve('public/fonts/Arial-Bold.ttf');
        regBuf = fs.readFileSync(arialPath);
        boldBuf = fs.readFileSync(arialBoldPath);
      }
    } else {
      let regRes = await fetch('/fonts/Lato-Regular.ttf');
      let boldRes = await fetch('/fonts/Lato-Bold.ttf');
      
      if (!regRes.ok || !boldRes.ok) {
        regRes = await fetch('/fonts/Arial.ttf');
        boldRes = await fetch('/fonts/Arial-Bold.ttf');
      }

      if (!regRes.ok || !boldRes.ok) {
        throw new Error(`Font fetch HTTP status: ${regRes.status}, ${boldRes.status}`);
      }

      [regBuf, boldBuf] = await Promise.all([
        regRes.arrayBuffer(),
        boldRes.arrayBuffer(),
      ]);
    }

    const toBinary = (buffer) => {
      const bytes = new Uint8Array(buffer);
      let binary = '';
      const chunkSize = 8192;
      for (let i = 0; i < bytes.length; i += chunkSize) {
        binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
      }
      return binary;
    };

    fontBinaryCache = {
      regular: toBinary(regBuf),
      bold: toBinary(boldBuf),
    };
    return fontBinaryCache;
  } catch (err) {
    console.warn('Could not load TrueType fonts, falling back to standard fonts', err);
    return null;
  }
}

/**
 * Loads an image from URL or path, preserves natural proportions without stretching or distortion.
 */
async function loadImage(url, targetW = 800, targetH = 600, contain = false) {
  if (!url) return null;

  if (url.startsWith('data:')) {
    return { dataUrl: url, width: targetW, height: targetH, aspect: targetW / targetH };
  }
  
  if (typeof window === 'undefined' || typeof Image === 'undefined' || typeof document === 'undefined') {
    try {
      if (url.startsWith('/')) {
        const fsMod = 'fs';
        const pathMod = 'path';
        const fs = await import(/* @vite-ignore */ fsMod);
        const path = await import(/* @vite-ignore */ pathMod);
        const localPath = path.resolve('public' + url);
        if (fs.existsSync(localPath)) {
          const buf = fs.readFileSync(localPath);
          const ext = path.extname(localPath).toLowerCase().replace('.', '') || 'png';
          const mime = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : 'image/png';
          return { dataUrl: `data:${mime};base64,` + buf.toString('base64'), width: targetW, height: targetH, aspect: targetW / targetH };
        }
      } else if (url.startsWith('http')) {
        const res = await fetch(url);
        if (res.ok) {
          const arrayBuffer = await res.arrayBuffer();
          const buf = Buffer.from(arrayBuffer);
          const base64 = buf.toString('base64');
          const mime = res.headers.get('content-type') || 'image/jpeg';
          return { dataUrl: `data:${mime};base64,${base64}`, width: targetW, height: targetH, aspect: targetW / targetH };
        }
      }
    } catch (e) {
      console.warn('Node image load error:', url, e);
      return null;
    }
    return null;
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'Anonymous';
    img.onload = () => {
      try {
        const nw = img.naturalWidth || img.width || 800;
        const nh = img.naturalHeight || img.height || 600;
        if (contain) {
          const canvas = document.createElement('canvas');
          canvas.width = nw;
          canvas.height = nh;
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, nw, nh);
          ctx.drawImage(img, 0, 0, nw, nh);
          resolve({ dataUrl: canvas.toDataURL('image/jpeg', 0.92), width: nw, height: nh, aspect: nw / nh });
          return;
        }
        const aspect = nw / nh;
        const targetAspect = targetW / targetH;

        let sx, sy, sw, sh;
        if (aspect > targetAspect) {
          sh = nh;
          sw = Math.round(nh * targetAspect);
          sx = Math.round((nw - sw) / 2);
          sy = 0;
        } else {
          sw = nw;
          sh = Math.round(nw / targetAspect);
          sx = 0;
          sy = Math.round((nh - sh) / 2);
        }

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, targetW, targetH);
        
        const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
        resolve({ dataUrl, width: targetW, height: targetH, aspect: targetAspect });
      } catch (err) {
        console.warn('Canvas processing error, using raw URL if possible:', err);
        resolve({ dataUrl: url, width: targetW, height: targetH, aspect: targetW / targetH });
      }
    };
    img.onerror = () => resolve(null);
    setTimeout(() => resolve(null), 5000);
    img.src = url;
  });
}

/**
 * Checks whether Property Type is Land or Plot
 * Property Type === "Plot" or "Land" uses the dedicated 5-page Land & Plot presentation template cloned from reference PDF.
 */
export function isLandOrPlotProperty(property) {
  if (!property) return false;
  const pType = (property.property_type || '').trim().toLowerCase();
  return pType === 'plot' || pType === 'land';
}

export function isPlotProperty(property) {
  return isLandOrPlotProperty(property);
}

/**
 * Extracts clean growth corridor name from address
 */
function extractCorridor(location) {
  if (!location) return 'BENGALURU';
  const locUpper = location.toUpperCase();
  if (locUpper.includes('DEVANAHALLI') || locUpper.includes('SATHANUR') || locUpper.includes('YELAHANKA') || locUpper.includes('AIRPORT') || locUpper.includes('HEBBAL')) {
    return 'NORTH BENGALURU';
  }
  if (locUpper.includes('WHITEFIELD') || locUpper.includes('SARJAPUR') || locUpper.includes('VARTHUR') || locUpper.includes('MARATHAHALLI')) {
    return 'EAST BENGALURU';
  }
  if (locUpper.includes('ELECTRONIC CITY') || locUpper.includes('HSR') || locUpper.includes('KORAMANGALA') || locUpper.includes('BANNERGHATTA')) {
    return 'SOUTH BENGALURU';
  }
  if (locUpper.includes('YESHWANTHPUR') || locUpper.includes('RAJAJINAGAR') || locUpper.includes('MALLESHWARAM')) {
    return 'WEST BENGALURU';
  }
  const parts = location.split(',');
  return (parts[parts.length > 2 ? parts.length - 2 : 0] || 'BENGALURU').trim().toUpperCase().replace(/BANGALORE/g, 'BENGALURU');
}

/**
 * Extracts clean price figure without duplicated prefixes
 */
function extractCleanPrice(priceStr) {
  if (!priceStr) return '₹1.00 Cr';
  let clean = priceStr.trim();
  clean = clean.replace(/^starting\s+from\s*:?\s*/i, '');
  clean = clean.replace(/^from\s*:?\s*/i, '');
  clean = clean.trim();
  if (!clean.startsWith('₹') && !clean.toLowerCase().startsWith('rs')) {
    clean = '₹' + clean;
  }
  return clean;
}

/**
 * Formats rate per sq.ft from price or calculates from price_numeric & area_numeric (for Plot)
 */
function formatPricePerSqFt(property) {
  if (property.price && (property.price.includes('/sq.ft') || property.price.includes('/Sq.Ft') || property.price.includes('/sqft'))) {
    return property.price;
  }
  if (property.price_numeric && property.area_numeric && property.area_numeric > 0) {
    const rate = Math.round(property.price_numeric / property.area_numeric);
    return `₹${rate.toLocaleString('en-IN')} / sq.ft`;
  }
  return 'Competitive Market Rate';
}

/**
 * Formats plot dimensions string based on actual area
 */
function getPlotDimensions(property) {
  if (property.dimensions) return property.dimensions;
  const area = (property.area || property.configuration || '').toLowerCase();
  if (area.includes('1200') || area.includes('1,200')) return '30 ft × 40 ft (1,200 sq.ft)';
  if (area.includes('1500') || area.includes('1,500')) return '30 ft × 50 ft (1,500 sq.ft)';
  if (area.includes('2400') || area.includes('2,400')) return '40 ft × 60 ft (2,400 sq.ft)';
  return '30×40, 30×50 & 40×60 ft variants';
}

/**
 * Draws the master clean off-white background
 * Background: RGB(241, 241, 243)
 */
function drawPageBackground(doc) {
  doc.setFillColor(241, 241, 243);
  doc.rect(0, 0, 595.28, 841.89, 'F');
}

/**
 * Draws official BLX header with logo and Bengaluru-London Exchange title
 */
function drawPageHeader(doc, logoImg, fontFam) {
  // Directly embed authentic BLX Realty transparent logo into PDF content
  try {
    // Logo source: 1024×784px → width=78pt → height=78×(784/1024)=59.7pt (correct aspect ratio)
    doc.addImage(BLX_LOGO_BASE64, 'PNG', 52.0, 2.0, 78.0, 59.7, 'BLX_LOGO', 'FAST');
  } catch (err) {
    if (logoImg?.dataUrl) {
      doc.addImage(logoImg.dataUrl, 'PNG', 52.0, 2.0, 78.0, 59.7, 'BLX_LOGO', 'FAST');
    } else {
      doc.setFont(fontFam, 'bold');
      doc.setFontSize(18);
      doc.setTextColor(6, 28, 67);
      doc.text('blx REALTY', 52.0, 35.0);
    }
  }

  doc.setFont(fontFam, 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(6, 28, 67);
  doc.text('THE BENGALURU-LONDON EXCHANGE', 570.0, 27.9, { align: 'right' });

  doc.setFont(fontFam, 'normal');
  doc.setFontSize(6.8);
  doc.setTextColor(6, 28, 67);
  doc.text('PROPERTY PRESENTATION', 570.0, 40.4, { align: 'right' });

  doc.setDrawColor(183, 146, 67);
  doc.setLineWidth(2.2);
  doc.line(421.0, 50.0, 574.0, 50.0);
}

/**
 * Draws the master footer with contact line and two-digit page numbering
 */
function drawPageFooter(doc, pageNum, fontFam) {
  doc.setFont(fontFam, 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(98, 109, 127);
  doc.text('BLX REALTY · www.theblxrealty.com · +91 8197773166', 52.0, 803.1);

  doc.setFont(fontFam, 'bold');
  doc.setFontSize(9.0);
  doc.setTextColor(23, 36, 58);
  const pageStr = String(pageNum).padStart(2, '0');
  doc.text(pageStr, 570.0, 801.6, { align: 'right' });
}

/**
 * Draws vertical gold accent bar
 */
function drawGoldBar(doc, x, y1, y2, width = 3.0) {
  doc.setDrawColor(183, 146, 67);
  doc.setLineWidth(width);
  doc.line(x, y1, x, y2);
}

/**
 * Draws the standardized 4-paragraph legal disclaimer section
 */
function drawDisclaimerSection(doc, x, y, width, height, fontFam, isWhiteCard = true) {
  if (isWhiteCard) {
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(x, y, width, height, 4, 4, 'F');
    doc.setDrawColor(201, 205, 211);
    doc.setLineWidth(0.55);
    doc.roundedRect(x, y, width, height, 4, 4, 'D');
  }

  const textX = x + 18.0;
  let textY = y + 42.0;
  const contentWidth = width - 36.0;

  const paragraphs = [
    'The property PDF and all information contained within it are confidential and intended solely for the recipient for property evaluation and discussion purposes. The document should not be forwarded, copied, reproduced, published, uploaded, or circulated to any third party without prior authorization from BLX Realty. Please treat the information and materials contained in this document as confidential.',
    'The images, photographs, illustrations, renders, floor plans, and other visual materials included in the PDF are provided for showcase and representation purposes only. They are intended to provide a general understanding of the property, project, amenities, and overall development. The actual property, interiors, finishes, landscaping, views, amenities, specifications, and surrounding environment may vary from the visuals presented.',
    'Property prices mentioned in the PDF are indicative and subject to change. The final property price will depend on the latest availability, configuration, unit selection, applicable offers, charges, taxes, and other terms prevailing at the time of purchase. The final price must be confirmed and mutually finalized with the concerned developer/seller before proceeding with any transaction or commitment.',
    'Property availability, specifications, amenities, timelines, and other project-related information may also change without prior notice. Recipients are advised to verify the latest information with BLX Realty and/or the concerned developer before making any decision. This document should therefore be treated as a preliminary property reference and not as a final commercial offer or contractual document.',
  ];

  doc.setFont(fontFam, 'normal');
  doc.setFontSize(9.2);
  doc.setTextColor(51, 65, 85);

  paragraphs.forEach((pText) => {
    const lines = doc.splitTextToSize(pText, contentWidth);
    doc.text(lines, textX, textY, { lineHeightFactor: 1.5 });
    textY += lines.length * 14.0 + 15.0;
  });
}

/**
 * -----------------------------------------------------------------------------
 * EXISTING 5-PAGE RESIDENTIAL MASTER BROCHURE TEMPLATE
 * 
 * IMPORTANT: THIS IS THE APPROVED 5-PAGE PDF TEMPLATE.
 * REMAINS EXACTLY AS CURRENTLY APPROVED AND UNTOUCHED FOR ALL NON-PLOT PROPERTIES.
 * -----------------------------------------------------------------------------
 */
function renderResidentialBrochure(doc, property, images, logoImg, fontFam, page4Img) {
  const [heroImg, livingImg, galleryImg1, galleryImg2] = images;
  const developer = (property.developer || 'BLX Curated Partner').toUpperCase();
  const corridor = extractCorridor(property.location);
  const cleanPrice = extractCleanPrice(property.price);
  const propertyGoogleMapsUrl = getPropertyGoogleMapsUrl(property);

  // ===========================================================================
  // PAGE 1: COVER & PRIMARY HERO PRESENTATION
  // ===========================================================================
  drawPageBackground(doc);
  drawPageHeader(doc, logoImg, fontFam);

  // Category / Location Breadcrumb
  doc.setFont(fontFam, 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(23, 36, 58);
  doc.text(`${developer} / ${corridor}`, 52.0, 93.0);

  // Main Property Name - auto-size font so long titles remain on a single line without colliding with the right column
  doc.setFont(fontFam, 'bold');
  const availableTitleWidth = 345.0;
  let titleFontSize = 24.0;
  doc.setFontSize(titleFontSize);
  let titleWidth = doc.getTextWidth(property.name);

  while (titleWidth > availableTitleWidth && titleFontSize > 18.0) {
    titleFontSize -= 0.5;
    doc.setFontSize(titleFontSize);
    titleWidth = doc.getTextWidth(property.name);
  }

  if (titleWidth <= availableTitleWidth) {
    doc.setFontSize(titleFontSize);
    doc.text(property.name, 52.0, 121.8);
  } else {
    doc.setFontSize(18.0);
    const titleLines = doc.splitTextToSize(property.name, availableTitleWidth);
    doc.text(titleLines.slice(0, 2), 52.0, 116.0, { lineHeightFactor: 1.15 });
  }

  // Full Location Address
  doc.setFont(fontFam, 'normal');
  doc.setFontSize(10.0);
  doc.setTextColor(98, 109, 127);
  const locLines = doc.splitTextToSize(property.location || 'Bengaluru, Karnataka', 320);
  doc.text(locLines.slice(0, 2), 52.0, 151.8);

  // Right Side - PRICE Block (neatly aligned in right column)
  doc.setFont(fontFam, 'bold');
  doc.setFontSize(8.0);
  doc.setTextColor(23, 36, 58);
  doc.text('PRICE', 430.0, 125.5);

  doc.setFontSize(15.0);
  doc.text('STARTING FROM', 430.0, 139.8);

  doc.setFontSize(20.0);
  doc.text(cleanPrice, 568.0, 160.8, { align: 'right' });
  drawGoldBar(doc, 574.0, 143.89, 181.89, 2.5);

  // Page 1 Main Property Photograph [25.0, 266.89, 570.0, 574.89] (w: 545, h: 308 - reduced to approx 2/3 / 67.7% size)
  if (heroImg?.dataUrl) {
    doc.addImage(heroImg.dataUrl, 'JPEG', 25.0, 266.89, 545.0, 308.0, undefined, 'FAST');
  } else {
    // Intelligent architectural fallback without fake images
    doc.setFillColor(255, 255, 255);
    doc.rect(25.0, 266.89, 545.0, 308.0, 'F');
    doc.setDrawColor(201, 205, 211);
    doc.setLineWidth(0.55);
    doc.rect(25.0, 266.89, 545.0, 308.0, 'D');

    doc.setFont(fontFam, 'bold');
    doc.setFontSize(18);
    doc.setTextColor(23, 36, 58);
    doc.text(property.name, 297.5, 400.0, { align: 'center' });
    doc.setFont(fontFam, 'normal');
    doc.setFontSize(11);
    doc.setTextColor(98, 109, 127);
    doc.text(`Official Curated Property Presentation · ${corridor}`, 297.5, 425.0, { align: 'center' });
  }

  // Floating White Highlight Badge on Bottom-Left of Image
  // Anchored to bottom of hero photo (y = 574.89) with proper wrapping and padding
  const panelX = 26.0;
  const panelW = 260.0;
  const panelH = 86.0;
  const panelY = 574.89 - panelH;
  const padX = 14.0;
  const textX = panelX + padX;
  const maxTextW = panelW - (padX * 2);

  // Translucent white box (~15% transparency) so the underlying image shows through subtly.
  // Text and border remain fully opaque.
  doc.setFillColor(255, 255, 255);
  doc.setGState(new doc.GState({ opacity: 0.85 }));
  doc.rect(panelX, panelY, panelW, panelH, 'F');
  doc.setGState(new doc.GState({ opacity: 1.0 }));
  doc.setDrawColor(201, 205, 211);
  doc.setLineWidth(0.55);
  doc.rect(panelX, panelY, panelW, panelH, 'D');

  doc.setFont(fontFam, 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(23, 36, 58);
  const headerText = `SMART HOMES · ${corridor}`;
  const headerLines = doc.splitTextToSize(headerText, maxTextW);
  doc.text(headerLines.slice(0, 2), textX, panelY + 16.0, { lineHeightFactor: 1.15 });

  const afterHeaderY = panelY + (headerLines.length > 1 ? 34.0 : 25.0);

  doc.setFont(fontFam, 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(23, 36, 58);
  const parsedAmenities = Array.isArray(property.amenities)
    ? property.amenities
    : (typeof property.amenities === 'string' ? (() => { try { return JSON.parse(property.amenities); } catch { return [property.amenities]; } })() : []);
  const primaryAmenity = parsedAmenities?.[0] || 'Efficient space utilization';
  const amenLines = doc.splitTextToSize(primaryAmenity, maxTextW);
  doc.text(amenLines[0] || primaryAmenity, textX, afterHeaderY + 11.0);

  doc.setFont(fontFam, 'normal');
  doc.setFontSize(8.0);
  doc.setTextColor(98, 109, 127);
  const subFeatureText = 'Natural ventilation · KIA airport corridor';
  const subLines = doc.splitTextToSize(subFeatureText, maxTextW);
  doc.text(subLines[0] || subFeatureText, textX, afterHeaderY + 26.0);

  // ===========================================================================
  // TWO-COLUMN SECTION BELOW HERO IMAGE:
  // Left: Description paragraph ("Thoughtfully designed...")
  // Right: CONFIGURATION block with orange/gold vertical accent theme line
  // ===========================================================================
  const belowImageY = 650.0;

  // 1. Bottom-Left: Description Paragraph
  doc.setFont(fontFam, 'normal');
  doc.setFontSize(10.5);
  doc.setTextColor(23, 36, 58);
  const p1Intro = `Thoughtfully designed ${property.configuration || 'smart'} homes crafted by ${property.developer || 'BLX Curated Partner'} on prime transit corridor in ${corridor}.`;
  const p1IntroLines = doc.splitTextToSize(p1Intro, 330);
  doc.text(p1IntroLines.slice(0, 3), 52.0, belowImageY, { lineHeightFactor: 1.4 });

  // 2. Bottom-Right: CONFIGURATION Section (horizontally aligned with description)
  doc.setFont(fontFam, 'bold');
  doc.setFontSize(8.0);
  doc.setTextColor(23, 36, 58);
  doc.text('CONFIGURATION', 430.0, belowImageY);

  doc.setFontSize(14.0);
  doc.text(property.configuration || '1 BHK & 2 BHK', 568.0, belowImageY + 18.0, { align: 'right' });

  // Orange/gold vertical accent theme line beside configuration content
  drawGoldBar(doc, 574.0, belowImageY + 2.5, belowImageY + 40.5, 2.5);

  // Footer Contact & Number
  doc.setFont(fontFam, 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(98, 109, 127);
  doc.text('discoverblr@theblxrealty.com · +91 8197773166', 52.0, 783.9);

  drawPageFooter(doc, 1, fontFam);

  // ===========================================================================
  // PAGE 2: LIFESTYLE, ABOUT THE PROPERTY & KEY SPECIFICATIONS
  // ===========================================================================
  doc.addPage();
  drawPageBackground(doc);
  drawPageHeader(doc, logoImg, fontFam);

  // Left Headline with Vertical Gold Bar
  drawGoldBar(doc, 28.0, 156.89, 196.89, 3.0);
  doc.setFont(fontFam, 'bold');
  doc.setFontSize(25.0);
  doc.setTextColor(23, 36, 58);
  doc.text('DISCOVER AN', 52.0, 111.8);
  doc.text('EXTRAORDINARY', 52.0, 141.8);
  doc.text('LIFESTYLE:', 52.0, 171.8);
  doc.setFontSize(21.0);
  doc.text('SMART HOMES', 52.0, 203.0);

  // Subhead
  doc.setFont(fontFam, 'bold');
  doc.setFontSize(11.0);
  doc.setTextColor(23, 36, 58);
  doc.text(`Thoughtfully designed ${property.configuration || 'smart homes'}`, 52.0, 268.0);

  // ABOUT THE PROPERTY Section with small vertical gold accent
  drawGoldBar(doc, 42.0, 286.89, 310.89, 2.5);
  doc.setFont(fontFam, 'bold');
  doc.setFontSize(15.0);
  doc.setTextColor(23, 36, 58);
  doc.text('ABOUT THE PROPERTY', 52.0, 294.8);

  doc.setFont(fontFam, 'normal');
  doc.setFontSize(8.8);
  doc.setTextColor(98, 109, 127);
  const descText = property.description ||
    `Thoughtfully designed ${property.configuration || 'smart homes'} crafted by ${property.developer || 'TVS Emerald'} on prime corridor in ${property.location || 'Bengaluru'}. Engineered for efficient space utilization, superior natural ventilation, and immediate connectivity.`;
  const descParagraph = doc.splitTextToSize(descText, 255);
  doc.text(descParagraph.slice(0, 8), 52.0, 320.8, { lineHeightFactor: 1.45 });

  // Key Specifications
  doc.setFont(fontFam, 'bold');
  doc.setFontSize(8.0);
  doc.setTextColor(23, 36, 58);
  doc.text('SUPER BUILT-UP AREA', 52.0, 445.4);
  doc.setFontSize(18.0);
  doc.text(property.area || '650 - 1,120 sq.ft', 52.0, 462.4);

  doc.setFontSize(8.0);
  doc.text('PROPERTY TYPE', 52.0, 515.5);
  doc.setFontSize(18.0);
  doc.text(property.property_type || 'Residential', 52.0, 532.4);

  doc.setFontSize(8.0);
  doc.text('LOCATION', 52.0, 585.5);
  doc.setFont(fontFam, 'normal');
  doc.setTextColor(23, 36, 58);
  const p2LocFull = property.location || 'Bengaluru, Karnataka';
  let p2LocFontSize = 9.5;
  doc.setFontSize(p2LocFontSize);
  let p2LocLines = doc.splitTextToSize(p2LocFull, 245.0);
  if (p2LocLines.length > 3) {
    p2LocFontSize = 8.5;
    doc.setFontSize(p2LocFontSize);
    p2LocLines = doc.splitTextToSize(p2LocFull, 245.0);
  }
  const p2LocDisplayed = p2LocLines.slice(0, 3);
  const p2LocLineHeight = p2LocFontSize * 1.35;
  doc.text(p2LocDisplayed, 52.0, 604.0, { lineHeightFactor: 1.35 });

  // Google Maps hyperlink — clickable in downloaded PDFs
  // PLACEHOLDER PLACEMENT: Exact coordinates to be aligned with the red-marked
  // reference area once the reference image is provided. Currently rendered just
  // below the PROJECT LOCATION text on Page 2.
  if (propertyGoogleMapsUrl) {
    const linkText = 'View Location on Google Maps';
    doc.setFont(fontFam, 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(23, 36, 58);
    const linkTextWidth = doc.getTextWidth(linkText);
    const linkX = 52.0;
    const linkY = 604.0 + p2LocDisplayed.length * p2LocLineHeight + 14.0;
    doc.text(linkText, linkX, linkY);
    doc.link(linkX, linkY - 6.0, linkTextWidth + 4.0, p2LocLineHeight + 4.0, {
      url: propertyGoogleMapsUrl,
    });
  }

  // Right Side - Large Showcase Photo [328.0, 131.89, 570.0, 621.89] (w: 242, h: 490)
  if (livingImg?.dataUrl) {
    doc.addImage(livingImg.dataUrl, 'JPEG', 328.0, 131.89, 242.0, 490.0, undefined, 'FAST');
  } else {
    doc.setFillColor(255, 255, 255);
    doc.rect(328.0, 131.89, 242.0, 490.0, 'F');
    doc.setDrawColor(201, 205, 211);
    doc.setLineWidth(0.55);
    doc.rect(328.0, 131.89, 242.0, 490.0, 'D');

    doc.setFont(fontFam, 'bold');
    doc.setFontSize(14.0);
    doc.setTextColor(23, 36, 58);
    doc.text('MASTER ARCHITECTURE', 449.0, 360.0, { align: 'center' });
    doc.setFont(fontFam, 'normal');
    doc.setFontSize(9.0);
    doc.setTextColor(98, 109, 127);
    doc.text('Curated Specifications', 449.0, 380.0, { align: 'center' });
  }

  drawPageFooter(doc, 2, fontFam);

  // ===========================================================================
  // PAGE 3: AMENITIES, DUAL GALLERY & INQUIRY CONSULTATION
  // ===========================================================================
  doc.addPage();
  drawPageBackground(doc);
  drawPageHeader(doc, logoImg, fontFam);

  // Top Headline with Gold Bar
  drawGoldBar(doc, 574.0, 114.89, 158.89, 3.0);
  doc.setFont(fontFam, 'bold');
  doc.setFontSize(24.0);
  doc.setTextColor(23, 36, 58);
  doc.text('DESIGNED FOR', 570.0, 114.0, { align: 'right' });
  doc.text('EVERYDAY LIVING.', 570.0, 142.0, { align: 'right' });

  doc.setFont(fontFam, 'normal');
  doc.setFontSize(10.0);
  doc.setTextColor(98, 109, 127);
  const amenSubTitle = doc.splitTextToSize(`Amenities and spaces at ${property.name}`, 210);
  doc.text(amenSubTitle, 570.0, 168.0, { align: 'right' });

  // Amenities Two-Column Grid
  const amenitiesList = Array.isArray(property.amenities) && property.amenities.length > 0
    ? property.amenities
    : [
        'Designer Landscaped Gardens',
        'Children Play Park',
        'Modern Clubhouse',
        'Jogging Track',
        'Swimming Pool',
        'Multi-Purpose Sports Court',
        'Fitness Center'
      ];

  const col1 = amenitiesList.slice(0, 4);
  const col2 = amenitiesList.slice(4, 8);

  doc.setFont(fontFam, 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(23, 36, 58);

  col1.forEach((item, idx) => {
    doc.text(`• ${item}`, 52.0, 219.2 + idx * 30.0);
  });

  col2.forEach((item, idx) => {
    doc.text(`• ${item}`, 328.0, 219.2 + idx * 30.0);
  });

  // Dual Photo Gallery [x: 26 to 290] & [x: 302 to 570], y: 386.89 to 586.89
  if (galleryImg1?.dataUrl || galleryImg2?.dataUrl) {
    if (galleryImg1?.dataUrl) {
      doc.addImage(galleryImg1.dataUrl, 'JPEG', 26.0, 386.89, 260.0, 200.0, undefined, 'FAST');
    }
    if (galleryImg2?.dataUrl) {
      doc.addImage(galleryImg2.dataUrl, 'JPEG', 302.0, 386.89, 268.0, 200.0, undefined, 'FAST');
    }
    doc.setFont(fontFam, 'bold');
    doc.setFontSize(9.0);
    doc.setTextColor(23, 36, 58);
    doc.text('PROPERTY GALLERY', 52.0, 610.0);
  } else {
    // Intelligent lifestyle features panel when gallery images are absent
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(26.0, 386.89, 544.0, 200.0, 4, 4, 'F');
    doc.setDrawColor(201, 205, 211);
    doc.setLineWidth(0.55);
    doc.roundedRect(26.0, 386.89, 544.0, 200.0, 4, 4, 'D');

    doc.setFont(fontFam, 'bold');
    doc.setFontSize(12.0);
    doc.setTextColor(23, 36, 58);
    doc.text('COMMUNITY & LIFESTYLE FEATURES', 52.0, 420.0);

    doc.setFont(fontFam, 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(98, 109, 127);
    const features = [
      '• Master planned community with secured perimeter and access control',
      '• Dedicated clubhouse facilities, fitness studio, and landscaped open zones',
      '• Eco-friendly rainwater harvesting, solar illumination in common zones, and STP',
      '• Strategic arterial road access and swift connectivity to commercial work hubs',
      '• Comprehensive legal due diligence with RERA registered documentation'
    ];
    features.forEach((feat, idx) => {
      doc.text(feat, 52.0, 452.0 + idx * 24.0);
    });
  }

  // Bottom Consultation Card [26.0, 640.0, 570.0, 755.0]
  doc.setFillColor(255, 255, 255);
  doc.roundedRect(26.0, 638.0, 544.0, 115.0, 4, 4, 'F');
  doc.setDrawColor(201, 205, 211);
  doc.setLineWidth(0.55);
  doc.roundedRect(26.0, 638.0, 544.0, 115.0, 4, 4, 'D');

  doc.setFont(fontFam, 'bold');
  doc.setFontSize(12.0);
  doc.setTextColor(23, 36, 58);
  doc.text(`Interested in ${property.name}?`, 52.0, 667.2);
  doc.text('+91 8197773166', 545.0, 667.2, { align: 'right' });

  doc.setFont(fontFam, 'normal');
  doc.setFontSize(8.8);
  doc.setTextColor(98, 109, 127);
  doc.text('Contact BLX Realty for availability, pricing and a personal consultation.', 52.0, 691.8);

  doc.setFontSize(8.5);
  doc.text('discoverblr@theblxrealty.com', 52.0, 723.0);
  doc.text('www.theblxrealty.com', 545.0, 723.0, { align: 'right' });

  drawPageFooter(doc, 3, fontFam);

  // ===========================================================================
  // PAGE 4: COMMERCIAL OVERVIEW, LOCATION, KEY HIGHLIGHTS & OFFICE
  // ===========================================================================
  doc.addPage();
  drawPageBackground(doc);
  drawPageHeader(doc, logoImg, fontFam);

  // Top-Left Commercial Header
  doc.setFont(fontFam, 'bold');
  doc.setFontSize(9.0);
  doc.setTextColor(23, 36, 58);
  doc.text((property.name || 'PROPERTY').toUpperCase(), 52.0, 134.6);

  doc.setFontSize(23.0);
  const categoryHeading = (property.property_type || '').trim().toLowerCase() === 'commercial'
    ? 'Commercial Spaces'
    : ['residential', 'apartment', 'villa', 'penthouse', 'flat'].includes((property.property_type || '').trim().toLowerCase())
      ? 'Residential Apartments'
      : 'Real Estate';
  doc.text(categoryHeading, 52.0, 168.4);

  doc.setFont(fontFam, 'normal');
  doc.setFontSize(12.0);
  const isCommercial = (property.property_type || '').trim().toLowerCase() === 'commercial';
  const tagline = isCommercial
    ? `Smart spaces in ${corridor}`
    : `Smart homes in ${corridor}`;
  doc.text(tagline, 52.0, 207.2);

  doc.setFont(fontFam, 'bold');
  doc.setFontSize(28.0);
  doc.text(cleanPrice, 52.0, 249.3);

  if (!isCommercial) {
    doc.setFont(fontFam, 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(98, 109, 127);
    doc.text(`Starting from · ${property.configuration || '1 & 2 BHK'} · ${property.property_type || 'Residential'}`, 52.0, 285.1);
  }

  // Top-Right Showcase Image [328.0, 63.89, 570.0, 420.0]
  if (page4Img?.dataUrl) {
    doc.addImage(page4Img.dataUrl, 'JPEG', 328.0, 63.89, 242.0, 356.0, undefined, 'FAST');
  } else {
    // Elegant corridor infrastructure panel when images are absent
    doc.setFillColor(255, 255, 255);
    doc.rect(328.0, 63.89, 242.0, 356.0, 'F');
    doc.setDrawColor(201, 205, 211);
    doc.setLineWidth(0.55);
    doc.rect(328.0, 63.89, 242.0, 356.0, 'D');

    doc.setFont(fontFam, 'bold');
    doc.setFontSize(12.0);
    doc.setTextColor(23, 36, 58);
    doc.text('CORRIDOR ADVANTAGES', 348.0, 105.0);

    doc.setFont(fontFam, 'normal');
    doc.setFontSize(9.0);
    doc.setTextColor(98, 109, 127);
    const corridorPoints = [
      `• Prime high-growth corridor in ${corridor}`,
      '• Fast expressway access to Bangalore International Airport (KIA)',
      '• Proximity to leading Tech Parks, SEZs & corporate hubs',
      '• Well-established social infrastructure (schools, healthcare, retail)',
      '• Significant capital appreciation potential over investment horizon'
    ];
    corridorPoints.forEach((pt, idx) => {
      const wrappedPt = doc.splitTextToSize(pt, 205);
      doc.text(wrappedPt, 348.0, 135.0 + idx * 40.0);
    });
  }

  // Middle-Left: PROJECT LOCATION (dynamic wrapping within container to prevent overlap)
  const maxLocWidth = 245.0;
  doc.setFont(fontFam, 'bold');
  doc.setFontSize(8.0);
  doc.setTextColor(23, 36, 58);
  doc.text('PROJECT LOCATION', 52.0, 445.4);

  doc.setFont(fontFam, 'normal');
  doc.setTextColor(23, 36, 58);
  const p4LocFull = property.location || 'Bengaluru, Karnataka';
  let p4LocFontSize = 9.5;
  doc.setFontSize(p4LocFontSize);
  let p4LocLines = doc.splitTextToSize(p4LocFull, maxLocWidth);
  if (p4LocLines.length > 4) {
    p4LocFontSize = 8.5;
    doc.setFontSize(p4LocFontSize);
    p4LocLines = doc.splitTextToSize(p4LocFull, maxLocWidth);
  }
  const p4LocDisplayed = p4LocLines.slice(0, 5);
  const p4LocLineHeight = p4LocFontSize * 1.35;
  doc.text(p4LocDisplayed, 52.0, 464.0, { lineHeightFactor: 1.35 });

  // Middle-Right: KEY HIGHLIGHTS (contained within column [328.0, 565.0])
  const maxHighlightWidth = 235.0;
  doc.setFont(fontFam, 'bold');
  doc.setFontSize(8.0);
  doc.setTextColor(23, 36, 58);
  doc.text('KEY HIGHLIGHTS', 328.0, 445.4);

  doc.setFont(fontFam, 'normal');
  doc.setFontSize(9.0);
  doc.setTextColor(23, 36, 58);
  const highlights = [
    '• Efficient space utilization',
    '• Superior natural ventilation',
    `• Immediate ${corridor} corridor connectivity`
  ];
  let highlightY = 464.0;
  highlights.forEach((hl) => {
    const wrappedHl = doc.splitTextToSize(hl, maxHighlightWidth);
    doc.text(wrappedHl, 328.0, highlightY, { lineHeightFactor: 1.3 });
    highlightY += (wrappedHl.length * 11.0) + 9.0;
  });

  // Bottom BLX Office & Inquiry Card [26.0, 610.0, 570.0, 745.0]
  doc.setFillColor(255, 255, 255);
  doc.roundedRect(26.0, 608.0, 544.0, 137.0, 4, 4, 'F');
  doc.setDrawColor(201, 205, 211);
  doc.setLineWidth(0.55);
  doc.roundedRect(26.0, 608.0, 544.0, 137.0, 4, 4, 'D');

  doc.setFont(fontFam, 'bold');
  doc.setFontSize(11.0);
  doc.setTextColor(6, 28, 67);
  doc.text('THE BLX REALTY', 52.0, 638.0);

  doc.setFont(fontFam, 'normal');
  doc.setFontSize(8.8);
  doc.setTextColor(98, 109, 127);
  doc.text('#0301D, 3rd Floor, Brigade Twin Towers, Ward No. 38,', 52.0, 660.0);
  doc.text('No. 11/1-4, Pipeline Road HMT, Yeshwanthpur,', 52.0, 674.0);
  doc.text('Bengaluru, Karnataka 560022, India', 52.0, 688.0);

  doc.text('discoverblr@theblxrealty.com', 52.0, 718.0);
  doc.text('www.theblxrealty.com', 545.0, 718.0, { align: 'right' });

  drawPageFooter(doc, 4, fontFam);

  // ===========================================================================
  // PAGE 5: OFFICIAL BLX LEGAL DISCLAIMER
  // ===========================================================================
  doc.addPage();
  drawPageBackground(doc);
  drawPageHeader(doc, logoImg, fontFam);

  // Top Heading with Vertical Gold Bar
  drawGoldBar(doc, 28.0, 120.0, 168.0, 3.0);
  doc.setFont(fontFam, 'bold');
  doc.setFontSize(28.0);
  doc.setTextColor(23, 36, 58);
  doc.text('DISCLAIMER', 52.0, 134.3);

  doc.setFont(fontFam, 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(98, 109, 127);
  doc.text('Important information regarding the use of this property presentation.', 52.0, 164.2);

  // Standard Legal Disclaimer Card [42.0, 205.0, 553.0, 690.0] (w: 511, h: 485)
  drawDisclaimerSection(doc, 42.0, 205.0, 511.0, 485.0, fontFam, true);

  drawPageFooter(doc, 5, fontFam);
}

/**
 * -----------------------------------------------------------------------------
 * DEDICATED 3-PAGE PLOT / LAND PRESENTATION TEMPLATE
 * 
 * STRICT RULES FOR PROPERTY TYPE = "PLOT":
 * - EXACTLY 3 PAGES TOTAL.
 * - ZERO automatic image generation, sourcing, stock, Unsplash, or placeholders.
 * - Only if the user explicitly uploaded an image through the portal may it be used.
 * - Otherwise: COMPLETELY IMAGE-FREE (no image, banner, or hero image).
 * - PAGE 1: Property information, name, type, configuration, size/area, price, location, about.
 * - PAGE 2: Plot details, figures/dimensions/measurements, location, connectivity, amenities.
 * - PAGE 3: Existing BLX Realty disclaimer page/content.
 * - Retains the identical BLX design system (background grid, typography, colors, branding).
 * -----------------------------------------------------------------------------
 */

/**
 * Draws official Land & Plot header for Pages 2, 3, 4, 5
 */
function drawLandPlotHeader(doc, breadcrumbText, headlineText, logoImg, fontFam) {
  // Breadcrumb
  doc.setFont(fontFam, 'bold');
  doc.setFontSize(7.6);
  doc.setTextColor(181, 151, 91);
  doc.text(breadcrumbText, 45.2, 30.0);

  // Main Headline
  doc.setFont('times', 'bold');
  doc.setFontSize(17.5);
  doc.setTextColor(13, 35, 72);
  doc.text(headlineText, 45.2, 54.0);

  // Logo top-right
  try {
    doc.addImage(BLX_LOGO_BASE64, 'PNG', 495.0, 16.0, 56.0, 43.0, 'BLX_LOGO', 'FAST');
  } catch {
    if (logoImg?.dataUrl) {
      doc.addImage(logoImg.dataUrl, 'PNG', 495.0, 16.0, 56.0, 43.0, 'BLX_LOGO', 'FAST');
    }
  }

  // Thin navy divider line
  doc.setDrawColor(13, 35, 72);
  doc.setLineWidth(0.75);
  doc.line(44.5, 73.5, 551.0, 73.5);
}

/**
 * Draws official Land & Plot footer for Pages 2, 3, 4, 5
 */
function drawLandPlotFooter(doc, pageNum, propertyLocation, fontFam) {
  // Divider
  doc.setDrawColor(215, 219, 225);
  doc.setLineWidth(0.75);
  doc.line(44.5, 792.0, 551.0, 792.0);

  doc.setFont(fontFam, 'normal');
  doc.setFontSize(6.6);
  doc.setTextColor(105, 110, 118);
  const locTitle = propertyLocation ? ` — ${propertyLocation}` : '';
  doc.text(`Private & Confidential — BLX Realty${locTitle} Investment Opportunity`, 297.6, 804.0, { align: 'center' });

  doc.setFontSize(5.8);
  doc.text('www.theblxrealty.com   ·   Discoverblr@theblxrealty.com   ·   +91 819777 3166', 297.6, 814.0, { align: 'center' });

  // Page number
  doc.setFont(fontFam, 'bold');
  doc.setFontSize(8.0);
  doc.setTextColor(13, 35, 72);
  const pageStr = String(pageNum).padStart(2, '0');
  doc.text(pageStr, 551.0, 808.0, { align: 'right' });
}

/**
 * -----------------------------------------------------------------------------
 * DEDICATED 5-PAGE LAND & PLOT PRESENTATION TEMPLATE
 * Cloned from reference PDF (media_1795426095051_412a1243.pdf)
 * -----------------------------------------------------------------------------
 */
  function renderLandPlotBrochure(doc, property, userPlotImg, logoImg, fontFam, sketchImg) {
    const hasSketch = !!sketchImg?.dataUrl;
  const pType = (property.property_type || '').trim().toLowerCase();
  const isLand = pType === 'land';
  const term = isLand ? 'Land' : 'Plot';

  let ld = property.land_details;
  if (!ld && typeof property.description === 'string' && property.description.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(property.description);
      if (parsed && typeof parsed === 'object') {
        ld = parsed;
      }
    } catch {}
  }
  if (!ld) ld = {};

  // Formatted data fields
  const heroHeadline = ld.hero_headline || property.name || `${term} Parcel Opportunity`;
  const primaryLocation = ld.primary_location || property.location || 'Bengaluru, Karnataka';
  const executivePitch = ld.executive_pitch || '';
  const statusBadges = Array.isArray(ld.status_badges) && ld.status_badges.length > 0
    ? ld.status_badges
    : (Array.isArray(property.amenities) && property.amenities.length > 0 ? property.amenities : ['A-KHATA', 'EAST FACING', 'CLEAR TITLE']);
  const preparedFor = Array.isArray(ld.prepared_for) && ld.prepared_for.length > 0
    ? ld.prepared_for.join(', ')
    : 'HNI Investors, Institutional Investors & Fund Managers';
  const presentedBy = 'BLX Realty — Ultra Luxury Property Management & Advisory';
  const dateStr = new Date().toLocaleString('en-US', { month: 'long', year: 'numeric' });
  const propertyGoogleMapsUrl = getPropertyGoogleMapsUrl(property);

  // Page 2 data
  const investOverview = ld.investment_overview || 
    (heroHeadline && primaryLocation 
      ? `This ${term.toLowerCase()} parcel, located at ${primaryLocation}, represents an outright sale opportunity positioned for high-yield development and strategic institutional ownership.` 
      : `An exceptional outright ${term.toLowerCase()} sale opportunity positioned for institutional-grade, ROI-driven development.`);
  const areaNumberStr = ld.net_buildable_area 
    ? Number(ld.net_buildable_area).toLocaleString('en-IN') 
    : (property.area_numeric ? Number(property.area_numeric).toLocaleString('en-IN') : (property.area ? String(property.area).replace(/[^0-9,]/g, '') : '—'));
  const areaUnitStr = ld.area_unit || 'Sq. Ft.';
  const rawPriceStr = ld.rate_display_str || (ld.price_per_sqft ? `₹${Number(ld.price_per_sqft).toLocaleString('en-IN')}` : (property.price ? (String(property.price).startsWith('₹') ? property.price : `₹${property.price}`) : ''));
  const rateStr = rawPriceStr ? (rawPriceStr.startsWith('₹') ? rawPriceStr : `₹${rawPriceStr}`) : 'Price on Request';
  const totalValStr = ld.indicative_total_value || property.price || 'Price on Request';

  const rawHighlights = [
    { title: 'Outright Freehold Sale —', desc: ld.highlight_tenure },
    { title: 'Title & Registration —', desc: ld.highlight_khata },
    { title: 'Road Frontage & Access —', desc: ld.highlight_frontage },
    { title: 'Feasibility & Growth —', desc: ld.highlight_roi },
    { title: 'Suited Asset Classes —', desc: ld.highlight_classes },
  ];
  let highlights = rawHighlights.filter(h => h.desc && h.desc.trim().length > 0);
  if (highlights.length === 0) {
    highlights = [
      { title: 'Outright Sale —', desc: `Freehold ${term.toLowerCase()} parcel available for outright acquisition.` },
      { title: 'Title Status —', desc: statusBadges.join(' · ') },
      { title: 'Zoning & Flexibility —', desc: `Suited for multi-use development opportunities.` }
    ];
  }

  const thesisTextP2 = ld.investment_thesis || '';

  // Page 3 data
  const locHeadline = ld.location_headline || (primaryLocation ? `Why ${primaryLocation.split(',')[0].trim()}` : 'Location Overview');
  const corridorOverview = ld.corridor_overview || 
    (primaryLocation ? `${primaryLocation} functions as a key transit and commercial corridor, supporting prime infrastructure and expanding demand.` : 'Strategic corridor positioning with strong transit linkages and connectivity.');

  const rawDemo = [
    { title: 'Resident & Catchment Profile —', text: ld.demo_resident_profile },
    { title: 'Growth & Infrastructure Catalysts —', text: ld.demo_growth_trigger },
    { title: 'Transit Linkage & Commuter Footfall —', text: ld.demo_footfall_driver }
  ];
  let demoItems = rawDemo.filter(d => d.text && d.text.trim().length > 0);

  const rawSite = [
    { title: 'Address / Survey Details —', text: ld.site_full_address || primaryLocation },
    { title: 'Landmarks & Frontage —', text: ld.site_landmarks }
  ];
  let siteItems = rawSite.filter(s => s.text && s.text.trim().length > 0);

  const thesisTextP3 = ld.location_thesis || '';

  // Page 4 data
  const facingVal = ld.facing || 'East';
  const secondaryArea = ld.net_plot_area_secondary ? ` (${ld.net_plot_area_secondary})` : '';
  const netAreaFull = areaNumberStr !== '—' ? `${areaNumberStr} ${areaUnitStr}${secondaryArea}` : (property.area || 'As per survey');
  const dimensionsStr = ld.depth_sides 
    ? `${ld.frontage ? ld.frontage + ' × ' : ''}${ld.depth_sides}` 
    : (ld.frontage ? `${ld.frontage} frontage` : 'Refer to survey sketch');
  const bufferStr = ld.buffer_size 
    ? `${ld.buffer_size}${ld.buffer_type ? ' — ' + ld.buffer_type : ''}` 
    : 'None demarcated';
  const khataStr = ld.khata_status || (statusBadges.includes('A-Khata') ? 'A-Khata, registered on E-Aasthi' : 'Clear Title');
  const totalValCrore = totalValStr.includes('Cr') ? totalValStr.replace('Cr', 'Crore') : totalValStr;
  const formulaStr = ld.formula_display || (totalValStr && areaNumberStr !== '—' && rateStr !== 'Price on Request' ? `${totalValCrore} (${areaNumberStr} ${areaUnitStr} × ${rateStr})` : totalValCrore);

  // ===========================================================================
  // PAGE 1: COVER PAGE
  // ===========================================================================
  doc.setFillColor(13, 35, 72);
  doc.rect(0, 0, 595.28, 841.89, 'F');

  // White BLX Logo (Tightly cropped, authentic high-res white logo)
  try {
    doc.addImage(BLX_WHITE_LOGO_BASE64, 'PNG', 48.0, 50.0, 64.0, 43.6, 'BLX_WHITE_LOGO', 'FAST');
  } catch (err) {
    doc.setFont(fontFam, 'bold');
    doc.setFontSize(22);
    doc.setTextColor(255, 255, 255);
    doc.text('blx REALTY', 48.0, 72.0);
  }

  // Super Header
  doc.setFont(fontFam, 'bold');
  doc.setFontSize(7.6);
  doc.setTextColor(181, 151, 91);
  const superHeader = isLand 
    ? 'O U T R I G H T  L A N D  S A L E  —  I N V E S T M E N T  O P P O R T U N I T Y'
    : 'O U T R I G H T  P L O T  S A L E  —  I N V E S T M E N T  O P P O R T U N I T Y';
  doc.text(superHeader, 48.0, 150.0);

  // Hero Headline & Location
  doc.setFont('times', 'bold');
  doc.setFontSize(22.0);
  doc.setTextColor(255, 255, 255);
  const titleCombined = primaryLocation ? `${heroHeadline} —\n${primaryLocation}` : heroHeadline;
  const titleLines = doc.splitTextToSize(titleCombined, 480.0);
  doc.text(titleLines.slice(0, 4), 48.0, 176.0, { lineHeightFactor: 1.25 });

  const titleBottomY = 176.0 + (titleLines.slice(0, 4).length * 27.5);

  let currentCoverY = titleBottomY;

  // Executive Elevator Pitch (rendered if provided)
  if (executivePitch && executivePitch.trim()) {
    doc.setFont('times', 'italic');
    doc.setFontSize(9.4);
    doc.setTextColor(225, 230, 240);
    const pitchLines = doc.splitTextToSize(executivePitch, 470.0);
    doc.text(pitchLines.slice(0, 3), 48.0, currentCoverY + 16.0, { lineHeightFactor: 1.35 });
    currentCoverY += 16.0 + (pitchLines.slice(0, 3).length * 13.0);
  }

  // Status Badges / Pills
  const pillY = currentCoverY + 22.0;
  let pillX = 48.0;
  statusBadges.slice(0, 4).forEach((badge) => {
    const textUpper = String(badge).toUpperCase();
    doc.setFont(fontFam, 'bold');
    doc.setFontSize(6.7);
    const textW = doc.getTextWidth(textUpper);
    const pillW = textW + 16.0;

    doc.setDrawColor(181, 151, 91);
    doc.setLineWidth(1.0);
    doc.roundedRect(pillX, pillY, pillW, 18.0, 3, 3, 'D');

    doc.setTextColor(255, 255, 255);
    doc.text(textUpper, pillX + pillW / 2, pillY + 11.5, { align: 'center' });
    pillX += pillW + 8.0;
  });

  // Metadata
  const metaY = pillY + 45.0;
  doc.setFont(fontFam, 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(255, 255, 255);
  doc.text(`Prepared for: ${preparedFor}`, 48.0, metaY);
  doc.text(`Presented by: ${presentedBy}`, 48.0, metaY + 18.0);
  doc.text(`Date: ${dateStr}`, 48.0, metaY + 36.0);

  // Cover Footer
  doc.setDrawColor(181, 151, 91);
  doc.setLineWidth(0.75);
  doc.line(48.0, 772.0, 548.0, 772.0);
  doc.setFont(fontFam, 'normal');
  doc.setFontSize(7.7);
  doc.setTextColor(255, 255, 255);
  doc.text('www.theblxrealty.com   ·   Discoverblr@theblxrealty.com   ·   +91 819777 3166', 297.6, 788.0, { align: 'center' });
  doc.setFontSize(7.0);
  doc.text('Private & Confidential — Prepared for Prospective Investors', 297.6, 800.0, { align: 'center' });

  // ===========================================================================
  // PAGE 2: INVESTMENT SNAPSHOT & AT A GLANCE
  // ===========================================================================
  doc.addPage();
  drawLandPlotHeader(doc, 'INVESTMENT SNAPSHOT', 'Why This Parcel demands Attention', logoImg, fontFam);

  // Investment Overview
  doc.setFont(fontFam, 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(35, 39, 45);
  const overviewLines = doc.splitTextToSize(investOverview, 506.0);
  doc.text(overviewLines.slice(0, 4), 45.2, 92.0, { lineHeightFactor: 1.35 });

  // Three Metric Callout Cards
  const cardY = 148.0;
  const cardH = 54.0;
  const cardW = 162.0;

  // Card 1
  doc.setFillColor(245, 246, 248);
  doc.roundedRect(45.2, cardY, cardW, cardH, 4, 4, 'F');
  doc.setDrawColor(13, 35, 72);
  doc.setLineWidth(1.4);
  doc.roundedRect(45.2, cardY, cardW, cardH, 4, 4, 'D');
  doc.setFont(fontFam, 'bold');
  doc.setFontSize(16.0);
  doc.setTextColor(13, 35, 72);
  doc.text(areaNumberStr, 45.2 + cardW / 2, cardY + 26.0, { align: 'center' });
  doc.setFont(fontFam, 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(105, 110, 118);
  doc.text(`${areaUnitStr} — Net Buildable ${term} Area`, 45.2 + cardW / 2, cardY + 41.0, { align: 'center' });

  // Card 2 (Price per Sq. Ft. using fontFam for proper ₹ symbol)
  doc.setFillColor(245, 246, 248);
  doc.roundedRect(217.2, cardY, cardW, cardH, 4, 4, 'F');
  doc.setDrawColor(13, 35, 72);
  doc.setLineWidth(1.4);
  doc.roundedRect(217.2, cardY, cardW, cardH, 4, 4, 'D');
  doc.setFont(fontFam, 'bold');
  doc.setFontSize(16.0);
  doc.setTextColor(13, 35, 72);
  doc.text(rateStr, 217.2 + cardW / 2, cardY + 26.0, { align: 'center' });
  doc.setFont(fontFam, 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(105, 110, 118);
  doc.text('Price per Sq. Ft.', 217.2 + cardW / 2, cardY + 41.0, { align: 'center' });

  // Card 3 (Indicative Total Value using fontFam for proper ₹ symbol)
  doc.setFillColor(245, 246, 248);
  doc.roundedRect(389.2, cardY, cardW, cardH, 4, 4, 'F');
  doc.setDrawColor(13, 35, 72);
  doc.setLineWidth(1.4);
  doc.roundedRect(389.2, cardY, cardW, cardH, 4, 4, 'D');
  doc.setFont(fontFam, 'bold');
  doc.setFontSize(16.0);
  doc.setTextColor(13, 35, 72);
  doc.text(totalValStr, 389.2 + cardW / 2, cardY + 26.0, { align: 'center' });
  doc.setFont(fontFam, 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(105, 110, 118);
  doc.text(`Indicative Total ${term} Value`, 389.2 + cardW / 2, cardY + 41.0, { align: 'center' });

  // At A Glance Section
  doc.setFont(fontFam, 'bold');
  doc.setFontSize(7.6);
  doc.setTextColor(181, 151, 91);
  doc.text('A T  A  G L A N C E', 45.2, 226.0);

  let hlY = 246.0;
  highlights.forEach((hl) => {
    doc.setFont(fontFam, 'bold');
    doc.setFontSize(9.3);
    doc.setTextColor(181, 151, 91);
    doc.text('—', 45.2, hlY);

    doc.setFontSize(8.8);
    doc.setTextColor(13, 35, 72);
    doc.text(hl.title, 56.0, hlY);

    const titleW = doc.getTextWidth(hl.title);
    doc.setFont(fontFam, 'normal');
    doc.setTextColor(35, 39, 45);

    const maxDescW = 506.0 - (56.0 - 45.2) - titleW - 4.0;
    const descLines = doc.splitTextToSize(hl.desc, maxDescW);
    if (descLines.length === 1) {
      doc.text(hl.desc, 56.0 + titleW + 4.0, hlY);
      hlY += 26.0;
    } else {
      doc.text(descLines[0], 56.0 + titleW + 4.0, hlY);
      doc.text(descLines.slice(1), 56.0, hlY + 12.0, { lineHeightFactor: 1.25 });
      hlY += 26.0 + ((descLines.length - 1) * 12.0);
    }
  });

  // Bottom Thesis Callout Card (if provided)
  if (thesisTextP2 && thesisTextP2.trim()) {
    const thesisY = Math.max(hlY + 8.0, 420.0);
    doc.setFillColor(13, 35, 72);
    doc.roundedRect(45.2, thesisY, 506.0, 48.0, 4, 4, 'F');
    doc.setFont(fontFam, 'bold');
    doc.setFontSize(8.4);
    doc.setTextColor(255, 255, 255);
    const thesisLines = doc.splitTextToSize(thesisTextP2, 485.0);
    doc.text(thesisLines.slice(0, 2), 57.0, thesisY + 20.0, { lineHeightFactor: 1.35 });
  }

  drawLandPlotFooter(doc, 2, primaryLocation, fontFam);

  // ===========================================================================
  // PAGE 3: LOCATION INTELLIGENCE
  // ===========================================================================
  doc.addPage();
  drawLandPlotHeader(doc, 'LOCATION INTELLIGENCE', locHeadline, logoImg, fontFam);

  // Macro-Location Corridor Overview
  doc.setFont(fontFam, 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(35, 39, 45);
  const corrLines = doc.splitTextToSize(corridorOverview, 506.0);
  doc.text(corrLines.slice(0, 4), 45.2, 92.0, { lineHeightFactor: 1.35 });

  let curY3 = 92.0 + (corrLines.slice(0, 4).length * 13.0) + 18.0;

  // Demographic & Demand Context (if any provided)
  if (demoItems.length > 0) {
    doc.setFont(fontFam, 'bold');
    doc.setFontSize(7.6);
    doc.setTextColor(181, 151, 91);
    doc.text('D E M O G R A P H I C  &  D E M A N D  C O N T E X T', 45.2, curY3);
    curY3 += 20.0;

    demoItems.forEach((item) => {
      doc.setFont(fontFam, 'bold');
      doc.setFontSize(9.3);
      doc.setTextColor(181, 151, 91);
      doc.text('—', 45.2, curY3);

      doc.setFontSize(8.8);
      doc.setTextColor(13, 35, 72);
      doc.text(item.title, 56.0, curY3);

      const titleW = doc.getTextWidth(item.title);
      doc.setFont(fontFam, 'normal');
      doc.setTextColor(35, 39, 45);

      const maxTextW = 506.0 - (56.0 - 45.2) - titleW - 4.0;
      const itemLines = doc.splitTextToSize(item.text, maxTextW);

      if (itemLines.length === 1) {
        doc.text(item.text, 56.0 + titleW + 4.0, curY3);
        curY3 += 30.0;
      } else {
        doc.text(itemLines[0], 56.0 + titleW + 4.0, curY3);
        doc.text(itemLines.slice(1), 56.0, curY3 + 12.0, { lineHeightFactor: 1.25 });
        curY3 += 24.0 + ((itemLines.length - 1) * 12.0);
      }
    });
  }

  // Site Reference Details
  if (siteItems.length > 0) {
    curY3 = Math.max(curY3 + 6.0, 260.0);
    doc.setFont(fontFam, 'bold');
    doc.setFontSize(7.6);
    doc.setTextColor(181, 151, 91);
    doc.text('S I T E  R E F E R E N C E', 45.2, curY3);
    curY3 += 20.0;

    siteItems.forEach((item) => {
      doc.setFont(fontFam, 'bold');
      doc.setFontSize(9.3);
      doc.setTextColor(181, 151, 91);
      doc.text('—', 45.2, curY3);

      doc.setFontSize(8.8);
      doc.setTextColor(13, 35, 72);
      doc.text(item.title, 56.0, curY3);

      const titleW = doc.getTextWidth(item.title);
      doc.setFont(fontFam, 'normal');
      doc.setTextColor(35, 39, 45);

      const maxTextW = 506.0 - (56.0 - 45.2) - titleW - 4.0;
      const itemLines = doc.splitTextToSize(item.text, maxTextW);

      if (itemLines.length === 1) {
        doc.text(item.text, 56.0 + titleW + 4.0, curY3);
        curY3 += 28.0;
      } else {
        doc.text(itemLines[0], 56.0 + titleW + 4.0, curY3);
        doc.text(itemLines.slice(1), 56.0, curY3 + 12.0, { lineHeightFactor: 1.25 });
        curY3 += 22.0 + ((itemLines.length - 1) * 12.0);
      }
    });
  }

  // Google Maps hyperlink — matches Residential Page 2 design exactly.
  // Placed immediately after the Site Reference section, before the next section.
  if (propertyGoogleMapsUrl) {
    const linkText = 'View Location on Google Maps';
    doc.setFont(fontFam, 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(23, 36, 58);
    const linkTextWidth = doc.getTextWidth(linkText);
    const linkX = 45.2;
    const linkY = curY3 + 14.0;
    doc.text(linkText, linkX, linkY);
    doc.link(linkX, linkY - 6.0, linkTextWidth + 4.0, 12.0, {
      url: propertyGoogleMapsUrl,
    });
  }

  // Location Thesis Callout Box (if provided) — anchored to bottom of page
  if (thesisTextP3 && thesisTextP3.trim()) {
    // Anchor the box at the bottom, above the footer (footer line at ~772, box height 48)
    const p3ThesisY = 712.0;
    doc.setFillColor(13, 35, 72);
    doc.roundedRect(45.2, p3ThesisY, 506.0, 48.0, 4, 4, 'F');
    doc.setFont(fontFam, 'bold');
    doc.setFontSize(8.4);
    doc.setTextColor(255, 255, 255);
    const p3ThesisLines = doc.splitTextToSize(thesisTextP3, 485.0);
    doc.text(p3ThesisLines.slice(0, 2), 57.0, p3ThesisY + 20.0, { lineHeightFactor: 1.35 });
  }

  drawLandPlotFooter(doc, 3, primaryLocation, fontFam);

  // ===========================================================================
  // PAGE 4: PROPERTY OVERVIEW & SPECIFICATIONS TABLE
  // ===========================================================================
  doc.addPage();
  drawLandPlotHeader(doc, 'PROPERTY OVERVIEW', `${term} Specifications`, logoImg, fontFam);

  // 9-Row Specifications Table
  const tableX = 45.2;
  const tableW = 506.0;
  const col1W = 145.0;
  const col2W = tableW - col1W;
  let tableY = 90.0;
  const rowH = 26.5;

  const specRows = [
    { label: 'Property Type', val: `${term} (freehold, outright sale)` },
    { label: 'Location', val: primaryLocation },
    { label: 'Facing', val: facingVal },
    { label: `Net ${term} Area`, val: netAreaFull },
    { label: 'Dimensions', val: dimensionsStr },
    { label: 'Buffer Zone', val: bufferStr },
    { label: 'Khata Status', val: khataStr },
    { label: 'Price', val: rateStr.includes('per') ? rateStr : `${rateStr} per Sq. Ft.` },
    { label: `Indicative Total ${term} Value`, val: formulaStr }
  ];

  specRows.forEach((row, idx) => {
    const isEven = idx % 2 === 0;
    doc.setFillColor(isEven ? 255 : 245, isEven ? 255 : 246, isEven ? 255 : 248);
    doc.rect(tableX, tableY, tableW, rowH, 'F');

    // Outer and row border
    doc.setDrawColor(215, 219, 225);
    doc.setLineWidth(0.6);
    doc.rect(tableX, tableY, tableW, rowH, 'D');

    // Label
    doc.setFont(fontFam, 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(13, 35, 72);
    doc.text(row.label, tableX + 8.0, tableY + 16.5);

    // Value
    doc.setFont(fontFam, idx === 7 || idx === 8 ? 'bold' : 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(35, 39, 45);
    const valLines = doc.splitTextToSize(row.val, col2W - 16.0);
    doc.text(valLines[0] || '', tableX + col1W + 8.0, tableY + (valLines.length > 1 ? 12.0 : 16.5));
    if (valLines[1]) {
      doc.text(valLines[1], tableX + col1W + 8.0, tableY + 21.0);
    }

    tableY += rowH;
  });

  // Indicative Value Summary Card
  const valCardY = tableY + 24.0;
  doc.setFont(fontFam, 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(181, 151, 91);
  doc.text(`I N D I C A T I V E  ${term.toUpperCase()}  V A L U E`, tableX, valCardY);

  const cardBoxY = valCardY + 12.0;
  const cardBoxH = 72.0; // taller to prevent overflow
  doc.setFillColor(255, 255, 255);
  doc.roundedRect(tableX, cardBoxY, tableW, cardBoxH, 4, 4, 'F');
  doc.setDrawColor(13, 35, 72);
  doc.setLineWidth(1.4);
  doc.roundedRect(tableX, cardBoxY, tableW, cardBoxH, 4, 4, 'D');

  doc.setFont(fontFam, 'bold');
  doc.setFontSize(20.0);
  doc.setTextColor(13, 35, 72);
  doc.text(totalValStr, tableX + 16.0, cardBoxY + 30.0);

  doc.setFont(fontFam, 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(35, 39, 45);
  const summaryParts = [
    areaNumberStr !== '—' ? `${areaNumberStr} ${areaUnitStr}` : '',
    rateStr !== 'Price on Request' ? `${rateStr}/sq. ft.` : '',
    `${facingVal}-facing`,
    khataStr ? khataStr.split(',')[0].trim() : ''
  ].filter(Boolean);
  const summaryLine = summaryParts.join(' · ');
  // Wrap summary line inside card width (right portion)
  const summaryMaxW = tableW - 190.0 - 16.0;
  const summaryLines2 = doc.splitTextToSize(summaryLine, summaryMaxW);
  doc.text(summaryLines2.slice(0, 2), tableX + 190.0, cardBoxY + 28.0, { lineHeightFactor: 1.4 });

  drawLandPlotFooter(doc, 4, primaryLocation, fontFam);

  // ===========================================================================
  // OPTIONAL SKETCH PAGE (only when a Site Sketch is designated) — inserted after Page 4
  // ===========================================================================
  if (hasSketch) {
    doc.addPage();
    // (Outer page border removed per design update)

    // Header left: eyebrow + title
    doc.setFont(fontFam, 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(120, 125, 135);
    doc.text('SURVEY REFERENCE', 50.0, 40.0, { charSpace: 1.6 });

    doc.setFont('times', 'bold');
    doc.setFontSize(21.0);
    doc.setTextColor(13, 35, 72);
    doc.text('Site Sketch & Boundary Plan', 50.0, 66.0);

    // Logo top-right, right edge aligned with diagram container (right margin 50 -> x=545.28, width 56)
    try {
      doc.addImage(BLX_LOGO_BASE64, 'PNG', 495.0, 16.0, 56.0, 43.0, 'BLX_LOGO', 'FAST');
    } catch (e) {
      if (logoImg?.dataUrl) {
        doc.addImage(logoImg.dataUrl, 'PNG', 495.0, 16.0, 56.0, 43.0, 'BLX_LOGO', 'FAST');
      }
    }

    // Introductory summary (two lines)
    doc.setFont(fontFam, 'normal');
    doc.setFontSize(9.8);
    doc.setTextColor(35, 39, 45);
    const summary = 'The following site sketch illustrates the plot boundary, buffer limits, access, and key survey references for the subject parcel. All dimensions and annotations are indicative and subject to final survey verification.';
    const summaryLines = doc.splitTextToSize(summary, 595.28 - 100.0);
    doc.text(summaryLines.slice(0, 2), 50.0, 92.0, { lineHeightFactor: 1.35 });

    // Diagram container (aspect ratio ~1.49:1)
    const contX = 50.0;
    const contW = 595.28 - 100.0; // 495.28
    const contH = contW / 1.49;    // ~332.4
    const contY = 92.0 + 18.0 + (summaryLines.slice(0,2).length * 13.0);
    doc.setFillColor(255, 255, 255);
    doc.rect(contX, contY, contW, contH, 'F');
    doc.setDrawColor(201, 205, 211);
    doc.setLineWidth(0.6);
    doc.rect(contX, contY, contW, contH, 'D');

    // Fit sketch proportionally inside container (with inner padding)
    const pad = 8.0;
    const innerX = contX + pad;
    const innerY = contY + pad;
    const innerW = contW - pad * 2;
    const innerH = contH - pad * 2;
    try {
      // preserve aspect ratio
      const img = sketchImg;
      // jsPDF addImage with width/height; compute fit
      const aspect = (img.width && img.height) ? (img.width / img.height) : (innerW / innerH);
      let drawW = innerW;
      let drawH = drawW / aspect;
      if (drawH > innerH) { drawH = innerH; drawW = drawH * aspect; }
      const drawX = innerX + (innerW - drawW) / 2;
      const drawY = innerY + (innerH - drawH) / 2;
      doc.addImage(img.dataUrl, 'JPEG', drawX, drawY, drawW, drawH, undefined, 'FAST');
    } catch (e) {
      // leave container empty
    }

    // Disclaimer below diagram
    const discY = contY + contH + 12.0;
    doc.setFont(fontFam, 'italic');
    doc.setFontSize(8.8);
    doc.setTextColor(105, 110, 118);
    const disc = 'Disclaimer: The above sketch is indicative and for reference only. Boundaries, dimensions and annotations are subject to final survey verification. BLX Realty does not guarantee the accuracy of the depicted measurements.';
    const discLines = doc.splitTextToSize(disc, contW);
    doc.text(discLines.slice(0, 3), 50.0, discY, { lineHeightFactor: 1.3 });

    // Footer — clone from existing brochure pages
    drawLandPlotFooter(doc, 5, primaryLocation, fontFam);
  }

  // ===========================================================================
  // PAGE 5: DISCLAIMER & IMPORTANT NOTICE  (becomes Page 6 when sketch present)
  // ===========================================================================
  doc.addPage();
  drawLandPlotHeader(doc, 'DISCLAIMER', 'Important Notice', logoImg, fontFam);

  doc.setFont(fontFam, 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(35, 39, 45);

  const p5Para1 = `This document has been prepared by BLX Realty on behalf of the seller, based on information, survey sketches, and feasibility data provided by the owning party, as of ${dateStr}. It is intended to give prospective investors a general overview of the ${primaryLocation} ${term.toLowerCase()} parcel for evaluation purposes only.`;
  const p5Para2 = `${term} area, dimensions, buffer zone, Khata status, pricing, and all feasibility estimates referenced in this document are indicative and provided by the seller or third-party feasibility sources; BLX Realty has not independently verified title, survey measurements, zoning entitlements, or financial projections, which remain subject to change and independent confirmation.`;
  const p5Para3 = `This document does not constitute legal, financial, tax, or investment advice, and should not be relied upon as the sole basis for any purchase or investment decision. Prospective investors should conduct independent, site-specific due diligence — including title search, survey verification, khata confirmation, zoning checks, and independent feasibility review — and consult qualified legal and financial counsel before committing capital. BLX Realty, its officers, employees, and affiliates accept no liability for any loss or damage arising directly or indirectly from reliance on the information contained in this document.`;

  let discY = 92.0;
  [p5Para1, p5Para2, p5Para3].forEach((para) => {
    const lines = doc.splitTextToSize(para, 506.0);
    doc.text(lines, 45.2, discY, { lineHeightFactor: 1.35 });
    discY += (lines.length * 11.0) + 16.0;
  });

  // Entity Details
  const entityY = Math.max(discY + 8.0, 385.0);
  doc.setFont(fontFam, 'bold');
  doc.setFontSize(8.0);
  doc.setTextColor(13, 35, 72);
  doc.text(`BLX Realty · Pvt Ltd · Private & Confidential · ${dateStr}`, 45.2, entityY);

  doc.setFont(fontFam, 'normal');
  doc.setFontSize(8.3);
  doc.setTextColor(35, 39, 45);
  doc.text('Website: www.theblxrealty.com', 45.2, entityY + 22.0);
  doc.text('Email: Discoverblr@theblxrealty.com', 45.2, entityY + 34.0);
  doc.text('Phone: +91 819777 3166', 45.2, entityY + 46.0);

  // Tagline at bottom
  doc.setFont(fontFam, 'bold');
  doc.setFontSize(7.3);
  doc.setTextColor(181, 151, 91);
  doc.text('BUILT ON INSIGHT. GROUNDED IN DILIGENCE.', 297.6, 706.0, { align: 'center' });

  doc.setFont(fontFam, 'normal');
  doc.setFontSize(7.0);
  doc.setTextColor(13, 35, 72);
  doc.text('BLX Realty — Ultra Luxury Property Management & Advisory', 297.6, 718.0, { align: 'center' });

  drawLandPlotFooter(doc, hasSketch ? 6 : 5, primaryLocation, fontFam);
}

export async function generatePropertyPdf(property, options = {}) {
  if (!property) throw new Error('No property data available');

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'pt',
    format: [595.28, 841.89],
  });

  const isLandOrPlot = isLandOrPlotProperty(property);

  // ===========================================================================
  // CONDITIONAL 1: PROPERTY TYPE === "PLOT" OR "LAND" (DEDICATED 5-PAGE TEMPLATE)
  // ===========================================================================
  if (isLandOrPlot) {
    const imageUrls = (Array.isArray(property.images) ? property.images : [])
      .filter(img => img && typeof img === 'string' && img.trim() !== '' && !img.includes('photo-1545324418-cc1a3fa10c00'));

    let sketchUrl = property.site_sketch_url && typeof property.site_sketch_url === 'string' && property.site_sketch_url.trim() !== ''
      ? property.site_sketch_url.trim()
      : null;
    if (!sketchUrl && property.land_details && property.land_details.site_sketch_url) {
      sketchUrl = String(property.land_details.site_sketch_url).trim();
    }
    if (!sketchUrl && typeof property.description === 'string' && property.description.trim().startsWith('{')) {
      try {
        const parsed = JSON.parse(property.description);
        if (parsed && parsed.site_sketch_url) sketchUrl = String(parsed.site_sketch_url).trim();
      } catch {}
    }
    console.log('[PDF] land/plot sketchUrl =', sketchUrl, '| site_sketch_url raw =', property.site_sketch_url);

    const [fonts, userPlotImg, logoImg, sketchImg] = await Promise.all([
      loadFonts(),
      imageUrls[0] ? loadImage(imageUrls[0], 1090, 600) : null,
      loadImage('/blx-logo.png', 500, 380),
      sketchUrl ? loadImage(sketchUrl, 1090, 1200, true) : null,
    ]);
    console.log('[PDF] sketchImg loaded =', !!sketchImg?.dataUrl);

    let fontFam = 'helvetica';
    if (fonts) {
      doc.addFileToVFS('Lato-Regular.ttf', fonts.regular);
      doc.addFont('Lato-Regular.ttf', 'Lato', 'normal');
      doc.addFileToVFS('Lato-Bold.ttf', fonts.bold);
      doc.addFont('Lato-Bold.ttf', 'Lato', 'bold');
      fontFam = 'Lato';
    }

    renderLandPlotBrochure(doc, property, userPlotImg, logoImg, fontFam, sketchImg);

    const pTypePrefix = (property.property_type || '').trim().toLowerCase() === 'land' ? 'Land' : 'Plot';
    const cleanName = property.name
      ? property.name.replace(/[^a-zA-Z0-9]/g, '_').replace(/__+/g, '_')
      : 'Property';
    const filename = `BLX_Realty_${pTypePrefix}_${cleanName}.pdf`;

    const pageCount = sketchImg?.dataUrl ? 6 : 5;

    if (typeof window !== 'undefined' && doc.save && options.save !== false) {
      doc.save(filename);
    }

    if (options.returnDoc) {
      return { filename, doc, isPlot: true, pageCount };
    }

    return filename;
  }

  // ===========================================================================
  // CONDITIONAL 2: ANY OTHER PROPERTY TYPE (EXISTING 5-PAGE PDF - 100% UNCHANGED)
  // ===========================================================================
  const imageUrls = (Array.isArray(property.images) ? property.images : [])
    .filter(img => img && typeof img === 'string' && img.trim() !== '' && !img.includes('photo-1545324418-cc1a3fa10c00'));
  const [fonts, heroImg, secImg1, secImg2, bannerImg, logoImg, page4Img] = await Promise.all([
    loadFonts(),
    imageUrls[0] ? loadImage(imageUrls[0], 1090, 616) : null,
    imageUrls[1] ? loadImage(imageUrls[1], 484, 890) : null,
    imageUrls[2] ? loadImage(imageUrls[2], 520, 350) : null,
    imageUrls[3] ? loadImage(imageUrls[3], 520, 350) : (imageUrls[0] ? loadImage(imageUrls[0], 520, 350) : null),
    loadImage('/blx-logo.png', 500, 380),
    imageUrls.length ? loadImage(imageUrls[imageUrls.length - 1], 484, 712) : null,
  ]);

  let fontFam = 'helvetica';
  if (fonts) {
    doc.addFileToVFS('Lato-Regular.ttf', fonts.regular);
    doc.addFont('Lato-Regular.ttf', 'Lato', 'normal');
    doc.addFileToVFS('Lato-Bold.ttf', fonts.bold);
    doc.addFont('Lato-Bold.ttf', 'Lato', 'bold');
    fontFam = 'Lato';
  }

  renderResidentialBrochure(doc, property, [heroImg, secImg1, secImg2, bannerImg], logoImg, fontFam, page4Img);

  const cleanName = property.name
    ? property.name.replace(/[^a-zA-Z0-9]/g, '_').replace(/__+/g, '_')
    : 'Property';
  const filename = `BLX_Realty_${cleanName}.pdf`;

  if (typeof window !== 'undefined' && doc.save && options.save !== false) {
    doc.save(filename);
  }

  if (options.returnDoc) {
    return { filename, doc, isPlot: false, pageCount: 5 };
  }

  return filename;
}
