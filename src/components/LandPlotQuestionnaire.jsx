import React, { useEffect } from 'react';
import { 
  Compass, 
  TrendingUp, 
  MapPin, 
  TableProperties, 
  Calculator, 
  Tag, 
  CheckSquare, 
  FileText,
  AlertCircle
} from 'lucide-react';

const COMMON_BADGES = [
  'A-Khata',
  'E-Aasthi',
  'East Facing',
  'Clear Title',
  'Freehold',
  'DC Converted',
  'BDA Approved',
  'BMRDA Approved'
];

const TARGET_PROFILES = [
  'HNI Investors',
  'Institutional Investors',
  'Fund Managers',
  'Developers'
];

const FACING_OPTIONS = [
  'East',
  'West',
  'North',
  'South',
  'North-East',
  'North-West',
  'South-East',
  'South-West'
];

const AREA_UNITS = [
  'Sq. Ft.',
  'Sq. Yards',
  'Acres',
  'Gunthas',
  'Cents',
  'Sq. Meters'
];

/**
 * Calculates net sq.ft and total value based on area, unit, and rate.
 */
export function calculateLandValue(areaNum, unit, pricePerSqFtNum) {
  const area = Number(areaNum) || 0;
  const price = Number(pricePerSqFtNum) || 0;
  if (!area || !price) {
    return { sqft: 0, total: 0, formatted: '₹0', formulaStr: '' };
  }

  let multiplier = 1;
  switch (unit) {
    case 'Sq. Yards': multiplier = 9; break;
    case 'Acres': multiplier = 43560; break;
    case 'Gunthas': multiplier = 1089; break;
    case 'Cents': multiplier = 435.6; break;
    case 'Sq. Meters': multiplier = 10.7639; break;
    case 'Sq. Ft.':
    default: multiplier = 1; break;
  }

  const sqft = Math.round(area * multiplier);
  const total = sqft * price;

  let formatted = '';
  if (total >= 10000000) {
    const cr = (total / 10000000).toFixed(2).replace(/\.00$/, '');
    formatted = `₹${cr} Crore`;
  } else if (total >= 100000) {
    const lk = (total / 100000).toFixed(2).replace(/\.00$/, '');
    formatted = `₹${lk} Lakh`;
  } else {
    formatted = `₹${total.toLocaleString('en-IN')}`;
  }

  const formulaStr = `${formatted} (${sqft.toLocaleString('en-IN')} sq. ft. × ₹${price.toLocaleString('en-IN')})`;

  return { sqft, total, formatted, formulaStr };
}

export default function LandPlotQuestionnaire({ 
  propertyType, 
  landData, 
  onChange,
  onTopLevelSync
}) {
  const isLand = propertyType === 'Land';
  const term = isLand ? 'Land' : 'Plot';

  // Automatically recalculate valuation and sync with top-level fields
  useEffect(() => {
    const { sqft, total, formatted, formulaStr } = calculateLandValue(
      landData.net_buildable_area,
      landData.area_unit || 'Sq. Ft.',
      landData.price_per_sqft
    );

    const updates = {};
    if (landData.indicative_total_value !== formatted) {
      updates.indicative_total_value = formatted;
    }
    if (landData.indicative_total_value_numeric !== total) {
      updates.indicative_total_value_numeric = total;
    }
    if (landData.formula_display !== formulaStr) {
      updates.formula_display = formulaStr;
    }

    if (Object.keys(updates).length > 0) {
      onChange(updates);
    }

    // Sync to parent formData
    if (onTopLevelSync) {
      const areaDisplay = landData.net_buildable_area 
        ? `${Number(landData.net_buildable_area).toLocaleString('en-IN')} ${landData.area_unit || 'Sq. Ft.'}`
        : '';
      const priceDisplay = formatted !== '₹0' ? formatted : (landData.price_per_sqft ? `₹${Number(landData.price_per_sqft).toLocaleString('en-IN')}/Sq.Ft` : '');

      onTopLevelSync({
        area: areaDisplay,
        area_numeric: sqft,
        price: priceDisplay,
        price_numeric: total,
        configuration: landData.property_type_tenure || `${term} (Freehold, Outright Sale)`,
        name: landData.hero_headline || '',
        location: landData.primary_location || '',
      });
    }
  }, [
    landData.net_buildable_area,
    landData.area_unit,
    landData.price_per_sqft,
    landData.hero_headline,
    landData.primary_location,
    landData.property_type_tenure,
    term
  ]);

  const handleFieldChange = (field, value) => {
    onChange({ [field]: value });
  };

  const handleBadgeToggle = (badge) => {
    const current = Array.isArray(landData.status_badges) ? [...landData.status_badges] : [];
    const index = current.indexOf(badge);
    if (index > -1) {
      current.splice(index, 1);
    } else {
      if (current.length < 5) current.push(badge);
    }
    onChange({ status_badges: current });
  };

  const handleProfileToggle = (profile) => {
    const current = Array.isArray(landData.prepared_for) ? [...landData.prepared_for] : [];
    const index = current.indexOf(profile);
    if (index > -1) {
      current.splice(index, 1);
    } else {
      current.push(profile);
    }
    onChange({ prepared_for: current });
  };

  return (
    <div className="land-plot-questionnaire" style={{ display: 'flex', flexDirection: 'column', gap: '1.75rem' }}>
      
      {/* ===================================================================
          PAGE 1 QUESTIONNAIRE: COVER PAGE & OPPORTUNITY HEADER
          =================================================================== */}
      <div className="form-section-card" style={{ borderLeft: '4px solid #B5975B' }}>
        <div className="form-section-header">
          <FileText size={20} style={{ color: '#B5975B' }} />
          <div>
            <h3>Page 1: Cover Page &amp; Opportunity Header</h3>
            <p>Title branding, opportunity category, elevator pitch, legal status badges, and target investor profile</p>
          </div>
        </div>

        <div className="form-grid-2" style={{ marginBottom: '1.25rem' }}>
          <div className="form-group">
            <label className="form-label">
              <span>Hero Headline (A)</span>
              <span className="required-star">*</span>
            </label>
            <input
              type="text"
              className="form-input"
              placeholder={`e.g. 11,160 Sq. Ft. Freehold ${term} Parcel`}
              value={landData.hero_headline || ''}
              onChange={(e) => handleFieldChange('hero_headline', e.target.value)}
              required
            />
            <span className="form-label-hint">Main display title on cover page and brochure header</span>
          </div>

          <div className="form-group">
            <label className="form-label">
              <span>Primary Location Title (B)</span>
              <span className="required-star">*</span>
            </label>
            <input
              type="text"
              className="form-input"
              placeholder="e.g. Kenchanahalli Main Road, RR Nagar, Bengaluru"
              value={landData.primary_location || ''}
              onChange={(e) => handleFieldChange('primary_location', e.target.value)}
              required
            />
            <span className="form-label-hint">Corridor and sub-market headline</span>
          </div>
        </div>

        <div className="form-group" style={{ marginBottom: '1.25rem' }}>
          <label className="form-label">
            <span>Executive Elevator Pitch / Hook (C)</span>
          </label>
          <textarea
            className="form-textarea"
            rows={3}
            placeholder="e.g. A high-visibility, multi-use development site for hotel, co-working, retail, healthcare, commercial office, and experience-center concepts — with a proven ROI-backed hospitality case study included."
            value={landData.executive_pitch || ''}
            onChange={(e) => handleFieldChange('executive_pitch', e.target.value)}
          />
          <span className="form-label-hint">Short 2–3 line summary of suitable development concepts and ROI validation</span>
        </div>

        {/* Status Badges */}
        <div className="form-group" style={{ marginBottom: '1.25rem' }}>
          <label className="form-label">
            <span>Key Status Badges / Pills (D) — Select 3 to 4</span>
          </label>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.5rem' }}>
            {COMMON_BADGES.map((b) => {
              const active = (landData.status_badges || []).includes(b);
              return (
                <button
                  key={b}
                  type="button"
                  onClick={() => handleBadgeToggle(b)}
                  style={{
                    padding: '0.4rem 0.85rem',
                    borderRadius: '4px',
                    fontSize: '0.82rem',
                    fontWeight: 600,
                    letterSpacing: '0.03em',
                    cursor: 'pointer',
                    background: active ? '#0D2348' : '#F5F6F8',
                    color: active ? '#FFFFFF' : '#23272D',
                    border: `1.5px solid ${active ? '#B5975B' : '#D7DBE1'}`,
                    transition: 'all 150ms ease'
                  }}
                >
                  {active ? `✓ ${b}` : `+ ${b}`}
                </button>
              );
            })}
          </div>
          <span className="form-label-hint">Displayed as gold-outlined status badges on the dark navy cover page</span>
        </div>

        {/* Target Profile */}
        <div className="form-group">
          <label className="form-label">
            <span>Prepared For — Target Investor Profile (E)</span>
          </label>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.6rem' }}>
            {TARGET_PROFILES.map((prof) => {
              const checked = (landData.prepared_for || []).includes(prof);
              return (
                <label
                  key={prof}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.5rem',
                    padding: '0.55rem 0.85rem',
                    background: checked ? '#F5F6F8' : 'transparent',
                    border: `1px solid ${checked ? '#B5975B' : '#E2E8F0'}`,
                    borderRadius: '6px',
                    cursor: 'pointer',
                    fontSize: '0.86rem',
                    fontWeight: checked ? 600 : 400
                  }}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => handleProfileToggle(prof)}
                    style={{ accentColor: '#0D2348' }}
                  />
                  <span>{prof}</span>
                </label>
              );
            })}
          </div>
        </div>
      </div>

      {/* ===================================================================
          PAGE 2 QUESTIONNAIRE: INVESTMENT SNAPSHOT & AT A GLANCE
          =================================================================== */}
      <div className="form-section-card" style={{ borderLeft: '4px solid #0D2348' }}>
        <div className="form-section-header">
          <TrendingUp size={20} style={{ color: '#0D2348' }} />
          <div>
            <h3>Page 2: Investment Snapshot &amp; At A Glance</h3>
            <p>Summary paragraph, 3 key financial metrics, structured highlights, and thesis statement</p>
          </div>
        </div>

        <div className="form-group" style={{ marginBottom: '1.25rem' }}>
          <label className="form-label">Investment Overview Paragraph (A)</label>
          <textarea
            className="form-textarea"
            rows={3}
            placeholder={`e.g. This 11,160 sq. ft. freehold ${term.toLowerCase()} parcel on Kenchanahalli Main Road, RR Nagar, is being offered for outright sale — a rare, high-visibility site positioned for institutional-grade, ROI-driven development...`}
            value={landData.investment_overview || ''}
            onChange={(e) => handleFieldChange('investment_overview', e.target.value)}
          />
        </div>

        {/* 3 Metrics */}
        <div style={{ background: '#F8F9FA', padding: '1rem', borderRadius: '8px', border: '1px solid #E2E8F0', marginBottom: '1.25rem' }}>
          <span style={{ fontSize: '0.8rem', fontWeight: 700, color: '#0D2348', display: 'flex', alignItems: 'center', gap: '0.4rem', marginBottom: '0.8rem' }}>
            <Calculator size={15} />
            THREE KEY METRIC CALLOUT CARDS (AUTOMATIC VALUATION FORMULA)
          </span>

          <div className="form-grid-3">
            <div className="form-group">
              <label className="form-label">
                <span>Net Buildable Area (B1)</span>
                <span className="required-star">*</span>
              </label>
              <div style={{ display: 'flex', gap: '0.4rem' }}>
                <input
                  type="number"
                  className="form-input"
                  placeholder="e.g. 11160"
                  value={landData.net_buildable_area || ''}
                  onChange={(e) => handleFieldChange('net_buildable_area', e.target.value)}
                  required
                />
                <select
                  className="form-select"
                  style={{ width: '110px' }}
                  value={landData.area_unit || 'Sq. Ft.'}
                  onChange={(e) => handleFieldChange('area_unit', e.target.value)}
                >
                  {AREA_UNITS.map(u => <option key={u} value={u}>{u}</option>)}
                </select>
              </div>
            </div>

            <div className="form-group">
              <label className="form-label">
                <span>Price per Sq. Ft. (₹) (B2)</span>
                <span className="required-star">*</span>
              </label>
              <input
                type="number"
                className="form-input"
                placeholder="e.g. 24000"
                value={landData.price_per_sqft || ''}
                onChange={(e) => handleFieldChange('price_per_sqft', e.target.value)}
                required
              />
            </div>

            <div className="form-group">
              <label className="form-label">Indicative Total Value (B3 - Auto)</label>
              <input
                type="text"
                className="form-input"
                style={{ fontWeight: 700, color: '#0D2348', background: '#FFFFFF' }}
                value={landData.indicative_total_value || '₹0'}
                readOnly
              />
              <span className="form-label-hint">Calculated: Area (Sq.Ft.) × Rate</span>
            </div>
          </div>
        </div>

        {/* 4 Structured Highlights */}
        <div style={{ marginBottom: '1.25rem' }}>
          <span style={{ fontSize: '0.82rem', fontWeight: 600, color: '#B5975B', textTransform: 'uppercase', letterSpacing: '0.04em', display: 'block', marginBottom: '0.75rem' }}>
            At A Glance — Structured Highlights (C)
          </span>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <div className="form-group">
              <label className="form-label">1. Sale / Tenure Advantage</label>
              <input
                type="text"
                className="form-input"
                placeholder="e.g. Outright freehold sale — clean exit for seller, clean entry for investor."
                value={landData.highlight_tenure || ''}
                onChange={(e) => handleFieldChange('highlight_tenure', e.target.value)}
              />
            </div>

            <div className="form-group">
              <label className="form-label">2. Khata &amp; Bankability Advantage</label>
              <input
                type="text"
                className="form-input"
                placeholder="e.g. A-Khata, E-Aasthi registered — loan- and building-plan-friendly land title."
                value={landData.highlight_khata || ''}
                onChange={(e) => handleFieldChange('highlight_khata', e.target.value)}
              />
            </div>

            <div className="form-group">
              <label className="form-label">3. Frontage &amp; Orientation Advantage</label>
              <input
                type="text"
                className="form-input"
                placeholder="e.g. East-facing plot on a named arterial road with direct frontage and signage visibility."
                value={landData.highlight_frontage || ''}
                onChange={(e) => handleFieldChange('highlight_frontage', e.target.value)}
              />
            </div>

            <div className="form-group">
              <label className="form-label">4. Feasibility / ROI Proof Point</label>
              <input
                type="text"
                className="form-input"
                placeholder="e.g. 70-key hospitality model showing 47% GOP margin."
                value={landData.highlight_roi || ''}
                onChange={(e) => handleFieldChange('highlight_roi', e.target.value)}
              />
            </div>

            <div className="form-group">
              <label className="form-label">5. Flexible Asset Classes (Optional)</label>
              <input
                type="text"
                className="form-input"
                placeholder="e.g. hotel, co-working, retail, healthcare, corporate office, or a floor-wise mixed-use stack."
                value={landData.highlight_classes || ''}
                onChange={(e) => handleFieldChange('highlight_classes', e.target.value)}
              />
            </div>
          </div>
        </div>

        {/* Investment Thesis Banner */}
        <div className="form-group">
          <label className="form-label">Investment Thesis Callout Banner</label>
          <textarea
            className="form-textarea"
            rows={2}
            placeholder="e.g. This is a land-plus-thesis offering: the investor isn't just buying square footage, but a site already validated for at least one high-margin use case, with several others realistically layered on top."
            value={landData.investment_thesis || ''}
            onChange={(e) => handleFieldChange('investment_thesis', e.target.value)}
          />
          <span className="form-label-hint">Rendered in the solid dark navy callout banner at the bottom of Page 2</span>
        </div>
      </div>

      {/* ===================================================================
          PAGE 3 QUESTIONNAIRE: LOCATION INTELLIGENCE
          =================================================================== */}
      <div className="form-section-card" style={{ borderLeft: '4px solid #B5975B' }}>
        <div className="form-section-header">
          <MapPin size={20} style={{ color: '#B5975B' }} />
          <div>
            <h3>Page 3: Location Intelligence</h3>
            <p>Corridor overview, demographic demand context, site reference details, and location thesis</p>
          </div>
        </div>

        <div className="form-group" style={{ marginBottom: '1.25rem' }}>
          <label className="form-label">Location Section Headline (A)</label>
          <input
            type="text"
            className="form-input"
            placeholder="e.g. Why Kenchanahalli Road, RR Nagar"
            value={landData.location_headline || ''}
            onChange={(e) => handleFieldChange('location_headline', e.target.value)}
          />
        </div>

        <div className="form-group" style={{ marginBottom: '1.25rem' }}>
          <label className="form-label">Macro-Location &amp; Corridor Overview (B)</label>
          <textarea
            className="form-textarea"
            rows={3}
            placeholder="e.g. Kenchanahalli Main Road sits within the Rajarajeshwari Nagar (RR Nagar) zone of southwestern Bengaluru — a significant thoroughfare linking established residential layouts to major arteries including Mysore Road..."
            value={landData.corridor_overview || ''}
            onChange={(e) => handleFieldChange('corridor_overview', e.target.value)}
          />
        </div>

        {/* Demographic Context */}
        <div style={{ marginBottom: '1.25rem' }}>
          <span style={{ fontSize: '0.82rem', fontWeight: 600, color: '#B5975B', textTransform: 'uppercase', letterSpacing: '0.04em', display: 'block', marginBottom: '0.75rem' }}>
            Demographic &amp; Demand Context — Three Bullet Inputs (C)
          </span>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <div className="form-group">
              <label className="form-label">1. Resident / Catchment Profile</label>
              <input
                type="text"
                className="form-input"
                placeholder="e.g. Upscale resident base — RR Nagar is home to high-net-worth individuals and well-known public figures, supporting premium formats."
                value={landData.demo_resident_profile || ''}
                onChange={(e) => handleFieldChange('demo_resident_profile', e.target.value)}
              />
            </div>

            <div className="form-group">
              <label className="form-label">2. Growth / Appreciation Trigger</label>
              <input
                type="text"
                className="form-input"
                placeholder="e.g. Infrastructure catch-up — infrastructure in the corridor is still catching up to residential demand, meaning early positioning captures upside before market re-rates."
                value={landData.demo_growth_trigger || ''}
                onChange={(e) => handleFieldChange('demo_growth_trigger', e.target.value)}
              />
            </div>

            <div className="form-group">
              <label className="form-label">3. Footfall / Connectivity Driver</label>
              <input
                type="text"
                className="form-input"
                placeholder="e.g. Direct linkage to Mysore Road — ensures commuter and resident footfall, a structural advantage for retail, hospitality, and healthcare."
                value={landData.demo_footfall_driver || ''}
                onChange={(e) => handleFieldChange('demo_footfall_driver', e.target.value)}
              />
            </div>
          </div>
        </div>

        {/* Site Reference Details */}
        <div className="form-grid-2" style={{ marginBottom: '1.25rem' }}>
          <div className="form-group">
            <label className="form-label">Full Site Address &amp; Ward (D1)</label>
            <textarea
              className="form-textarea"
              rows={2}
              placeholder="e.g. Kenchanahalli Main Road (also spelled Kenchenahalli), Hemmigepura Ward, RR Nagar, Bengaluru 560098."
              value={landData.site_full_address || ''}
              onChange={(e) => handleFieldChange('site_full_address', e.target.value)}
            />
          </div>

          <div className="form-group">
            <label className="form-label">Neighbouring Landmarks &amp; Boundary (D2)</label>
            <textarea
              className="form-textarea"
              rows={2}
              placeholder="e.g. Adjacent to Tearye Hotel frontage, with a closed drain and road divider defining the eastern boundary along Kenchanahalli Road."
              value={landData.site_landmarks || ''}
              onChange={(e) => handleFieldChange('site_landmarks', e.target.value)}
            />
          </div>
        </div>

        {/* Location Thesis Banner */}
        <div className="form-group">
          <label className="form-label">Location Thesis Callout Banner</label>
          <textarea
            className="form-textarea"
            rows={2}
            placeholder={`e.g. "A high-visibility asset in a region where infrastructure is catching up to soaring residential demand" — this is a location bet on RR Nagar’s continued maturation, not a speculative bet on an unproven micro-market.`}
            value={landData.location_thesis || ''}
            onChange={(e) => handleFieldChange('location_thesis', e.target.value)}
          />
          <span className="form-label-hint">Rendered in the dark navy callout banner at the bottom of Page 3</span>
        </div>
      </div>

      {/* ===================================================================
          PAGE 4 QUESTIONNAIRE: PROPERTY OVERVIEW & SPECIFICATIONS TABLE
          =================================================================== */}
      <div className="form-section-card" style={{ borderLeft: '4px solid #0D2348' }}>
        <div className="form-section-header">
          <TableProperties size={20} style={{ color: '#0D2348' }} />
          <div>
            <h3>Page 4: Property Overview &amp; Specifications Table</h3>
            <p>Facing, dimensions, irregular boundaries, buffer zones, Khata legal status, and final valuation breakdown</p>
          </div>
        </div>

        <div className="form-grid-3" style={{ marginBottom: '1.25rem' }}>
          <div className="form-group">
            <label className="form-label">Property Type &amp; Tenure (A)</label>
            <input
              type="text"
              className="form-input"
              placeholder={`e.g. ${term} (freehold, outright sale)`}
              value={landData.property_type_tenure || `${term} (freehold, outright sale)`}
              onChange={(e) => handleFieldChange('property_type_tenure', e.target.value)}
            />
          </div>

          <div className="form-group">
            <label className="form-label">Facing (C)</label>
            <select
              className="form-select"
              value={landData.facing || 'East'}
              onChange={(e) => handleFieldChange('facing', e.target.value)}
            >
              {FACING_OPTIONS.map(f => <option key={f} value={f}>{f}</option>)}
            </select>
          </div>

          <div className="form-group">
            <label className="form-label">Secondary / Local Unit (D2)</label>
            <input
              type="text"
              className="form-input"
              placeholder="e.g. 10.25 Guntha or 2.5 Cents"
              value={landData.net_plot_area_secondary || ''}
              onChange={(e) => handleFieldChange('net_plot_area_secondary', e.target.value)}
            />
            <span className="form-label-hint">Shown in parentheses next to primary area</span>
          </div>
        </div>

        {/* Plot Dimensions */}
        <div className="form-grid-2" style={{ marginBottom: '1.25rem' }}>
          <div className="form-group">
            <label className="form-label">Frontage (E1)</label>
            <input
              type="text"
              className="form-input"
              placeholder="e.g. 95.1 ft frontage"
              value={landData.frontage || ''}
              onChange={(e) => handleFieldChange('frontage', e.target.value)}
            />
          </div>

          <div className="form-group">
            <label className="form-label">Depth / Side Measurements (E2)</label>
            <input
              type="text"
              className="form-input"
              placeholder="e.g. 108 ft (North) / 150 ft (South)"
              value={landData.depth_sides || ''}
              onChange={(e) => handleFieldChange('depth_sides', e.target.value)}
            />
            <span className="form-label-hint">Supports irregular, non-rectangular plot shapes</span>
          </div>
        </div>

        {/* Buffer Zone */}
        <div className="form-grid-2" style={{ marginBottom: '1.25rem' }}>
          <div className="form-group">
            <label className="form-label">Buffer Zone Excluded Size (F1)</label>
            <input
              type="text"
              className="form-input"
              placeholder="e.g. 3,267 Sq. Ft."
              value={landData.buffer_size || ''}
              onChange={(e) => handleFieldChange('buffer_size', e.target.value)}
            />
          </div>

          <div className="form-group">
            <label className="form-label">Buffer Type &amp; Boundary Note (F2)</label>
            <input
              type="text"
              className="form-input"
              placeholder="e.g. 15m Nala (stream) buffer along the western edge, already demarcated and excluded"
              value={landData.buffer_type || ''}
              onChange={(e) => handleFieldChange('buffer_type', e.target.value)}
            />
          </div>
        </div>

        {/* Khata & Rate */}
        <div className="form-grid-2" style={{ marginBottom: '1.25rem' }}>
          <div className="form-group">
            <label className="form-label">Khata &amp; Registration Status (G)</label>
            <input
              type="text"
              className="form-input"
              placeholder="e.g. A-Khata, registered on E-Aasthi (Karnataka's official property record system)"
              value={landData.khata_status || 'A-Khata, registered on E-Aasthi (Karnataka\'s official property record system)'}
              onChange={(e) => handleFieldChange('khata_status', e.target.value)}
            />
          </div>

          <div className="form-group">
            <label className="form-label">Rate Display String (H)</label>
            <input
              type="text"
              className="form-input"
              placeholder="e.g. ₹24,000 per Sq. Ft."
              value={landData.rate_display_str || (landData.price_per_sqft ? `₹${Number(landData.price_per_sqft).toLocaleString('en-IN')} per Sq. Ft.` : '')}
              onChange={(e) => handleFieldChange('rate_display_str', e.target.value)}
            />
          </div>
        </div>

        {/* Formula breakdown */}
        <div className="form-group">
          <label className="form-label">Indicative Total Value &amp; Formula Breakdown (I)</label>
          <input
            type="text"
            className="form-input"
            style={{ fontWeight: 600, color: '#0D2348', background: '#F8F9FA' }}
            value={landData.formula_display || ''}
            onChange={(e) => handleFieldChange('formula_display', e.target.value)}
          />
          <span className="form-label-hint">Shown in specifications table and bottom summary valuation card</span>
        </div>
      </div>
    </div>
  );
}
