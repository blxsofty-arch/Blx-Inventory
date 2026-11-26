// -----------------------------------------------------------------------------
// Google Maps Location Helper — BLX Realty Inventory
//
// Reusable helpers for Google Maps integration across ALL property types.
// -----------------------------------------------------------------------------

/**
 * Returns true when the property type is eligible for Google Maps features.
 * All property types are eligible (including Land and Plot).
 */
export function isGoogleMapsEligible() {
  return true;
}

/**
 * Builds a valid Google Maps URL from either a stored Google Maps share URL or
 * latitude/longitude coordinates.
 *
 * Priority:
 *  1. google_maps_url (stored share link) — used as-is
 *  2. latitude + longitude — generates https://www.google.com/maps?q=lat,lng
 *
 * Returns null when no usable location information is available.
 */
export function buildGoogleMapsUrl({ google_maps_url, latitude, longitude } = {}) {
  const url = String(google_maps_url || '').trim();
  if (url) {
    return url;
  }

  const lat = String(latitude || '').trim();
  const lng = String(longitude || '').trim();
  if (lat && lng) {
    return `https://www.google.com/maps?q=${encodeURIComponent(lat)},${encodeURIComponent(lng)}`;
  }

  return null;
}

/**
 * Returns the Google Maps URL for a property object, or null when ineligible /
 * unavailable. Centralised so every consumer (form, details page, PDF generator)
 * behaves identically.
 */
export function getPropertyGoogleMapsUrl(property) {
  if (!property) {
    return null;
  }
  return buildGoogleMapsUrl({
    google_maps_url: property.google_maps_url,
    latitude: property.latitude,
    longitude: property.longitude,
  });
}
