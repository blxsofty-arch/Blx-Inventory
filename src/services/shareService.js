/**
 * BLX Realty – Customer & Client Share Services (Email & WhatsApp)
 */
import { generatePropertyPdf } from './pdfGenerator.js';

/**
 * Builds a formatted email subject line for a property share.
 * @param {Object} property
 * @returns {string}
 */
export function buildEmailSubject(property) {
  return `Property Brochure – ${property.name}`;
}

/**
 * Builds the pre-filled professional email body for a property share.
 * Uses the recipient name placeholder if not yet known.
 * @param {Object} property
 * @param {string} [recipientName] - Optional recipient first name
 * @returns {string}
 */
export function buildEmailMessage(property, recipientName = '') {
  const salutation = recipientName && recipientName.trim()
    ? `Dear ${recipientName.trim()},`
    : 'Dear Sir/Madam,';

  const locationLine = property.location
    ? `, located in ${property.location}`
    : '';

  const lines = [
    salutation,
    '',
    'Greetings from BLX Realty!',
    '',
    `Please find attached the property brochure for ${property.name}${locationLine}.`,
    '',
    'The brochure contains the property details, amenities, specifications and other relevant information for your reference.',
    '',
    'Please feel free to reach out to us if you require any additional information or would like to schedule a site visit.',
    '',
    'Best regards,',
    'BLX Realty Team',
  ];

  return lines.join('\n');
}

/**
 * Handles the complete Email Share workflow:
 * 1. Uses prefilled / user-edited subject and message
 * 2. Launches the configured Gmail integration (or mailto) with To, Subject, and prefilled Message
 * 
 * @param {Object} property - Property record from database
 * @param {string|Object} emailOrOptions - Recipient email string OR composer options object
 * @param {Object} [legacyOptions]
 * @returns {Promise<{ success: boolean, recipientEmail: string, subject: string }>}
 */
export async function sharePropertyViaEmail(property, emailOrOptions, legacyOptions = {}) {
  if (!property) {
    throw new Error('No property data available for sharing');
  }

  let recipientEmail = '';
  let subject = '';
  let body = '';
  let client = 'gmail';

  if (typeof emailOrOptions === 'string') {
    recipientEmail = emailOrOptions;
    subject = legacyOptions.subject || buildEmailSubject(property);
    body = legacyOptions.message || buildEmailMessage(property);
    client = legacyOptions.client || 'gmail';
  } else if (emailOrOptions && typeof emailOrOptions === 'object') {
    recipientEmail = emailOrOptions.recipientEmail || '';
    subject = emailOrOptions.subject || buildEmailSubject(property);
    body = emailOrOptions.message || buildEmailMessage(property);
    client = emailOrOptions.client || 'gmail';
  }

  if (!recipientEmail || !recipientEmail.trim()) {
    throw new Error('Recipient email address is required');
  }

  const encodedTo = encodeURIComponent(recipientEmail.trim());
  const encodedSubject = encodeURIComponent(subject);
  const encodedBody = encodeURIComponent(body);

  const gmailUrl = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodedTo}&su=${encodedSubject}&body=${encodedBody}`;
  const mailtoUrl = `mailto:${encodedTo}?subject=${encodedSubject}&body=${encodedBody}`;

  if (client === 'mailto') {
    window.location.href = mailtoUrl;
  } else {
    // Open Gmail web compose in a new tab
    const win = window.open(gmailUrl, '_blank', 'noopener,noreferrer');
    // Fallback if popup blocker intercepted new window
    if (!win || win.closed || typeof win.closed === 'undefined') {
      window.location.href = mailtoUrl;
    }
  }

  return { success: true, recipientEmail: recipientEmail.trim(), subject };
}

/**
 * Builds the pre-written customer greeting message for WhatsApp chat.
 * Dynamically populates the property name and location based on the property being viewed.
 * For general pages, uses a suitable generic greeting.
 *
 * @param {Object} [property] - Optional property object
 * @returns {string}
 */
export function buildWhatsAppMessage(property) {
  if (property && property.name && typeof property.name === 'string' && property.name.trim() !== '') {
    const pType = (property.property_type || '').trim().toLowerCase();
    const isLandPlot = pType === 'land' || pType === 'plot';

    if (isLandPlot) {
      const typeLabel = pType === 'land' ? 'Land' : 'Plot';
      const headline = property.name.trim();
      const location = property.location?.trim() || 'Bengaluru, Karnataka';
      let ld = property.land_details;
      if (!ld && typeof property.description === 'string' && property.description.trim().startsWith('{')) {
        try {
          const parsed = JSON.parse(property.description);
          if (parsed && typeof parsed === 'object') ld = parsed;
        } catch {}
      }
      if (!ld) ld = {};

      const area = ld.net_buildable_area 
        ? `${Number(ld.net_buildable_area).toLocaleString('en-IN')} ${ld.area_unit || 'Sq. Ft.'}`
        : (property.area || 'N/A');
      const rate = ld.rate_display_str || (ld.price_per_sqft ? `₹${Number(ld.price_per_sqft).toLocaleString('en-IN')}/Sq.Ft` : (property.price || 'Competitive Rate'));
      const totalVal = ld.indicative_total_value || property.price || 'Contact for Price';
      const legalStatus = Array.isArray(ld.status_badges) && ld.status_badges.length > 0
        ? ld.status_badges.join(', ')
        : (Array.isArray(property.amenities) && property.amenities.length > 0 ? property.amenities.join(', ') : 'Clear Title, Freehold');

      return [
        'Hello! Greetings from BLX Realty.',
        '',
        `*Investment Opportunity: ${headline}*`,
        `• Property Type: ${typeLabel}`,
        `• Location: ${location}`,
        `• Net Buildable Area: ${area}`,
        `• Price per Sq. Ft.: ${rate}`,
        `• Indicative Total Value: ${totalVal}`,
        `• Key Legal Status: ${legalStatus}`,
        '',
        'The comprehensive investment brochure provides site positioning, connectivity analysis, land specifications, and demographic insights.',
        '',
        'For further details, site inspection, or transaction advisory, please feel free to reach out to us.',
        '',
        'Warm regards,',
        'Team BLX Realty'
      ].join('\n');
    }

    const propName = property.name.trim();
    const propLoc = property.location && typeof property.location === 'string' && property.location.trim() !== ''
      ? property.location.trim()
      : 'Bengaluru, Karnataka';

    return [
      'Hello! Greetings from BLX Realty.',
      '',
      `Please find attached the property brochure for ${propName}, located at ${propLoc}.`,
      '',
      'The brochure provides an overview of the property, its key features, location advantages, specifications and other relevant details.',
      '',
      'For further information, queries or assistance, please feel free to get in touch with us.',
      '',
      'Warm regards,',
      'Team BLX Realty'
    ].join('\n');
  }

  // Generic greeting for general pages
  return [
    'Hello! Greetings from BLX Realty.',
    '',
    'Please find our curated property brochure and portfolio overview.',
    '',
    'The brochure provides an overview of the property, its key features, location advantages, specifications and other relevant details.',
    '',
    'For further information, queries or assistance, please feel free to get in touch with us.',
    '',
    'Warm regards,',
    'Team BLX Realty'
  ].join('\n');
}

/**
 * Constructs the official WhatsApp Click-to-Chat / Share URL.
 * Supports desktop and mobile with correctly URL-encoded message.
 *
 * @param {Object} [property]
 * @param {string} [recipientPhone] - Optional target phone number
 * @returns {string}
 */
export function buildWhatsAppUrl(property, recipientPhone = '') {
  const message = buildWhatsAppMessage(property);
  const encodedText = encodeURIComponent(message);
  const cleanPhone = recipientPhone ? recipientPhone.replace(/[^0-9]/g, '') : '';

  if (cleanPhone) {
    return `https://api.whatsapp.com/send?phone=${cleanPhone}&text=${encodedText}`;
  }
  return `https://api.whatsapp.com/send?text=${encodedText}`;
}

/**
 * Handles the complete WhatsApp Share workflow:
 * 1. Opens WhatsApp in a separate tab/window with the dynamic pre-filled greeting message
 * 2. Downloads the branded PDF brochure for the currently selected property
 * 3. Keeps the inventory application open in its original tab with state preserved
 * 4. Message appears in WhatsApp chat input for user to review and send manually
 * 5. Does NOT automatically send the message or attach the PDF (user attaches manually)
 *
 * @param {Object} property - Property record from database
 * @param {string} [recipientPhone] - Optional recipient phone number
 * @returns {Promise<{ success: boolean, url: string, message: string, filename: string }>}
 */
export async function sharePropertyOnWhatsApp(property, recipientPhone = '') {
  const whatsappUrl = buildWhatsAppUrl(property, recipientPhone);
  const message = buildWhatsAppMessage(property);

  // 1. Open WhatsApp in a separate tab/window immediately during click handler
  if (typeof window !== 'undefined') {
    window.open(whatsappUrl, '_blank', 'noopener,noreferrer');
  }

  // 2. Download the PDF brochure for the currently selected property (keeps SPA state intact)
  let filename = '';
  if (property && property.name) {
    try {
      filename = await generatePropertyPdf(property);
    } catch (err) {
      console.warn('PDF brochure download encountered an issue:', err);
    }
  }

  return { success: true, url: whatsappUrl, message, filename };
}
