/**
 * ===========================================================================
 * NB FIRE MAP — Interactive Wildfire Monitoring for New Brunswick, Canada
 * ===========================================================================
 * 
 * Real-time visualization of wildfires, weather, and emergency data.
 * 
 * DATA SOURCES:
 *   - GNB Emergency Response Division (fires, burn bans, crown land)
 *   - Canadian Wildland Fire Information System (hotspots, perimeters, FWI/FBP)
 *   - NASA FIRMS (thermal anomalies via MODIS/VIIRS)
 *   - NOAA (weather radar) / ECCC GeoMet (FireWork smoke forecasts)
 *   - Environment Canada (weather stations, lightning, AQHI)
 *   - OpenSky Network (aircraft tracking)
 * 
 * FILE STRUCTURE:
 *   1. Configuration (NBFireMapConstants) .............. Line ~30
 *   2. Utilities (NBFireMapUtils) ...................... Line ~170
 *   3. Layer Management (LayerManager) ................. Line ~250
 *   4. Data Loading (DataLoadingManager) ............... Line ~830
 *   5. Fire Data Processing (FireDataManager) .......... Line ~1600
 *   6. UI Panel Management (UIPanelManager) ............ Line ~2500
 *   7. Popup Utilities (PopupUtils) .................... Line ~2900
 *   8. Map Initialization & Controls ................... Line ~3200
 *   9. Feature Layers (fires, weather, transport) ...... Line ~3700
 *  10. Summary, Export & Help Systems .................. Line ~5500
 * 
 * @see https://www.gnb.ca/en/topic/laws-safety/emergency-preparedness-alerts/fire-watch.html
 * ===========================================================================
 */

// Start once the DOM is ready (or straight away if this file was loaded late as the app.min.js fallback)
(function (start) { if (window.__nbDomReady) start(); else window.addEventListener('DOMContentLoaded', start); })(() => {
  'use strict';

  // ===========================================================================
  // SECTION 1: CONFIGURATION CONSTANTS
  // ===========================================================================
  // Central configuration for all map settings, service endpoints, and UI params.
  // Exposed globally via window.NBFireMapConstants for cross-module access.
  
  window.NBFireMapConstants = {
        
        // ---- Map Configuration ------------------------------------------------
        MAP: {
          // Zoom settings
          CONTROLLED_ZOOM_LEVEL: 14,    // Max zoom for programmatic navigation
          MAX_ZOOM: 18,                 // Absolute maximum zoom level
          DEFAULT_MIN_ZOOM: 8,          // Default minimum zoom for flyTo operations
          
          // View bounds and initial settings
          NB_BOUNDS: [[44.0, -69.5], [48.5, -62.0]],
          INITIAL_VIEW: { center: [46.5, -66.5], zoom: 8 },   // same start view as nbmap.ca
          
          // Local storage key for map view persistence
          LS_KEY: 'nbMapView'
        },

        // ---- Time Zone Configuration ------------------------------------------
        TIMEZONE: {
          ATLANTIC_TZ: 'America/Halifax'
        },

        // ---- External Service URLs --------------------------------------------
        SERVICES: {
          // Aviation data
          OPEN_SKY_URL: 'https://opensky-network.org/api/states/all',
          
          NOAA_RADAR: 'https://mapservices.weather.noaa.gov/eventdriven/rest/services/radar/radar_base_reflectivity_time/ImageServer',

          // Canadian weather and fire services. GEOMET_WMS also serves the
          // FireWork wildfire smoke forecast (RAQDPS-FW) — the same Canadian
          // smoke modelling family shown on firesmoke.ca.
          CWFIS_WFS: 'https://cwfis.cfs.nrcan.gc.ca/geoserver/public/ows',
          GEOMET_WMS: 'https://geo.weather.gc.ca/geomet',
          
          // ESRI ArcGIS services
          ACTIVE_PERIMETERS: 'https://services.arcgis.com/wjcPoefzjpzCgffS/ArcGIS/rest/services/Active_Wildfire_Perimeters_in_Canada_View/FeatureServer/0',
          CANADA_PROVINCES: 'https://services.arcgis.com/wjcPoefzjpzCgffS/ArcGIS/rest/services/Provinces_and_Territories_of_Canada/FeatureServer/0',
          WEATHER_STATIONS: 'https://services.arcgis.com/zmLUiqh7X11gGV2d/ArcGIS/rest/services/EnvironmentCanada/FeatureServer/0',
          
          // GeoNB services (New Brunswick government)
          CROWN_LAND: 'https://geonb.snb.ca/arcgis/rest/services/GeoNB_DNR_Crown_Land/MapServer',
          CROWN_LAND_VECTOR: 'https://geonb.snb.ca/arcgis/rest/services/GeoNB_DNR_Crown_Land/MapServer/3',
          NB_COUNTIES: 'https://geonb.snb.ca/arcgis/rest/services/GeoNB_SNB_Counties/MapServer/0',
          NB_BURN_BANS: 'https://gis-erd-der.gnb.ca/gisserver/rest/services/FireWeather/BurnCategories/MapServer',
          
          // Imagery services
          SENTINEL2: 'https://sentinel.arcgis.com/arcgis/rest/services/Sentinel2/ImageServer',
          OSM_TILES: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png'
        },

        // ---- Refresh Intervals (milliseconds) --------------------------------
        REFRESH: {
          PLANES: 250_000,              // 4.17 minutes - aircraft positions
          LIGHTNING: 120_000,           // 2 minutes - lightning strikes
          SMOKE_FRAME: 1_200            // 1.2 seconds - smoke timeline animation
        },

        // ---- Smoke Configuration ----------------------------------------------
        SMOKE: {
          // ECCC surface PM2.5 (RAQDPS — includes FireWork wildfire emissions)
          WMS_LAYER: 'RAQDPS.SFC_PM2.5',
          HOURS_BACK: 6,                // Hours of recent history to include
          HOURS_FORWARD: 48,            // Hours of forecast to show ahead
          FRAME_MS: 500,                // Animation frame duration (playback speed)
          OPACITY: 0.72,                // Layer opacity
          MAX_FRAMES: 56,               // Hard cap on preloaded frames
          PAD: 0.25,                    // Extra fraction of view fetched on each side
          MAX_PX: 1400,                 // Cap on exported image long edge (px)
          CONCURRENCY: 4                // Parallel frame downloads
        },

        // ---- Crown Land Layer Settings ---------------------------------------
        CROWN_LAND: {
          IMG_MIN_ZOOM: 5,              // Minimum zoom for raster crown land
          VECTOR_MIN_ZOOM: 18           // Minimum zoom for vector crown land
        },

        // ---- Fire Status Colors and Configuration ----------------------------
        FIRE_STATUS: {
          // CSS color variables (read from CSS custom properties)
          COLORS: {
            oc: 'var(--oc)',           // Out of control
            mon: 'var(--mon)',         // Being monitored  
            cont: 'var(--cont)',       // Contained
            uc: 'var(--uc)',           // Under control
            pat: 'var(--pat)',         // Being patrolled
            perimeter: 'var(--perimeter)',
            boundary: 'var(--boundary)',
            modis: 'var(--modis)'
          },

          // Status mapping with colors and severity rankings
          STATUS_MAP: new Map([
            ['out of control', { color: 'var(--oc)', sev: 4 }],
            ['being monitored', { color: 'var(--mon)', sev: 3 }],
            ['contained', { color: 'var(--cont)', sev: 2 }],
            ['under control', { color: 'var(--uc)', sev: 1 }],
            ['being patrolled', { color: 'var(--pat)', sev: 0 }],
            ['extinguished', { color: '#0000FF', sev: -1 }]
          ])
        },

        // ---- Layer Z-Index Configuration --------------------------------------
        PANES: [
          ['alwaysOnTopPopup', 9999],
          ['burnBansPane',   201],   // just above basemap tile pane (200); below all overlays
          ['sentinelPane',   400],
          ['nbBoundaryPane', 405],
          ['crownPane', 406],
          ['countiesPane', 407],
          ['smokePane', 410],
          ['perimetersPane', 412],
          ['radarPane', 413],
          ['lightningPane', 413],
          ['viirsPane', 414],
          ['weatherPane', 640],
          ['aqiPane', 416],
          ['cityLabelPane', 590],   // city/town names: above overlays, below fire markers (600+)
          ['firesPane', 650],
          ['planesPane', 1000, true] // third element indicates pointer-events: auto
        ],

        // ---- Basemap Configuration -------------------------------------------
        BASEMAPS: {
          IMAGERY: 'Imagery',           // ESRI basemap name
          OSM: 'osm',                   // Custom OSM basemap key
          DEFAULT: 'imagery'            // Default basemap selection
        },

        // ---- Layer Opacity Defaults ------------------------------------------
        OPACITY: {
          SMOKE: 0.72,
          RADAR: 0.8,
          SENTINEL: 1,
          BURN_BANS: 0.4,  // ← burn ban layer transparency (0–1)
          IMAGERY:   0.9,  // ← satellite basemap transparency (0–1)
          OSM:       1   // ← street map basemap transparency (0–1)
        },

        // ---- Cluster Configuration -------------------------------------------
        CLUSTERING: {
          DISABLE_AT_ZOOM: 11,          // Zoom level to disable fire clustering
          SPIDERFY_ON_MAX: true,
          ZOOM_TO_BOUNDS_ON_CLICK: false,
          SHOW_COVERAGE_ON_HOVER: false
        }
      };

      // Legacy aliases for backwards compatibility (preserves existing code dependencies)
      Object.assign(window.NBFireMapConstants, {
        CONTROLLED_ZOOM_LEVEL: window.NBFireMapConstants.MAP.CONTROLLED_ZOOM_LEVEL,
        NB_BOUNDS: window.NBFireMapConstants.MAP.NB_BOUNDS,
        INITIAL_VIEW: window.NBFireMapConstants.MAP.INITIAL_VIEW,
        LS_KEY: window.NBFireMapConstants.MAP.LS_KEY,
        ATLANTIC_TZ: window.NBFireMapConstants.TIMEZONE.ATLANTIC_TZ,
        OPEN_SKY_URL: window.NBFireMapConstants.SERVICES.OPEN_SKY_URL,
        PLANES_REFRESH_MS: window.NBFireMapConstants.REFRESH.PLANES,
        GEOMET_WMS: window.NBFireMapConstants.SERVICES.GEOMET_WMS,
        SMOKE_HOURS_FORWARD: window.NBFireMapConstants.SMOKE.HOURS_FORWARD,
        SMOKE_FRAME_MS: window.NBFireMapConstants.SMOKE.FRAME_MS,
        LIGHTNING_REFRESH_MS: window.NBFireMapConstants.REFRESH.LIGHTNING,
        CWFIS_WFS: window.NBFireMapConstants.SERVICES.CWFIS_WFS,
        CROWN_IMG_MIN_ZOOM: window.NBFireMapConstants.CROWN_LAND.IMG_MIN_ZOOM,
        CROWN_VECT_MIN_ZOOM: window.NBFireMapConstants.CROWN_LAND.VECTOR_MIN_ZOOM
      });

      // ===========================================================================
      // LANGUAGE (EN/FR) — covers the map chrome, fire popups and Nearby Fires.
      // The fire summary, help and history panels stay in English.
      // ===========================================================================
      const I18N = {
        en: {
          st_oc:'Out Of Control', st_oc_s:'Out of Ctrl', st_mon:'Being Monitored', st_mon_s:'Monitored',
          st_cont:'Contained', st_uc:'Under Control', st_uc_s:'Under Ctrl', st_pat:'Being Patrolled', st_pat_s:'Patrolled',
          bb_no:'No burn', bb_restr_l:'Restricted 8 p.m.–8 a.m.', bb_restr:'Restricted', bb_time:'8 p.m.–8 a.m.', bb_ok:'Burn permitted',
          act_fw:'nb fire watch', act_sum:'fire summary', act_hist:'history', act_help:'help',
          disc_title:'Disclaimer',
          disc_p1:'<strong>nbfiremap</strong> is an <strong>unofficial</strong>, community-made project and is not affiliated with, endorsed by, or connected to any government agency.',
          disc_p2:'Information displayed may be inaccurate, incomplete, or delayed. Always refer to official sources for critical decisions.',
          disc_p3:'In an emergency call <strong>911</strong>. Evacuation orders come from official alerts — not this map.',
          disc_go:'Proceed to nbfiremap', disc_fw:'Go to NB Fire Watch', disc_off:'Official',
          nb_title:'Nearby Fires', close:'Close', your_loc:'Your location',
          nb_none:'No active fires within 30&nbsp;km.', nb_within:'Active fires within 30&nbsp;km:',
          loc_finding:'Finding your location…', loc_err:'Couldn’t get your location — check location permission for this site.',
          loc_unsupported:'Location isn’t available in this browser.', loc_tip:'Your location — tap to see nearby fires',
          ds_loading:'Loading fires…', ds_none:'No active fires', ds_one:'1 active fire', ds_many:'{n} active fires',
          ds_updated:'updated {t}', ds_old:'data may be out of date', ds_fail:'Fire data didn’t load — tap to retry',
          ago_min:'{n} min ago', ago_hr:'{n} h ago', ago_now:'just now',
          emg_html:'<b>Emergency? Call 911.</b> Evacuation orders and alerts come from official sources: <a href="https://www.gnb.ca/en/topic/laws-safety/emergency-preparedness-alerts.html" target="_blank" rel="noopener">NB Emergency Measures</a> · <a href="https://www.alertready.ca/" target="_blank" rel="noopener">Alert Ready</a> · <a href="https://www.gnb.ca/en/topic/laws-safety/emergency-preparedness-alerts/fire-watch.html" target="_blank" rel="noopener">NB Fire Watch</a>',
          pp_area:'Area', pp_cont:'Contained', pp_cause:'Cause', pp_det:'Detected', pp_upd:'Status updated', pp_ext:'Extinguished',
          pp_res:'Resources', pp_src:'Source: NB Natural Resources', pp_unknown:'Unknown', pp_nodata:'No data', pp_loading:'Loading…',
          smoke_na:'Smoke forecast temporarily unavailable', lang_btn:'FR', lang_title:'Français', lang_aria:'Afficher en français'
        },
        fr: {
          st_oc:'Hors de contrôle', st_oc_s:'Hors contrôle', st_mon:'Sous surveillance', st_mon_s:'Surveillé',
          st_cont:'Contenu', st_uc:'Maîtrisé', st_uc_s:'Maîtrisé', st_pat:'Patrouillé', st_pat_s:'Patrouillé',
          bb_no:'Interdit', bb_restr_l:'Restreint 20 h – 8 h', bb_restr:'Restreint', bb_time:'20 h – 8 h', bb_ok:'Permis',
          act_fw:'surveillance des feux', act_sum:'sommaire', act_hist:'historique', act_help:'aide',
          disc_title:'Avis',
          disc_p1:'<strong>nbfiremap</strong> est un projet <strong>non officiel</strong> et communautaire, sans lien avec aucun organisme gouvernemental ni approuvé par celui-ci.',
          disc_p2:'Les renseignements affichés peuvent être inexacts, incomplets ou en retard. Consultez toujours les sources officielles pour les décisions importantes.',
          disc_p3:'En cas d’urgence, composez le <strong>911</strong>. Les ordres d’évacuation proviennent des alertes officielles — pas de cette carte.',
          disc_go:'Continuer vers nbfiremap', disc_fw:'Surveillance des feux du N.-B.', disc_off:'Officiel',
          nb_title:'Feux à proximité', close:'Fermer', your_loc:'Votre position',
          nb_none:'Aucun feu actif dans un rayon de 30&nbsp;km.', nb_within:'Feux actifs dans un rayon de 30&nbsp;km :',
          loc_finding:'Recherche de votre position…', loc_err:'Position introuvable — vérifiez l’autorisation de localisation pour ce site.',
          loc_unsupported:'La localisation n’est pas offerte dans ce navigateur.', loc_tip:'Votre position — touchez pour voir les feux à proximité',
          ds_loading:'Chargement des feux…', ds_none:'Aucun feu actif', ds_one:'1 feu actif', ds_many:'{n} feux actifs',
          ds_updated:'mis à jour {t}', ds_old:'données possiblement périmées', ds_fail:'Données non chargées — touchez pour réessayer',
          ago_min:'il y a {n} min', ago_hr:'il y a {n} h', ago_now:'à l’instant',
          emg_html:'<b>Urgence? Composez le 911.</b> Les ordres d’évacuation et les alertes proviennent des sources officielles : <a href="https://www.gnb.ca/fr/sujet/lois-securite/preparation-mesures-urgence-alertes.html" target="_blank" rel="noopener">OMU du N.-B.</a> · <a href="https://www.alertready.ca/fr/" target="_blank" rel="noopener">En Alerte</a> · <a href="https://www.gnb.ca/en/topic/laws-safety/emergency-preparedness-alerts/fire-watch.html" target="_blank" rel="noopener">Surveillance des feux</a>',
          pp_area:'Superficie', pp_cont:'Contenu', pp_cause:'Cause', pp_det:'Détecté', pp_upd:'Statut mis à jour', pp_ext:'Éteint',
          pp_res:'Ressources', pp_src:'Source : Ressources naturelles N.-B.', pp_unknown:'Inconnue', pp_nodata:'Aucune donnée', pp_loading:'Chargement…',
          smoke_na:'Prévision de fumée temporairement indisponible', lang_btn:'EN', lang_title:'English', lang_aria:'Show in English'
        }
      };
      let LANG = (() => {
        try { const v = localStorage.getItem('lang'); if (v === 'en' || v === 'fr') return v; } catch {}
        return /^fr\b/i.test(navigator.language || '') ? 'fr' : 'en';
      })();
      const i18n = (key, vars) => {
        let s = (I18N[LANG] && I18N[LANG][key]) ?? I18N.en[key] ?? key;
        if (vars) for (const k in vars) s = s.replace(`{${k}}`, vars[k]);
        return s;
      };
      // Status label for the current language (data keys are English, lower-case)
      const STATUS_I18N_KEY = { 'out of control':'st_oc', 'being monitored':'st_mon', 'contained':'st_cont', 'under control':'st_uc', 'being patrolled':'st_pat', 'extinguished':'pp_ext', 'out':'pp_ext' };
      const statusText = (s) => {
        const key = STATUS_I18N_KEY[String(s || '').trim().toLowerCase()];
        return key ? i18n(key) : String(s || '');
      };
      const langListeners = [];
      function applyLanguage() {
        document.documentElement.lang = LANG;
        document.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = i18n(el.dataset.i18n); });
        document.querySelectorAll('[data-i18n-html]').forEach(el => { el.innerHTML = i18n(el.dataset.i18nHtml); });
        const btn = document.getElementById('langToggle');
        if (btn) {
          btn.textContent = i18n('lang_btn');
          btn.title = i18n('lang_title');
          btn.setAttribute('aria-label', i18n('lang_aria'));
          btn.setAttribute('lang', LANG === 'fr' ? 'en' : 'fr');
        }
        langListeners.forEach(fn => { try { fn(); } catch (e) { console.warn(e); } });
      }
      document.getElementById('langToggle')?.addEventListener('click', () => {
        LANG = LANG === 'fr' ? 'en' : 'fr';
        try { localStorage.setItem('lang', LANG); } catch {}
        applyLanguage();
      });
      applyLanguage();

      // Shared "official sources" note for the help, summary and Nearby Fires panels
      const emergencyNoteHTML = () => `<div class="emergency-note"><i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i><div>${i18n('emg_html')}</div></div>`;

      // Small global toast
      function notify(msg, ms = 3200) {
        let el = document.querySelector('.share-toast');
        if (!el) { el = document.createElement('div'); el.className = 'share-toast'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
        el.textContent = msg;
        el.classList.add('show');
        clearTimeout(el._tid);
        el._tid = setTimeout(() => el.classList.remove('show'), ms);
      }

      // ===========================================================================
      // DISCLAIMER POPUP (remembered for 30 days once accepted)
      // ===========================================================================
      (function initDisclaimer() {
        const overlay = document.getElementById('disclaimerOverlay');
        const proceedBtn = document.getElementById('disclaimerProceed');
        if (!overlay || !proceedBtn) return;

        function closeDisclaimer(e) {
          if (e) e.preventDefault();
          overlay.style.display = 'none';
          overlay.hidden = true;
          try { localStorage.setItem('disclaimerAcceptedAt', String(Date.now())); } catch {}
        }

        proceedBtn.addEventListener('click', closeDisclaimer);

        // Also close when clicking the backdrop (outside the modal)
        overlay.addEventListener('click', function(e) {
          if (e.target === overlay) closeDisclaimer(e);
        });
      })();

      // ===========================================================================
      // SECTION 2: UTILITY FUNCTIONS
      // ===========================================================================
      // Pure utility functions with no side effects. These are used throughout
      // the application for formatting, conversion, and data manipulation.
      
      /**
       * Compass direction lookup table (16-point).
       * Index with: Math.round(degrees / 22.5)
       */
      const COMPASS_16 = ['N','NNE','NE','ENE','E','ESE','SE','S','SSW','SW','WSW','W','WNW','NW','NNW','N'];
      
      /**
       * Convert degrees to compass direction (N, NE, E, etc.)
       * @param {number} deg - Degrees (0-360)
       * @returns {string} Compass direction or em-dash if invalid
       */
      const degToCompass = (deg) => Number.isFinite(deg) ? COMPASS_16[Math.round((((deg % 360)+360)%360) / 22.5)] : '—';

      /**
       * Format number with locale-aware thousands separators.
       * @param {*} v - Value to format
       * @param {number} d - Maximum decimal places (default: 1)
       * @returns {string} Formatted number or em-dash if invalid
       */
      const toNum = (v, d=1) => (v==null || Number.isNaN(Number(v))) ? '—' : Number(v).toLocaleString(undefined, { maximumFractionDigits: d });

      // Atlantic timezone constant (Moncton for NB)
      const ATLANTIC_TZ = 'America/Moncton';
      
      /**
       * Format timestamp as localized date/time string.
       * @param {number} ms - Unix timestamp in milliseconds
       * @returns {string} Formatted date or em-dash if null
       */
      const fmtDateTime = (ms) => ms == null ? '—' : new Date(+ms).toLocaleString(undefined, { year:'numeric', month:'short', day:'2-digit', hour:'2-digit', minute:'2-digit' });

      /**
       * Format timestamp with explicit timezone.
       * @param {number} ms - Unix timestamp in milliseconds
       * @param {string} tz - IANA timezone identifier
       * @returns {string} Formatted date or em-dash if null
       */
      const fmtDateTimeTz = (ms, tz = ATLANTIC_TZ) =>
        ms == null ? '—' : new Date(+ms).toLocaleString(undefined, {
          year:'numeric', month:'short', day:'2-digit', hour:'2-digit', minute:'2-digit', timeZone: tz
        });

      const fmtDateTZ = (ms, tz=ATLANTIC_TZ) => ms == null ? '—' : new Date(+ms).toLocaleDateString(undefined, { year:'numeric', month:'2-digit', day:'2-digit', timeZone: tz });

      /**
       * Extract year/month/day in a specific timezone.
       * Used for date comparisons that respect local time.
       */
      const ymdInTz = (ms, tz = ATLANTIC_TZ) => {
        const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' });
        const parts = fmt.formatToParts(new Date(ms));
        const get = (k) => +parts.find(p => p.type === k)?.value;
        return { y: get('year'), m: get('month'), d: get('day') };
      };

      const sameYMD = (a, b, tz = ATLANTIC_TZ) => {
        if (a == null || b == null) return false;
        const A = ymdInTz(a, tz), B = ymdInTz(b, tz);
        return A.y === B.y && A.m === B.m && A.d === B.d;
      };

      const startOfTodayUTCfromTz = (tz = ATLANTIC_TZ) => {
        const t = ymdInTz(Date.now(), tz);
        return Date.UTC(t.y, t.m - 1, t.d);
      };

      // String normalization (lowercase, trimmed)
      const norm = (s) => (s || '').toString().trim().toLowerCase();

      /**
       * Escape HTML special characters to prevent XSS.
       * @param {*} s - String to escape
       * @returns {string} Escaped string
       */
      const escHTML = (s) => (s??'').toString().replace(/[&<>]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));

      /** Check if viewport is mobile width (<768px) */
      const isMobile = () => innerWidth < 768;

      /**
       * Convert a CSS hex colour string to an [r, g, b] integer array.
       * Used by PDF export (jsPDF uses numeric RGB, not hex strings).
       * @param {string} hex - 6-digit hex colour, e.g. '#ef4444'
       * @returns {[number, number, number]} [r, g, b] in range 0–255
       */
      const hexToRgb = (hex) => {
        const h = hex.replace('#', '');
        return [parseInt(h.slice(0,2),16), parseInt(h.slice(2,4),16), parseInt(h.slice(4,6),16)];
      };

      // ===========================================================================
      // LAZY EXPORT LIBRARY LOADER
      // ===========================================================================
      // jsPDF, AutoTable, SheetJS (xlsx), and html2canvas are only needed when
      // the user explicitly requests a PDF or Excel export. Loading them on demand
      // removes ~300 KB of JS from the critical path, reducing TBT and parse time.
      let _exportLibsPromise = null;
      function loadExportLibs() {
        if (_exportLibsPromise) return _exportLibsPromise;
        function injectScript(src) {
          return new Promise((resolve, reject) => {
            const s = document.createElement('script');
            s.src = src;
            s.onload = resolve;
            s.onerror = () => reject(new Error('Failed to load: ' + src));
            document.head.appendChild(s);
          });
        }
        // jsPDF must load before AutoTable (plugin extends jsPDF prototype).
        // xlsx and html2canvas are independent and load in parallel.
        _exportLibsPromise = injectScript('https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js')
          .then(() => injectScript('https://cdn.jsdelivr.net/npm/jspdf-autotable@3.8.4/dist/jspdf.plugin.autotable.min.js'))
          .then(() => Promise.all([
            injectScript('https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js'),
            injectScript('https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js')
          ]));
        return _exportLibsPromise;
      }

      // Export utilities to global scope for cross-module access
      window.NBFireMapUtils = {
        degToCompass,
        toNum,
        fmtDateTime,
        fmtDateTimeTz,
        fmtDateTZ,
        ymdInTz,
        sameYMD,
        startOfTodayUTCfromTz,
        norm,
        escHTML,
        isMobile,
        ATLANTIC_TZ
      };
      
      // Configuration shorthand reference
      const CONFIG = window.NBFireMapConstants;
      
      // ===========================================================================
      // SECTION 3: LAYER MANAGEMENT (LayerManager)
      // ===========================================================================
      // Centralized utilities for managing Leaflet layers:
      //   - Basemap switching (Esri Imagery / OpenStreetMap)
      //   - Layer state persistence and management
      //   - Crown land staged/lazy loading
      //   - Fire marker clustering and filtering
      //   - Label visibility management
      //   - Conditional loading on overlay enable
      
      const LayerManager = {

        // ---- Basemap Management -----------------------------------------------
        basemaps: {
          setBasemap(map, basemaps, which) {
            if (which === 'osm') {
              if (map.hasLayer(basemaps.imagery)) map.removeLayer(basemaps.imagery);
              if (!map.hasLayer(basemaps.osm)) basemaps.osm.addTo(map);
            } else {
              if (map.hasLayer(basemaps.osm)) map.removeLayer(basemaps.osm);
              if (!map.hasLayer(basemaps.imagery)) basemaps.imagery.addTo(map);
            }
            localStorage.setItem('basemap', which);
          },

          createBasemaps(CONFIG) {
            return {
              imagery: L.tileLayer(
                'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
                { maxZoom: CONFIG.MAP.MAX_ZOOM, attribution: 'Tiles &copy; Esri', opacity: CONFIG.OPACITY.IMAGERY }
              ),
              osm: L.tileLayer(CONFIG.SERVICES.OSM_TILES, {
                maxZoom: CONFIG.MAP.MAX_ZOOM,
                attribution: '&copy; OpenStreetMap contributors',
                crossOrigin: 'anonymous',
                opacity: CONFIG.OPACITY.OSM
              })
            };
          },

          initializeBasemap(map, basemaps) {
            const savedBase = localStorage.getItem('basemap') || 'imagery';
            (savedBase === 'osm' ? basemaps.osm : basemaps.imagery).addTo(map);
            return savedBase;
          }
        },

        // ---- Layer State Management -------------------------------------------
        layerState: {
          /**
           * Toggle a layer on/off the map
           */
          toggleLayer(map, layer) {
            if (map.hasLayer(layer)) {
              map.removeLayer(layer);
              return false;
            } else {
              layer.addTo(map);
              return true;
            }
          },

          /**
           * Safely add layer to map if not already present
           */
          safeAddLayer(map, layer) {
            if (!map.hasLayer(layer)) {
              layer.addTo(map);
              return true;
            }
            return false;
          },

          /**
           * Safely remove layer from map if present
           */
          safeRemoveLayer(map, layer) {
            if (map.hasLayer(layer)) {
              map.removeLayer(layer);
              return true;
            }
            return false;
          },

          /**
           * Check if layer is currently on the map
           */
          isLayerActive(map, layer) {
            return map.hasLayer(layer);
          },

          /**
           * Clear all layers from a layer group
           */
          clearLayerGroup(layerGroup) {
            if (layerGroup && layerGroup.clearLayers) {
              layerGroup.clearLayers();
            }
          }
        },

        // ---- Crown Land Staged Loading ----------------------------------------
        crownLand: {
          // Internal state
          _state: {
            crownImage: null,
            crownVector: null,
            crownImgAttached: false,
            crownVecAttached: false,
            crownProxy: null
          },

          /**
           * Initialize crown land proxy layer for legend control
           */
          initProxy() {
            this._state.crownProxy = L.layerGroup({ pane: 'crownPane' });
            return this._state.crownProxy;
          },

          /**
           * Get or create crown land image layer (raster)
           */
          getImageLayer(CONFIG) {
            if (this._state.crownImage) return this._state.crownImage;
            
            this._state.crownImage = L.esri.dynamicMapLayer({
              url: CONFIG.SERVICES.CROWN_LAND,
              layers: [3], 
              opacity: 0.45, 
              format: 'png32', 
              transparent: true, 
              pane: 'crownPane'
            });
            return this._state.crownImage;
          },

          /**
           * Setup crown land staging behavior based on zoom levels
           */
          setupStaging(map, crownProxy, CONFIG) {
            const updateCrownStages = () => {
              const proxyOn = map.hasLayer(crownProxy);
              if (!proxyOn) {
                if (this._state.crownImgAttached && this._state.crownImage) {
                  crownProxy.removeLayer(this._state.crownImage);
                  this._state.crownImgAttached = false;
                }
                if (this._state.crownVecAttached && this._state.crownVector) {
                  crownProxy.removeLayer(this._state.crownVector);
                  this._state.crownVecAttached = false;
                }
                return;
              }
              const z = map.getZoom();
              const needImage = z >= CONFIG.CROWN_IMG_MIN_ZOOM && z < CONFIG.CROWN_VECT_MIN_ZOOM;
              const needVector = z >= CONFIG.CROWN_VECT_MIN_ZOOM;

              if (needImage) {
                if (!this._state.crownImage) this._state.crownImage = this.getImageLayer(CONFIG);
                if (!this._state.crownImgAttached) {
                  crownProxy.addLayer(this._state.crownImage);
                  this._state.crownImgAttached = true;
                }
              } else if (this._state.crownImgAttached) {
                crownProxy.removeLayer(this._state.crownImage);
                this._state.crownImgAttached = false;
              }

              if (needVector) {
                if (!this._state.crownVector) this._state.crownVector = this.getVectorLayer(CONFIG);
                if (!this._state.crownVecAttached) {
                  crownProxy.addLayer(this._state.crownVector);
                  this._state.crownVecAttached = true;
                }
              } else if (this._state.crownVecAttached) {
                crownProxy.removeLayer(this._state.crownVector);
                this._state.crownVecAttached = false;
              }
            };

            let crownZoomRaf = null;
            const debouncedUpdateCrown = () => {
              if (crownZoomRaf) cancelAnimationFrame(crownZoomRaf);
              crownZoomRaf = requestAnimationFrame(updateCrownStages);
            };

            map.on('zoomend', debouncedUpdateCrown);
            map.on('moveend', debouncedUpdateCrown);
            map.on('overlayadd', (e) => { if (e.layer === crownProxy) debouncedUpdateCrown(); });
            map.on('overlayremove', (e) => { if (e.layer === crownProxy) debouncedUpdateCrown(); });
          },

          /**
           * Get or create crown land vector layer
           */
          getVectorLayer(CONFIG) {
            if (this._state.crownVector) return this._state.crownVector;
            
            this._state.crownVector = L.esri.featureLayer({
              url: CONFIG.SERVICES.CROWN_LAND_VECTOR,
              pane: 'crownPane',
              fields: ['OBJECTID'], 
              precision: 3, 
              simplifyFactor: 1.2,
              renderer: L.canvas(), 
              smoothFactor: 2,
              style: () => ({ 
                color: '#065f46', 
                weight: 1.8, 
                fillColor: '#86efac', 
                fillOpacity: 0.28 
              })
            });
            return this._state.crownVector;
          },

          /**
           * Update crown land layers based on zoom level
           */
          updateStages(map, CONFIG) {
            const proxyOn = map.hasLayer(this._state.crownProxy);
            if (!proxyOn) {
              // If proxy is off, ensure both layers are detached
              if (this._state.crownImgAttached && this._state.crownImage) {
                map.removeLayer(this._state.crownImage);
                this._state.crownImgAttached = false;
              }
              if (this._state.crownVecAttached && this._state.crownVector) {
                map.removeLayer(this._state.crownVector);
                this._state.crownVecAttached = false;
              }
              return;
            }

            const z = map.getZoom();
            const needImage = z >= CONFIG.CROWN_LAND.IMG_MIN_ZOOM && z < CONFIG.CROWN_LAND.VECTOR_MIN_ZOOM;
            const needVector = z >= CONFIG.CROWN_LAND.VECTOR_MIN_ZOOM;

            // Manage image layer
            if (needImage) {
              if (!this._state.crownImgAttached) {
                this.getImageLayer(CONFIG).addTo(map);
                this._state.crownImgAttached = true;
              }
            } else if (this._state.crownImgAttached && this._state.crownImage) {
              map.removeLayer(this._state.crownImage);
              this._state.crownImgAttached = false;
            }

            // Manage vector layer
            if (needVector) {
              if (!this._state.crownVecAttached) {
                this.getVectorLayer(CONFIG).addTo(map);
                this._state.crownVecAttached = true;
              }
            } else if (this._state.crownVecAttached && this._state.crownVector) {
              map.removeLayer(this._state.crownVector);
              this._state.crownVecAttached = false;
            }
          },

          /**
           * Set up crown land event handlers
           */
          setupEventHandlers(map, CONFIG) {
            let crownZoomRaf = null;
            const debouncedUpdate = () => {
              if (crownZoomRaf) cancelAnimationFrame(crownZoomRaf);
              crownZoomRaf = requestAnimationFrame(() => this.updateStages(map, CONFIG));
            };

            map.on('zoomend', debouncedUpdate);
            map.on('moveend', debouncedUpdate);
            map.on('overlayadd', (e) => {
              if (e.layer === this._state.crownProxy) debouncedUpdate();
            });
            map.on('overlayremove', (e) => {
              if (e.layer === this._state.crownProxy) debouncedUpdate();
            });
          }
        },

        // ---- Fire Clustering Management ---------------------------------------
        fireClustering: {
          /**
           * Create fire cluster group with configuration
           */
          createClusterGroup(CONFIG, statusColor1, severityRank) {
            // Create standard cluster group first
            const clusterGroup = L.markerClusterGroup({
              maxClusterRadius: 35,  // Set clustering distance to 35px for optimal balance
              disableClusteringAtZoom: CONFIG.CLUSTERING.DISABLE_AT_ZOOM,
              spiderfyOnMaxZoom: CONFIG.CLUSTERING.SPIDERFY_ON_MAX,
              zoomToBoundsOnClick: CONFIG.CLUSTERING.ZOOM_TO_BOUNDS_ON_CLICK,
              showCoverageOnHover: CONFIG.CLUSTERING.SHOW_COVERAGE_ON_HOVER,
              pane: 'firesPane',
              clusterPane: 'firesPane'
            });

            // Remove the animationend event listener since we'll try a different approach
            clusterGroup.on('clusteringstart', function() {
            });
            
            clusterGroup.on('clusteringend', function() {
              
              // Wait a bit for clusters to be fully rendered, then reposition
              setTimeout(() => {
                this.eachLayer(function(layer) {
                  if (layer instanceof L.MarkerCluster) {
                    const markers = layer.getAllChildMarkers();
                    
                    if (markers.length > 1) {
                      let bestMarker = markers[0];
                      let bestScore = -1;
                      
                      for (const marker of markers) {
                        const severity = Number.isFinite(marker.options._severity) ? marker.options._severity : severityRank(marker.options._statusKey || 'extinguished');
                        const area = Number(marker.options._area) || 0;
                        const score = severity * 10 + Math.min(area / 1000, 1) * 5;
                        
                        if (score > bestScore) {
                          bestScore = score;
                          bestMarker = marker;
                        }
                      }
                      
                      // Force reposition the cluster
                      const bestPos = bestMarker.getLatLng();
                      const currentPos = layer.getLatLng();
                      
                      if (Math.abs(currentPos.lat - bestPos.lat) > 0.001 || Math.abs(currentPos.lng - bestPos.lng) > 0.001) {
                        layer._latlng = bestPos;
                        layer.update();
                      }
                    }
                  }
                }.bind(this));
              }, 100);
            });

            // Set up icon creation function
            clusterGroup.options.iconCreateFunction = (cluster) => {
              const markers = cluster.getAllChildMarkers();
              let worstSev = -2, worstKey = 'extinguished';
              
              // First pass: find the most severe status
              for (const m of markers) {
                const k = m.options._statusKey || 'extinguished';
                const sev = Number.isFinite(m.options._severity) ? m.options._severity : severityRank(k);
                if (sev > worstSev) { 
                  worstSev = sev; 
                  worstKey = k; 
                }
              }
              
              // Second pass: sum area only for markers matching the worst severity
              let worstArea = 0;
              for (const m of markers) {
                const k = m.options._statusKey || 'extinguished';
                const sev = Number.isFinite(m.options._severity) ? m.options._severity : severityRank(k);
                if (sev === worstSev) {
                  worstArea += Number(m.options._area) || 0;
                }
              }
              
              const ring = statusColor1(worstKey);
              const count = cluster.getChildCount();

              // Scale cluster icon by worst-severity area: 28px min → 52px max
              const sz = Math.round(28 + 24 * Math.min(Math.sqrt(worstArea) / Math.sqrt(5000), 1));
              const anchor = Math.round(sz / 2);
              const fontSize = Math.max(12, Math.round(sz * 0.5));
              
              return L.divIcon({
                className: 'fire-cluster-icon',
                html: `
                  <div style="position:relative;display:inline-grid;place-items:center">
                    <div class="marker-badge" style="--ring:${ring};width:${sz}px;height:${sz}px">
                      <i class="fa-solid fa-fire" style="font-size:${fontSize}px"></i>
                    </div>
                    <div style="position:absolute;bottom:-4px;right:-4px;background:var(--panel-strong);border:1px solid rgba(0,0,0,0.1);border-radius:999px;font:800 10px/1.1 Inter,system-ui,Arial;padding:2px 5px;box-shadow:0 2px 8px rgba(0,0,0,.18)">
                      ${count}
                    </div>
                  </div>`,
                iconSize: [sz, sz], 
                iconAnchor: [anchor, Math.round(anchor * 1.36)], 
                popupAnchor: [0, -Math.round(anchor * 1.07)]
              });
            };

            return clusterGroup;
          },

          /**
           * Apply fire filters to cluster group
           */
          applyFireFilter(fireClusters, activeFireMarkers, outFireMarkers, normFunction = null) {
            const cbs = document.querySelectorAll('.fire-filter-block input[type="checkbox"]');
            const enabled = new Set();
            
            cbs.forEach(cb => {
              if (cb.checked) {
                const status = cb.getAttribute('data-status');
                const normalizedStatus = normFunction ? normFunction(status) : status?.toLowerCase?.()?.replace(/\s+/g, ' ')?.trim() || '';
                enabled.add(normalizedStatus);
              }
            });

            fireClusters.clearLayers();
            
            // Add active fire markers if their status is enabled
            for (const m of activeFireMarkers) {
              if (enabled.has(m.options._statusKey)) {
                fireClusters.addLayer(m);
              }
            }
            
            // Add extinguished fire markers if enabled
            if (enabled.has('extinguished')) {
              for (const m of outFireMarkers) {
                fireClusters.addLayer(m);
              }
            }
          }
        },

        // ---- Conditional Layer Loading ----------------------------------------
        conditionalLoading: {
          /**
           * Load layers based on map bounds/viewport
           */
          loadVisibleLayers(map, layers, loadFunction) {
            const bounds = map.getBounds();
            layers.forEach(layer => {
              if (map.hasLayer(layer)) {
                loadFunction(layer, bounds);
              }
            });
          },

          /**
           * Debounced layer refresh on map move
           */
          createDebouncedRefresh(refreshFunction, delay = 100) {
            let timer = null;
            return () => {
              if (timer) cancelAnimationFrame(timer);
              timer = requestAnimationFrame(refreshFunction);
            };
          },

          /**
           * Set up conditional loading event handlers
           */
          setupConditionalHandlers(map, refreshFunction) {
            const debouncedRefresh = this.createDebouncedRefresh(refreshFunction);
            
            map.on('moveend', debouncedRefresh);
            map.on('overlayadd', (e) => {
              // Refresh when specific layers are added
              debouncedRefresh();
            });
            
            map.whenReady(debouncedRefresh);
            return debouncedRefresh;
          }
        },

        // ---- Label Management --------------------------------------------------
        labels: {
          /**
           * Toggle layer labels based on zoom level
           */
          updateLayerLabels(labelLayers, shouldShow) {
            labelLayers.forEach(layer => {
              const tooltip = layer.getTooltip();
              if (tooltip) {
                tooltip.setOpacity(shouldShow ? 1 : 0);
              }
            });
          },

          /**
           * Create zoom-based label updater
           */
          createZoomLabelUpdater(map, labelLayers, minZoom) {
            const updateLabels = () => {
              const show = map.getZoom() >= minZoom;
              this.updateLayerLabels(labelLayers, show);
            };
            
            map.on('zoomend', updateLabels);
            return updateLabels;
          }
        },

        // ---- Layer Creation Helpers -------------------------------------------
        creation: {
          /**
           * Create a standard layer group
           */
          createLayerGroup(pane) {
            return L.layerGroup({ pane });
          },

          /**
           * Create WMS layer with standard options
           */
          createWMSLayer(url, options = {}) {
            const defaultOptions = {
              format: 'image/png',
              transparent: true,
              version: '1.1.1'
            };
            return L.tileLayer.wms(url, { ...defaultOptions, ...options });
          },

          /**
           * Create ESRI feature layer with standard options
           */
          createESRIFeatureLayer(url, options = {}) {
            return L.esri.featureLayer({
              url,
              ...options
            });
          },

          /**
           * Create ESRI dynamic map layer
           */
          createESRIDynamicLayer(url, options = {}) {
            return L.esri.dynamicMapLayer({
              url,
              ...options
            });
          },

          /**
           * Create ESRI image map layer
           */
          createESRIImageLayer(url, options = {}) {
            return L.esri.imageMapLayer({
              url,
              ...options
            });
          }
        },

        // ---- Utility Functions ------------------------------------------------
        utils: {
          /**
           * Get all layers of a specific type from map
           */
          getLayersByType(map, type) {
            const layers = [];
            map.eachLayer(layer => {
              if (layer instanceof type) {
                layers.push(layer);
              }
            });
            return layers;
          },

          /**
           * Remove all layers of a specific type from map
           */
          removeLayersByType(map, type) {
            const layers = this.getLayersByType(map, type);
            layers.forEach(layer => map.removeLayer(layer));
            return layers.length;
          },

          /**
           * Get layer opacity
           */
          getLayerOpacity(layer) {
            return layer.options.opacity || 1;
          },

          /**
           * Set layer opacity with bounds checking
           */
          setLayerOpacity(layer, opacity) {
            const clampedOpacity = Math.max(0, Math.min(1, opacity));
            if (layer.setOpacity) {
              layer.setOpacity(clampedOpacity);
            } else if (layer.options) {
              layer.options.opacity = clampedOpacity;
            }
            return clampedOpacity;
          },

          /**
           * Bring layer to front if supported
           */
          bringToFront(layer) {
            if (layer.bringToFront) {
              layer.bringToFront();
              return true;
            }
            return false;
          },

          /**
           * Send layer to back if supported
           */
          bringToBack(layer) {
            if (layer.bringToBack) {
              layer.bringToBack();
              return true;
            }
            return false;
          }
        }
      };
      
      // ===========================================================================
      // SECTION 4: DATA LOADING MANAGER
      // ===========================================================================
      // IIFE module handling all external API fetching and local file loading.
      // Features:
      //   - Smart local file fetching with ERD folder awareness
      //   - Retry logic for unreliable endpoints
      //   - CWFIS WFS data loading
      //   - 511 data layer management (ferries, webcams, events, winter roads)
      //   - Event categorization and styling
      
      const DataLoadingManager = (() => {
        'use strict';

        // ---- Internal State ---------------------------------------------------
        let isInitialized = false;
        let loadingStates = {
          ferries: false,
          webcams: false,
          events: false,
          winterRoads: false,
          openSky: false
        };

        // ---- Utility Functions ------------------------------------------------

        /**
         * Smart local file fetcher with fallback attempts.
         * Routes ERD fire data to erd/ folder, tries .geojson/.json extensions.
         * @param {string} base - Base filename without extension
         * @returns {Promise<Object>} Parsed JSON data
         */
        async function fetchLocalAny(base) {
          // Map file basenames to their known folder + preferred extension.
          // './foo' and 'foo' are identical in browsers, so only list each path once.
          const FOLDERS = { erd: 'erd/', '511': '511/' };
          const erdFiles = new Set(['active_fires', 'out_fires', 'fire_locations', 'sums_table', 'GNBfireActSum']);
          const geojsonFirst = new Set(['active_fires', 'out_fires', 'fire_locations']);
          const files511 = new Set(['events', 'ferries', 'webcams', 'winterroads']);

          // Determine folder prefix and extension order
          const folder = erdFiles.has(base) ? FOLDERS.erd : files511.has(base) ? FOLDERS['511'] : '';
          const exts = geojsonFirst.has(base) ? ['.geojson', '.json'] : ['.json', '.geojson'];

          // Build candidate URLs: folder/base.ext → base.ext (3 paths × 2 extensions = 6 max)
          const attempts = [];
          for (const ext of exts) {
            if (folder) attempts.push(`${folder}${base}${ext}`);
            attempts.push(`${base}${ext}`);
            attempts.push(`data/${base}${ext}`);
          }

          for (const url of attempts) {
            try {
              const r = await fetch(url);
              if (r.ok) return await r.json();
            } catch { /* next candidate */ }
          }
          return null;
        }

        /**
         * Generic API fetch with error handling
         */
        async function fetchWithRetry(url, options = {}, retries = 2) {
          for (let i = 0; i <= retries; i++) {
            try {
              const response = await fetch(url, { cache: 'no-store', ...options });
              if (response.ok) {
                return await response.json();
              }
              throw new Error(`HTTP ${response.status}: ${response.statusText}`);
            } catch (error) {
              if (i === retries) {
                console.warn(`Failed to fetch ${url} after ${retries + 1} attempts:`, error);
                throw error;
              }
              // Wait before retry
              await new Promise(resolve => setTimeout(resolve, 1000 * (i + 1)));
            }
          }
        }

        // ---- Icon Creation Functions ------------------------------------------

        /**
         * Create ferry terminal icon using Font Awesome styling
         */
        function createFerryIcon(color = '#27ae60') {
          return L.divIcon({
            className: 'ferry-badge-icon',
            html: `<div class="marker-badge" style="--ring:${color}"><i class="fa-solid fa-ferry"></i></div>`,
            iconSize: [38, 38],
            iconAnchor: [19, 26],
            popupAnchor: [0, -22]
          });
        }

        /**
         * Create webcam icon using Font Awesome styling
         */
        function createWebcamIcon(color = '#1f6feb') {
          return L.divIcon({
            className: 'webcam-badge-icon',
            html: `<div class="marker-badge" style="--ring:${color}"><i class="fa-solid fa-camera"></i></div>`,
            iconSize: [38, 38],
            iconAnchor: [19, 26],
            popupAnchor: [0, -22]
          });
        }

        /**
         * Create Font Awesome icon for road events using square markers
         */
        function createEventIcon(event) {
          const startDate = event.StartDate ? event.StartDate * 1000 : null; // Convert to milliseconds
          const color = getColorForType(event.EventType, event.EventSubType, event.IsFullClosure, startDate);
          const severity = event.Severity || 'None';
          const severityStyle = SEVERITY_STYLES[severity] || SEVERITY_STYLES.default;
          
          // Choose appropriate Font Awesome icon based on event category
          const getIconClass = () => {
            const category = getEventCategory(event.EventType, event.EventSubType, startDate);
            
            // Skip null categories (incidents and flooding are excluded)
            if (category === null) return 'fa-solid fa-road';
            
            // All closures (current and future) use prohibition sign
            if (category === 'closures' || category === 'futureClosures') {
              return 'fa-solid fa-ban';
            }
            
            // Construction (current and future) uses construction pylon
            if (category === 'construction' || category === 'futureConstruction') {
              return 'fa-solid fa-person-digging';
            }
            
            // Default road icon
            return 'fa-solid fa-road';
          };
          
          const iconClass = getIconClass();
          const size = 28; // Match fire marker size for consistency
          const weight = event.IsFullClosure ? 3 : 2; // Only full closures get thicker border
          
          return L.divIcon({
            className: 'event-badge-icon',
            html: `<div class="event-marker-square" style="--color:${color}; --size:${size}px; --weight:${weight}px;"><i class="${iconClass}"></i></div>`,
            iconSize: [size + 10, size + 10], // Add padding like fire markers
            iconAnchor: [(size + 10) / 2, (size + 10) / 2],
            popupAnchor: [0, -(size / 2 + 5)]
          });
        }

        /**
         * Get severity ranking for clustering (higher = more severe)
         */
        function getEventSeverityRank(event) {
          // Full closures are always most severe
          if (event.IsFullClosure) return 100;
          
          // Then by event type severity
          if (event.EventType === 'accidentsAndIncidents') return 90;
          if (event.EventType === 'closures') return 80;
          if (event.Severity === 'Major') return 70;
          if (event.Severity === 'Minor') return 60;
          if (event.EventType === 'roadwork' || event.EventType === 'construction') return 50;
          
          return 40; // Default for restrictions and other
        }

        // ---- Color Mapping Functions ------------------------------------------

        /**
         * Get status color for ferry/transport services
         */
        function getStatusColor(status) {
          if (!status) return '#27ae60'; // default green
          
          const statusLower = status.toLowerCase();
          
          // Red for out of service conditions
          if (statusLower.includes('cancelled') || 
              statusLower.includes('suspended') || 
              statusLower.includes('out of service') ||
              statusLower.includes('closed') ||
              statusLower.includes('not operating') ||
              statusLower.includes('terminated')) {
            return '#e74c3c'; // red
          }
          
          // Green for in service conditions
          if (statusLower.includes('operational') || 
              statusLower.includes('running') || 
              statusLower.includes('in service') ||
              statusLower.includes('active') ||
              statusLower.includes('normal') ||
              statusLower.includes('on schedule')) {
            return '#27ae60'; // green
          }
          
          // Yellow for everything else (delays, maintenance, limited service, etc.)
          return '#f1c40f'; // yellow
        }

        /**
         * Road event type colors - updated for consistent red/blue scheme
         */
        const POINT_COLORS = {
          // Current/Active Events
          closures: '#dc2626',           // red - current road closures
          futureClosures: '#2563eb',     // blue - future road closures
          incidents: '#dc2626',          // red - accidents & incidents
          accidentsAndIncidents: '#dc2626', // red - active incidents (exact match)
          emergency: '#dc2626',          // red - emergency situations
          
          // Construction & Work
          construction: '#ea580c',       // orange - current construction
          futureConstruction: '#2563eb', // blue - future construction
          roadwork: '#ea580c',           // orange - current roadwork (alias)
          maintenance: '#0369a1',        // dark blue - maintenance work
          
          // Flooding
          flooding: '#0891b2',           // cyan - flooding/washouts
          
          // Restrictions & Traffic (amber/yellow family)
          restrictions: '#d97706',       // dark amber - vehicle restrictions
          traffic: '#f59e0b',           // amber - traffic issues
          
          // Weather & Conditions (purple family)
          weather: '#7c3aed',           // violet - weather related
          seasonal: '#8b5cf6',          // purple - seasonal conditions
          
          // Events & Advisories (green/teal family)
          event: '#0d9488',             // teal - special events
          advisory: '#059669',          // emerald - advisories
          
          // Detours & Routes (brown family)
          detour: '#7c2d12',           // brown - detour routes
          alternateRoute: '#a16207',    // yellow-brown - alternate routes
          
          // Default
          other: '#1f6feb',            // blue - other/info
          default: '#6b7280'           // gray - fallback
        };

        /**
         * Aircraft callsign whitelist
         */
        const WHITELIST_CALLSIGNS = new Set([
          'CFPXD','CFFIF','CFFPL','CFIRS','CFPXN','CFPXR','CFPXW','CFPXY','CFPXZ','CFZPV',
          'CGFPI','CGFPL','CGFPZ','CGJJK','CGMGZ','CGNTM','CGOSX','CGRIK','CGUHK','CGUSZ','CGZRH','CGZUE'
        ]);

        /**
         * Severity-based styling adjustments
         */
        const SEVERITY_STYLES = {
          'Major': { radius: 8, weight: 3, opacity: 1.0 },
          'Minor': { radius: 6, weight: 2, opacity: 0.9 },
          'None': { radius: 5, weight: 1, opacity: 0.8 },
          'default': { radius: 5, weight: 1, opacity: 0.8 }
        };

        /**
         * Winter road condition colors
         */
        const WINTER_COLORS = {
          'Bare Dry': '#2ecc71',
          'Bare Wet': '#3498db',
          'Slushy': '#8e44ad',
          'Snow Covered': '#e67e22',
          'Compacted Snow': '#d35400',
          'Ice Covered': '#e74c3c',
          'Partly Covered': '#f1c40f',
          'Closed': '#7f8c8d',
          'Unknown': '#95a5a6'
        };

        /**
         * Categorize event by type for the 5 specific subcategories
         */
        function getEventCategory(type, subType = '', startDate = null) {
          if (!type) return null; // Don't process events without type
          
          const t = type.toLowerCase();
          const st = (subType || '').toLowerCase();
          
          // Determine if this is a future event - check if start date is in the future
          // Convert startDate to milliseconds if it's in seconds
          const startTime = startDate ? (startDate < 9999999999 ? startDate * 1000 : startDate) : null;
          const isFuture = startTime && startTime > Date.now();
          
          // EXCLUDED: Flooding - washouts and flood-related events (no longer displayed)
          if (t.includes('flood') || st.includes('flood') || 
              st.includes('washout') || t.includes('washout') ||
              st.includes('bridge out')) {
            return null; // Don't display flooding events
          }
          
          // EXCLUDED: Incidents - accidents, emergencies, traffic incidents (no longer displayed)
          if (t === 'accidentsandincidents' || t.includes('incident') || 
              t.includes('accident') || t.includes('emergency')) {
            return null; // Don't display incident events
          }
          
          // Closures - road closures, bridge closures, breakups, etc.
          if (t === 'closures' || t.includes('closure') || t.includes('closed') ||
              st.includes('bridge repair') || st.includes('road breakup') ||
              st.includes('breakup') || st.includes('bridge restrictions') ||
              st.includes('traffic flow restriction')) {
            return isFuture ? 'futureClosures' : 'closures';
          }
          
          // Construction & Roadwork - repairs, paving, construction, etc.
          if (t === 'roadwork' || t.includes('construction') || t.includes('roadwork') ||
              st.includes('construction') || st.includes('paving') || 
              st.includes('repair') || st.includes('restrictions') ||
              st.includes('grading') || st.includes('patching') ||
              st.includes('inspection') || st.includes('maintenance') ||
              st.includes('gathering') || st.includes('parade') ||
              st.includes('festival') || st.includes('weight restrictions')) {
            return isFuture ? 'futureConstruction' : 'construction';
          }
          
          // Default to construction for unknown roadwork-related events
          if (t.includes('road') || t.includes('bridge') || t.includes('highway')) {
            return isFuture ? 'futureConstruction' : 'construction';
          }
          
          // Final fallback - return null to skip unknown events
          return null;
        }

        /**
         * Get color for event/road type with enhanced logic
         */
        function getColorForType(type, subType = '', isFullClosure = false, startDate = null) {
          if (!type) return POINT_COLORS.default;
          
          // Use category-based logic for consistent colors
          const category = getEventCategory(type, subType, startDate);
          
          // Map categories to colors
          if (category === 'closures') return POINT_COLORS.closures;
          if (category === 'futureClosures') return POINT_COLORS.futureClosures;
          if (category === 'construction') return POINT_COLORS.construction;
          if (category === 'futureConstruction') return POINT_COLORS.futureConstruction;
          
          // Fallback to old logic for any unmapped types
          const t = type.toLowerCase();
          const st = (subType || '').toLowerCase();
          
          if (t.includes('restriction') || st.includes('restriction')) return POINT_COLORS.restrictions;
          if (t.includes('maintenance') || st.includes('maintenance')) return POINT_COLORS.maintenance;
          if (t.includes('weather') || st.includes('weather')) return POINT_COLORS.weather;
          if (t.includes('seasonal') || st.includes('seasonal')) return POINT_COLORS.seasonal;
          if (t.includes('emergency') || st.includes('emergency')) return POINT_COLORS.emergency;
          if (t.includes('event') || st.includes('event')) return POINT_COLORS.event;
          if (t.includes('advisory') || st.includes('advisory')) return POINT_COLORS.advisory;
          if (t.includes('detour') || st.includes('detour')) return POINT_COLORS.detour;
          if (t.includes('alternate') || st.includes('alternate')) return POINT_COLORS.alternateRoute;
          if (t.includes('traffic') || st.includes('traffic')) return POINT_COLORS.traffic;
          
          return POINT_COLORS.other;
        }

        /**
         * Get styling based on severity and closure type
         */
        function getEventStyle(event) {
          const baseColor = getColorForType(event.EventType, event.EventSubType, event.IsFullClosure);
          const severity = event.Severity || 'None';
          const severityStyle = SEVERITY_STYLES[severity] || SEVERITY_STYLES.default;
          
          return {
            radius: severityStyle.radius,
            color: '#374151', // dark gray border
            weight: severityStyle.weight,
            fillColor: baseColor,
            fillOpacity: severityStyle.opacity
          };
        }

        /**
         * Get color for winter road condition
         */
        function getWinterRoadColor(condition) {
          return WINTER_COLORS[condition] || WINTER_COLORS.Unknown;
        }

        // ---- Data Processing Helpers ------------------------------------------

        /**
         * Convert epoch timestamp to local time string
         */
        function epochToLocal(sec) {
          if (!sec) return 'Unknown';
          try {
            return new Date(sec * 1000).toLocaleString();
          } catch {
            return 'Invalid Date';
          }
        }

        // ---- CWFIS Services ---------------------------------------------------

        /**
         * Build CWFIS WFS URL for hotspot data
         */
        function buildCwfisWfsUrl(typeName, bounds, mapInstance) {
          const b = bounds || (mapInstance ? mapInstance.getBounds() : null);
          if (!b) {
            console.warn('No bounds provided and no map instance available for CWFIS URL');
            return null;
          }
          const minx = b.getWest(), miny = b.getSouth(), maxx = b.getEast(), maxy = b.getNorth();
          const params = new URLSearchParams({
            service: 'WFS', 
            version: '1.0.0', 
            request: 'GetFeature',
            typeName, 
            srsName: 'EPSG:4326',
            bbox: `${minx},${miny},${maxx},${maxy},EPSG:4326`,
            outputFormat: 'application/json'
          });
          return `${CONFIG.SERVICES.CWFIS_WFS}?${params.toString()}`;
        }

        /**
         * Load CWFIS hotspot data
         */
        async function loadCwfisData(layer, typeName, mapInstance) {
          try {
            const url = buildCwfisWfsUrl(typeName, null, mapInstance);
            if (!url) return null;
            const data = await fetchWithRetry(url);
            if (data && layer) {
              layer.clearLayers();
              layer.addData(data);
            }
            return data;
          } catch (err) {
            console.warn('CWFIS WFS load failed:', err);
            return null;
          }
        }

        /**
         * Refresh visible CWFIS layers
         */
        function refreshVisibleCwfis(cwfis24Layer, cwfis7Layer, mapInstance) {
          if (!mapInstance) return;
          if (mapInstance.hasLayer(cwfis24Layer)) loadCwfisData(cwfis24Layer, 'public:hotspots_last24hrs', mapInstance);
          if (mapInstance.hasLayer(cwfis7Layer)) loadCwfisData(cwfis7Layer, 'public:hotspots_last7days', mapInstance);
        }

        // ---- Local File Loading -----------------------------------------------

        /**
         * Load benchmarks data
         */
        async function loadSumsBenchmarks() {
          try {
            const data = await fetchLocalAny('GNBfireActSum');
            return data;
          } catch (error) {
            console.warn('Failed to load benchmarks data:', error);
            return null;
          }
        }

        // ---- New Brunswick 511 Services ---------------------------------------

        /**
         * Load ferry terminal data
         */
        async function loadFerries(ferriesLayer) {
          if (loadingStates.ferries) return;
          loadingStates.ferries = true;

          try {
            const data = await fetchLocalAny('ferries');
            if (!data || !Array.isArray(data) || !ferriesLayer) return;

            ferriesLayer.clearLayers();
            
            data.forEach(ferry => {
              if (!ferry.Latitude || !ferry.Longitude) return;
              
              const status = ferry.Status || 'Unknown';
              const color = getStatusColor(status);
              
              // Get severity for clustering (0=green, 1=yellow, 2=red)
              let severity = 0; // default green
              const statusLower = status.toLowerCase();
              
              if (statusLower.includes('cancelled') || 
                  statusLower.includes('suspended') || 
                  statusLower.includes('out of service') ||
                  statusLower.includes('closed') ||
                  statusLower.includes('not operating') ||
                  statusLower.includes('terminated')) {
                severity = 2; // red
              } else if (!(statusLower.includes('operational') || 
                          statusLower.includes('running') || 
                          statusLower.includes('in service') ||
                          statusLower.includes('active') ||
                          statusLower.includes('normal') ||
                          statusLower.includes('on schedule'))) {
                severity = 1; // yellow for anything else (delays, maintenance, etc.)
              }
              
              // Use the standardized ferry icon function
              const icon = createFerryIcon(color);
              
              const popupContent = `
                <div class="popup-header" style="font-size:16px;font-weight:700;color:#333;margin-bottom:8px;padding-bottom:4px;border-bottom:1px solid #eee">${ferry.Name || 'Ferry Terminal'}</div>
                <div class="popup-body" style="font-size:13px;line-height:1.4">
                  <div style="margin-bottom:4px"><b>Status:</b> ${status}</div>
                  ${ferry.Route ? `<div style="margin-bottom:4px"><b>Route:</b> ${ferry.Route}</div>` : ''}
                  ${ferry.Location ? `<div style="margin-bottom:4px"><b>Location:</b> ${ferry.Location}</div>` : ''}
                  ${ferry.Area ? `<div style="margin-bottom:4px"><b>Area:</b> ${ferry.Area}</div>` : ''}
                  ${ferry.Delays && ferry.Delays !== 'None' ? `<div style="margin-bottom:4px"><b>Delays:</b> ${ferry.Delays}</div>` : ''}
                  ${ferry.ServiceDisruption && ferry.ServiceDisruption !== 'None' ? `<div style="margin-bottom:4px"><b>Service:</b> ${ferry.ServiceDisruption}</div>` : ''}
                  ${ferry.Schedule ? `<div style="margin-bottom:4px"><b>Schedule:</b> ${ferry.Schedule}</div>` : ''}
                  ${ferry.LastUpdated ? `<div style="margin-bottom:8px;font-size:12px;color:#555;font-weight:600">Updated by DTI: ${epochToLocal(ferry.LastUpdated)}</div>` : ''}
                  ${ferry.downloaded_at ? `<div style="font-size:9px;color:#aaa;font-style:italic">Downloaded from DTI: ${new Date(ferry.downloaded_at).toLocaleString()}</div>` : ''}
                </div>
              `;
              
              const marker = L.marker([ferry.Latitude, ferry.Longitude], { 
                icon,
                _fSeverity: severity
              })
                .bindPopup(popupContent);
                
              ferriesLayer.addLayer(marker);
            });

          } catch (error) {
            console.warn('Failed to load ferries:', error);
          } finally {
            loadingStates.ferries = false;
          }
        }

        /**
         * Load road events data
         */
        async function loadEvents(eventsPointLayer, eventsLineLayer, eventsDetourLayer) {
          if (loadingStates.events) return;
          loadingStates.events = true;

          try {
            const data = await fetchLocalAny('events');
            if (!data || !Array.isArray(data)) return;

            // Clear all event layers
            if (eventsPointLayer) eventsPointLayer.clearLayers();
            if (eventsLineLayer) eventsLineLayer.clearLayers();
            if (eventsDetourLayer) eventsDetourLayer.clearLayers();
            
            data.forEach(event => {
              const eventType = event.EventType || 'other';
              const color = getColorForType(eventType);
              
              const popupContent = `
                <div class="popup-header">🚧 ${event.EventType || 'Road Event'}</div>
                <div class="popup-body">
                  <p><strong>Description:</strong> ${event.Description || 'N/A'}</p>
                  <p><strong>Location:</strong> ${event.LocationDescription || 'N/A'}</p>
                  <p><strong>Roadway:</strong> ${event.RoadwayName || 'N/A'}</p>
                  ${event.StartDate ? `<p><strong>Start:</strong> ${epochToLocal(event.StartDate)}</p>` : ''}
                  ${event.EndDate ? `<p><strong>End:</strong> ${epochToLocal(event.EndDate)}</p>` : ''}
                  ${event.LastUpdated ? `<p><small>Updated: ${epochToLocal(event.LastUpdated)}</small></p>` : ''}
                </div>
              `;

              // Handle different geometry types
              if (event.Latitude && event.Longitude && eventsPointLayer) {
                // Point event
                const icon = L.divIcon({
                  html: `<div style="background:${color};width:10px;height:10px;border-radius:50%;border:2px solid white;box-shadow:0 2px 4px rgba(0,0,0,0.3);"></div>`,
                  className: '',
                  iconSize: [14, 14],
                  iconAnchor: [7, 7]
                });
                
                L.marker([event.Latitude, event.Longitude], { icon })
                  .bindPopup(popupContent)
                  .addTo(eventsPointLayer);
              } else if (event.EncodedPolyline && eventsLineLayer) {
                // Line event (using polyline encoding)
                try {
                  const decoded = polyline.decode(event.EncodedPolyline);
                  L.polyline(decoded, { color, weight: 4, opacity: 0.8 })
                    .bindPopup(popupContent)
                    .addTo(eventsLineLayer);
                } catch (err) {
                  console.warn('Failed to decode polyline for event:', event.Id, err);
                }
              }
            });

          } catch (error) {
            console.warn('Failed to load events:', error);
          } finally {
            loadingStates.events = false;
          }
        }

        /**
         * Load winter road conditions data
         */
        async function loadWinterRoads(winterLayer) {
          if (loadingStates.winterRoads) return;
          loadingStates.winterRoads = true;

          try {
            const data = await fetchLocalAny('winterroads');
            if (!data || !Array.isArray(data) || !winterLayer) return;

            winterLayer.clearLayers();
            
            data.forEach(road => {
              if (!road.EncodedPolyline) return;
              
              const condition = road['Primary Condition'] || 'Unknown';
              const color = getWinterRoadColor(condition);
              
              // Get status color for winter road condition
              const getConditionColor = (cond) => {
                const conditionColors = {
                  'Bare Dry': '#22c55e',
                  'Bare Wet': '#3b82f6', 
                  'Snow Covered': '#f59e0b',
                  'Ice Covered': '#ef4444',
                  'Slush': '#8b5cf6'
                };
                return conditionColors[cond] || '#6b7280';
              };

              const conditionColor = getConditionColor(condition);
              
              const popupContent = `
                <div style="width:260px;max-width:90vw;overflow-wrap:break-word">
                  <div style="font-size:15px;font-weight:700;color:#333;margin-bottom:6px;padding-bottom:3px;border-bottom:1px solid #eee">
                    ${road.RoadwayName || 'Highway'}
                  </div>
                  <div style="font-size:12px;line-height:1.3">
                    <div style="margin-bottom:6px">
                      <span style="display:inline-flex;align-items:center;gap:4px;padding:3px 6px;border-radius:10px;background:#f8f9fa;border:1px solid #dee2e6;font-weight:600;font-size:11px">
                        <span style="background:${conditionColor};width:6px;height:6px;border-radius:50%;display:inline-block"></span>${condition}
                      </span>
                    </div>
                    
                    ${road.LocationDescription ? `
                      <div style="margin:6px 0;padding:6px;background:#fff;border:1px solid #e9ecef;border-radius:4px">
                        <div style="word-wrap:break-word"><strong>Route:</strong> ${road.LocationDescription}</div>
                      </div>
                    ` : ''}
                    
                    ${road.Visibility && road.Visibility !== 'N/A' ? `
                      <div style="margin:6px 0;padding:6px;background:#f8f9fa;border:1px solid #e9ecef;border-radius:4px">
                        <div><strong>Visibility:</strong> ${road.Visibility}</div>
                        ${road.AreaName ? `<div><strong>Area:</strong> ${road.AreaName}</div>` : ''}
                      </div>
                    ` : ''}
                    
                    ${road.LastUpdated ? `
                      <div style="margin:6px 0;padding:6px;background:#f8f9fa;border:1px solid #e9ecef;border-radius:4px;font-size:11px;line-height:1.4">
                        <div><strong>Updated:</strong> ${epochToLocal(road.LastUpdated)}</div>
                      </div>
                    ` : ''}
                    
                    ${road.downloaded_at ? `
                      <div style="margin-top:6px;padding:4px 6px;background-color:#f1f5f9;border-radius:3px;font-size:10px;color:#64748b;text-align:center;font-style:italic">
                        Downloaded from DTI: ${new Date(road.downloaded_at).toLocaleString()}
                      </div>
                    ` : ''}
                  </div>
                </div>
              `;

              try {
                const decoded = polyline.decode(road.EncodedPolyline);
                
                // Create a separate layer group for each segment to prevent auto-connecting
                const segmentGroup = L.layerGroup();
                
                L.polyline(decoded, { 
                  color, 
                  weight: 4, 
                  opacity: 0.8,
                  lineCap: 'butt',
                  lineJoin: 'miter',
                  fill: false,
                  interactive: true,
                  className: `winter-road-segment-${road.Id}`
                })
                  .bindPopup(popupContent)
                  .addTo(segmentGroup);
                
                segmentGroup.addTo(winterLayer);
              } catch (err) {
                console.warn('Failed to decode polyline for winter road:', road.Id, err);
              }
            });

          } catch (error) {
            console.warn('Failed to load winter roads:', error);
          } finally {
            loadingStates.winterRoads = false;
          }
        }

        // ---- Aviation Services ------------------------------------------------

        /**
         * Load OpenSky aircraft data
         */
        async function loadOpenSkyData(aircraftLayer) {
          if (loadingStates.openSky) return;
          loadingStates.openSky = true;

          try {
            const bounds = CONFIG.NB_BOUNDS;
            const url = `${CONFIG.SERVICES.OPEN_SKY_URL}?lamin=${bounds[0][0]}&lomin=${bounds[0][1]}&lamax=${bounds[1][0]}&lomax=${bounds[1][1]}`;
            
            const data = await fetchWithRetry(url);
            if (!data || !data.states || !aircraftLayer) return;

            aircraftLayer.clearLayers();

            data.states.forEach(state => {
              const [icao24, callsign, origin_country, time_position, last_contact, longitude, latitude, baro_altitude, on_ground, velocity, true_track, vertical_rate, sensors, geo_altitude, squawk, spi, position_source] = state;
              
              if (!latitude || !longitude || on_ground) return;

              const icon = L.divIcon({
                html: `<div style="background:#ff6b35;width:8px;height:8px;border-radius:50%;border:1px solid white;box-shadow:0 1px 2px rgba(0,0,0,0.3);"></div>`,
                className: '',
                iconSize: [10, 10],
                iconAnchor: [5, 5]
              });

              const popupContent = `
                <div class="popup-header">✈️ ${callsign?.trim() || 'Aircraft'}</div>
                <div class="popup-body">
                  <p><strong>ICAO24:</strong> ${icao24}</p>
                  <p><strong>Country:</strong> ${origin_country}</p>
                  <p><strong>Altitude:</strong> ${baro_altitude ? Math.round(baro_altitude * 3.28084) + ' ft' : 'N/A'}</p>
                  <p><strong>Speed:</strong> ${velocity ? Math.round(velocity * 1.94384) + ' kts' : 'N/A'}</p>
                  <p><strong>Heading:</strong> ${true_track ? Math.round(true_track) + '°' : 'N/A'}</p>
                  <p><small>Last Contact: ${last_contact ? new Date(last_contact * 1000).toLocaleTimeString() : 'N/A'}</small></p>
                </div>
              `;

              L.marker([latitude, longitude], { icon })
                .bindPopup(popupContent)
                .addTo(aircraftLayer);
            });

          } catch (error) {
            console.warn('Failed to load aircraft data:', error);
          } finally {
            loadingStates.openSky = false;
          }
        }

        // ---- Initialization ---------------------------------------------------

        /**
         * Initialize the Data Loading Manager
         */
        function initialize() {
          if (isInitialized) return;
          isInitialized = true;
        }

        /**
         * Get current loading states
         */
        function getLoadingStates() {
          return { ...loadingStates };
        }

        /**
         * Reset loading state for a specific service
         */
        function resetLoadingState(service) {
          if (service in loadingStates) {
            loadingStates[service] = false;
          }
        }

        // ---- Public API -------------------------------------------------------

        return {
          // Initialization
          initialize,
          getLoadingStates,
          resetLoadingState,

          // Local file loading
          fetchLocalAny,
          loadSumsBenchmarks,

          // CWFIS services
          buildCwfisWfsUrl,
          loadCwfisData,
          refreshVisibleCwfis,

          // New Brunswick 511 services
          loadFerries,
          loadEvents,
          loadWinterRoads,

          // Aviation services
          loadOpenSkyData,

          // Icon creation
          createFerryIcon,
          createWebcamIcon,
          createEventIcon,
          getEventSeverityRank,

          // Color utilities
          getStatusColor,
          getColorForType,
          getEventCategory,
          getEventStyle,
          getWinterRoadColor,
          POINT_COLORS,
          WINTER_COLORS,

          // Utility functions
          epochToLocal,
          fetchWithRetry,
          WHITELIST_CALLSIGNS
        };
      })();
      
      // ===========================================================================
      // SECTION 5: FIRE DATA MANAGER
      // ===========================================================================
      // IIFE module for all fire-related data processing:
      //   - Fire status colors and severity ranking
      //   - Property extraction (size, ID, name, dates)
      //   - Marker creation with proper popup content
      //   - GNB activity data integration (resources deployed)
      //   - ERD fire locations data (cause information)
      //   - Fire statistics and filtering
      //   - Cause analysis (natural vs human)
      
      const FireDataManager = (() => {
        'use strict';

        // Import utilities
        const { norm, fmtDateTime, escHTML, ATLANTIC_TZ, sameYMD, ymdInTz } = window.NBFireMapUtils;

        // ---- Internal State & Storage ----------------------------------------
        const fireStore = new Map();
        
        // GNB Fire Activity Summary data store
        let gnbFireActivityData = null;
        
        // Store the full GNB data including metadata
        let gnbFullData = null;
        
        // ERD Fire Locations data store for fire cause information
        let erdFireLocationsData = null;
        // Load GNB fire activity data
        async function loadGNBFireActivityData() {
          if (gnbFireActivityData !== null) return gnbFireActivityData;
          try {
            const data = await fetchLocalAny('GNBfireActSum');
            gnbFullData = data; // Store full data for timestamp access
            gnbFireActivityData = data?.tables?.[0]?.rows || [];
            return gnbFireActivityData;
          } catch (error) {
            console.warn('Failed to load GNB fire activity data:', error);
            gnbFireActivityData = [];
            gnbFullData = null;
            return [];
          }
        }
        
        // Load ERD fire locations data for fire cause information
        async function loadERDFireLocationsData() {
          if (erdFireLocationsData !== null) return erdFireLocationsData;
          try {
            const data = await fetchLocalAny('fire_locations');
            // Create a map for quick lookups by FIELD_AGENCY_FIRE_ID
            erdFireLocationsData = new Map();
            if (data?.features && Array.isArray(data.features)) {
              data.features.forEach(feature => {
                const props = feature.properties;
                if (props?.FIELD_AGENCY_FIRE_ID) {
                  erdFireLocationsData.set(props.FIELD_AGENCY_FIRE_ID, props);
                }
              });
            }
            return erdFireLocationsData;
          } catch (error) {
            console.warn('Failed to load ERD fire locations data:', error);
            erdFireLocationsData = new Map();
            return erdFireLocationsData;
          }
        }
        
        // Match fire with GNB activity data
        function findGNBFireActivity(fireProps) {
          if (!gnbFireActivityData || !Array.isArray(gnbFireActivityData)) return null;
          
          const fireNumber = fireProps?.FIRE_NUMBER_SHORT || fireProps?.FIRE_NUMBER || fireProps?.FIRE_ID || fireProps?.ID;
          const fireName = fireProps?.FIRE_NAME || fireProps?.NAME;
          
          if (!fireNumber && !fireName) return null;
          
          // Try to match by fire number first (most reliable)
          if (fireNumber) {
            const match = gnbFireActivityData.find(row => 
              row.Number && row.Number.toString() === fireNumber.toString()
            );
            if (match) return match;
          }
          
          // Try to match by fire name if no number match
          if (fireName && fireName !== 'Unnamed Fire') {
            const match = gnbFireActivityData.find(row => 
              row['Fire Name'] && row['Fire Name'].toLowerCase().includes(fireName.toLowerCase())
            );
            if (match) return match;
          }
          
          return null;
        }
        
        // Match fire with ERD fire locations data to get fire cause
        function findERDFireLocation(fireProps) {
          if (!erdFireLocationsData || erdFireLocationsData.size === 0) return null;
          
          const objectId = fireProps?.OBJECTID || fireProps?.ID;
          
          if (!objectId) return null;
          
          // Try to match by OBJECTID = FIELD_AGENCY_FIRE_ID
          return erdFireLocationsData.get(objectId) || null;
        }
        
        // Remove French translation and (Final) designations for clean display
        function cleanFireCause(cause) {
          if (!cause || typeof cause !== 'string') return null;
          
          // Remove leading/trailing whitespace
          const cleaned = cause.trim();
          
          // Return null if empty or just contains "/"
          if (!cleaned || cleaned === '/' || cleaned === ' / ') return null;
          
          // Remove French translation (everything after and including " / ")
          let englishOnly = cleaned.split(' / ')[0].trim();
          
          // Remove (Final) designation from the cause
          englishOnly = englishOnly.replace(/\s*\(Final\)\s*$/i, '').trim();
          
          return englishOnly || null;
        }
        
        // ---- Fire Status & Color Management -----------------------------------
        
        /**
         * Get CSS custom property value
         */
        function cssVar(name) {
          return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
        }

        /**
         * Fire status colors mapped from CSS variables.
         * All properties are read from a single getComputedStyle call to avoid
         * multiple forced style recalculations.
         */
        const COLORS = (() => {
          const s = getComputedStyle(document.documentElement);
          const v = (n) => s.getPropertyValue(n).trim();
          return {
            oc: v('--oc'),
            mon: v('--mon'),
            cont: v('--cont'),
            uc: v('--uc'),
            pat: v('--pat'),
            perimeter: v('--perimeter'),
            boundary: v('--boundary'),
            modis: v('--modis'),
          };
        })();

        /**
         * Fire status configuration with colors and severity rankings
         */
        const STATUS = new Map([
          ['out of control', { color: COLORS.oc,  sev: 4 }],
          ['being monitored',{ color: COLORS.mon, sev: 3 }],
          ['contained',      { color: COLORS.cont, sev: 2 }],
          ['under control',  { color: COLORS.uc,   sev: 1 }],
          ['being patrolled',{ color: COLORS.pat,  sev: 0 }],
          ['extinguished',   { color: '#0000FF',   sev: -1 }],
        ]);

        /**
         * Get status color for a fire status
         */
        const getStatusColor = (status) => STATUS.get(norm(status))?.color ?? '#0000FF';
        
        /**
         * Get severity ranking for a fire status (higher = more severe)
         */
        const getSeverityRank = (status) => STATUS.get(norm(status))?.sev ?? -1;

        // ---- Property Extraction Helpers --------------------------------------

        /**
         * Clamp number to 0-100 range for percentages
         */
        const clamp01 = (n) => Math.max(0, Math.min(100, n));

        /**
         * Parse maybe number from string or number
         */
        const parseMaybeNumber = (v) => { 
          if (v == null) return null; 
          const n = Number(v); 
          if (Number.isFinite(n)) return n; 
          const m = String(v).match(/-?\d+(\.\d+)?/); 
          return m ? Number(m[0]) : null; 
        };

        /**
         * Get containment percentage from fire properties
         */
        const getContainPct = (p) => {
          const [, v] = firstProp(p, ['PCT_CONTAINED','PERCENT_CONTAINED','CONTAINMENT_PCT','CONTAINED_PCT','PCTCONTAINED','CONTAINMENT','CONTAINMENT_PERCENT']);
          const num = parseMaybeNumber(v); 
          return num == null ? null : clamp01(num);
        };

        /**
         * Get retrieved/fetched information from fire properties
         */
        const getRetrievedInfo = (p) => {
          const [, v] = firstProp(p, ['FETCHED_FROM_ERD','FETCHED_FROM_GNB','GNB_FETCHED','GNB_RETRIEVED_AT','RETRIEVED_FROM_GNB','FETCHED_AT','FETCH_TIMESTAMP','SOURCE_FETCHED_AT','ERD_FETCHED_AT']);
          if (v == null) return { ms:null, bool:null, raw:null };
          const ms = parseDateFlexible(v); 
          if (ms != null) return { ms, bool:null, raw:v };
          const sv = String(v).trim().toLowerCase();
          if (typeof v === 'boolean' || ['true','yes','y','1'].includes(sv))  return { ms:null, bool:true,  raw:v };
          if (['false','no','n','0'].includes(sv))                           return { ms:null, bool:false, raw:v };
          return { ms:null, bool:null, raw:v };
        };

        // ---- Date & Time Parsing ----------------------------------------------

        /**
         * Parse flexible date format (imported from existing logic)
         */
        function parseDateFlexible(val) {
          if (!val) return null;
          if (val instanceof Date) return val.getTime();
          
          if (typeof val === 'number') {
            // If the number is less than a reasonable threshold, assume it's in seconds and convert to milliseconds
            // Timestamps after year 2000 in milliseconds are > 946684800000, in seconds are > 946684800
            return val < 1e12 ? val * 1000 : val;
          }
          
          const str = String(val).trim();
          if (!str || str.toLowerCase() === 'null') return null;
          
          // Try parsing as ISO date or timestamp
          const parsed = new Date(str);
          return isNaN(parsed.getTime()) ? null : parsed.getTime();
        }

        /**
         * Get first available property from an object
         */
        function firstProp(obj, keys) {
          for (const key of keys) {
            if (obj && obj.hasOwnProperty(key)) {
              return [key, obj[key]];
            }
          }
          return [null, null];
        }

        /**
         * Extract fire detection timestamp from properties
         */
        const getDetectedMs = (props) => {
          const dateKeys = ['TIME_DETECTED','DATE_DETECTED','DETECTED','FIRE_START_DATE','START_DATE'];
          for (const key of dateKeys) {
            const ms = parseDateFlexible(props?.[key]);
            if (ms != null) return ms;
          }
          return null;
        };

        /**
         * Extract fire extinguished timestamp from properties
         */
        const getExtinguishedMs = (props) => {
          const dateKeys = ['FIRE_OUT_DATE','OUT_DATE','DATE_OUT','DATE_EXTINGUISHED','OUT_TIME','EXTINGUISHED','FIRE_STAT_DATE'];
          for (const key of dateKeys) {
            const ms = parseDateFlexible(props?.[key]);
            if (ms != null) return ms;
          }
          return null;
        };

        /**
         * Check if timestamp is today
         */
        const isToday = (ms, tz = ATLANTIC_TZ) => sameYMD(ms, Date.now(), tz);
        
        /**
         * Check if timestamp is yesterday
         */
        const isYesterday = (ms, tz = ATLANTIC_TZ) => {
          if (ms == null) return false;
          const a = ymdInTz(ms, tz);
          const aUTC = Date.UTC(a.y, a.m - 1, a.d);
          const yesterday = Date.now() - 24 * 60 * 60 * 1000;
          const b = ymdInTz(yesterday, tz);
          const bUTC = Date.UTC(b.y, b.m - 1, b.d);
          return aUTC === bUTC;
        };

        // ---- Fire Property Extraction ----------------------------------------

        /**
         * Get fire size/area from properties (handles multiple field names)
         */
        const getFireSize = (props) => Number((props?.FIRE_SIZE ?? props?.SIZE_HA ?? props?.AREA) ?? 0) || 0;

        /**
         * Get fire ID from properties (handles multiple field names)
         */
        const getFireId = (props) => {
          return String(props?.FIRE_ID || props?.FIRE_NUMBER || props?.ID || props?.OBJECTID || 'unknown');
        };

        /**
         * Get fire name from properties
         */
        const getFireName = (props) => {
          return props?.FIRE_NAME || props?.NAME || 'Unnamed Fire';
        };

        /**
         * Get fire location from properties
         */
        const getFireLocation = (props) => {
          return props?.FIRE_LOCTN || props?.LOCATION || props?.PLACE || 'Unknown Location';
        };

        // ---- Fire Marker Creation & Management --------------------------------

        /**
         * Create fire popup content HTML
         */
        async function createFirePopupContent(props, explicitStatus, isOutFire = false) {
          // Ensure both GNB data and ERD fire locations data are loaded
          await Promise.all([loadGNBFireActivityData(), loadERDFireLocationsData()]);
          const status = explicitStatus || props.FIRE_STAT_DESC_E || 'Unknown';
          const name = getFireName(props);
          const id = getFireId(props);
          const shortId = props.FIRE_NUMBER_SHORT || id;
          const size = getFireSize(props);
          
          // Calculate contained percentage - show for active fires, hide for out fires
          const pct = getContainPct(props);
          const pctStr = pct != null ? `${Math.round(pct)}%` : '—';
          const showContained = !isOutFire; // Show containment for active fires only
          
          // Try to match with GNB fire activity data
          const gnbActivity = findGNBFireActivity(props);
          
          // Try to match with ERD fire locations data for fire cause
          const erdLocation = findERDFireLocation(props);
          
          // Get retrieved information - use GNB timestamp when there's a match, otherwise ERD
          let retrievedStr = null;
          if (gnbActivity && gnbFullData?.fetched_utc) {
            // Use GNB fetched timestamp when we have activity data for this fire
            retrievedStr = fmtDateTime(gnbFullData.fetched_utc * 1000); // Convert Unix timestamp to milliseconds
          } else {
            // Fall back to ERD retrieved info
            const retrieved = getRetrievedInfo(props);
            if (retrieved.ms != null) {
              retrievedStr = fmtDateTime(retrieved.ms);
            }
            // Ignore non-date values (bool, raw text) — they aren't useful timestamps
          }
          
          // Determine appropriate date field and label
          const extinguishedMs = getExtinguishedMs(props);
          const detectedMs = getDetectedMs(props);
          const statusDate = props.FIRE_STAT_DATE ? parseDateFlexible(props.FIRE_STAT_DATE) : null;
          
          let dateLabel = isOutFire ? i18n('pp_ext') : i18n('pp_upd');
          let dateValue = statusDate;
          
          // For out fires, prefer extinguished date if available, otherwise fall back to status date
          if (isOutFire && extinguishedMs) {
            dateValue = extinguishedMs;
          }
          
          // Build GNB activity section if available
          let gnbActivityHTML = '';
          if (gnbActivity) {
            const resources = [];
            const pers = parseInt(gnbActivity.Pers);
            const eng = parseInt(gnbActivity.Eng);
            const tend = parseInt(gnbActivity.Tend);
            const trac = parseInt(gnbActivity.Trac);
            const air = parseInt(gnbActivity.Air);
            const heli = parseInt(gnbActivity.Heli);
            const ovr = parseInt(gnbActivity.Ovr);
            
            if (pers > 0) resources.push(`${pers} Firefighter${pers > 1 ? 's' : ''}`);
            if (eng > 0) resources.push(`${eng} Engine${eng > 1 ? 's' : ''}`);
            if (tend > 0) resources.push(`${tend} Tender${tend > 1 ? 's' : ''}`);
            if (trac > 0) resources.push(`${trac} Tractor${trac > 1 ? 's' : ''}`);
            if (air > 0) resources.push(`${air} Air Tanker${air > 1 ? 's' : ''}`);
            if (heli > 0) resources.push(`${heli} Helicopter${heli > 1 ? 's' : ''}`);
            if (ovr > 0) resources.push(`${ovr} Overhead`);
            
            if (resources.length > 0) {
              gnbActivityHTML = `
                <div class="resource-box">
                  <div class="resource-label">
                    <strong>${i18n('pp_res')}:</strong> ${resources.join(' • ')}
                  </div>
                </div>
              `;
            }
          }
          
          return `
            <div class="fire-popup">
              <div class="popup-header">
                #${escHTML(shortId)} ${escHTML(name)}
              </div>
              <div class="popup-body">
                <div class="detail-row">
                  <span class="status-badge">
                    <span class="dot" style="background:${getStatusColor(status)}"></span>${escHTML(statusText(status))}
                  </span>
                </div>
                <div class="detail-row"><b>${i18n('pp_area')}:</b> ${size.toFixed(1)} ha</div>
                ${showContained ? `<div class="detail-row"><b>${i18n('pp_cont')}:</b> ${pctStr}</div>` : ''}
                ${(() => {
                  const rawCause = erdLocation?.FIELD_AGENCY_FIRE_CAUSE;
                  const cleanedCause = cleanFireCause(rawCause);
                  let causeDisplay;
                  
                  if (cleanedCause) {
                    causeDisplay = cleanedCause;
                  } else if (rawCause && rawCause.trim() && rawCause.trim() !== '/' && rawCause.trim() !== ' / ') {
                    causeDisplay = i18n('pp_unknown');
                  } else {
                    causeDisplay = i18n('pp_nodata');
                  }
                  return `<div class="detail-row"><b>${i18n('pp_cause')}:</b> ${escHTML(causeDisplay)}</div>`;
                })()}
                ${detectedMs ? `<div class="detail-row"><b>${i18n('pp_det')}:</b> ${fmtDateTime(detectedMs)}</div>` : ''}
                ${dateValue ? `<div class="detail-row"><b>${dateLabel}:</b> ${fmtDateTime(dateValue)}</div>` : ''}
                ${gnbActivityHTML}
                ${retrievedStr ? `<div class="popup-footer">
                  ${i18n('pp_src')} • ${retrievedStr}
                </div>` : ''}
              </div>
            </div>
          `;
        }

        /**
         * Bind popup to fire marker and store in fire registry
         */
        function bindFirePopup(props, layer, explicitStatus, isOutFire = false) {
          // Create popup with loading placeholder and async update
          layer.bindPopup(`<div class="fire-popup"><div class="popup-body" style="text-align:center">${i18n('pp_loading')}</div></div>`, { 
            maxWidth: 280, 
            minWidth: 200,
            maxHeight: 350,
            className: 'fire-popup-container',
            autoPan: true,
            autoPanPaddingTopLeft: [80, 80], // Account for left controls and header
            autoPanPaddingBottomRight: [80, 70], // Account for right edge and bottom controls
            keepInView: true
          });
          
          // Update popup content when opened (cached after first build)
          let _cachedPopup = null, _cachedLang = null;
          layer.on('popupopen', async () => {
            if (!_cachedPopup || _cachedLang !== LANG) {
              _cachedLang = LANG;
              _cachedPopup = await createFirePopupContent(props, explicitStatus, isOutFire);
            }
            layer.setPopupContent(_cachedPopup);
          });
          
          // Store fire data in registry
          const id = getFireId(props);
          fireStore.set(id, { 
            id, 
            props, 
            latlng: layer.getLatLng(), 
            layer, 
            statusKey: layer.options._statusKey 
          });
        }

        /**
         * Create a fire marker with proper styling and popup
         */
        function createFireMarker(props, coords, explicitStatus, isOutFire = false) {
          const [lng, lat] = coords; // GeoJSON coordinate order
          const statusKey = norm(explicitStatus || props.FIRE_STAT_DESC_E || '—');

          // Scale marker size by fire area (hectares): 22px min → 44px max
          const area = getFireSize(props);
          const sz = Math.round(22 + 22 * Math.min(Math.sqrt(area) / Math.sqrt(1000), 1));
          const anchor = Math.round(sz / 2);
          const fontSize = Math.max(10, Math.round(sz * 0.5));
          
          const marker = L.marker([lat, lng], {
            pane: 'firesPane',
            icon: L.divIcon({
              className: 'fire-badge-icon',
              html: `<div class="marker-badge" style="--ring:${getStatusColor(statusKey)};width:${sz}px;height:${sz}px"><i class="fa-solid fa-fire" style="font-size:${fontSize}px"></i></div>`,
              iconSize: [sz, sz],
              iconAnchor: [anchor, Math.round(anchor * 1.36)],
              popupAnchor: [0, -Math.round(anchor * 1.07)]
            }),
            keyboard: false
          });
          
          // Store metadata on marker for filtering and clustering
          marker.options._statusKey = statusKey;
          marker.options._severity = getSeverityRank(statusKey);
          marker.options._area = getFireSize(props);  // Store fire area for cluster positioning
          
          // Bind popup and register fire
          bindFirePopup(props, marker, explicitStatus, isOutFire);
          
          return marker;
        }

        // ---- Fire Data Processing & Analysis ----------------------------------

        /**
         * Process GeoJSON fire data into markers
         */
        function processFireGeoJSON(geoJsonData, defaultStatus = null, isOutFire = false) {
          const markers = [];
          
          if (!geoJsonData?.features) return markers;
          
          geoJsonData.features.forEach(feature => {
            if (!feature || feature.geometry?.type !== 'Point') return;
            
            const props = feature.properties || {};
            const coords = feature.geometry.coordinates;
            const status = defaultStatus || props.FIRE_STAT_DESC_E;
            
            const marker = createFireMarker(props, coords, status, isOutFire);
            markers.push(marker);
          });
          
          return markers;
        }

        /**
         * Get fire statistics from current fire store
         */
        function getFireStatistics() {
          const items = [...fireStore.values()];
          const stats = {
            total: items.length,
            totalArea: 0,
            byStatus: {
              'out of control': 0,
              'being monitored': 0,
              'contained': 0,
              'under control': 0,
              'being patrolled': 0,
              'extinguished': 0,
              'other': 0
            },
            today: { detected: 0, extinguished: 0 },
            yesterday: { detected: 0, extinguished: 0 },
            active: 0,
            extinguished: 0
          };

          items.forEach(item => {
            const props = item.props || {};
            const statusKey = norm(item.statusKey || props.FIRE_STAT_DESC_E || '');
            
            // Size
            stats.totalArea += getFireSize(props);
            
            // Status counts
            if (statusKey in stats.byStatus) {
              stats.byStatus[statusKey]++;
            } else {
              stats.byStatus.other++;
            }
            
            // Active vs extinguished
            if (statusKey === 'extinguished') {
              stats.extinguished++;
            } else {
              stats.active++;
            }
            
            // Date-based counts
            const detectedMs = getDetectedMs(props);
            const extinguishedMs = getExtinguishedMs(props);
            
            if (detectedMs) {
              if (isToday(detectedMs)) stats.today.detected++;
              else if (isYesterday(detectedMs)) stats.yesterday.detected++;
            }
            
            if (extinguishedMs && statusKey === 'extinguished') {
              if (isToday(extinguishedMs)) stats.today.extinguished++;
              else if (isYesterday(extinguishedMs)) stats.yesterday.extinguished++;
            }
          });

          return stats;
        }

        /**
         * Filter fires by status
         */
        function filterFiresByStatus(statusList) {
          const normalizedStatuses = statusList.map(norm);
          
          return [...fireStore.values()].filter(item => {
            const statusKey = norm(item.statusKey || item.props?.FIRE_STAT_DESC_E || '');
            return normalizedStatuses.includes(statusKey);
          });
        }

        /**
         * Find fires within radius of a point
         */
        function findFiresNearPoint(lat, lng, radiusKm = 50) {
          const center = L.latLng(lat, lng);
          const results = [];
          
          fireStore.forEach(fire => {
            const distance = center.distanceTo(fire.latlng) / 1000; // Convert to km
            if (distance <= radiusKm) {
              results.push({
                ...fire,
                distance: distance
              });
            }
          });
          
          return results.sort((a, b) => a.distance - b.distance);
        }

        // ---- Fire Cause Statistics -----------------------------------------------
        
        /**
         * Get fire cause statistics for all fires
         */
        async function getFireCauseStatistics() {
          // Ensure ERD data is loaded
          await loadERDFireLocationsData();
          
          const causeStats = new Map();
          const causeAreas = new Map();
          let totalWithCause = 0;
          let totalFires = 0;
          let totalArea = 0;
          let naturalCount = 0;
          let humanCount = 0;
          let unknownCount = 0;
          let noCauseCount = 0;
          let naturalArea = 0;
          let humanArea = 0;
          let unknownArea = 0;
          let noCauseArea = 0;
          
          for (const fire of fireStore.values()) {
            totalFires++;
            const fireArea = getFireSize(fire.props);
            totalArea += fireArea;
            
            const erdLocation = findERDFireLocation(fire.props);
            const cleanedCause = cleanFireCause(erdLocation?.FIELD_AGENCY_FIRE_CAUSE);
            
            // Show actual cause data as-is, or indicate when no data is available
            let cause;
            if (cleanedCause) {
              cause = cleanedCause;
              totalWithCause++;
              
              // Categorize causes
              if (cause.toLowerCase().includes('lightning')) {
                naturalCount++;
                naturalArea += fireArea;
              } else if (cause.toLowerCase().includes('unknown')) {
                unknownCount++;
                unknownArea += fireArea;
              } else {
                // Everything else is human-caused
                humanCount++;
                humanArea += fireArea;
              }
            } else {
              // No cause data available - separate from Unknown
              cause = 'No cause data';
              noCauseCount++;
              noCauseArea += fireArea;
            }
            
            causeStats.set(cause, (causeStats.get(cause) || 0) + 1);
            causeAreas.set(cause, (causeAreas.get(cause) || 0) + fireArea);
          }
          
          return {
            causeStats,
            causeAreas,
            totalWithCause,
            totalFires,
            totalArea,
            naturalCount,
            humanCount,
            unknownCount,
            noCauseCount,
            naturalArea,
            humanArea,
            unknownArea,
            noCauseArea,
            coveragePercent: totalFires > 0 ? (totalWithCause / totalFires) * 100 : 0
          };
        }

        // ---- Public API -------------------------------------------------------

        return {
          // Core fire store
          getFireStore: () => fireStore,
          clearFireStore: () => fireStore.clear(),
          
          // Status and color functions
          getStatusColor,
          getSeverityRank,
          
          // Property extraction
          getFireSize,
          getFireId, 
          getFireName,
          getFireLocation,
          getDetectedMs,
          getExtinguishedMs,
          
          // Property extraction helpers
          firstProp,
          clamp01,
          parseMaybeNumber,
          parseDateFlexible,
          getContainPct,
          getRetrievedInfo,
          
          // Date helpers
          isToday,
          isYesterday,
          
          // Marker creation
          createFireMarker,
          bindFirePopup,
          processFireGeoJSON,
          
          // Data analysis
          getFireStatistics,
          filterFiresByStatus,
          findFiresNearPoint,
          
          // GNB activity data
          loadGNBFireActivityData,
          findGNBFireActivity,
          
          // ERD fire locations data
          loadERDFireLocationsData,
          findERDFireLocation,
          cleanFireCause,
          
          // Fire cause analysis
          getFireCauseStatistics,
          
          // Status configuration
          getStatusConfig: () => STATUS,
          getColorConfig: () => COLORS
        };
        
        // Initialize data loading on module creation
        loadGNBFireActivityData();
        loadERDFireLocationsData();
      })();

      // ===========================================================================
      // SECTION 6: UI PANEL MANAGER
      // ===========================================================================
      // IIFE module for panel state management:
      //   - Fire Summary modal (statistics, pie charts, export)
      //   - Nearby Fires panel (proximity search results)
      //   - Event listener tracking for cleanup
      //   - Panel state queries
      
      const UIPanelManager = (() => {
        // ---- State Variables -----------------------------------------------

        let elements = {
          fireSummary: {
            overlay: null,
            panel: null,
            content: null,
            button: null,
            closeButton: null
          },
          nearby: {
            panel: null,
            title: null,
            content: null,
            closeButton: null
          }
        };

        let eventListeners = [];
        let nearbyPanelCloseCallback = null;

        // ---- Element Initialization ----------------------------------------

        /**
         * Initialize DOM element references
         */
        function initializeElements() {
          // Fire Summary Panel Elements (using actual HTML IDs)
          elements.fireSummary.overlay = document.getElementById('fireSummaryOverlay');
          elements.fireSummary.panel = document.querySelector('#fireSummaryOverlay .fire-summary');
          elements.fireSummary.content = document.getElementById('fs-body');
          elements.fireSummary.button = document.getElementById('fireSummaryBtn');
          elements.fireSummary.closeButton = document.getElementById('fs-close');

          // Nearby Panel Elements (using actual HTML IDs)
          elements.nearby.panel = document.getElementById('nearbyPanel');
          elements.nearby.title = document.getElementById('nearbyTitle');
          elements.nearby.content = document.getElementById('nearbyBody');
          elements.nearby.closeButton = document.getElementById('nearbyClose');

          // Log warning if critical elements are missing
          if (!elements.fireSummary.overlay) {
            console.warn('Fire summary overlay element not found');
          }
          if (!elements.nearby.panel) {
            console.warn('Nearby panel element not found');
          }
        }

        // ---- Fire Summary Panel Management ---------------------------------

        /**
         * Open the fire summary panel
         */
        function openFireSummary() {
          if (!elements.fireSummary.overlay) return;
          
          elements.fireSummary.overlay.hidden = false;
          elements.fireSummary.overlay.style.display = 'flex';
          
          // Focus management for accessibility
          if (elements.fireSummary.panel) {
            elements.fireSummary.panel.focus();
          }
        }

        /**
         * Close the fire summary panel
         */
        function closeFireSummary() {
          if (!elements.fireSummary.overlay) return;
          
          elements.fireSummary.overlay.style.display = 'none';
          elements.fireSummary.overlay.hidden = true;
        }

        /**
         * Toggle fire summary panel
         */
        function toggleFireSummary() {
          if (!elements.fireSummary.overlay) return;
          
          if (elements.fireSummary.overlay.hidden) {
            openFireSummary();
          } else {
            closeFireSummary();
          }
        }

        /**
         * Update fire summary content
         */
        function updateFireSummaryContent(htmlContent) {
          if (!elements.fireSummary.content) return;
          
          elements.fireSummary.content.innerHTML = htmlContent;
        }

        // ---- Nearby Panel Management ------------------------------------------

        /**
         * Get the height of the nearby panel (for map padding calculations)
         */
        function getNearbyPanelHeight() {
          if (!elements.nearby.panel || elements.nearby.panel.hidden) return 0;
          
          const rect = elements.nearby.panel.getBoundingClientRect();
          return rect.height || 0;
        }

        /**
         * Open the nearby panel with title and content
         */
        function openNearbyPanel(title, htmlContent) {
          if (!elements.nearby.panel) return;
          
          // Set content
          if (elements.nearby.title) {
            elements.nearby.title.textContent = title;
          }
          if (elements.nearby.content) {
            elements.nearby.content.innerHTML = htmlContent;
          }
          
          // Show panel
          elements.nearby.panel.hidden = false;
          elements.nearby.panel.style.display = 'block';
        }

        /**
         * Close the nearby panel
         */
        function closeNearbyPanel() {
          if (!elements.nearby.panel) return;
          
          elements.nearby.panel.style.display = 'none';
          elements.nearby.panel.hidden = true;
          
          // Call the close callback if registered
          if (nearbyPanelCloseCallback) {
            nearbyPanelCloseCallback();
          }
        }

        /**
         * Toggle nearby panel
         */
        function toggleNearbyPanel(title, htmlContent) {
          if (!elements.nearby.panel) return;
          
          if (elements.nearby.panel.hidden) {
            openNearbyPanel(title, htmlContent);
          } else {
            closeNearbyPanel();
          }
        }

        // ---- Overview Panel Management ----------------------------------------

        /**
         * Hide overview panel (placeholder for overview panel functionality)
         */
        function hideOverviewPanel() {
          // This function is referenced in the code but the actual overview panel
          // implementation may be in a different part of the application
        }

        /**
         * Show overview panel (placeholder for overview panel functionality)
         */
        function showOverviewPanel() {
        }

        // ---- Event Management -------------------------------------------------

        /**
         * Add event listener and track it for cleanup
         */
        function addTrackedEventListener(element, event, handler, options = {}) {
          if (!element) return;
          
          element.addEventListener(event, handler, options);
          eventListeners.push({ element, event, handler, options });
        }

        /**
         * Remove all tracked event listeners
         */
        function removeAllEventListeners() {
          eventListeners.forEach(({ element, event, handler }) => {
            element.removeEventListener(event, handler);
          });
          eventListeners = [];
        }

        /**
         * Setup panel event handlers
         */
        function setupEventHandlers() {
          // Fire Summary Panel Events
          if (elements.fireSummary.button) {
            addTrackedEventListener(elements.fireSummary.button, 'click', () => {
              toggleFireSummary();
            });
          }

          if (elements.fireSummary.closeButton) {
            addTrackedEventListener(elements.fireSummary.closeButton, 'click', closeFireSummary);
          }

          // Click outside to close fire summary
          if (elements.fireSummary.overlay) {
            addTrackedEventListener(elements.fireSummary.overlay, 'click', (e) => {
              if (e.target === elements.fireSummary.overlay) {
                closeFireSummary();
              }
            });
          }

          // Nearby Panel Events
          if (elements.nearby.closeButton) {
            addTrackedEventListener(elements.nearby.closeButton, 'click', closeNearbyPanel);
          }

          // Global Escape key handler
          addTrackedEventListener(window, 'keydown', (e) => {
            if (e.key === 'Escape') {
              // Close fire summary if open
              if (elements.fireSummary.overlay && !elements.fireSummary.overlay.hidden) {
                closeFireSummary();
              }
              // Close nearby panel if open  
              else if (elements.nearby.panel && !elements.nearby.panel.hidden) {
                closeNearbyPanel();
              }
            }
          });
        }

        // ---- Panel State Management -------------------------------------------

        /**
         * Get current panel states
         */
        function getPanelStates() {
          return {
            fireSummary: {
              isOpen: elements.fireSummary.overlay && !elements.fireSummary.overlay.hidden,
              display: elements.fireSummary.overlay?.style.display || 'none'
            },
            nearby: {
              isOpen: elements.nearby.panel && !elements.nearby.panel.hidden,
              display: elements.nearby.panel?.style.display || 'none',
              height: getNearbyPanelHeight()
            }
          };
        }

        /**
         * Close all panels
         */
        function closeAllPanels() {
          closeFireSummary();
          closeNearbyPanel();
          hideOverviewPanel();
        }

        /**
         * Check if any panel is open
         */
        function isAnyPanelOpen() {
          const states = getPanelStates();
          return states.fireSummary.isOpen || states.nearby.isOpen;
        }

        // ---- Initialization ---------------------------------------------------

        /**
         * Initialize the UI Panel Manager
         */
        function initialize() {
          initializeElements();
          setupEventHandlers();
        }

        /**
         * Cleanup function to remove event listeners
         */
        function cleanup() {
          removeAllEventListeners();
        }

        // ---- Utility Functions ------------------------------------------------

        /**
         * Create a generic modal/panel structure
         */
        function createPanel(options = {}) {
          const {
            id = 'generic-panel',
            className = 'panel',
            title = 'Panel',
            content = '',
            closable = true,
            modal = false
          } = options;

          const panel = document.createElement('div');
          panel.id = id;
          panel.className = className;
          panel.hidden = true;

          const header = document.createElement('div');
          header.className = 'panel-header';
          
          const titleElement = document.createElement('h2');
          titleElement.textContent = title;
          header.appendChild(titleElement);

          if (closable) {
            const closeButton = document.createElement('button');
            closeButton.className = 'panel-close';
            closeButton.innerHTML = '&times;';
            closeButton.setAttribute('aria-label', 'Close panel');
            header.appendChild(closeButton);
          }

          const body = document.createElement('div');
          body.className = 'panel-body';
          body.innerHTML = content;

          panel.appendChild(header);
          panel.appendChild(body);

          if (modal) {
            panel.style.position = 'fixed';
            panel.style.top = '0';
            panel.style.left = '0';
            panel.style.width = '100%';
            panel.style.height = '100%';
            panel.style.backgroundColor = 'rgba(0,0,0,0.5)';
            panel.style.zIndex = '9999';
          }

          return {
            element: panel,
            show: () => {
              panel.hidden = false;
              panel.style.display = modal ? 'flex' : 'block';
            },
            hide: () => {
              panel.style.display = 'none';
              panel.hidden = true;
            },
            setContent: (html) => {
              body.innerHTML = html;
            },
            setTitle: (newTitle) => {
              titleElement.textContent = newTitle;
            }
          };
        }

        // ---- Callback Management ----------------------------------------------
        
        /**
         * Set callback to be called when nearby panel is closed
         */
        function setNearbyPanelCloseCallback(callback) {
          nearbyPanelCloseCallback = callback;
        }

        // ---- Public API -------------------------------------------------------

        return {
          // Initialization
          initialize,
          cleanup,
          
          // Fire Summary Panel
          openFireSummary,
          closeFireSummary,
          toggleFireSummary,
          updateFireSummaryContent,
          
          // Nearby Panel  
          openNearbyPanel,
          closeNearbyPanel,
          toggleNearbyPanel,
          getNearbyPanelHeight,
          setNearbyPanelCloseCallback,
          
          // Overview Panel
          hideOverviewPanel,
          showOverviewPanel,
          
          // General Panel Management
          closeAllPanels,
          isAnyPanelOpen,
          getPanelStates,
          
          // Utilities
          createPanel,
          
          // Element access (for backward compatibility)
          getElements: () => elements,
          
          // Event management
          addTrackedEventListener,
          removeAllEventListeners
        };
      })();

      // Initialize UI Panel Manager
      UIPanelManager.initialize();

      // Set up callback to clear proximity layer when nearby panel is closed
      UIPanelManager.setNearbyPanelCloseCallback(() => {
        cityProximityLayer.clearLayers();
      });

      // ===========================================================================
      // SECTION 7: POPUP UTILITIES
      // ===========================================================================
      // IIFE module for popup content generation:
      //   - Generic popup container creation
      //   - Road event popups (closures, construction)
      //   - Webcam popups with image loading
      //   - Winter road condition popups
      //   - Hover/click behavior binding
      
      const PopupUtils = (() => {
        'use strict';

        // Import required utilities
        const { escHTML, fmtDateTimeTz } = window.NBFireMapUtils;

        // ---- Generic Popup Creation Functions ---------------------------------

        /**
         * Create a styled popup container with header and body.
         * @param {string} title - Popup title/header text
         * @param {string} content - HTML content for popup body
         * @param {Object} options - Configuration options
         * @returns {string} Complete popup HTML
         */
        function createPopupContainer(title, content, options = {}) {
          const { className = 'popup', headerIcon = '', maxWidth = 300, escapeTitle = true } = options;
          return `
            <div class="${className}" style="min-width:240px;max-width:${maxWidth}px">
              <div class="popup-header">
                ${headerIcon} ${escapeTitle ? escHTML(title) : title}
              </div>
              <div class="popup-body">
                ${content}
              </div>
            </div>
          `;
        }

        /**
         * Create a table row for popup content
         */
        function createTableRow(label, value, options = {}) {
          const { className = 'label' } = options;
          const displayValue = value != null ? escHTML(String(value)) : '—';
          // Don't escape if label contains HTML tags (like Font Awesome icons)
          const labelContent = label.includes('<') ? label : escHTML(label);
          return `<tr><td class="${className}">${labelContent}</td><td>${displayValue}</td></tr>`;
        }

        // ---- Events Popup Functions -------------------------------------------

        /**
         * Build popup content for road events - mobile-friendly, compact design
         */
        function buildEventPopup(event) {
          if (!event) return 'No event data';

          // Get simple, clean event type display
          const getEventTypeDisplay = (type, subType, isFullClosure) => {
            if (isFullClosure) return 'Road Closed';
            if (type === 'closures') return 'Road Closure';
            if (type === 'roadwork' || type === 'construction') return 'Construction';
            return subType || type || 'Road Event';
          };

          // Get status color for the dot indicator
          const getStatusColor = (isFullClosure) => {
            return isFullClosure ? '#dc2626' : '#f59e0b'; // Red for full, amber for partial
          };

          // Format location concisely
          const location = [event.RoadwayName, event.DirectionOfTravel]
            .filter(Boolean)
            .join(' • ');

          // Format restrictions simply
          const restrictions = event.Restrictions || {};
          const restrictionItems = [
            restrictions.Width ? `W:${restrictions.Width}m` : "",
            restrictions.Height ? `H:${restrictions.Height}m` : "",
            restrictions.Length ? `L:${restrictions.Length}m` : "",
            restrictions.Weight ? `${restrictions.Weight}kg` : "",
            restrictions.Speed ? `${restrictions.Speed}km/h` : ""
          ].filter(Boolean);

          const restrictionsText = restrictionItems.length > 0 ? restrictionItems.join(' • ') : null;

          // Build date section with clear spacing
          const buildDateSection = () => {
            const dates = [];
            if (event.StartDate) {
              const isUpcoming = event.StartDate > Date.now() / 1000;
              dates.push(`<div class="date-row"><strong${isUpcoming ? ' class="date-upcoming"' : ''}>Start:</strong> ${fmtDateTimeTz(event.StartDate * 1000)}</div>`);
            }
            if (event.PlannedEndDate) {
              dates.push(`<div class="date-row"><strong>End:</strong> ${fmtDateTimeTz(event.PlannedEndDate * 1000)}</div>`);
            }
            if (event.LastUpdated) {
              dates.push(`<div><strong>Updated:</strong> ${fmtDateTimeTz(event.LastUpdated * 1000)}</div>`);
            }
            
            return dates.length > 0 ? `
              <div class="date-box">
                ${dates.join('')}
              </div>
            ` : '';
          };

          // Build compact content with sections
          const typeDisplay = getEventTypeDisplay(event.EventType, event.EventSubType, event.IsFullClosure);
          const statusColor = getStatusColor(event.IsFullClosure);
          const dateSection = buildDateSection();
          
          return `
            <div class="event-popup">
              <div class="popup-header">
                ${escHTML(typeDisplay)}
              </div>
              <div class="popup-body">
                <div style="margin-bottom:6px">
                  <span class="status-badge">
                    <span class="dot" style="background:${statusColor}"></span>${event.IsFullClosure ? 'Full Closure' : 'Partial'}
                  </span>
                </div>
                
                ${location ? `
                  <div class="info-box">
                    <div><strong>Location:</strong> ${escHTML(location)}</div>
                  </div>
                ` : ''}
                
                ${event.Description ? `
                  <div class="info-box">
                    <div><strong>Details:</strong> ${escHTML(event.Description)}</div>
                  </div>
                ` : ''}
                
                ${restrictionsText ? `
                  <div class="restriction-box">
                    <div><strong>Restrictions:</strong> ${escHTML(restrictionsText)}</div>
                  </div>
                ` : ''}
                
                ${event.DetourInstructions ? `
                  <div class="restriction-box">
                    <div><strong>Detour:</strong> ${escHTML(Array.isArray(event.DetourInstructions) ? event.DetourInstructions.join(' ') : event.DetourInstructions)}</div>
                  </div>
                ` : ''}
                
                ${dateSection}
                
                ${event.downloaded_at ? `
                  <div class="popup-footer">
                    Downloaded from DTI: ${new Date(event.downloaded_at).toLocaleString()}
                  </div>
                ` : ''}
              </div>
            </div>
          `;
        }

        // ---- Webcam Popup Functions -------------------------------------------

        /**
         * Build HTML for a single webcam view
         */
        function buildWebcamViewHTML(view) {
          const enabled = (view.Status || '').toLowerCase() === 'enabled';
          const badge = '<span class="badge ' + (enabled ? '' : 'disabled') + '">' + 
                        (enabled ? 'Enabled' : 'Disabled') + '</span>';
          const id = (view.Id ?? '').toString();
          const imgId = 'img_' + Math.random().toString(36).slice(2);
          const errId = 'err_' + Math.random().toString(36).slice(2);

          return [
            '<div class="view" data-viewid="' + id + '" data-url="' + encodeURIComponent(view.Url || '') + 
            '" data-imgid="' + imgId + '" data-errid="' + errId + '">',
              '<div class="meta"><strong>View ' + id + '</strong> ' + badge + 
              ' · <a href="' + (view.Url || '#') + '" target="_blank" rel="noopener">Open live feed</a></div>',
              (enabled ? '<img id="' + imgId + '" alt="Webcam view ' + id + 
              '" referrerpolicy="no-referrer" loading="lazy" />' : ''),
              (view.Description && view.Description !== 'N/A' ? 
              '<div class="meta">' + escHTML(view.Description) + '</div>' : ''),
              '<div id="' + errId + '" class="error" style="display:none"></div>',
            '</div>'
          ].join('');
        }

        /**
         * Build complete webcam popup content
         */
        function buildWebcamPopup(webcam) {
          const title = webcam.Name || 'Webcam';
          const road = webcam.Road ? ' · ' + webcam.Road : '';
          const src = webcam.Source ? ('Source: ' + webcam.Source) : '';
          const dir = webcam.Direction && webcam.Direction !== 'Unknown' ? 
                      ' • ' + webcam.Direction : '';
          
          const viewsHTML = (webcam.Views || []).map(buildWebcamViewHTML).join('');
          const content = `
            <div class="meta">${escHTML(src)}</div>
            <div class="views">${viewsHTML || '<em>No views listed.</em>'}</div>
          `;
          
          return createPopupContainer(title + road + dir, content, { maxWidth: 400 });
        }

        /**
         * Initialize webcam popup images with cache-busting and error handling
         */
        function initWebcamPopupImages(container) {
          const withCacheBust = (url) => {
            const hasQuery = (url || '').includes('?');
            const timestamp = Date.now();
            return (url || '') + (hasQuery ? '&' : '?') + '_ts=' + timestamp;
          };

          const views = container.querySelectorAll('.view');
          views.forEach(view => {
            const originalUrl = decodeURIComponent(view.dataset.url || '');
            const img = document.getElementById(view.dataset.imgid);
            const err = document.getElementById(view.dataset.errid);
            
            if (!originalUrl || !img) return;
            
            const finalURL = withCacheBust(originalUrl);
            err.style.display = 'none';
            img.style.display = 'block';
            
            img.onload = () => { 
              err.style.display = 'none'; 
            };
            
            img.onerror = () => { 
              img.style.display = 'none'; 
              err.textContent = 'Could not load inline image (host may block embedding). Use the link above.'; 
              err.style.display = 'block'; 
            };
            
            img.src = finalURL;
          });
        }

        // ---- Winter Roads Popup Functions -------------------------------------

        /**
         * Build winter road condition popup
         */
        function buildWinterRoadPopup(roadData) {
          const condition = roadData['Primary Condition'] || roadData.primaryCondition || 'Unknown';
          const secondary = (roadData['Secondary Conditions'] || roadData.secondaryConditions || []).join(', ') || '—';
          const road = roadData.RoadwayName || roadData.roadwayName || '—';
          const area = roadData.AreaName || roadData.areaName || '—';
          const visibility = roadData.Visibility || roadData.visibility || '—';
          const description = roadData.LocationDescription || roadData.locationDescription || '';
          const lastUpdated = roadData.LastUpdated ? 
            new Date(roadData.LastUpdated * 1000).toLocaleString() : '—';

          const content = `
            <div class="cond">${escHTML(condition)}</div>
            <div>${escHTML(road)}</div>
            <div style="color:#555">${escHTML(area)}</div>
            ${description ? '<div style="margin-top:6px">' + escHTML(description) + '</div>' : ''}
            <hr style="border:none;border-top:1px solid #0001;margin:8px 0" />
            <div><b>Secondary:</b> ${escHTML(secondary)}</div>
            <div><b>Visibility:</b> ${escHTML(visibility)}</div>
            <div><b>Updated:</b> ${escHTML(lastUpdated)}</div>
          `;

          return `<div style="min-width:220px">${content}</div>`;
        }

        // ---- Hover/Click Behavior Functions -----------------------------------

        /**
         * Bind hover-to-show popup behavior to a layer
         */
        function bindHoverTogglePopup(layer) {
          let clicked = false;
          let openTimer = null;
          let closeTimer = null;
          const OPEN_DELAY_MS = 150;
          const CLOSE_DELAY_MS = 60;
          
          const clearTimers = () => {
            if (openTimer) {
              clearTimeout(openTimer);
              openTimer = null;
            }
            if (closeTimer) {
              clearTimeout(closeTimer);
              closeTimer = null;
            }
          };

          layer.on('mouseover', function() {
            if (clicked) return;
            if (closeTimer) clearTimeout(closeTimer);
            if (!openTimer) {
              openTimer = setTimeout(() => {
                openTimer = null;
                this.openPopup?.();
              }, OPEN_DELAY_MS);
            }
          });

          layer.on('mouseout', function() {
            if (clicked) return;
            if (openTimer) clearTimeout(openTimer);
            if (!closeTimer) {
              closeTimer = setTimeout(() => {
                closeTimer = null;
                this.closePopup?.();
              }, CLOSE_DELAY_MS);
            }
          });

          layer.on('click', function() {
            clicked = !clicked;
            clearTimers();
            clicked ? this.openPopup?.() : this.closePopup?.();
          });

          layer.on('remove', clearTimers);
        }

        // ---- Export Functions ------------------------------------------------

        return {
          // Generic popup utilities
          createPopupContainer,
          createTableRow,
          bindHoverTogglePopup,
          
          // Specific popup builders
          buildEventPopup,
          buildWebcamPopup,
          buildWebcamViewHTML,
          initWebcamPopupImages,
          buildWinterRoadPopup,
          
          // Legacy function names for backward compatibility
          buildPopup: buildEventPopup,
          buildViewHTML: buildWebcamViewHTML,
          initPopupImages: initWebcamPopupImages
        };
      })();

      // ---- Zoom settings & utilities ----------------------------------------
      const CONTROLLED_ZOOM_LEVEL = CONFIG.CONTROLLED_ZOOM_LEVEL;
      
      // Centralized zoom functions to ensure consistent behavior
      const zoomUtils = {
        // Smart zoom that respects controlled zoom level and current zoom (maintains current zoom if appropriate)
        flyToControlled: (latlng, options = {}) => {
          const minZoom = options.minZoom || 8;
          const targetZoom = Math.min(CONTROLLED_ZOOM_LEVEL, Math.max(map.getZoom(), minZoom));
          return map.flyTo(latlng, targetZoom, { duration: options.duration || 0.6 });
        },
        
        // Zoom to specific target (always zooms to controlled level for specific items)
        flyToTarget: (latlng, options = {}) => {
          const targetZoom = options.preferredZoom || CONTROLLED_ZOOM_LEVEL;
          return map.flyTo(latlng, targetZoom, { duration: options.duration || 0.6 });
        },
        
        // Fit bounds with controlled max zoom
        fitBoundsControlled: (bounds, options = {}) => {
          const defaultOptions = {
            animate: true,
            maxZoom: CONTROLLED_ZOOM_LEVEL,
            ...options
          };
          return map.fitBounds(bounds, defaultOptions);
        },
        
        // Override cluster zoom behavior to respect controlled zoom level
        setupClusterZoomControl: (clusterGroup) => {
          clusterGroup.on('clusterclick', (e) => {
            e.originalEvent.preventDefault?.();
            const cluster = e.layer;
            const bounds = cluster.getBounds();
            zoomUtils.fitBoundsControlled(bounds, { padding: [20, 20] });
          });
          return clusterGroup;
        }
      };

      // DOM helpers
      const D = document;
      const $  = (sel, root=D) => root.querySelector(sel);
      const $$ = (sel, root=D) => root.querySelectorAll(sel);

  // Helper function for nearby panel height
  function nearbyPanelHeight(){
    return UIPanelManager.getNearbyPanelHeight() + 12; // include gap to map edge
  }

  // Wrapper functions for backward compatibility
  function openNearbyPanel(title, html){
    UIPanelManager.openNearbyPanel(title || 'Nearby Fires', html || '');
  }
  function closeNearbyPanel(){
    UIPanelManager.closeNearbyPanel();
  }

      // ---- Constants --------------------------------------------------------
      const LS_KEY = CONFIG.LS_KEY;
      const NB_BOUNDS = CONFIG.NB_BOUNDS;
      const INITIAL_VIEW = CONFIG.INITIAL_VIEW;

      // External sources & timing
      const OPEN_SKY_URL = CONFIG.SERVICES.OPEN_SKY_URL;
      const PLANES_REFRESH_MS = CONFIG.REFRESH.PLANES;

      // ECCC GeoMet WMS for FireWork surface smoke (PM2.5). Candidate layer
      // names are probed in order at startup; the first one whose capabilities
      // advertise a time dimension wins.
      const GEOMET_WMS_URL = CONFIG.SERVICES.GEOMET_WMS;
      const SMOKE_WMS_CANDIDATES = [
        CONFIG.SMOKE.WMS_LAYER,        // RAQDPS surface PM2.5 (wildfire smoke included)
        'RAQDPS-FW.SFC_PM2.5',         // legacy FireWork names, kept as fallbacks
        'RAQDPS-FW.EATM_PM2.5'
      ];
      let smokeWmsLayer = SMOKE_WMS_CANDIDATES[0];
      const SMOKE_FRAME_MS = CONFIG.SMOKE.FRAME_MS;

      const LIGHTNING_REFRESH_MS = CONFIG.REFRESH.LIGHTNING;

      // Formatting helpers (most now imported from utils.js)

      // Date functions from FireDataManager
      const isToday = FireDataManager.isToday;
      const isYesterday = FireDataManager.isYesterday;

      // Property extraction helpers (aliased from FireDataManager)
      const firstProp = FireDataManager.firstProp;
      const clamp01 = FireDataManager.clamp01;
      const parseMaybeNumber = FireDataManager.parseMaybeNumber;
      const parseDateFlexible = FireDataManager.parseDateFlexible;
      const getContainPct = FireDataManager.getContainPct;
      const getDetectedMs = FireDataManager.getDetectedMs;
      const getExtinguishedMs = FireDataManager.getExtinguishedMs;
      const getRetrievedInfo = FireDataManager.getRetrievedInfo;

      // ---- Map init & panes -------------------------------------------------
      const saved = JSON.parse(localStorage.getItem(LS_KEY) || 'null');
      const map = L.map('map', { 
        center: saved?.center || INITIAL_VIEW.center, 
        zoom: saved?.zoom || INITIAL_VIEW.zoom,
        maxZoom: CONFIG.MAP.MAX_ZOOM,
        zoomControl: false,  // Disable default zoom controls since we have custom ones
        attributionControl: false  // Hide attribution control - credits moved to help
      });
      

      
      map.on('moveend', () => {
        const c = map.getCenter();
        localStorage.setItem(LS_KEY, JSON.stringify({ center: [c.lat, c.lng], zoom: map.getZoom() }));
      });

      CONFIG.PANES.forEach(([name, z, pe]) => { const p = map.createPane(name); p.style.zIndex = z; if (pe) p.style.pointerEvents = 'auto'; });

      // Basemaps: Esri Imagery (current) and OpenStreetMap
      const basemaps = LayerManager.basemaps.createBasemaps(CONFIG);
      const savedBase = LayerManager.basemaps.initializeBasemap(map, basemaps);
      const setBasemap = (which) => LayerManager.basemaps.setBasemap(map, basemaps, which);

      // L.control.locate({
      //   position: 'topleft',
      //   flyTo: true,
      //   showPopup: false,
      //   keepCurrentZoomLevel: true,
      //   icon: 'fa-solid fa-location-crosshairs',
      //   strings: { title: 'Show me where I am' }
      // }).addTo(map);

      // ---- Quick location click-catcher → nearby fires ----------------------
      const userLocLayer = LayerManager.creation.createLayerGroup('planesPane').addTo(map);
      let userLocMarker = null;
      function gpsToFires(latlng) { cityToFires(i18n('your_loc'), latlng); }
      let showNearbyOnLocate = false;   // set by the locate button
      // Language switch: close any open popup (it rebuilds in the new language on reopen)
      langListeners.push(() => { map.closePopup(); userLocMarker?.setTooltipContent(i18n('loc_tip')); });
      function upsertUserLoc(latlng) {
        if (userLocMarker) { userLocMarker.setLatLng(latlng); return; }
        // Use blue dot location marker like standard GPS indicators
        userLocMarker = L.circleMarker(latlng, {
          radius: 8,
          fillColor: '#007bff',
          color: '#ffffff',
          weight: 2,
          opacity: 1,
          fillOpacity: 1,
          pane: 'planesPane'
        })
          .bindTooltip(i18n('loc_tip'), { direction: 'top', offset: [0, -10] })
          .on('click', () => gpsToFires(userLocMarker.getLatLng()))
          .addTo(userLocLayer);
      }
      map.on('locationfound', (e) => {
        if (!e?.latlng) return;
        upsertUserLoc(e.latlng);
        // After the locate button: list nearby fires right away and frame them with the user
        if (showNearbyOnLocate) { showNearbyOnLocate = false; gpsToFires(e.latlng); }
      });
      map.on('locationerror', () => {
        LayerManager.layerState.clearLayerGroup(userLocLayer); userLocMarker = null;
        if (showNearbyOnLocate) { showNearbyOnLocate = false; notify(i18n('loc_err'), 5000); }
      });

      // Start / reset view: fixed centre and zoom, matching nbmap.ca
      const fitProvinceToView = ({ animate=false } = {}) => {
        // Phones get one level further out so the whole province fits
        const zoom = Math.min(innerWidth, innerHeight) < 600 ? INITIAL_VIEW.zoom - 1 : INITIAL_VIEW.zoom;
        map.setView(INITIAL_VIEW.center, zoom, { animate });
      };

      // ---- Local fires (GeoJSON) + clustering -------------------------------
      const fireStore = FireDataManager.getFireStore();
      let fireClusters = null;
      const activeFireMarkers = [];
      const outFireMarkers = [];

      const ensureFireClusters = () => {
        if (fireClusters) return;
        fireClusters = LayerManager.fireClustering.createClusterGroup(CONFIG, FireDataManager.getStatusColor, FireDataManager.getSeverityRank).addTo(map);
        zoomUtils.setupClusterZoomControl(fireClusters);
      };

      // Use popup utilities for hover/click behavior
      const bindHoverTogglePopup = PopupUtils.bindHoverTogglePopup;



      const makeFireMarker = FireDataManager.createFireMarker;

      // Initialize Data Loading Manager
      DataLoadingManager.initialize();
      
      // Wrapper for backward compatibility
      const fetchLocalAny = DataLoadingManager.fetchLocalAny;

      function applyFireFilter(){
        ensureFireClusters();
        LayerManager.fireClustering.applyFireFilter(fireClusters, activeFireMarkers, outFireMarkers, norm);
      }

      // Fire summary elements for backward compatibility
      const fsOverlay=$('#fireSummaryOverlay');
      const fsBody=$('#fs-body');
      const fsBtn=$('#fireSummaryBtn');
      const fsClose=$('#fs-close');
      const sizeOf = FireDataManager.getFireSize;
      const fireStoreMap = fireStore;

      const buildBenchmarksHTML = () => {
        if (!SUMS_BENCH) return '';
        return `
          <table class="pro-table compact" aria-label="Historic/season benchmarks">
            <thead><tr><th>Historic</th><th>Value</th></tr></thead>
            <tbody>
              <tr><td>10-year Avg YTD Fires</td><td>${toNum(SUMS_BENCH.avg10Fires,0)}</td></tr>
              <tr><td>10-year Avg YTD Area Burned</td><td>${toNum(SUMS_BENCH.avg10Burn,1)} ha</td></tr>
              <tr><td>Last Year YTD Fires</td><td>${toNum(SUMS_BENCH.lastCount,0)}</td></tr>
              <tr><td>Last Year YTD Area Burned</td><td>${toNum(SUMS_BENCH.lastBurn,1)} ha</td></tr>
              <tr><td>YTD Fires</td><td class="pro-kpi">${toNum(SUMS_BENCH.thisCount,0)}</td></tr>
              <tr><td>YTD Area Burned</td><td class="pro-kpi">${toNum(SUMS_BENCH.thisBurn,1)} ha</td></tr>
            </tbody>
          </table>`;
      };

      function wirePieLegendClicks(){
        const legend = fsBody.querySelector('.pie-legend'); if(!legend) return;
        legend.querySelectorAll('.pie-legend-item').forEach(item => {
          item.addEventListener('click', () => {
            const status = item.dataset.status;
            const section = fsBody.querySelector(`h4:contains('${status}')`);
            if(section) section.scrollIntoView({behavior: 'smooth'});
          });
        });
      }

      async function loadLocalFires(){
        try {
          const [activeData, outData] = await Promise.all([ fetchLocalAny('active_fires'), fetchLocalAny('out_fires') ]);

          const activeMarkers = FireDataManager.processFireGeoJSON(activeData, null, false);
          const outMarkers = FireDataManager.processFireGeoJSON(outData, 'Extinguished', true);
          
          activeFireMarkers.push(...activeMarkers);
          outFireMarkers.push(...outMarkers);

          applyFireFilter();
          refreshSummary().catch(e => console.error('Failed to refresh summary:', e));
          updateDataStatus(activeData, outData);
        } catch (e) {
          console.error('Loading local fires failed:', e);
          dataStatusState = { failed: true };
          renderDataStatus();
        }
      }

      // ---- Data freshness line (bottom panel) -------------------------------
      // "N active fires · updated 25 min ago" — turns amber when the sync looks
      // stalled (source outage or missed runs). Tapping it reloads the page to pull the latest data.
      const DATA_STALE_MS = 12 * 60 * 60 * 1000;   // GitHub runs the 'hourly' sync every few hours in practice
      let dataStatusState = null;
      function updateDataStatus(activeData, outData) {
        const feats = [...(activeData?.features || [])];
        const active = feats.filter(f => {
          const st = norm(f?.properties?.FIRE_STAT_DESC_E || '');
          return st && st !== 'out' && st !== 'extinguished';
        }).length;
        let newest = null;
        for (const f of [...feats, ...(outData?.features || [])]) {
          const v = Number(f?.properties?.FETCHED_FROM_ERD);
          if (!Number.isFinite(v) || v <= 0) continue;
          const ms = v < 1e12 ? v * 1000 : v;
          if (newest == null || ms > newest) newest = ms;
        }
        dataStatusState = { active, newest };
        renderDataStatus();
      }
      function renderDataStatus() {
        const btn = D.getElementById('dataStatus');
        const txt = D.getElementById('dataStatusText');
        if (!btn || !txt) return;
        const st = dataStatusState;
        btn.classList.remove('is-stale', 'is-failed');
        if (!st) { txt.textContent = i18n('ds_loading'); return; }
        if (st.failed) { btn.classList.add('is-failed'); txt.textContent = i18n('ds_fail'); return; }
        const count = st.active === 0 ? i18n('ds_none') : st.active === 1 ? i18n('ds_one') : i18n('ds_many', { n: st.active });
        if (st.newest == null) { txt.textContent = count; return; }
        const age = Date.now() - st.newest;
        let when;
        if (age < 2 * 60 * 1000) when = i18n('ago_now');
        else if (age < 60 * 60 * 1000) when = i18n('ago_min', { n: Math.round(age / 60000) });
        else if (age < 24 * 60 * 60 * 1000) when = i18n('ago_hr', { n: Math.floor(age / 3600000) });
        else when = fmtDateTime(st.newest);
        const stale = age > DATA_STALE_MS;
        btn.classList.toggle('is-stale', stale);
        txt.textContent = `${count} · ${i18n('ds_updated', { t: when })}${stale ? ' · ' + i18n('ds_old') : ''}`;
        btn.title = `${fmtDateTime(st.newest)} — ${LANG === 'fr' ? 'touchez pour recharger' : 'tap to reload'}`;
      }
      D.getElementById('dataStatus')?.addEventListener('click', () => location.reload());
      setInterval(renderDataStatus, 60 * 1000);
      langListeners.push(renderDataStatus);

      map.whenReady(() => { fitProvinceToView({ animate:false }); loadLocalFires(); });

      // ---- CWFIS Hotspots (WFS) ---------------------------------------------
      // CWFIS functions now handled by DataLoadingManager
      const cwfisWfsUrl = (typeName, bounds) => DataLoadingManager.buildCwfisWfsUrl(typeName, bounds, map);
      const cwfis24 = L.geoJSON(null, {
        pane: 'viirsPane',
        pointToLayer: (_f, latlng) =>
          L.circleMarker(latlng, { radius: 5, color: 'var(--modis)', fillColor: 'var(--modis)', fillOpacity: 0.9 }),
        onEachFeature: (feature, layer) => {
          const props = feature.properties || {};
          const formatHotspotDate = (dateStr) => {
            if (!dateStr) return 'N/A';
            try {
              return new Date(dateStr).toLocaleString('en-CA', {
                year: 'numeric', month: 'short', day: 'numeric',
                hour: '2-digit', minute: '2-digit'
              });
            } catch {
              return dateStr;
            }
          };
          
          const popupContent = `
            <div class="popup-header">CWFIS Hotspot (24hr)</div>
            <div class="popup-body">
              <p><strong>Coordinates:</strong> ${props.lat || 'N/A'}, ${props.lon || 'N/A'}</p>
              <p><strong>Report Date:</strong> ${formatHotspotDate(props.rep_date)}</p>
              <p><strong>Source:</strong> ${props.source || 'N/A'}</p>
              <p><strong>Sensor:</strong> ${props.sensor || 'N/A'}</p>
              <p><strong>Satellite:</strong> ${props.satellite || 'N/A'}</p>
              <p><small>Source: CWFIS © Natural Resources Canada</small></p>
            </div>
          `;
          layer.bindPopup(popupContent);
        }
      }).addTo(map);

      const cwfis7 = L.geoJSON(null, {
        pane: 'viirsPane',
        pointToLayer: (_f, latlng) =>
          L.circleMarker(latlng, { radius: 4, color: 'var(--modis)', fillColor: 'var(--modis)', fillOpacity: 0.65 }),
        onEachFeature: (feature, layer) => {
          const props = feature.properties || {};
          const formatHotspotDate = (dateStr) => {
            if (!dateStr) return 'N/A';
            try {
              return new Date(dateStr).toLocaleString('en-CA', {
                year: 'numeric', month: 'short', day: 'numeric',
                hour: '2-digit', minute: '2-digit'
              });
            } catch {
              return dateStr;
            }
          };
          
          const popupContent = `
            <div class="popup-header">CWFIS Hotspot (7-day)</div>
            <div class="popup-body">
              <p><strong>Coordinates:</strong> ${props.lat || 'N/A'}, ${props.lon || 'N/A'}</p>
              <p><strong>Report Date:</strong> ${formatHotspotDate(props.rep_date)}</p>
              <p><strong>Source:</strong> ${props.source || 'N/A'}</p>
              <p><strong>Sensor:</strong> ${props.sensor || 'N/A'}</p>
              <p><strong>Satellite:</strong> ${props.satellite || 'N/A'}</p>
              <p><small>Source: CWFIS © Natural Resources Canada</small></p>
            </div>
          `;
          layer.bindPopup(popupContent);
        }
      });

      // CWFIS loading functions now use DataLoadingManager
      const loadCwfis = (layer, typeName) => DataLoadingManager.loadCwfisData(layer, typeName, map);
      function refreshVisibleCwfis() {
        DataLoadingManager.refreshVisibleCwfis(cwfis24, cwfis7, map);
      }
      LayerManager.conditionalLoading.setupConditionalHandlers(map, refreshVisibleCwfis);

      // ---- CWFIS Active Fire Points ------------------------------------------
      // Canada-wide fire location dots — same fire inputs firesmoke.ca plots
      // alongside its smoke forecast. Source: CWFIS activefires_current WFS.
      const FIRE_POINT_STAGE = {
        'OC': ['Out of Control', '#dc2626'],
        'BH': ['Being Held', '#f97316'],
        'UC': ['Under Control', '#eab308'],
        'EX': ['Extinguished', '#3b82f6'],
        'OUT': ['Extinguished', '#3b82f6']
      };
      const firePointsLayer = L.geoJSON(null, {
        pane: 'viirsPane',
        pointToLayer: (f, latlng) => {
          const p = f.properties || {};
          const ha = Number(p.hectares) || 0;
          const stage = FIRE_POINT_STAGE[(p.stage_of_control || '').toUpperCase()] || ['Unknown', '#dc2626'];
          // Same badge treatment as the NB fire markers (scaled by area),
          // slightly smaller and on a dark background to tell them apart
          const sz = Math.round(18 + 18 * Math.min(Math.sqrt(ha) / Math.sqrt(1000), 1));
          const anchor = Math.round(sz / 2);
          const fontSize = Math.max(9, Math.round(sz * 0.5));
          return L.marker(latlng, {
            pane: 'viirsPane', // above the smoke raster so markers stay visible
            keyboard: false,
            icon: L.divIcon({
              className: 'fire-badge-icon',
              html: `<div class="marker-badge canada-fire-badge" style="--ring:${stage[1]};width:${sz}px;height:${sz}px"><i class="fa-solid fa-fire" style="font-size:${fontSize}px"></i></div>`,
              iconSize: [sz, sz],
              iconAnchor: [anchor, Math.round(anchor * 1.36)],
              popupAnchor: [0, -Math.round(anchor * 1.07)]
            })
          });
        },
        onEachFeature: (feature, layer) => {
          const p = feature.properties || {};
          const stage = FIRE_POINT_STAGE[(p.stage_of_control || '').toUpperCase()];
          const ha = Number(p.hectares);
          layer.bindPopup(`
            <div class="popup-header">Fire ${escHTML(p.firename || p.agency?.toUpperCase() || '')}</div>
            <div class="popup-body">
              <p><strong>Agency:</strong> ${escHTML((p.agency || 'N/A').toUpperCase())}</p>
              <p><strong>Status:</strong> ${stage ? stage[0] : escHTML(p.stage_of_control || 'N/A')}</p>
              <p><strong>Size:</strong> ${Number.isFinite(ha) ? ha.toLocaleString() + ' ha' : 'N/A'}</p>
              <p><strong>Started:</strong> ${p.startdate ? new Date(p.startdate).toLocaleDateString('en-CA', { year:'numeric', month:'short', day:'numeric' }) : 'N/A'}</p>
              <p><small>Source: CWFIS © Natural Resources Canada</small></p>
            </div>
          `);
        }
      });
      let _firePointsLoadedAt = 0;
      // Inverse Lambert Conformal Conic for EPSG:3978 (NAD83 / Canada Atlas
      // Lambert), CWFIS's native CRS. The CWFIS GeoServer ignores srsName on
      // WFS 1.0.0 and returns metre coordinates, so we reproject client-side.
      const lcc3978ToLonLat = (() => {
        const D2R = Math.PI / 180, R2D = 180 / Math.PI;
        const a = 6378137, f = 1 / 298.257222101, e = Math.sqrt(2 * f - f * f);
        const lat0 = 49 * D2R, lon0 = -95 * D2R, lat1 = 49 * D2R, lat2 = 77 * D2R;
        const m = (phi) => Math.cos(phi) / Math.sqrt(1 - (e * Math.sin(phi)) ** 2);
        const t = (phi) => Math.tan(Math.PI / 4 - phi / 2) /
          Math.pow((1 - e * Math.sin(phi)) / (1 + e * Math.sin(phi)), e / 2);
        const n = Math.log(m(lat1) / m(lat2)) / Math.log(t(lat1) / t(lat2));
        const F = m(lat1) / (n * Math.pow(t(lat1), n));
        const rho0 = a * F * Math.pow(t(lat0), n);
        return (x, y) => {
          const rho = Math.sign(n) * Math.hypot(x, rho0 - y);
          const theta = Math.atan2(x, rho0 - y);
          const tp = Math.pow(rho / (a * F), 1 / n);
          let phi = Math.PI / 2 - 2 * Math.atan(tp);
          for (let i = 0; i < 6; i++) {
            phi = Math.PI / 2 - 2 * Math.atan(tp * Math.pow((1 - e * Math.sin(phi)) / (1 + e * Math.sin(phi)), e / 2));
          }
          return [(theta / n + lon0) * R2D, phi * R2D];
        };
      })();
      const inCanada = (lon, lat) => lon >= -150 && lon <= -45 && lat >= 38 && lat <= 85;
      // Return [lon, lat] for a plausible Canadian fire point, or null.
      // Handles proper lon/lat, axis-swapped lat/lon, and native-CRS metres
      // (tries Canada Atlas Lambert, then Web Mercator).
      function normalizeFireCoord(c) {
        if (!Array.isArray(c) || c.length < 2) return null;
        let [x, y] = c;
        if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
        if (Math.abs(x) > 180 || Math.abs(y) > 90) {
          let [lon, lat] = lcc3978ToLonLat(x, y);
          if (!inCanada(lon, lat)) {
            const R = 6378137, R2D = 180 / Math.PI;
            lon = (x / R) * R2D;
            lat = (2 * Math.atan(Math.exp(y / R)) - Math.PI / 2) * R2D;
          }
          [x, y] = [lon, lat];
        } else if (x >= 40 && x <= 90 && y >= -150 && y <= -40) {
          [x, y] = [y, x]; // swapped axis order — lands in Canada once flipped
        }
        // Generous Canada envelope — rejects garbage from a wrong-CRS guess
        if (!inCanada(x, y)) return null;
        return [x, y];
      }
      // Validate, filter, and draw a batch of GeoJSON point features.
      // Throws with a precise reason so failures are diagnosable from console.
      function addFirePointFeatures(all) {
        if (!all.length) throw new Error('0 features in response');
        const feats = [];
        for (const f of all) {
          // Property names vary by source (WFS lowercase, ArcGIS mixed) —
          // lowercase the keys so the popup/filter fields always resolve
          const props = {};
          for (const [k, v] of Object.entries(f?.properties || {})) props[k.toLowerCase()] = v;
          f.properties = props;
          // NB fires are already on the map via the provincial layer
          if ((props.agency || '').toLowerCase() === 'nb') continue;
          const lonlat = normalizeFireCoord(f?.geometry?.coordinates);
          if (!lonlat) continue;
          f.geometry.coordinates = lonlat;
          feats.push(f);
        }
        if (!feats.length) {
          const sample = JSON.stringify(all[0]?.geometry?.coordinates ?? null);
          throw new Error(`all ${all.length} features dropped (first coords: ${sample})`);
        }
        firePointsLayer.clearLayers();
        firePointsLayer.addData({ type: 'FeatureCollection', features: feats });
        _firePointsLoadedAt = Date.now();
        _firePointsRetries = 0;
        console.info(`Fire points: drew ${feats.length} of ${all.length} features.`);
      }
      // Source: the CWFIS Datamart active-fires CSV — the canonical feed the
      // CWFIS map itself uses. (The GeoServer WFS does NOT publish active
      // fire points: GetCapabilities confirms no activefires layer exists.)
      const FIRE_POINTS_CSV = 'https://cwfis.cfs.nrcan.gc.ca/downloads/activefires/activefires.csv';
      // Minimal CSV parser (handles quoted fields with commas/newlines)
      function parseCsv(text) {
        const rows = []; let row = [], cell = '', q = false;
        for (let i = 0; i < text.length; i++) {
          const ch = text[i];
          if (q) {
            if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
            else cell += ch;
          }
          else if (ch === '"') q = true;
          else if (ch === ',') { row.push(cell); cell = ''; }
          else if (ch === '\n') {
            row.push(cell); cell = '';
            if (row.some(c => c.trim() !== '')) rows.push(row);
            row = [];
          }
          else if (ch !== '\r') cell += ch;
        }
        row.push(cell);
        if (row.some(c => c.trim() !== '')) rows.push(row);
        return rows;
      }
      async function fetchFirePointsCsv() {
        const res = await fetch(FIRE_POINTS_CSV, { cache: 'no-store' });
        if (!res.ok) throw new Error(`CSV responded ${res.status}`);
        const rows = parseCsv(await res.text());
        if (rows.length < 2) throw new Error('CSV empty');
        const head = rows[0].map(h => h.trim().toLowerCase());
        const latI = head.indexOf('lat'), lonI = head.indexOf('lon');
        if (latI < 0 || lonI < 0) throw new Error(`CSV missing lat/lon columns (got: ${head.join(',')})`);
        const features = rows.slice(1).map(r => {
          const props = {};
          head.forEach((h, i) => { props[h] = (r[i] ?? '').trim(); });
          return {
            type: 'Feature', properties: props,
            geometry: { type: 'Point', coordinates: [Number(r[lonI]), Number(r[latI])] }
          };
        });
        addFirePointFeatures(features);
      }
      let _firePointsRetries = 0;
      async function loadFirePoints(force = false) {
        if (!force && (Date.now() - _firePointsLoadedAt) < 10 * 60 * 1000) return;
        try { await fetchFirePointsCsv(); return; }
        catch (e) { console.error('Fire points: CSV load failed —', e); }
        // The feed occasionally hiccups — retry a few times
        if (_firePointsRetries < 3) {
          _firePointsRetries++;
          console.warn(`Fire points: retrying in 30s (attempt ${_firePointsRetries}/3)…`);
          setTimeout(() => { if (map.hasLayer(firePointsLayer)) loadFirePoints(true); }, 30_000);
        }
      }
      map.on('overlayadd', (e) => { if (e.layer === firePointsLayer) loadFirePoints(); });
      if (map.hasLayer(firePointsLayer)) loadFirePoints();

      // ---- Perimeters / Boundary -------------------------------------------
      const perimeterLabelLayers = new Set();
      const activePerimeters = L.esri.featureLayer({
        url: CONFIG.SERVICES.ACTIVE_PERIMETERS,
        pane:'perimetersPane',
        style:()=>({color:FireDataManager.getColorConfig().perimeter,weight:1.2,fillOpacity:.18}),
        onEachFeature:(feature,layer)=>{
          const ha = feature?.properties?.AREA;
          const props = feature.properties || {};
          
          // Add tooltip for area label
          layer.bindTooltip(`<span class="perimeter-label" style="color:${FireDataManager.getColorConfig().perimeter}">${toNum(ha,1)} ha</span>`,
            {permanent:true,className:'perimeter-label-tooltip',direction:'center',opacity:0});
          perimeterLabelLayers.add(layer);
          
          // Add popup with detailed information
          const formatDate = (timestamp) => {
            if (!timestamp) return 'N/A';
            try {
              // Convert from epoch milliseconds to readable date
              return new Date(parseInt(timestamp)).toLocaleDateString('en-CA', {
                year: 'numeric', month: 'short', day: 'numeric'
              });
            } catch {
              return 'N/A';
            }
          };
          
          const popupContent = `
            <div class="popup-header">Fire Perimeter</div>
            <div class="popup-body">
              <p><strong>Area:</strong> ${toNum(ha,1)} hectares</p>
              <p><strong>Object ID:</strong> ${props.OBJECTID || 'N/A'}</p>
              <p><strong>UID:</strong> ${props.UID || 'N/A'}</p>
              <p><strong>Province:</strong> ${props.Province || 'N/A'}</p>
              <p><strong>Hot Count:</strong> ${props.HCOUNT || 'N/A'}</p>
              <p><strong>First Date:</strong> ${formatDate(props.FIRSTDATE)}</p>
              <p><strong>Last Date:</strong> ${formatDate(props.LASTDATE)}</p>
              <p><small>Source: Natural Resources Canada</small></p>
            </div>
          `;
          layer.bindPopup(popupContent);
        }
      });
      const setPerimeterLabels = LayerManager.labels.createZoomLabelUpdater(map, perimeterLabelLayers, 11);
      activePerimeters.on('load', setPerimeterLabels);

      // ---- Active Fire Perimeters -------------------------------------------
      // Shows perimeters with nearby active fires (500m) and matching date ranges
      const activeFirePerimeterLabelLayers = new Set();
      let activeFiresData = null; // Cache for active fires data

      // Function to load active fires data
      async function loadActiveFiresData() {
        if (activeFiresData !== null) return activeFiresData;
        try {
          const data = await fetchLocalAny('active_fires');
          activeFiresData = data?.features || [];
          return activeFiresData;
        } catch (error) {
          console.warn('Failed to load active fires data for perimeter filtering:', error);
          activeFiresData = [];
          return activeFiresData;
        }
      }

      /** Distance between two lat/lng points in meters (delegates to Leaflet's Haversine) */
      const calculateDistance = (lat1, lng1, lat2, lng2) =>
        L.latLng(lat1, lng1).distanceTo(L.latLng(lat2, lng2));

      // Function to check if a point is inside a polygon using ray casting
      function pointInPolygon(lat, lng, coords) {
        let inside = false;
        for (let i = 0, j = coords.length - 1; i < coords.length; j = i++) {
          const xi = coords[i][0], yi = coords[i][1];
          const xj = coords[j][0], yj = coords[j][1];
          
          if (((yi > lng) !== (yj > lng)) && (lat < (xj - xi) * (lng - yi) / (yj - yi) + xi)) {
            inside = !inside;
          }
        }
        return inside;
      }

      // Function to calculate minimum distance from point to polygon edge
      function pointToPolygonDistance(pointLat, pointLng, coords) {
        let minDistance = Infinity;
        
        // Check if point is inside polygon first
        if (pointInPolygon(pointLat, pointLng, coords)) {
          return 0; // Point is inside the polygon
        }
        
        // Calculate distance to each edge of the polygon
        for (let i = 0; i < coords.length - 1; i++) {
          const segmentDistance = pointToLineSegmentDistance(
            pointLat, pointLng,
            coords[i][1], coords[i][0],     // lat1, lng1
            coords[i + 1][1], coords[i + 1][0] // lat2, lng2
          );
          minDistance = Math.min(minDistance, segmentDistance);
        }
        
        return minDistance;
      }

      // Function to calculate distance from point to line segment
      function pointToLineSegmentDistance(pointLat, pointLng, lat1, lng1, lat2, lng2) {
        // Convert to approximate Cartesian coordinates for easier calculation
        const x = pointLng, y = pointLat;
        const x1 = lng1, y1 = lat1;
        const x2 = lng2, y2 = lat2;
        
        const dx = x2 - x1;
        const dy = y2 - y1;
        
        if (dx === 0 && dy === 0) {
          // Line segment is a point
          return calculateDistance(pointLat, pointLng, lat1, lng1);
        }
        
        const t = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy)));
        const closestLat = y1 + t * dy;
        const closestLng = x1 + t * dx;
        
        return calculateDistance(pointLat, pointLng, closestLat, closestLng);
      }

      // Function to check if perimeter has nearby active fire
      function hasNearbyActiveFire(perimeterFeature, activeFires) {
        const perimeterProps = perimeterFeature.properties || {};
        const firstDate = perimeterProps.FIRSTDATE;
        const lastDate = perimeterProps.LASTDATE;
        
        if (!firstDate || !lastDate) {
          return false;
        }
        
        // Convert perimeter dates (epoch milliseconds) to Date objects
        const perimeterFirstDate = new Date(parseInt(firstDate));
        const perimeterLastDate = new Date(parseInt(lastDate));
        
        // Add/subtract 1 day tolerance (86400000 ms = 1 day)
        const toleranceMs = 86400000;
        const dateRangeStart = new Date(perimeterFirstDate.getTime() - toleranceMs);
        const dateRangeEnd = new Date(perimeterLastDate.getTime() + toleranceMs);
        
        // Check if this perimeter has dates in September-October 2025 (when our active fires are)
        const hasFallDate = dateRangeEnd.getFullYear() === 2025 && 
                           (dateRangeEnd.getMonth() >= 8 || dateRangeStart.getMonth() <= 9); // Sept-Oct
        
        // Log all NB perimeters with fall dates since there should be fewer now
        
        // Get perimeter geometry for proper distance calculation
        let perimeterGeometry = null;
        if (perimeterFeature.geometry) {
          if (perimeterFeature.geometry.type === 'Polygon') {
            perimeterGeometry = perimeterFeature.geometry.coordinates[0];
          } else if (perimeterFeature.geometry.type === 'MultiPolygon') {
            // Use the largest polygon for distance calculation
            let largestPolygon = perimeterFeature.geometry.coordinates[0][0];
            let maxArea = 0;
            
            for (const polygon of perimeterFeature.geometry.coordinates) {
              const area = polygon[0].length; // Simple approximation
              if (area > maxArea) {
                maxArea = area;
                largestPolygon = polygon[0];
              }
            }
            perimeterGeometry = largestPolygon;
          }
        }
        
        if (!perimeterGeometry) {
          return false;
        }
        
        // Calculate centroid
        let perimeterCenter = null;
        if (perimeterGeometry) {
          let sumLat = 0, sumLng = 0;
          for (let i = 0; i < perimeterGeometry.length - 1; i++) {
            sumLng += perimeterGeometry[i][0];
            sumLat += perimeterGeometry[i][1];
          }
          perimeterCenter = {
            lat: sumLat / (perimeterGeometry.length - 1),
            lng: sumLng / (perimeterGeometry.length - 1)
          };
        }
        
        // Check each active fire
        let nearbyFires = 0;
        let dateMatches = 0;
        let hasMatch = false;
        
        for (const fireFeature of activeFires) {
          const fireProps = fireFeature.properties || {};
          const timeDetected = fireProps.TIME_DETECTED;
          
          if (!timeDetected) continue;
          
          // Convert fire detection time (epoch milliseconds) to Date
          const fireDetectedDate = new Date(parseInt(timeDetected));
          
          // Calculate distance from fire point to polygon boundary
          const fireCoords = fireFeature.geometry.coordinates;
          const distance = pointToPolygonDistance(
            fireCoords[1], fireCoords[0], // fire lat, lng
            perimeterGeometry
          );
          
          // Log close fires for all NB perimeters
          
          if (distance <= 2000) { // 2km buffer from perimeter edge
            nearbyFires++;
            
            // Check if fire detection time falls within perimeter date range (+/- 1 day)
            if (fireDetectedDate >= dateRangeStart && fireDetectedDate <= dateRangeEnd) {
              dateMatches++;
              hasMatch = true;
            }
          }
        }
        
        
        return hasMatch;
      }

      // Create a custom layer group for active fire perimeters
      const activeFirePerimeters = L.layerGroup();
      let activeFirePerimetersLoaded = false;
      
      // Function to load and filter active fire perimeters
      async function loadActiveFirePerimeters() {
        if (activeFirePerimetersLoaded) return;
        
        try {
          // Load active fires data first
          const activeFires = await loadActiveFiresData();
          
          // Create a temporary layer to fetch only New Brunswick perimeters
          const tempLayer = L.esri.featureLayer({
            url: CONFIG.SERVICES.ACTIVE_PERIMETERS,
            where: "Province = 'New Brunswick'"
          });
          
          // Load all features and filter them
          tempLayer.query().run((error, featureCollection) => {
            if (error) {
              console.error('Error loading perimeters for filtering:', error);
              return;
            }
            
            let filteredCount = 0;
            
            // Filter features and add matching ones to our layer group
            featureCollection.features.forEach(feature => {
              const matchResult = hasNearbyActiveFire(feature, activeFires);
              if (matchResult) {
                filteredCount++;
                
                // Create a GeoJSON layer for this filtered perimeter
                const layer = L.geoJSON(feature, {
                  pane: 'perimetersPane',
                  style: () => ({
                    color: FireDataManager.getColorConfig().perimeter,
                    weight: 1.2,
                    fillOpacity: 0.25
                  }),
                  onEachFeature: (feature, layer) => {
                    const ha = feature?.properties?.AREA;
                    const props = feature.properties || {};
                    
                    // Add tooltip for area label
                    layer.bindTooltip(`<span class="perimeter-label" style="color:${FireDataManager.getColorConfig().perimeter}">${toNum(ha,1)} ha</span>`,
                      {permanent: true, className: 'perimeter-label-tooltip', direction: 'center', opacity: 0});
                    activeFirePerimeterLabelLayers.add(layer);
                    
                    // Add popup with detailed information
                    const formatDate = (timestamp) => {
                      if (!timestamp) return 'N/A';
                      try {
                        return new Date(parseInt(timestamp)).toLocaleDateString('en-CA', {
                          year: 'numeric', month: 'short', day: 'numeric'
                        });
                      } catch {
                        return 'N/A';
                      }
                    };
                    
                    const popupContent = `
                      <div class="popup-header">Active Fire Perimeter</div>
                      <div class="popup-body">
                        <p><strong>Area:</strong> ${toNum(ha,1)} hectares</p>
                        <p><strong>Object ID:</strong> ${props.OBJECTID || 'N/A'}</p>
                        <p><strong>UID:</strong> ${props.UID || 'N/A'}</p>
                        <p><strong>Province:</strong> ${props.Province || 'N/A'}</p>
                        <p><strong>Hot Count:</strong> ${props.HCOUNT || 'N/A'}</p>
                        <p><strong>First Date:</strong> ${formatDate(props.FIRSTDATE)}</p>
                        <p><strong>Last Date:</strong> ${formatDate(props.LASTDATE)}</p>
                        <p><em>Shows perimeters with active fire points within 500m and matching date ranges</em></p>
                        <p><small>Source: Natural Resources Canada</small></p>
                      </div>
                    `;
                    layer.bindPopup(popupContent);
                  }
                });
                
                // Add to our layer group
                activeFirePerimeters.addLayer(layer);
              }
            });
            
            activeFirePerimetersLoaded = true;
            
            // Update labels if the layer is currently visible
            if (map.hasLayer(activeFirePerimeters)) {
              setActiveFirePerimeterLabels();
            }
          });
          
        } catch (error) {
          console.error('Error in loadActiveFirePerimeters:', error);
        }
      }
      
      const setActiveFirePerimeterLabels = LayerManager.labels.createZoomLabelUpdater(map, activeFirePerimeterLabelLayers, 11);
      activeFirePerimeters.on('load', setActiveFirePerimeterLabels);
      
      // Add active fire perimeters layer to map by default
      activeFirePerimeters.addTo(map);
      
      // Load the layer data immediately since it's enabled by default
      loadActiveFirePerimeters();

      const nbBoundary = L.esri.featureLayer({
        url: CONFIG.SERVICES.CANADA_PROVINCES,
        where:"Name_EN = 'New Brunswick'",
        pane:'nbBoundaryPane',
        style:()=>({color: FireDataManager.getColorConfig().boundary, weight:5, fill:false}),
        interactive:false
      }).addTo(map);

      // ---- Crown Land staged loader ----------------------------------------
      const crownProxy = LayerManager.crownLand.initProxy();
      LayerManager.crownLand.setupStaging(map, crownProxy, CONFIG);

      // ---- Counties (off by default) ---------------------------------------
      const countyLabelLayers = new Set();
      const counties = L.esri.featureLayer({
        url: CONFIG.SERVICES.NB_COUNTIES,
        pane: 'countiesPane',
        smoothFactor: 3,
        style: () => ({ color: '#ffffff', weight: 3.5, fill: false }),
        onEachFeature: (feature, layer) => {
          const p = feature?.properties || feature?.attributes || {};
          const name = p.ENG_NAME;
          layer.bindTooltip(`<span class="county-label">${name}</span>`, { permanent: true, direction: 'center', className: 'county-label-tooltip', opacity: 0 });
          countyLabelLayers.add(layer);
        }
      });
      const setCountyLabels = LayerManager.labels.createZoomLabelUpdater(map, countyLabelLayers, 8);
      counties.on('load', setCountyLabels);

      // ---- Sentinel imagery & burn bans ------------------------------------
      const sentinel2 = L.esri.imageMapLayer({ url: CONFIG.SERVICES.SENTINEL2, opacity: CONFIG.OPACITY.SENTINEL, pane:'sentinelPane' });
      sentinel2.on('load', ()=> sentinel2.bringToFront());
      const nbBurnBans = L.esri.featureLayer({
        url: `${CONFIG.SERVICES.NB_BURN_BANS}/0`,
        pane: 'burnBansPane',
        where: '1=1',
        style: function(feature) {
          const cat = feature.properties.PUBLICCATEGORY;
          const op = CONFIG.OPACITY.BURN_BANS;
          if (cat === 1) return { color: '#cc0000', weight: 1, fillColor: '#cc0000', fillOpacity: op, interactive: false };
          if (cat === 2) return { color: '#c8d400', weight: 1, fillColor: 'url(#burnBanHatch)', fillOpacity: op, interactive: false };
          if (cat === 3) return { color: '#3a8c3a', weight: 1, fillColor: 'url(#burnBanCross)', fillOpacity: op, interactive: false };
          return { weight: 0, fillOpacity: 0, interactive: false };
        }
      });
      nbBurnBans.addTo(map);

      // ---- Weather stations / radar / lightning / AQHI ----------------------
      function stationPopupHTML(p) {
        const fromDeg = Number(p.WindDirection);
        const kmh = Number(p.WindSpeed_kmh);
        const temp = p.Temperature_C !== '' && p.Temperature_C != null ? Math.round(Number(p.Temperature_C)) : null;
        const hum  = p.Humidity_Percent !== '' && p.Humidity_Percent != null ? Math.round(Number(p.Humidity_Percent)) : null;
        const name = escHTML(p.StationName || p.location_name_en || 'Weather station');
        const when = escHTML(p.observation_datetime_text_en || '');
        return `
          <div class="station-popup">
            <div class="station-name">${name}</div>
            <div><b>Wind:</b> ${Number.isFinite(kmh) ? kmh : '—'} km/h • From ${degToCompass(fromDeg)}${Number.isFinite(fromDeg) ? ' ('+Math.round(fromDeg)+'°)' : ''}</div>
            <div><b>Temp:</b> ${temp != null ? temp + '°C' : '—'}${hum != null ? ' • ' + hum + '%' : ''}</div>
            ${when ? `<div class="obs-time">${when}</div>` : ''}
          </div>`;
      }
      function stationSVG(p, size=84){
        const fromDeg = Number(p.WindDirection);
        const kmh = Number(p.WindSpeed_kmh);
        const temp = p.Temperature_C !== '' && p.Temperature_C != null ? Math.round(Number(p.Temperature_C)) : null;
        const hum = p.Humidity_Percent !== '' && p.Humidity_Percent != null ? Math.round(Number(p.Humidity_Percent)) : null;
        const scale = size/84;
        // Build the bottom line: "25°C • 32%" — combine to one line so it fits in the circle.
        // Circle bottom inner edge is at y≈78, so baseline must stay ≤74 with a 10px font.
        let bottomLine = '';
        if (temp != null && hum != null) bottomLine = `${temp}°C • ${hum}%`;
        else if (temp != null) bottomLine = `${temp}°C`;
        else if (hum != null) bottomLine = `${hum}%`;
        return `
          <svg class="ws-svg" width="${84*scale}" height="${84*scale}" viewBox="0 0 84 84" aria-hidden="true" role="img" style="position:relative; z-index:1; filter:drop-shadow(0 1px 4px rgba(0,0,0,.45))">
            <circle cx="42" cy="42" r="39" fill="#111827" stroke="#6b7280" stroke-width="2.5"></circle>
            ${Number.isFinite(fromDeg) ? `
              <g transform="rotate(${fromDeg} 42 42)">
                <path d="M42 22 L52 44 L42 36 L32 44 Z" fill="#3b82f6" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/>
              </g>
            ` : ''}
            <text x="42" y="20" text-anchor="middle" class="ws-small">From ${Number.isFinite(fromDeg) ? degToCompass(fromDeg) : '—'}</text>
            <text x="42" y="56" text-anchor="middle" class="ws-speed">${Number.isFinite(kmh) ? kmh : '—'} km/h</text>
            ${bottomLine ? `<text x="42" y="72" text-anchor="middle" class="ws-small">${bottomLine}</text>` : ''}
          </svg>`;
      }
      function makeStationMarker(feature, latlng) {
        const p = feature.properties || {};
        const icon = L.divIcon({ className: 'ws-div', html: stationSVG(p, 84), iconSize: [84, 84], iconAnchor: [42, 42], popupAnchor: [0, -42] });
        const m = L.marker(latlng, { icon, pane: 'weatherPane' });
        m.options._stationProps = p;
        const fromDeg = Number(p.WindDirection);
        const kmh = Number(p.WindSpeed_kmh);
        const temp = p.Temperature_C !== '' && p.Temperature_C != null ? Math.round(Number(p.Temperature_C)) : null;
        const hum  = p.Humidity_Percent !== '' && p.Humidity_Percent != null ? Math.round(Number(p.Humidity_Percent)) : null;
        m.bindTooltip(`Wind: ${Number.isFinite(kmh) ? kmh : '—'} km/h • From ${degToCompass(fromDeg)}${temp != null ? ' • ' + temp + '°C' : ''}${hum != null ? ' • ' + hum + '%' : ''}`, { direction: 'top', offset: [0, -42], opacity: 0 });
        m.bindPopup(stationPopupHTML(p), { pane: 'alwaysOnTopPopup' });
        return m;
      }
      const weatherStations = L.esri.Cluster.featureLayer({
        url: CONFIG.SERVICES.WEATHER_STATIONS,
        pane: 'weatherPane',
        clusterPane: 'weatherPane',
        spiderfyOnMaxZoom: true,
        disableClusteringAtZoom: 10,
        zoomToBoundsOnClick: false,
        showCoverageOnHover: false,
        pointToLayer: makeStationMarker,
        iconCreateFunction: (cluster) => {
          const center = cluster.getLatLng();
          const markers = cluster.getAllChildMarkers();
          let best = null, bestDist = Infinity;
          for (const m of markers) { const d = map.distance(center, m.getLatLng()); if (d < bestDist) { bestDist = d; best = m; } }
          const p = best?.options?._stationProps || {};
          return L.divIcon({
            className: 'ws-cluster-icon',
            html: `
              <div style="position:relative;display:inline-grid;place-items:center">
                ${stationSVG(p, 84)}
                <div style="position:absolute;bottom:4px;right:4px;z-index:2;background:#38f;border:2px solid #ffffff;border-radius:12px;
                            font:700 10px/1.1 Inter,system-ui,Arial;color:#ffffff;padding:2px 6px;box-shadow:0 1px 3px rgba(0,0,0,.2);pointer-events:none">
                  ${cluster.getChildCount()}
                </div>
              </div>`,
            iconSize: [84, 84], iconAnchor: [42, 42], popupAnchor: [0, -42] });
        }
      });

      const noaaRadar = L.esri.imageMapLayer({ url: CONFIG.SERVICES.NOAA_RADAR, opacity: CONFIG.OPACITY.RADAR, pane:'radarPane' });

      const lightningLayer = L.tileLayer.wms(CONFIG.SERVICES.GEOMET_WMS,{
        layers:'Lightning_2.5km_Density',version:'1.3.0',format:'image/png',transparent:true,opacity:1,pane:'lightningPane'
      });

      let lightningTimer=null;
      const startLightningRefresh=()=>{ if(!lightningTimer){ lightningTimer=setInterval(()=>{ lightningLayer.setParams({_ :Date.now()}); }, LIGHTNING_REFRESH_MS); } };
      const stopLightningRefresh = ()=>{ if(lightningTimer){ clearInterval(lightningTimer); lightningTimer=null; } };
      map.on('overlayadd',(e)=>{ 
        if(e.layer===lightningLayer) startLightningRefresh(); 
        if(e.layer===sentinel2) sentinel2.bringToFront();
        if(e.layer===smokeLayer) smokeOnEnabled();
      });
      map.on('overlayremove',(e)=>{
        if(e.layer===lightningLayer) stopLightningRefresh();
        if(e.layer===smokeLayer) smokeOnDisabled();
        // Stop webcam refresh timer when layer is removed
        if(e.layer===webcamsLayer && window._webcamRefreshTimer) {
          clearInterval(window._webcamRefreshTimer);
          window._webcamRefreshTimer = null;
        }
      });

        /* ===================== CWFIS (Fire Risk / Weather / Behavior) ===================== */
  // Window for sliders: past 30 days … next 14 days (local midnight steps)
  const CWFIS_PAST = 30, CWFIS_FUT = 14;
  const zeroTime = (d)=>{const c=new Date(d); c.setHours(0,0,0,0); return c;};
  const T0 = zeroTime(new Date());
  const addDays = (base, n)=>{ const d=new Date(base); d.setDate(d.getDate()+n); d.setHours(0,0,0,0); return d; };
  const yyyymmdd = (d)=>`${d.getFullYear()}${String(d.getMonth()+1).padStart(2,'0')}${String(d.getDate()).padStart(2,'0')}`;
  const niceDate = (d)=> d.toLocaleDateString(undefined,{year:'numeric',month:'short',day:'2-digit'});
  const dayDelta = (d)=> Math.round((zeroTime(d)-T0)/86400000);
  const dates = []; for(let i=-CWFIS_PAST;i<=CWFIS_FUT;i++) dates.push(addDays(T0,i));
  const cwfisLayerName = (baseCode, d) => {
    const delta = dayDelta(d), ymd = yyyymmdd(d);
    if (delta === 0) return `public:${baseCode}_current`;
    if (delta < 0)   return `public:${baseCode}${ymd}`;
    return `public:${baseCode}${ymd}${delta <= 2 ? 'sf' : 'xf'}`;
  };
  const annotate = (d)=> dayDelta(d)===0 ? 'Today' : (dayDelta(d)<0 ? `${niceDate(d)} · history` : `${niceDate(d)} · forecast ${dayDelta(d)<=2?'sf':'xf'}`);
  const CWFIS_WMS = 'https://cwfis.cfs.nrcan.gc.ca/geoserver/public/wms';
  const legendScaleForZoom = (z)=>{
    const mpp = 156543.03392804097/Math.pow(2,z);
    return Math.round(mpp*96*39.3701);
  };
  // pass the EXACT layer name (already includes 'public:' + date/suffix)
const legendURLForLayer = (fullyQualifiedLayer)=>{
  const u = new URL(CWFIS_WMS);
  u.search = new URLSearchParams({
    service:'WMS', request:'GetLegendGraphic', format:'image/png', transparent:'true',
    layer: fullyQualifiedLayer, width:'12', height:'9', sld_version:'1.1.0',
    LEGEND_OPTIONS:'forceLabels:on;fontSize:11',
    scale: String(legendScaleForZoom(map.getZoom()))
  }).toString();
  return u.toString();
};

  // Create the three WMS layers (not added by default)
  const riskLayer = L.tileLayer.wms(CWFIS_WMS, {
    layers: cwfisLayerName('fdr', T0), format:'image/png', transparent:true, version:'1.3.0',
    opacity:.6, pane:'perimetersPane', attribution:'CWFIS © Natural Resources Canada'
  });
  const fwiLayer = L.tileLayer.wms(CWFIS_WMS, {
    layers: cwfisLayerName('fwi', T0), format:'image/png', transparent:true, version:'1.3.0',
    opacity:.65, pane:'perimetersPane', attribution:'CWFIS © Natural Resources Canada'
  });
  const fbpLayer = L.tileLayer.wms(CWFIS_WMS, {
    layers: cwfisLayerName('hfi', T0), format:'image/png', transparent:true, version:'1.3.0',
    opacity:.7, pane:'perimetersPane', attribution:'CWFIS © Natural Resources Canada'
  });

      // ---- Smoke timeline (preloaded frame animation) -------------------------
      // ECCC RAQDPS surface PM2.5 via GeoMet WMS. The operational RAQDPS model
      // includes FireWork wildfire emissions from the same CWFIS fire
      // detections that drive firesmoke.ca, so plumes and timing correspond
      // with that site. firesmoke.ca-style playback: instead of re-querying
      // the WMS on every tick (one network round-trip per frame → lag and
      // flicker), we fetch one PNG per forecast hour for the current view,
      // preload them as stacked image overlays, and animate by swapping
      // opacities client-side.
      const smokeLayer = L.layerGroup([], { attribution: 'ECCC RAQDPS' });

      const smokeControls   = $('#smokeControls');
      const smokePlayBtn    = $('#smokePlay');
      const smokeSlider     = $('#smokeTime');
      const smokeTsLabel    = $('#smokeTimestamp');
      let smokeTimesMs = [], smokeIdx = 0, smokeTimer = null;
      // Autoplay when the layer is switched on (matches firesmoke.ca behaviour)
      let smokeShouldAutoplayNextOn = true, smokePendingAutoplay = false;

      // Frame cache: one record per timestamp.
      // state: 'idle' (not requested) | 'loading' | 'done' | 'error'
      let smokeFrames = [];        // [{ t, overlay, state }]
      let smokeExtent = null;      // L.LatLngBounds the frames were exported for
      let smokeZoom = null;        // zoom the frames were exported at
      let smokeLoadGen = 0;        // generation token — invalidates stale loads
      let smokeGhost = null;       // last visible overlay kept during a rebuild

      const smokeFmt = (ms) => {
        const d = new Date(ms);
        // Format in Atlantic time
        const atlanticOptions = {
          timeZone: 'America/Halifax', // Atlantic timezone
          month:'short', day:'numeric', hour:'2-digit', minute:'2-digit', hour12:false
        };
        const fullAtlanticOptions = {
          timeZone: 'America/Halifax',
          year:'numeric', month:'short', day:'2-digit', hour:'2-digit', minute:'2-digit', hour12:false
        };

        return isMobile()
          ? d.toLocaleString(undefined, atlanticOptions) + ' AT'
          : `${d.toLocaleString(undefined, fullAtlanticOptions)} (Atlantic)`;
      };

      function smokeUpdateLabel(){
        if (!smokeTimesMs.length) return;
        const errs = smokeFrames.filter(f => f.state === 'error').length;
        const done = smokeFrames.filter(f => f.state === 'done' || f.state === 'error').length;
        const total = smokeFrames.length;
        if (total && errs === total){
          smokeTsLabel.textContent = i18n('smoke_na');
          return;
        }
        const stamp = smokeFmt(smokeTimesMs[smokeIdx]);
        smokeTsLabel.textContent = (total && done < total)
          ? `${stamp} · loading ${done}/${total}`
          : stamp;
      }

      // Custom raster styling: hide the lowest smoke levels (below 15 µg/m³),
      // draw the next band as a transparent light grey, then ramp up through
      // yellow/orange/red. Applied via SLD_BODY; if GeoMet rejects the SLD the
      // first frame error flips smokeSldOk and frames rebuild with the
      // default style instead.
      let smokeSldOk = true;
      function smokeSld(layerName){
        const entries = [
          ['#9ca3af',    8, 0],     // < 8 µg/m³ (lightest levels) — not drawn
          ['#9ca3af',   20, 0.40],  // light — transparent light grey
          ['#fbbf24',   40, 0.55],  // moderate — amber
          ['#f97316',   80, 0.62],  // high — orange
          ['#ef4444',  150, 0.68],  // very high — red
          ['#7f1d1d', 2000, 0.75]   // extreme — dark red
        ].map(([c, q, o]) => `<ColorMapEntry color="${c}" quantity="${q}" opacity="${o}"/>`).join('');
        return '<?xml version="1.0" encoding="UTF-8"?>' +
          '<StyledLayerDescriptor version="1.0.0" xmlns="http://www.opengis.net/sld" xmlns:ogc="http://www.opengis.net/ogc" xmlns:xlink="http://www.w3.org/1999/xlink">' +
          `<NamedLayer><Name>${layerName}</Name><UserStyle><FeatureTypeStyle><Rule>` +
          `<RasterSymbolizer><Opacity>1</Opacity><ColorMap>${entries}</ColorMap></RasterSymbolizer>` +
          '</Rule></FeatureTypeStyle></UserStyle></NamedLayer></StyledLayerDescriptor>';
      }

      // Build the WMS GetMap URL for one timestamp over the given bounds
      function smokeExportUrl(tMs, bounds, w, h){
        const nw = L.CRS.EPSG3857.project(bounds.getNorthWest());
        const se = L.CRS.EPSG3857.project(bounds.getSouthEast());
        const params = new URLSearchParams({
          SERVICE: 'WMS', VERSION: '1.3.0', REQUEST: 'GetMap',
          LAYERS: smokeWmsLayer, STYLES: '',
          CRS: 'EPSG:3857',
          BBOX: `${nw.x},${se.y},${se.x},${nw.y}`,
          WIDTH: String(w), HEIGHT: String(h),
          FORMAT: 'image/png', TRANSPARENT: 'true',
          // XML exceptions (not in-image) so a bad request fires the <img>
          // error handler instead of silently rendering an exception picture
          EXCEPTIONS: 'XML',
          TIME: new Date(tMs).toISOString().replace(/\.\d{3}Z$/, 'Z')
        });
        if (smokeSldOk) params.set('SLD_BODY', smokeSld(smokeWmsLayer));
        return `${GEOMET_WMS_URL}?${params}`;
      }

      // Verify GetMap works before frames rely on it — a Canada-wide probe
      // whose pixels are actually inspected. MapServer can accept an SLD yet
      // render a fully transparent image (wrong band mapping, thresholds above
      // all current values), which would look like "smoke never draws". If the
      // SLD probe is blank while the default style shows data, drop the SLD.
      async function smokeVerifySld(layerName, tMs){
        const probe = async (withSld) => {
          const params = new URLSearchParams({
            SERVICE: 'WMS', VERSION: '1.3.0', REQUEST: 'GetMap',
            LAYERS: layerName, STYLES: '', CRS: 'EPSG:3857',
            BBOX: '-15584728,5160979,-5788613,11068715', // all of Canada
            WIDTH: '256', HEIGHT: '128',
            FORMAT: 'image/png', TRANSPARENT: 'true', EXCEPTIONS: 'XML',
            TIME: new Date(tMs).toISOString().replace(/\.\d{3}Z$/, 'Z')
          });
          if (withSld) params.set('SLD_BODY', smokeSld(layerName));
          const res = await fetch(`${GEOMET_WMS_URL}?${params}`);
          const ct = res.headers.get('content-type') || '';
          if (res.ok && ct.startsWith('image')) return { blob: await res.blob() };
          return { err: (await res.text()).slice(0, 400).replace(/\s+/g, ' ') };
        };
        const visiblePixels = async (blob) => {
          const bmp = await createImageBitmap(blob);
          const cv = D.createElement('canvas');
          cv.width = bmp.width; cv.height = bmp.height;
          const ctx = cv.getContext('2d', { willReadFrequently: true });
          ctx.drawImage(bmp, 0, 0);
          const d = ctx.getImageData(0, 0, cv.width, cv.height).data;
          let n = 0;
          for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++;
          return n;
        };
        try {
          const s = await probe(true);
          if (s.err){
            smokeSldOk = false;
            console.warn('Smoke: custom SLD rejected — using default style. Server said:', s.err);
            const p = await probe(false);
            if (p.err) console.error('Smoke: default-style GetMap ALSO failed. Server said:', p.err);
            return;
          }
          const sPix = await visiblePixels(s.blob);
          if (sPix > 0){
            console.info(`Smoke: custom SLD accepted (${sPix} visible pixels in Canada-wide probe).`);
            return;
          }
          const p = await probe(false);
          const pPix = p.err ? -1 : await visiblePixels(p.blob);
          if (pPix > 0){
            smokeSldOk = false;
            console.warn(`Smoke: custom SLD renders fully transparent while the default style shows ${pPix} visible pixels — using default style.`);
          } else {
            console.info('Smoke: probe shows no visible smoke in either style right now (air is likely clean below the styling thresholds).');
          }
        } catch (e) {
          smokeSldOk = false;
          console.warn('Smoke: SLD probe failed — using default style.', e);
        }
      }

      // Throttled loader — keeps at most SMOKE.CONCURRENCY downloads in flight,
      // always fetching the idle frame nearest ahead of the playhead first.
      function smokePump(){
        const gen = smokeLoadGen;
        if (!smokeFrames.length || !map.hasLayer(smokeLayer)) return;
        let inFlight = smokeFrames.filter(f => f.state === 'loading').length;
        const n = smokeFrames.length;
        while (inFlight < (CONFIG.SMOKE.CONCURRENCY || 4)){
          let idx = -1;
          for (let k = 0; k < n; k++){
            const i = (smokeIdx + k) % n;
            if (smokeFrames[i].state === 'idle'){ idx = i; break; }
          }
          if (idx < 0) break;
          const f = smokeFrames[idx];
          f.state = 'loading';
          inFlight++;
          f.overlay.once('load', () => {
            if (gen !== smokeLoadGen) return;
            f.state = 'done';
            if (idx === smokeIdx) smokeShowFrame(idx);
            smokeUpdateLabel();
            smokePump();
          });
          f.overlay.once('error', () => {
            if (gen !== smokeLoadGen) return;
            if (smokeSldOk){
              // The custom SLD may have been rejected — retry all frames once
              // with the service's default style before flagging errors.
              smokeSldOk = false;
              console.warn('Smoke: frame failed with custom SLD — rebuilding with default style.');
              smokeRebuildFrames();
              return;
            }
            f.state = 'error';
            smokeUpdateLabel();
            smokePump();
          });
          smokeLayer.addLayer(f.overlay); // adding starts the download
        }
      }

      // Make frame i the visible one (only called once its image has loaded)
      function smokeShowFrame(i){
        if (smokeGhost){ smokeLayer.removeLayer(smokeGhost); smokeGhost = null; }
        smokeFrames.forEach((f, j) => {
          if (f.overlay) f.overlay.setOpacity(j === i ? CONFIG.SMOKE.OPACITY : 0);
        });
      }

      // (Re)export all frames for the current view. Keeps whatever frame is on
      // screen visible until its replacement arrives, so pans don't blank out.
      function smokeRebuildFrames(){
        if (!smokeTimesMs.length || !map.hasLayer(smokeLayer)) return;
        smokeLoadGen++;

        // Keep the currently visible frame as a "ghost" during the reload
        const visible = smokeFrames.find(f => f.state === 'done' && f.overlay?.options && f.overlay._image && parseFloat(f.overlay._image.style.opacity) > 0);
        if (smokeGhost) smokeLayer.removeLayer(smokeGhost);
        smokeGhost = visible ? visible.overlay : null;
        smokeFrames.forEach(f => { if (f.overlay && f.overlay !== smokeGhost) smokeLayer.removeLayer(f.overlay); });

        smokeExtent = map.getBounds().pad(CONFIG.SMOKE.PAD ?? 0.25);
        smokeZoom = map.getZoom();
        const size = map.getSize();
        const factor = 1 + 2 * (CONFIG.SMOKE.PAD ?? 0.25);
        const maxPx = CONFIG.SMOKE.MAX_PX || 1400;
        let w = Math.round(size.x * factor), h = Math.round(size.y * factor);
        const scale = Math.min(1, maxPx / Math.max(w, h));
        w = Math.max(1, Math.round(w * scale)); h = Math.max(1, Math.round(h * scale));

        console.info('Smoke: sample frame URL —', smokeExportUrl(smokeTimesMs[smokeIdx] ?? smokeTimesMs[0], smokeExtent, w, h));
        smokeFrames = smokeTimesMs.map((t) => ({
          t,
          state: 'idle',
          overlay: L.imageOverlay(smokeExportUrl(t, smokeExtent, w, h), smokeExtent, {
            pane: 'smokePane', opacity: 0, interactive: false, alt: '',
            crossOrigin: 'anonymous', className: 'smoke-frame'
          })
        }));
        smokeUpdateLabel();
        smokePump();
      }

      function smokeSetIndex(i){
        if (!smokeTimesMs.length) return;
        smokeIdx = Math.max(0, Math.min(smokeTimesMs.length - 1, i));
        smokeSlider.value = String(smokeIdx);
        smokeUpdateLabel();
        const f = smokeFrames[smokeIdx];
        if (f?.state === 'done') smokeShowFrame(smokeIdx);
        else smokePump(); // not ready — keep current frame visible, bump priority
      }

      // Advance the playhead. Skips failed frames; if the next frame is still
      // downloading, hold the current one (no blank flash) and try next tick.
      function smokeAdvance(){
        const n = smokeTimesMs.length;
        if (!n) return;
        let next = (smokeIdx + 1) % n, guard = 0;
        while (smokeFrames[next]?.state === 'error' && guard++ < n) next = (next + 1) % n;
        if (!smokeFrames[next] || smokeFrames[next].state === 'error') return;
        if (smokeFrames[next].state !== 'done'){ smokePump(); return; }
        smokeSetIndex(next);
      }
      function smokePlay(){
        if (smokeTimer || !smokeTimesMs.length) return;
        smokePlayBtn.textContent = '⏸';
        smokeTimer = setInterval(smokeAdvance, SMOKE_FRAME_MS);
      }
      function smokePause(){ smokePlayBtn.textContent = '▶'; if (smokeTimer){ clearInterval(smokeTimer); smokeTimer = null; } }
      smokePlayBtn.addEventListener('click', () => (smokeTimer ? smokePause() : smokePlay()));
      smokeSlider.addEventListener('input', (e) => { smokePause(); smokeSetIndex(parseInt(e.target.value, 10)); });

      // Layer toggled on/off (called from the shared overlayadd/remove handlers)
      function smokeOnEnabled(){
        if (!smokeTimesMs.length) return; // initSmokeTimes will pick it up
        if (!smokeFrames.length || !smokeExtent || smokeZoom !== map.getZoom() || !smokeExtent.contains(map.getBounds())){
          smokeRebuildFrames();
        } else {
          smokePump();
          smokeSetIndex(smokeIdx);
        }
        if (smokePendingAutoplay || smokeShouldAutoplayNextOn){
          smokePlay();
          smokePendingAutoplay = false;
          smokeShouldAutoplayNextOn = false;
        }
      }
      function smokeOnDisabled(){
        smokePause();
        smokeShouldAutoplayNextOn = true;
      }

      // Re-export frames when the user pans/zooms beyond the fetched extent
      let _smokeMoveT = null;
      map.on('moveend', () => {
        if (!map.hasLayer(smokeLayer) || !smokeTimesMs.length) return;
        clearTimeout(_smokeMoveT);
        _smokeMoveT = setTimeout(() => {
          if (!map.hasLayer(smokeLayer)) return;
          if (smokeExtent && smokeZoom === map.getZoom() && smokeExtent.contains(map.getBounds())) return;
          smokeRebuildFrames();
        }, 500);
      });

      const nearestIndex = (arr, target) => { let bestI = 0, bestD = Infinity; for (let i=0;i<arr.length;i++){ const d = Math.abs(arr[i]-target); if(d<bestD){ bestD=d; bestI=i; } } return bestI; };


async function initSmokeTimes(){
  const setLabel = (txt) => smokeTsLabel.textContent = txt;
  const hour = 3_600_000;

  // Fallback only: hourly steps from (now - HOURS_BACK) to the forecast horizon
  const buildWindow = () => {
    const now = Date.now();
    const start = now - (now % hour) - (CONFIG.SMOKE.HOURS_BACK ?? 6) * hour;
    const end = now - (now % hour) + (CONFIG.SMOKE.HOURS_FORWARD ?? 48) * hour;
    const times = [];
    for (let t = start; t <= end && times.length < (CONFIG.SMOKE.MAX_FRAMES || 56); t += hour) times.push(t);
    return times;
  };

  // Parse the WMS time dimension ("start/end/PT1H", possibly a comma list of
  // ranges and/or single instants) into epoch-ms steps. Anchored to the named
  // layer's <Name> entry so a full (unfiltered) capabilities doc still parses
  // the right layer's dimension. Handles both 1.3.0 <Dimension> content and
  // 1.1.1-style <Extent> content.
  const parseTimeDimension = (xml, layerName) => {
    const at = xml.indexOf(`<Name>${layerName}</Name>`);
    if (at < 0) return null;
    const scope = xml.slice(at, at + 20_000);
    const m = scope.match(/<Dimension[^>]*name="time"[^>]*>([^<]+)<\/Dimension>/i)
           || scope.match(/<Extent[^>]*name="time"[^>]*>([^<]+)<\/Extent>/i);
    if (!m) return null;
    const times = [];
    for (const part of m[1].trim().split(',')){
      const p = part.trim();
      if (!p) continue;
      if (p.includes('/')){
        const [s, e, step] = p.split('/');
        const start = Date.parse(s), end = Date.parse(e);
        if (!Number.isFinite(start) || !Number.isFinite(end)) continue;
        const hm = /^PT(\d+)H$/i.exec(step || 'PT1H');
        const stepMs = hm ? Number(hm[1]) * hour : hour;
        for (let t = start; t <= end; t += stepMs) times.push(t);
      } else {
        const t = Date.parse(p);
        if (Number.isFinite(t)) times.push(t);
      }
    }
    return times.length ? times.sort((a, b) => a - b) : null;
  };

  const applyTimes = (times) => {
    smokeTimesMs = times;
    smokeSlider.max = String(times.length - 1);
    smokeIdx = nearestIndex(times, Date.now());
    smokeSlider.value = String(smokeIdx);
    if (map.hasLayer(smokeLayer)) smokeOnEnabled();
    else setLabel(smokeFmt(times[smokeIdx]));
  };

  setLabel('Loading…');

  // Ask GeoMet which forecast hours actually exist for the smoke layer, so
  // the timeline and every frame line up exactly with the model run. Probe
  // each candidate layer name until one advertises a time dimension.
  for (const candidate of SMOKE_WMS_CANDIDATES){
    try {
      const ac = new AbortController();
      const timer = setTimeout(() => ac.abort(), 10_000);
      const capsUrl = `${GEOMET_WMS_URL}?lang=en&service=WMS&version=1.3.0&request=GetCapabilities&LAYERS=${encodeURIComponent(candidate)}&t=${Date.now()}`;
      const res = await fetch(capsUrl, { signal: ac.signal });
      clearTimeout(timer);
      if (!res.ok) throw new Error(`GetCapabilities responded ${res.status}`);
      const xml = await res.text();
      const modelTimes = parseTimeDimension(xml, candidate);
      if (!modelTimes) throw new Error(`no time dimension (response starts: ${xml.slice(0, 200).replace(/\s+/g, ' ')})`);

      smokeWmsLayer = candidate;

      // Trim to the configured window around now, capped at MAX_FRAMES
      const now = Date.now();
      const winStart = now - (CONFIG.SMOKE.HOURS_BACK ?? 6) * hour;
      const winEnd = now + (CONFIG.SMOKE.HOURS_FORWARD ?? 48) * hour;
      let times = modelTimes.filter(t => t >= winStart && t <= winEnd);
      if (!times.length) times = modelTimes; // run entirely outside window — show it all
      times = times.slice(0, CONFIG.SMOKE.MAX_FRAMES || 56);
      console.info(`Smoke: GeoMet layer ${candidate}, ${times.length} frames, ${new Date(times[0]).toISOString()} → ${new Date(times[times.length - 1]).toISOString()}`);
      await smokeVerifySld(candidate, times[nearestIndex(times, Date.now())]);
      applyTimes(times);
      return;
    } catch (e) {
      console.warn(`Smoke: GeoMet layer ${candidate} failed —`, e);
    }
  }
  console.error('Smoke timeline init failed for all GeoMet layers; assuming hourly window.');
  applyTimes(buildWindow());
}
initSmokeTimes();


      // ---- Mobile stacking & legend sizing ---------------------------------
      const safeProbe = $('#sai-probe');
      const getSafeBottom = () => (safeProbe?.offsetHeight || 0);
      const BASE_GAP = 10, LEGEND_SMOKE_GAP = 16, FOOTER_SMOKE_GAP = 10;

      /** @type {HTMLElement|null} Cached legend DOM reference */
      let _legendEl = null;
      const getLegendEl = () => _legendEl || (_legendEl = D.querySelector('.leaflet-control-layers'));

      function sizeLegendWidth(){
        const legend = getLegendEl();
        if (!legend) return;
        const vvW = (window.visualViewport?.width) || window.innerWidth || D.documentElement.clientWidth || 0;
        const cap = Math.max(240, Math.floor(vvW - 24));
        // Batch DOM writes – set fit-content first, read scrollWidth once, then finalize
        legend.style.maxWidth = cap + 'px';
        legend.style.width = 'fit-content';
        const sw = legend.scrollWidth;
        const desired = Math.min(sw, cap);
        legend.style.width = desired + 'px';
        legend.style.overflowX = (sw > desired) ? 'auto' : 'hidden';
        return desired;
      }

      function sizeLegendHeight(){
        const legend = getLegendEl();
        if (!legend) return;

        const vvH = (window.visualViewport && window.visualViewport.height) || window.innerHeight || D.documentElement.clientHeight || 0;
        const rect = legend.getBoundingClientRect();
        const topY = Math.max(0, rect.top);

        const smokeVisible = (getComputedStyle(smokeControls).display !== 'none');
        const smokeH = smokeVisible ? (smokeControls.getBoundingClientRect().height || 0) : 0;

        const safeB = getSafeBottom();
        const reserve = (smokeVisible ? (smokeH + LEGEND_SMOKE_GAP) : 0) + (BASE_GAP * 2) + safeB + 8;
        const maxH = Math.max(120, Math.floor(vvH - topY - reserve));

        legend.style.maxHeight = maxH + 'px';
        legend.style.overflowY = 'auto';
        legend.style.webkitOverflowScrolling = 'touch';
      }

      const sizeLegend = () => { sizeLegendWidth(); sizeLegendHeight(); };
      const rAF = (fn)=>requestAnimationFrame(()=>requestAnimationFrame(fn));

      function onGlobalReflow(){
        requestAnimationFrame(() => {
          updateBottomStackAndLegend();
          if (smokeTimesMs.length) smokeUpdateLabel();
        });
      }
      const updateBottomStackAndLegend = ()=>{
        const mobile = isMobile();
        const root = D.documentElement;
        // Dock the smoke timeline just above the bottom action panel:
        // measure from the viewport bottom to the panel's top edge
        const bottomPanel = D.getElementById('bottomPanel');
        const vpH = (window.visualViewport?.height) || window.innerHeight || 0;
        const bpTop = bottomPanel ? bottomPanel.getBoundingClientRect().top : vpH;
        const bpClearance = Math.max(0, Math.ceil(vpH - bpTop));

        const smokeVisible = (getComputedStyle(smokeControls).display !== 'none');
        const smokeH = smokeVisible ? (smokeControls.getBoundingClientRect().height || 0) : 0;

        if (!mobile){
          root.style.setProperty('--fs-bottom', '86px');
          root.style.setProperty('--smoke-bottom', (bpClearance + 12) + 'px');
          // AQHI legend sits above the smoke timeline when it's showing
          root.style.setProperty('--aqhi-bottom', (bpClearance + 12 + (smokeVisible ? smokeH + 10 : 0)) + 'px');
          root.style.setProperty('--legend-bottom-reserve', '180px');
          sizeLegend(); return;
        }

        const safeB = getSafeBottom();

        const smokeBottom = bpClearance + FOOTER_SMOKE_GAP;
        root.style.setProperty('--smoke-bottom', smokeBottom + 'px');
        root.style.setProperty('--aqhi-bottom', (smokeBottom + (smokeVisible ? smokeH + 10 : 0)) + 'px');
        root.style.setProperty('--fs-bottom', (FOOTER_SMOKE_GAP + safeB + FOOTER_SMOKE_GAP) + 'px');

        const reserve = (smokeVisible ? (smokeH + LEGEND_SMOKE_GAP) : 0) + (BASE_GAP * 2) + safeB + 8;
        root.style.setProperty('--legend-bottom-reserve', Math.max(140, Math.round(reserve)) + 'px');

        sizeLegend();
      };

      updateBottomStackAndLegend();

      window.addEventListener('resize', onGlobalReflow, { passive:true });
      window.addEventListener('orientationchange', () => rAF(onGlobalReflow), { passive:true });
      if (window.visualViewport){
        const onVV = () => rAF(onGlobalReflow);
        visualViewport.addEventListener('resize', onVV, { passive:true });
        visualViewport.addEventListener('scroll', onVV, { passive:true });
      }
      if (document.fonts && document.fonts.ready) { document.fonts.ready.then(() => rAF(onGlobalReflow)); }

      // NOTE: We will replace the original smoke overlayadd/overlayremove handlers
      // with inline-mount versions AFTER the Layers control is built.

      const ro = ('ResizeObserver' in window) ? new ResizeObserver(() => rAF(onGlobalReflow)) : null;
      ro?.observe(smokeControls);

      // AQHI — official ECCC scale colours (index 0 = AQHI 1 … index 10 = 10+)
      const AQHI_COLORS = ['#01cbff','#0099cb','#016797','#fffe03','#ffcb00','#ff9835','#fd6866','#fe0002','#cc0001','#9a0100','#640100'];
      const AQHI_DARK_TEXT = new Set([0, 3, 4]); // light cyan / yellows need dark text
      const aqhiScaleIdx = (v) => Math.min(Math.max(Math.round(v), 1), 11) - 1;
      const aqhiRiskLabel = (v) => v == null ? '—' : v >= 10 ? 'Very High Risk' : v >= 7 ? 'High Risk' : v >= 4 ? 'Moderate Risk' : 'Low Risk';
      const aqhiLayer = L.esri.featureLayer({
        url:'https://services.arcgis.com/wjcPoefzjpzCgffS/ArcGIS/rest/services/aqhi_stations_observations_realtime/FeatureServer/1',
        pane:'aqiPane',
        pointToLayer:(feature,latlng)=> {
          const p=feature.properties||{};
          const raw=p.aqhi??p.aqhi_round; const val=(raw==null||Number.isNaN(Number(raw)))?null:Number(raw);
          const label=aqhiRiskLabel(val);
          const idx=val==null?null:aqhiScaleIdx(val);
          const color=idx==null?'#6b7280':AQHI_COLORS[idx];
          const txt=(idx!=null&&AQHI_DARK_TEXT.has(idx))?'#1f2937':'#fff';
          const icon=L.divIcon({className:'aqi-badge-icon',
            html:`<div class="aqhi-chip" style="background:${color};color:${txt}"><i class="fa-solid fa-wind"></i></div>`,
            iconSize:[30,30], iconAnchor:[15,15], popupAnchor:[0,-16]});
          const m=L.marker(latlng,{icon});
          const loc=p.location_name_en||''; const when=p.observation_datetime_text_en||'';
          m.bindTooltip(`${loc?loc+' — ':''}AQHI ${val ?? '—'} • ${label}${when?' • '+when:''}`,{direction:'top',offset:[0,-18],opacity:0});
          return m;
        }
      });

      // AQHI legend — docked bottom-center just above the smoke timeline (or
      // above the bottom panel when the timeline is hidden); shown while the
      // AQHI layer is on. Its bottom offset (--aqhi-bottom) is maintained by
      // updateBottomStackAndLegend.
      const aqhiLegendEl = D.createElement('div');
      aqhiLegendEl.className = 'aqhi-legend';
      aqhiLegendEl.innerHTML = (() => {
        const chips = AQHI_COLORS.map((c, i) =>
          `<span class="aqhi-legend-chip" style="background:${c};color:${AQHI_DARK_TEXT.has(i)?'#1f2937':'#fff'}">${i === 10 ? '+' : i + 1}</span>`).join('');
        return `
          <div class="aqhi-legend-title"><i class="fa-solid fa-wind"></i> Air Quality Health Index</div>
          <div class="aqhi-legend-chips">${chips}</div>
          <div class="aqhi-legend-scale"><span>Low</span><span>Moderate</span><span>High</span><span>Very&nbsp;High</span></div>`;
      })();
      D.body.appendChild(aqhiLegendEl);
      const setAqhiLegendVisible = (on) => {
        aqhiLegendEl.style.display = on ? 'block' : 'none';
        updateBottomStackAndLegend();
      };
      map.on('overlayadd',    (e) => { if (e.layer === aqhiLayer) setAqhiLegendVisible(true); });
      map.on('overlayremove', (e) => { if (e.layer === aqhiLayer) setAqhiLegendVisible(false); });
      if (map.hasLayer(aqhiLayer)) setAqhiLegendVisible(true);

      // ---- Aircraft ---------------------------------------------------------
      const planesLayer = L.layerGroup();
      const planeMarkers=new Map();
      const planeIcon=(heading)=> L.divIcon({
        className:'plane-div-icon',
        html:`<div style="transform:rotate(-45deg);transform-origin:center;display:inline-block;">
                <div style="transform:rotate(${Number.isFinite(heading)?heading:0}deg);font-size:26px;filter:drop-shadow(0 2px 2px rgba(0,0,0,.25))">✈️</div>
              </div>`,
        iconSize:[30,46],iconAnchor:[15,23]
      });
      const upsertPlane=(id,lat,lon,hdg,callsign,vel)=> {
        const html = `<b>${callsign||'Unknown'}</b><br>Heading: ${Number.isFinite(hdg)?Math.round(hdg):'—'}°<br>Speed: ${vel!=null?Math.round(vel*1.94384):'—'} kt`;
        let m=planeMarkers.get(id);
        if(!m){
          m=L.marker([lat,lon],{icon:planeIcon(hdg),pane:'planesPane',keyboard:false,zIndexOffset:10000}).bindPopup(html,{pane:'alwaysOnTopPopup'});
          bindHoverTogglePopup(m);
          m.addTo(planesLayer); planeMarkers.set(id,m);
        } else {
          m.setLatLng([lat,lon]); m.setIcon(planeIcon(hdg)); m.setPopupContent(html);
        }
      };
      const pruneMissing=(seen)=>{ for(const [k,m] of planeMarkers.entries()){ if(!seen.has(k)){ planesLayer.removeLayer(m); planeMarkers.delete(k); } } };
      async function fetchOpenSky(){ try{
        const [[lamin,lomin],[lamax,lomax]] = NB_BOUNDS;
        const r=await fetch(`${OPEN_SKY_URL}?lamin=${lamin}&lomin=${lomin}&lamax=${lamax}&lomax=${lomax}`, { cache:'no-store' });
        if(!r.ok) throw new Error(r.statusText);
        const data=await r.json(); const states=Array.isArray(data.states)?data.states:[]; const seen=new Set();
        for(const s of states){
          const icao24=s[0], callsign=(s[1]||'').trim().toUpperCase(), lon=s[5], lat=s[6], vel=s[9], hdg=s[10];
          if(!icao24||lat==null||lon==null) continue; seen.add(icao24); upsertPlane(icao24,lat,lon,hdg,callsign,vel);
        }
        pruneMissing(seen);
      } catch(e){ console.warn('OpenSky fetch failed:', e); } }
      let planesTimer=null;
      planesLayer.on('add',()=>{ fetchOpenSky(); if(!planesTimer) planesTimer=setInterval(fetchOpenSky, PLANES_REFRESH_MS); });
      planesLayer.on('remove',()=>{ if(planesTimer){ clearInterval(planesTimer); planesTimer=null; } });

      // ---- City labels with zoom-based visibility ------------------------------------------------------
      const CITY_DATA = [
        // Major cities (50,000+)
        ['Moncton',46.0878,-64.7782,79000],['Saint John',45.2733,-66.0633,69000],['Fredericton',45.9636,-66.6431,63000],
        
        // Large cities (15,000+)
        ['Dieppe',46.0842,-64.6877,28500],['Riverview',46.0617,-64.8052,20500],['Miramichi',47.0281,-65.5019,17500],
        ['Quispamsis',45.4319,-65.9469,19500],['Edmundston',47.3730,-68.3251,16000],
        
        // Medium cities (5,000-15,000)
        ['Rothesay',45.3830,-65.9965,12000],['Bathurst',47.6186,-65.6517,12000],['Oromocto',45.8491,-66.4828,9500],
        ['Shediac',46.2197,-64.5403,7000],['Campbellton',48.0075,-66.6731,6700],['Sackville',45.8960,-64.3688,5500],
        ['Grand Bay-Westfield',45.3629,-66.2306,5200],['Woodstock',46.1527,-67.6016,5200],['Grand Falls',47.0469,-67.7394,5200],
        ['Memramcook',46.0020,-64.5480,5000],
        
        // Small cities (2,000-5,000)
        ['Tracadie',47.5081,-64.9117,4800],['St. Stephen',45.1942,-67.2756,4500],['Hampton',45.5322,-65.8332,4400],
        ['Sussex',45.7221,-65.5060,4300],['Caraquet',47.7943,-64.9386,4200],['Dalhousie',48.0658,-66.3737,2900],
        ['Shippagan',47.7400,-64.7078,2700],['Bouctouche',46.4711,-64.7400,2400],['Minto',46.1480,-66.0840,2400],
        ['Cap-Pelé',46.2260,-64.2750,2400],['Saint-Quentin',47.5120,-67.3920,2100],['St. Andrews',45.0730,-67.0530,2100],
        
        // Towns (1,000-2,000)
        ['Perth-Andover',46.7372,-67.7089,1600],['Florenceville-Bristol',46.4448,-67.6170,1600],['Neguac',47.2420,-65.0580,1500],
        ['St. George',45.1290,-66.8270,1500],['Petit-Rocher',47.7900,-65.7130,1400],['Bas-Caraquet',47.7860,-64.9730,1400],
        ['Richibucto',46.6770,-64.8710,1300],['Saint-Léonard',47.1640,-67.9250,1300],['Hillsborough',45.9190,-64.7630,1300],
        ['Rogersville',46.7370,-65.4380,1200],['Chipman',46.1680,-65.8820,1200],['McAdam',45.5940,-67.3250,1100],
        ['Plaster Rock',46.9108,-67.3949,1100],
        
        // Villages & small towns (under 1,000)
        ['Nackawic',45.9960,-67.2510,950],['Hartland',46.2990,-67.5150,950],['Kedgwick',47.6450,-67.3430,950],
        ['Blacks Harbour',45.0520,-66.7880,900],['Rexton',46.6490,-64.8750,830],['Doaktown',46.5550,-66.1180,800]
      ];

      // City zoom thresholds based on population
      const getCityZoomThreshold = (pop) => {
        if (pop >= 50000) return 6;  // Major cities (Moncton, Saint John, Fredericton)
        if (pop >= 15000) return 7;  // Large cities (Dieppe, Riverview, Miramichi, etc.)
        if (pop >= 5000) return 8;   // Medium cities
        if (pop >= 2000) return 9;   // Small cities
        return 10;                   // Towns and villages
      };

      let cityMarkers = [];
      let cityClusters = null;

      function makeCityMarker(name, lat, lng, pop) {
        const marker = L.marker([lat, lng], { 
          icon: L.divIcon({ html:'', iconSize:[0,0] }), 
          interactive: true, 
          zIndexOffset: 1000 
        }).bindTooltip(`<span class="city-label">${name}</span>`, { 
          permanent: true, 
          direction: 'top', 
          className: 'city-label-tooltip', 
          interactive: true,
          pane: 'cityLabelPane'   // below fire markers so a name never hides a fire 
        });
        
        marker.options._name = name;
        marker.options._pop = Number.isFinite(pop) ? pop : 0;
        marker.options._zoomThreshold = getCityZoomThreshold(pop);
        
        const handler = () => cityToFires(name, marker.getLatLng());
        marker.on('click', handler);
        marker.getTooltip()?.on('click', handler);
        return marker;
      }

      // Create all city markers
      CITY_DATA.forEach(([name, lat, lng, pop]) => {
        cityMarkers.push(makeCityMarker(name, lat, lng, pop));
      });

      // Create a layer group for cities with zoom-based visibility
      const cityLayer = L.layerGroup();
      
      function updateCityVisibility() {
        const zoom = map.getZoom();
        const bounds = map.getBounds();
        
        // Clear current cities
        cityLayer.clearLayers();
        
        // Filter cities that should be visible at current zoom
        const visibleCities = cityMarkers.filter(marker => 
          zoom >= marker.options._zoomThreshold
        );

        // Always check for clustering at all zoom levels
        const clusteredCities = clusterNearbyCities(visibleCities, zoom);
        clusteredCities.forEach(item => cityLayer.addLayer(item));
      }

      function clusterNearbyCities(cities, zoom) {
        const result = [];
        const processed = new Set();
        
        // Adjust clustering distance based on zoom level (in screen pixels)
        const pixelThreshold = 80; // pixels - cities closer than this will cluster
        
        cities.forEach(city => {
          if (processed.has(city)) return;
          
          const cityPoint = map.latLngToContainerPoint(city.getLatLng());
          
          const nearbyCities = cities.filter(other => {
            if (processed.has(other) || other === city) return false;
            
            const otherPoint = map.latLngToContainerPoint(other.getLatLng());
            const pixelDistance = Math.sqrt(
              Math.pow(cityPoint.x - otherPoint.x, 2) + 
              Math.pow(cityPoint.y - otherPoint.y, 2)
            );
            
            return pixelDistance < pixelThreshold;
          });

          if (nearbyCities.length > 0) {
            // Create cluster with largest city name and position
            const allCities = [city, ...nearbyCities];
            const largestCity = allCities.reduce((max, current) => 
              current.options._pop > max.options._pop ? current : max
            );
            
            // Sort cities by population for display order
            const sortedCities = allCities.sort((a, b) => b.options._pop - a.options._pop);
            const otherCitiesCount = sortedCities.length - 1;
            
            // Create cluster marker at largest city position
            const clusterMarker = L.marker(largestCity.getLatLng(), {
              icon: L.divIcon({ html:'', iconSize:[0,0] }), 
              interactive: true, 
              zIndexOffset: 1000 
            }).bindTooltip(`<span class="city-label">${largestCity.options._name}</span>`, { 
              permanent: true, 
              direction: 'top', 
              className: 'city-label-tooltip', 
              interactive: true,
          pane: 'cityLabelPane'   // below fire markers so a name never hides a fire 
            });

            const handler = () => cityToFires(largestCity.options._name, largestCity.getLatLng());
            clusterMarker.on('click', handler);
            clusterMarker.getTooltip()?.on('click', handler);
            
            result.push(clusterMarker);
            allCities.forEach(c => processed.add(c));
          } else {
            result.push(city);
            processed.add(city);
          }
        });

        return result;
      }

      // Set up zoom event listener
      map.on('zoomend moveend', updateCityVisibility);
      
      // Initial city visibility setup
      updateCityVisibility();
      cityLayer.addTo(map);

      // ---- Overlays & control ----------------------------------------------
      
// ==== NB External Layers (OFF by default; lazy-loaded) ====
const ferriesLayer = L.markerClusterGroup({ pane: 'firesPane',
  disableClusteringAtZoom: 10,
  spiderfyOnMaxZoom: true,
  zoomToBoundsOnClick: false,
  showCoverageOnHover: false,
  iconCreateFunction: (cluster) => {
    const markers = cluster.getAllChildMarkers();
    // Compute worst status among children: red > yellow > green
    let worst = -1, color = '#27ae60'; // default green
    for (const m of markers) {
      const sev = Number.isFinite(m.options._fSeverity) ? m.options._fSeverity : 0;
      if (sev > worst) worst = sev;
    }
    if (worst >= 2) color = '#e74c3c'; else if (worst === 1) color = '#f1c40f';
    const count = markers.length;
    return L.divIcon({
      className: 'ferry-cluster-icon',
      html: `<div class="marker-badge" style="--ring:${color};position:relative"><i class="fa-solid fa-ferry"></i><b style="position:absolute;right:-6px;bottom:-6px;font:700 12px/1 Inter,system-ui,sans-serif;background:#fff;border:2px solid var(--ring);padding:2px 5px;border-radius:999px;min-width:20px;text-align:center">${count}</b></div>`,
      iconSize: [38, 38],
      iconAnchor: [22, 28]
    });
  }
});
const webcamsLayer = L.markerClusterGroup({
  pane: 'firesPane',
  disableClusteringAtZoom: 11,
  spiderfyOnMaxZoom: true,
  zoomToBoundsOnClick: false,
  showCoverageOnHover: false,
  iconCreateFunction: (cluster) => {
    const count = cluster.getChildCount();
    const color = '#1f6feb';
    return L.divIcon({
      className: 'webcam-cluster-icon',
      html: `<div class="marker-badge" style="--ring:${color};position:relative"><i class="fa-solid fa-camera"></i><b style="position:absolute;right:-6px;bottom:-6px;font:700 12px/1 Inter,system-ui,sans-serif;background:#fff;border:2px solid var(--ring);padding:2px 5px;border-radius:999px;min-width:20px;text-align:center">${count}</b></div>`,
      iconSize: [38, 38],
      iconAnchor: [19, 26]
    });
  }
});
const eventsPointLayer = L.markerClusterGroup({
  pane: 'firesPane',
  disableClusteringAtZoom: 15,
  spiderfyOnMaxZoom: true,
  zoomToBoundsOnClick: false,
  showCoverageOnHover: false,
  maxClusterRadius: 80,
  iconCreateFunction: (cluster) => {
    const markers = cluster.getAllChildMarkers();
    const count = markers.length;
    
    // Find the most severe event for the cluster icon
    let mostSevere = null;
    let highestRank = -1;
    
    for (const marker of markers) {
      const event = marker.options._eventData;
      if (event) {
        try {
          const rank = getEventSeverityRank(event);
          if (rank > highestRank) {
            highestRank = rank;
            mostSevere = event;
          }
        } catch (e) {
          console.warn('Error getting severity rank:', e);
        }
      }
    }
    
    // Use the most severe event for styling, or default
    let color = '#6b7280';
    let iconClass = 'fa-solid fa-road';
    
    if (mostSevere) {
      try {
        const startDate = mostSevere.StartDate ? mostSevere.StartDate * 1000 : null;
        color = getColorForType(mostSevere.EventType, mostSevere.EventSubType, mostSevere.IsFullClosure, startDate);
        
        // Choose icon based on category (same logic as individual markers)
        const category = getEventCategory(mostSevere.EventType, mostSevere.EventSubType, startDate);
        
        if (category === 'closures' || category === 'futureClosures') {
          iconClass = 'fa-solid fa-ban';
        } else if (category === 'incidents') {
          iconClass = 'fa-solid fa-triangle-exclamation';
        } else if (category === 'construction' || category === 'futureConstruction') {
          iconClass = 'fa-solid fa-person-digging';
        } else if (category === 'flooding') {
          iconClass = 'fa-solid fa-water';
        } else {
          iconClass = 'fa-solid fa-road';
        }
      } catch (e) {
        console.warn('Error creating cluster icon:', e);
      }
    }
    
    return L.divIcon({
      className: 'event-cluster-icon',
      html: `<div class="cluster-square" style="--color:${color};--size:28px;width:28px;height:28px;background:${color};border:2px solid white;border-radius:6px;box-shadow:0 2px 10px rgba(0,0,0,.18);display:flex;align-items:center;justify-content:center;position:relative;">
               <i class="${iconClass}" style="font-size:14px;color:white;text-shadow:0 1px 2px rgba(0,0,0,0.3);"></i>
               <b style="position:absolute;right:-6px;bottom:-6px;font:700 12px/1 Inter,system-ui,sans-serif;background:#fff;border:2px solid ${color};padding:2px 5px;border-radius:999px;min-width:20px;text-align:center">${count}</b>
             </div>`,
      iconSize: [38, 38],
      iconAnchor: [19, 26]
    });
  }
});
const eventsLineLayer = L.layerGroup({ pane: 'firesPane' });
const eventsDetourLayer = L.layerGroup({ pane: 'firesPane' });
const eventsCombined = L.layerGroup({ pane: 'firesPane' });
const winterRoadsLayer = L.layerGroup({ pane: 'radarPane' });
const cityProximityLayer = L.layerGroup({ pane: 'firesPane' });

// All icon functions, color constants, and utilities now handled by DataLoadingManager
const statusColor = DataLoadingManager.getStatusColor;
const POINT_COLORS = DataLoadingManager.POINT_COLORS;
const WINTER_COLORS = DataLoadingManager.WINTER_COLORS;
const { getColorForType, getEventStyle, createEventIcon, getEventSeverityRank, getEventCategory } = DataLoadingManager;
const epochToLocal = DataLoadingManager.epochToLocal;
const webcamIcon = DataLoadingManager.createWebcamIcon();

let _ferriesLoaded=false, _webcamsLoaded=false, _eventsLoaded=false, _winterLoaded=false;

async function loadFerries(){
  if (_ferriesLoaded) return;
  try {
    // Use DataLoadingManager but maintain custom styling
    await DataLoadingManager.loadFerries(ferriesLayer);
    _ferriesLoaded = true;
    zoomUtils.setupClusterZoomControl(ferriesLayer);
  } catch(e) { 
    console.error('Ferries layer load failed', e); 
  }

}
async function loadWebcams(){

  if (_webcamsLoaded) return;
  try {
    const r = await fetch('511/webcams.json');
    const cams = await r.json();
    
    (cams||[]).forEach(cam => {
      const m = L.marker([cam.Latitude, cam.Longitude], { icon: webcamIcon, title: cam.Name||'Webcam' });
      const popupHTML = PopupUtils.buildWebcamPopup(cam);
      m.bindPopup(popupHTML).on('popupopen', (e) => {
        PopupUtils.initWebcamPopupImages(e.popup.getElement());
      }).addTo(webcamsLayer);
    });
    _webcamsLoaded = true;
    zoomUtils.setupClusterZoomControl(webcamsLayer);
    if (!window._webcamRefreshTimer) {
      window._webcamRefreshTimer = setInterval(() => {
        const openPopup = document.querySelector('.leaflet-popup-content');
        if (openPopup) initPopupImages(openPopup);
      }, 30_000);
    }
  } catch(e) { console.error('Webcams layer load failed', e); }

}
async function loadEvents(){

  if (_eventsLoaded) return;
  
  // Initialize storage arrays for category filtering BEFORE processing events
  if (!window._eventMarkersByCategory) {
    window._eventMarkersByCategory = {
      closures: [],
      futureClosures: [],
      construction: [],
      futureConstruction: []
    };
  }
  
  if (!window._eventLinesByCategory) {
    window._eventLinesByCategory = {
      closures: [],
      futureClosures: [], 
      construction: [],
      futureConstruction: []
    };
  }
  
  try {
    const r = await fetch('511/events.json');
    const data = await r.json();

    function addPoint(e){
      if (typeof e.Latitude !== 'number' || typeof e.Longitude !== 'number') return;
      
      // Check category first - skip events that should not be displayed (incidents and flooding)
      const category = DataLoadingManager.getEventCategory(e.EventType, e.EventSubType, e.StartDate);
      if (category === null) return;
      
      const icon = createEventIcon(e);
      const marker = L.marker([e.Latitude, e.Longitude], { icon })
        .bindPopup(PopupUtils.buildEventPopup(e));
      
      // Store event data for clustering and filtering
      marker.options._eventData = e;
      marker._eventCategory = category;
      
      // Add to category tracking
      if (window._eventMarkersByCategory && window._eventMarkersByCategory[category]) {
        window._eventMarkersByCategory[category].push(marker);
      } else {
        console.warn(`Could not store marker - category ${category} not found in storage`, Object.keys(window._eventMarkersByCategory || {}));
      }
      
      marker.addTo(eventsPointLayer);
      // Removed secondary points and connecting lines for cleaner display
    }

    
const LINE_STYLES = {
  fullClosure: { 
    outline: { color: '#000000', weight: 8, opacity: 1.0, lineCap: 'square' },        // black outline for full closures
    main: { color: '#dc2626', weight: 6, opacity: 1.0, lineCap: 'square' }            // solid red for full closures
  },
  partialClosure: { 
    outline: { color: '#000000', weight: 6, opacity: 1.0, lineCap: 'square' },        // black outline for partial closures
    green: { color: '#22c55e', weight: 4, dashArray: '12,12', dashOffset: '12', opacity: 1.0, lineCap: 'square' }, // green dashes offset
    red: { color: '#dc2626', weight: 4, dashArray: '12,12', opacity: 1.0, lineCap: 'square' } // red dashes
  },
  detour: { 
    outline: { color: '#000000', weight: 7, opacity: 1.0, lineCap: 'square' },        // solid black outline for detours
    white: { color: '#ffffff', weight: 5, dashArray: '15,15', dashOffset: '15', opacity: 1.0, lineCap: 'square' }, // white dashes offset
    blue: { color: '#0891b2', weight: 5, dashArray: '15,15', opacity: 1.0, lineCap: 'square' } // blue dashes
  }
};
// Global array to track existing lines for overlap detection
if (!window._existingLineCoords) {
  window._existingLineCoords = [];
}

function addEncodedLine(encoded, event){
      try{
        const coords = polyline.decode(encoded).map(([lat, lng]) => [lat, lng]);
        if (coords && coords.length){
          // Store coordinates for overlap detection
          window._existingLineCoords.push(coords);
          
          if (event.IsFullClosure) {
            // Full closure - solid red with black outline
            const outlineStyle = { ...LINE_STYLES.fullClosure.outline, dashArray: null };
            const outlinePl = L.polyline(coords, outlineStyle);
            const mainPl = L.polyline(coords, LINE_STYLES.fullClosure.main);
            
            const popup = PopupUtils.buildEventPopup(event);
            outlinePl.bindPopup(popup);
            mainPl.bindPopup(popup);
            
            // Store event data for category filtering
            const category = DataLoadingManager.getEventCategory(event.EventType, event.EventSubType, event.StartDate);
            
            // Skip events that should not be displayed (incidents and flooding)
            if (category === null) return;
            
            [outlinePl, mainPl].forEach(line => {
              line._eventCategory = category;
              line._isDetour = false;
            });
            
            // Add to category tracking
            if (window._eventLinesByCategory && window._eventLinesByCategory[category]) {
              window._eventLinesByCategory[category].push(outlinePl);
              window._eventLinesByCategory[category].push(mainPl);
            }
            
            outlinePl.addTo(eventsLineLayer);
            mainPl.addTo(eventsLineLayer);
          } else {
            // Partial closure - red and green dashed with black outline
            const outlineStyle = { ...LINE_STYLES.partialClosure.outline, dashArray: null };
            const outlinePl = L.polyline(coords, outlineStyle);
            const greenPl = L.polyline(coords, LINE_STYLES.partialClosure.green);
            const redPl = L.polyline(coords, LINE_STYLES.partialClosure.red);
            
            const popup = PopupUtils.buildEventPopup(event);
            outlinePl.bindPopup(popup);
            greenPl.bindPopup(popup);
            redPl.bindPopup(popup);
            
            // Store event data for category filtering
            const category = DataLoadingManager.getEventCategory(event.EventType, event.EventSubType, event.StartDate);
            
            // Skip events that should not be displayed (incidents and flooding)
            if (category === null) return;
            
            [outlinePl, greenPl, redPl].forEach(line => {
              line._eventCategory = category;
              line._isDetour = false;
            });
            
            // Add to category tracking
            if (window._eventLinesByCategory && window._eventLinesByCategory[category]) {
              window._eventLinesByCategory[category].push(outlinePl);
              window._eventLinesByCategory[category].push(greenPl);
              window._eventLinesByCategory[category].push(redPl);
            }
            
            outlinePl.addTo(eventsLineLayer);
            greenPl.addTo(eventsLineLayer);
            redPl.addTo(eventsLineLayer);
          }

        }
      }catch(e){}
    }

    // Function to check if detour line overlaps with existing lines
    function checkOverlap(detourCoords) {
      const threshold = 0.0005; // ~50m tolerance for overlap detection
      
      for (let existingCoords of window._existingLineCoords) {
        for (let detourPoint of detourCoords) {
          for (let existingPoint of existingCoords) {
            const latDiff = Math.abs(detourPoint[0] - existingPoint[0]);
            const lngDiff = Math.abs(detourPoint[1] - existingPoint[1]);
            
            if (latDiff < threshold && lngDiff < threshold) {
              return true; // Overlap detected
            }
          }
        }
      }
      return false; // No overlap
    }
    
    function addDetourLine(encoded, event){
      try{
        const coords = polyline.decode(encoded).map(([lat, lng]) => [lat, lng]);
        if (coords && coords.length){
          // Store event data for category filtering
          const category = DataLoadingManager.getEventCategory(event.EventType, event.EventSubType, event.StartDate);
          
          // Skip events that should not be displayed (incidents and flooding)
          if (category === null) return;
          
          // Only apply offset where there's overlap with existing lines
          const hasOverlap = checkOverlap(coords);
          const finalCoords = hasOverlap ? coords.map(([lat, lng]) => [lat + 0.0001, lng + 0.0001]) : coords;
          
          // Create simple detour popup header
          const detourPopup = `
            <div style="min-width:240px;max-width:280px">
              <div style="font-size:16px;font-weight:700;color:#333;margin-bottom:8px;padding-bottom:4px;border-bottom:1px solid #eee">
                Detour Route
              </div>
              <div style="font-size:13px;line-height:1.4">
                <div style="margin-bottom:6px">
                  <span style="display:inline-flex;align-items:center;gap:6px;padding:4px 8px;border-radius:12px;background:#f8f9fa;border:1px solid #dee2e6;font-weight:600;font-size:12px">
                    <span style="background:#0891b2;width:8px;height:8px;border-radius:50%;display:inline-block"></span>Alternative Route
                  </span>
                </div>
                ${event.Description ? `<div style="margin-bottom:4px"><b>Details:</b> ${escHTML(event.Description)}</div>` : ''}
                ${event.DetourInstructions ? `<div style="margin-bottom:4px"><b>Instructions:</b> ${escHTML(Array.isArray(event.DetourInstructions) ? event.DetourInstructions.join(' ') : event.DetourInstructions)}</div>` : ''}
              </div>
            </div>
          `;
          
          // Create solid black outline polyline (drawn first, underneath)
          const outlineStyle = { ...LINE_STYLES.detour.outline, dashArray: null };
          const outlinePl = L.polyline(finalCoords, outlineStyle);
          
          // Create white dashed polyline (drawn second, middle layer)
          const whitePl = L.polyline(finalCoords, LINE_STYLES.detour.white);
          
          // Create blue dashed polyline (drawn third, on top)
          const bluePl = L.polyline(finalCoords, LINE_STYLES.detour.blue);
          
          // Bind popup to all three layers so clicking anywhere works
          outlinePl.bindPopup(detourPopup);
          whitePl.bindPopup(detourPopup);
          bluePl.bindPopup(detourPopup);
          
          // Store category data on all lines
          [outlinePl, whitePl, bluePl].forEach(line => {
            line._eventCategory = category;
            line._isDetour = true;
          });
          outlinePl._isDetourOutline = true; // Flag to identify outline
          
          // Add to category tracking (we'll track all three lines together)
          if (window._eventLinesByCategory && window._eventLinesByCategory[category]) {
            window._eventLinesByCategory[category].push(outlinePl);
            window._eventLinesByCategory[category].push(whitePl);
            window._eventLinesByCategory[category].push(bluePl);
          }
          
          // Add all three lines to detour layer (in order: outline, white, blue)
          outlinePl.addTo(eventsDetourLayer);
          whitePl.addTo(eventsDetourLayer);
          bluePl.addTo(eventsDetourLayer);
        }
      }catch(e){}
    }

    (data||[]).forEach(e => {
      addPoint(e);
      if (e.EncodedPolyline && e.EncodedPolyline.trim()) addEncodedLine(e.EncodedPolyline.trim(), e);
      if (e.DetourPolyline && e.DetourPolyline.trim()) addDetourLine(e.DetourPolyline.trim(), e);
    });
    
    // Add the clustering layer to the combined layer
    eventsCombined.addLayer(eventsPointLayer);
    
    // Initialize line layer control states
    if (typeof window._eventsLinesEnabled === 'undefined') window._eventsLinesEnabled = true;
    if (typeof window._eventsDetoursEnabled === 'undefined') window._eventsDetoursEnabled = true;
    
    // Set up zoom-based line visibility control
    window.updateLineVisibility = () => {
      const currentZoom = map.getZoom();
      const showLines = currentZoom >= 11;
      
      // Show/hide line layers based on zoom level
      if (showLines) {
        if (!eventsCombined.hasLayer(eventsLineLayer)) {
          eventsCombined.addLayer(eventsLineLayer);
        }
        if (!eventsCombined.hasLayer(eventsDetourLayer)) {
          eventsCombined.addLayer(eventsDetourLayer);
        }
      } else {
        if (eventsCombined.hasLayer(eventsLineLayer)) {
          eventsCombined.removeLayer(eventsLineLayer);
        }
        if (eventsCombined.hasLayer(eventsDetourLayer)) {
          eventsCombined.removeLayer(eventsDetourLayer);
        }
      }
    };
    
    // Set up zoom event listener and initial visibility
    map.off('zoomend', window.updateLineVisibility); // Remove any existing listeners
    map.on('zoomend', window.updateLineVisibility);
    window.updateLineVisibility(); // Set initial state
    
    _eventsLoaded = true;
    zoomUtils.setupClusterZoomControl(eventsPointLayer);
    
    // Apply initial filtering based on legend toggle states if filtering function exists
    setTimeout(() => {
      if (window.filterMarkersAndLinesByCategory) {
        window.filterMarkersAndLinesByCategory();
      }
    }, 500); // Wait for legend to be mounted
    
  } catch(e) { console.error('Events layer load failed', e); }

}
async function loadWinterRoads(){

  if (_winterLoaded) return;
  try{
    const r = await fetch('511/winterroads.json');
    const rows = await r.json();
    const list = Array.isArray(rows?.features) ? rows.features.map(f => f.properties||f) :
                 Array.isArray(rows) ? rows : [];
    list.forEach(row => {
      const enc = row.EncodedPolyline || row.encodedPolyline || row.polyline;
      if (!enc || !window.polyline) return;
      let coords; try{ coords = polyline.decode(enc).map(([lat,lng]) => [lat,lng]); } catch { return; }
      const cond = row['Primary Condition'] || row.primaryCondition || 'Unknown';
      const line = L.polyline(coords, { color: (WINTER_COLORS[cond] || WINTER_COLORS['Unknown']), weight: 4, opacity: 0.9 }).addTo(winterRoadsLayer);
      const popupHTML = PopupUtils.buildWinterRoadPopup(row);
      line.bindPopup(popupHTML);
    });
    _winterLoaded = true;
  }catch(e){ console.error('Winter roads layer load failed', e); }

}
// Lazy-load on first enable
if (typeof map !== 'undefined' && map && map.on){
  map.on('overlayadd', (e)=>{
    if (e.layer === ferriesLayer) loadFerries();
    if (e.layer === webcamsLayer) loadWebcams();
    if (e.layer === eventsCombined || e.layer === eventsPointLayer || e.layer === eventsLineLayer || e.layer === eventsDetourLayer) loadEvents();
    if (e.layer === winterRoadsLayer) loadWinterRoads();
    if (e.layer === activeFirePerimeters) loadActiveFirePerimeters();
  });
}
      // Create grouped overlays for better organization
      const overlays = {
        // Fire & Emergency
        'Fire Perimeters': activePerimeters,
        'Active Fire Perimeters': activeFirePerimeters,
        'CWFIS Hotspots (24h)': cwfis24,
        'CWFIS Hotspots (7d)': cwfis7,
        'Fire Points (Canada)': firePointsLayer,
        'NB Burn Bans': nbBurnBans,
        
        // Fire Weather
        'Fire Risk': riskLayer,
        'Fire Weather': fwiLayer,
        'Fire Behavior': fbpLayer,
        'Smoke': smokeLayer,
        
        // Weather & Environment
        'Weather Stations': weatherStations,
        'Weather Radar': noaaRadar,
        'Lightning': lightningLayer,
        'AQHI Risk': aqhiLayer,
        
        // Transportation
        'Road Events': eventsCombined,
        'Winter Roads': winterRoadsLayer,
        'Ferries': ferriesLayer,
        'Road Webcams': webcamsLayer,
        'Aircraft': planesLayer,
        
        // Geographic
        'Cities & Towns': cityLayer,
        'Crown Land': crownProxy,
        'Counties': counties,
        'Satellite Imagery': sentinel2
      };
      
      const layerControl = L.control.layers(null, overlays, { 
        collapsed: false,
        sortLayers: false // Preserve our grouping order
      }).addTo(map);

      // Style and organize the legend after creation
      function styleLegend() {
        const overlaysList = D.querySelector('.leaflet-control-layers-overlays');
        if (!overlaysList) return;
        
        // Preserve fire status panel if it exists
        const fireStatusPanel = overlaysList.querySelector('.fire-filter-block');
        
        // Collect all original layer labels (preserve event listeners)
        const allLayers = Array.from(overlaysList.querySelectorAll('label')).filter(label => 
          !label.closest('.fire-filter-block')
        );
        
        /* Icon map for individual layer items */
        const LAYER_ICONS = {
          'Fire Perimeters':          'fa-solid fa-draw-polygon',
          'Active Fire Perimeters':   'fa-solid fa-vector-square',
          'CWFIS Hotspots (24h)':     'fa-solid fa-location-dot',
          'CWFIS Hotspots (7d)':      'fa-solid fa-location-dot',
          'Fire Points (Canada)':     'fa-solid fa-fire-flame-simple',
          'NB Burn Bans':             'fa-solid fa-ban',
          'Fire Risk':                'fa-solid fa-gauge-high',
          'Fire Weather':             'fa-solid fa-wind',
          'Fire Behavior':            'fa-solid fa-chart-line',
          'Smoke':                    'fa-solid fa-smog',
          'Weather Stations':         'fa-solid fa-tower-observation',
          'Weather Radar':            'fa-solid fa-satellite-dish',
          'Lightning':                'fa-solid fa-bolt',
          'AQHI Risk':                'fa-solid fa-lungs',
          'Road Events':              'fa-solid fa-triangle-exclamation',
          'Winter Roads':             'fa-solid fa-snowplow',
          'Ferries':                  'fa-solid fa-ferry',
          'Road Webcams':             'fa-solid fa-video',
          'Aircraft':                 'fa-solid fa-plane',
          'Cities & Towns':           'fa-solid fa-city',
          'Crown Land':               'fa-solid fa-tree',
          'Counties':                 'fa-solid fa-map',
          'Satellite Imagery':        'fa-solid fa-satellite'
        };

        const groups = [
          { title: 'Fire & Emergency', icon: 'fa-solid fa-fire-flame-curved', items: ['Fire Perimeters', 'Active Fire Perimeters', 'CWFIS Hotspots (24h)', 'CWFIS Hotspots (7d)', 'Fire Points (Canada)', 'NB Burn Bans'] },
          { title: 'Fire Weather', icon: 'fa-solid fa-temperature-three-quarters', items: ['Fire Risk', 'Fire Weather', 'Fire Behavior', 'Smoke'] },
          { title: 'Weather & Environment', icon: 'fa-solid fa-cloud-sun', items: ['Weather Stations', 'Weather Radar', 'Lightning', 'AQHI Risk'] },
          { title: 'Transportation', icon: 'fa-solid fa-road', items: ['Road Events', 'Winter Roads', 'Ferries', 'Road Webcams', 'Aircraft'] },
          { title: 'Geographic', icon: 'fa-solid fa-earth-americas', items: ['Cities & Towns', 'Crown Land', 'Counties', 'Satellite Imagery'] }
        ];
        
        // Create a map of layer name to original element
        const layerMap = new Map();
        allLayers.forEach(label => {
          const text = label.querySelector('.text') || label.querySelector('span:last-child');
          if (text) {
            layerMap.set(text.textContent.trim(), label);
          }
        });
        
        // Clear and rebuild with groups (but preserve original elements)
        overlaysList.innerHTML = '';
        
        // Re-add fire status panel at the top if it existed
        if (fireStatusPanel) {
          overlaysList.appendChild(fireStatusPanel);
        }
        
        groups.forEach((group, groupIndex) => {
          // Add group header with controls
          const headerContainer = D.createElement('div');
          headerContainer.className = 'legend-group-header-container';
          
          const header = D.createElement('div');
          header.className = 'legend-group-header';
          header.innerHTML = `<i class="${group.icon} legend-group-icon"></i> ${group.title}`;
          
          const collapseBtn = D.createElement('button');
          collapseBtn.type = 'button';
          collapseBtn.className = 'group-collapse-toggle';
          collapseBtn.innerHTML = '<i class="fa-solid fa-chevron-up"></i>';
          collapseBtn.title = 'Collapse group';
          
          headerContainer.appendChild(header);
          headerContainer.appendChild(collapseBtn);
          overlaysList.appendChild(headerContainer);
          
          // Add group container
          const container = D.createElement('div');
          container.className = 'legend-group';
          
          // Find and move original layers for this group (preserves event listeners)
          group.items.forEach(itemName => {
            const originalLabel = layerMap.get(itemName);
            if (originalLabel) {
              // Inject per-layer icon into the swatch column if not already present
              const iconClass = LAYER_ICONS[itemName];
              if (iconClass && !originalLabel.querySelector('.layer-item-icon')) {
                const swatchSlot = originalLabel.querySelector('span:first-of-type') || originalLabel.children[1];
                if (swatchSlot) {
                  const iconEl = D.createElement('span');
                  iconEl.className = 'layer-item-icon';
                  iconEl.innerHTML = `<i class="${iconClass}"></i>`;
                  swatchSlot.parentNode.insertBefore(iconEl, swatchSlot);
                }
              }
              container.appendChild(originalLabel);
            }
          });
          
          overlaysList.appendChild(container);
          
          // Fire & Emergency and Weather & Environment start expanded; others collapsed
          let collapsed = groupIndex !== 0 && groupIndex !== 2;
          if (collapsed) {
            container.style.display = 'none';
            collapseBtn.innerHTML = '<i class="fa-solid fa-chevron-down"></i>';
            collapseBtn.title = 'Expand group';
          }
          collapseBtn.setAttribute('aria-expanded', String(!collapsed));
          
          headerContainer.addEventListener('click', () => {
            collapsed = !collapsed;
            container.style.display = collapsed ? 'none' : 'block';
            collapseBtn.innerHTML = collapsed ? 
              '<i class="fa-solid fa-chevron-down"></i>' : 
              '<i class="fa-solid fa-chevron-up"></i>';
            collapseBtn.title = collapsed ? 
              'Expand group' : 
              'Collapse group';
            collapseBtn.setAttribute('aria-expanded', String(!collapsed));
            requestAnimationFrame(sizeLegend);
          });
        });
      }
      
      // ---- Fire-status filter checkboxes in legend --------------------------
      const FIRE_STATUS = [
        ['Out of Control',  FireDataManager.getColorConfig().oc,  true],
        ['Being Monitored', FireDataManager.getColorConfig().mon, true],
        ['Contained',       FireDataManager.getColorConfig().cont,true],
        ['Under Control',   FireDataManager.getColorConfig().uc,  true],
        ['Being Patrolled', FireDataManager.getColorConfig().pat, true],
        ['Extinguished',    '#0000FF',  false]
      ];
      function injectFireStatusPanel(){
        const overlaysList = D.querySelector('.leaflet-control-layers-overlays');
        if(!overlaysList || overlaysList.querySelector('.fire-filter-block')) return;
        const block = D.createElement('div');
        block.className = 'fire-filter-block';
        block.innerHTML = `
          <div class="fire-filter-header">
            <div class="fire-filter-title"><i class="fa-solid fa-fire legend-group-icon" style="color:var(--oc)"></i> Fire Status</div>
            <div class="fire-filter-controls">
              <button type="button" class="fire-toggle-all" title="Toggle all fire status points">
                <i class="fa-solid fa-eye"></i>
              </button>
              <button type="button" class="fire-collapse-toggle" title="Collapse/expand group">
                <i class="fa-solid fa-chevron-up"></i>
              </button>
            </div>
          </div>
          <div class="fire-filter-content">
            ${FIRE_STATUS.map(([label, ring, checked]) => `
              <label class="fire-filter-row">
                <input type="checkbox" data-status="${label}" ${checked ? 'checked' : ''} />
                <span class="legend-badge" style="--ring:${ring}">
                  <i class="fa-solid fa-fire"></i>
                </span>
                <span class="text">${label}</span>
              </label>
            `).join('')}
          </div>
        `;
        overlaysList.prepend(block);
        
        // Add event listeners
        block.addEventListener('change', (e) => {
          if (e.target.type === 'checkbox') {
            ensureFireClusters(); 
            applyFireFilter();
          }
        });
        
        // Toggle all functionality
        const toggleAllBtn = block.querySelector('.fire-toggle-all');
        const collapseBtn = block.querySelector('.fire-collapse-toggle');
        const content = block.querySelector('.fire-filter-content');
        const checkboxes = block.querySelectorAll('input[type="checkbox"]');
        
        let allVisible = true;
        
        toggleAllBtn.addEventListener('click', () => {
          allVisible = !allVisible;
          checkboxes.forEach(cb => cb.checked = allVisible);
          toggleAllBtn.innerHTML = allVisible ? 
            '<i class="fa-solid fa-eye"></i>' : 
            '<i class="fa-solid fa-eye-slash"></i>';
          toggleAllBtn.title = allVisible ? 
            'Hide all fire status points' : 
            'Show all fire status points';
          ensureFireClusters();
          applyFireFilter();
        });
        
        // Collapse/expand functionality
        let collapsed = false;
        collapseBtn.setAttribute('aria-expanded', 'true');
        
        collapseBtn.addEventListener('click', () => {
          collapsed = !collapsed;
          if (collapsed) {
            content.style.maxHeight = '0';
            content.style.overflow = 'hidden';
          } else {
            content.style.maxHeight = content.scrollHeight + 'px';
            content.style.overflow = '';
            // After transition, let height be natural
            setTimeout(() => { if (!collapsed) content.style.maxHeight = ''; }, 220);
          }
          collapseBtn.innerHTML = collapsed ? 
            '<i class="fa-solid fa-chevron-down"></i>' : 
            '<i class="fa-solid fa-chevron-up"></i>';
          collapseBtn.title = collapsed ? 
            'Expand group' : 
            'Collapse group';
          collapseBtn.setAttribute('aria-expanded', String(!collapsed));
          requestAnimationFrame(sizeLegend);
        });
        
        requestAnimationFrame(sizeLegend);
      }
      
      // Inject fire status panel first, then apply styling
      injectFireStatusPanel();
      setTimeout(styleLegend, 100);

      // Helper: sync a named layer's checkbox without triggering Leaflet's _update()
      function syncLayerCheckbox(name, checked) {
        D.querySelectorAll('.leaflet-control-layers-overlays label').forEach(label => {
          const s = label.querySelector('span:last-child');
          if (s && s.textContent.trim() === name) {
            const inp = label.querySelector('input[type="checkbox"]');
            if (inp) inp.checked = checked;
          }
        });
      }

      // ---- Bottom-panel chip checkboxes ----------------------------------------
      (function initChipCheckboxes() {
        // Fire status toggle: check = show all markers, uncheck = hide all markers
        const fireStatusToggle = D.getElementById('fireStatusToggle');
        if (fireStatusToggle) {
          function setFireChipsOff(off) {
            D.querySelectorAll('.bottom-panel-legend .legend-chip').forEach(c => c.classList.toggle('chip-off', off));
          }
          fireStatusToggle.addEventListener('change', () => {
            const on = fireStatusToggle.checked;
            D.querySelectorAll('.fire-filter-block input[type="checkbox"]').forEach(cb => {
              // Never re-enable Extinguished — it stays off unless the user sets it manually
              if (on && cb.dataset.status === 'Extinguished') return;
              cb.checked = on;
            });
            applyFireFilter();
            setFireChipsOff(!on);
          });
          // Sync toggle if layer-menu "toggle all" changes all checkboxes
          const _baseApplyFireFilter = applyFireFilter;
          applyFireFilter = function () {
            _baseApplyFireFilter();
            const cbs = Array.from(D.querySelectorAll('.fire-filter-block input[type="checkbox"]'));
            if (cbs.length) {
              const allOn = cbs.every(cb => cb.checked);
              const allOff = cbs.every(cb => !cb.checked);
              if (allOff)  { fireStatusToggle.checked = false; setFireChipsOff(true); }
              else if (allOn) { fireStatusToggle.checked = true;  setFireChipsOff(false); }
              // indeterminate state: leave toggle as-is
            }
          };
        }

        // Burn ban toggle: check = show layer, uncheck = hide all categories
        const burnBanToggle = D.getElementById('burnBanToggle');
        if (burnBanToggle) {
          function setBurnChipsOff(off) {
            D.querySelectorAll('#burnBanLegendRow .burn-chip').forEach(c => c.classList.toggle('chip-off', off));
          }
          burnBanToggle.addEventListener('change', () => {
            if (burnBanToggle.checked) {
              nbBurnBans.setWhere('1=1');
            } else {
              nbBurnBans.setWhere('1=2');
            }
            setBurnChipsOff(!burnBanToggle.checked);
          });
          // When layer toggled back on from layer menu, reset toggle to checked
          map.on('overlayadd', (e) => {
            if (e.layer === nbBurnBans) {
              burnBanToggle.checked = true;
              nbBurnBans.setWhere('1=1');
              setBurnChipsOff(false);
            }
          });
        }
      })();

      // ---- Move basemap toggle into legend (but keep summary in bottom panel) ----
      function mountBasemapInLegend(){
        const layersBox = D.querySelector('.leaflet-control-layers');
        if (!layersBox) return;
        const topbar = D.createElement('div');
        topbar.className = 'overview-topbar';
        
        // Basemap toggle (Imagery / OSM) lives in the Overview topbar
        const baseCtl = D.createElement('div');
        baseCtl.className = 'basemap-toggle';
        const currentBase = localStorage.getItem('basemap') || 'imagery';
        baseCtl.innerHTML = `
          <fieldset class="basemap-seg" role="radiogroup" aria-label="Basemap">
            <label><input type="radio" name="basemap" value="imagery" ${currentBase!=='osm'?'checked':''}> <i class="fa-solid fa-satellite"></i> Imagery</label>
            <label><input type="radio" name="basemap" value="osm" ${currentBase==='osm'?'checked':''}> <i class="fa-solid fa-map"></i> Street Map</label>
          </fieldset>
        `;
        baseCtl.addEventListener('change', (e)=>{
          const v = e.target?.value;
          if(v==='imagery' || v==='osm') setBasemap(v);
        });
        // Close button for mobile users
        const closeBtn = D.createElement('button');
        closeBtn.type = 'button';
        closeBtn.className = 'legend-close-btn';
        closeBtn.title = 'Close layers';
        closeBtn.setAttribute('aria-label', 'Close layers');
        closeBtn.innerHTML = '<i class="fa-solid fa-xmark"></i>';
        closeBtn.addEventListener('click', () => {
          D.body.classList.add('map-ui-hidden');
          const mapToggleBtn = $('#mapToggleBtn');
          mapToggleBtn.setAttribute('aria-pressed', 'false');
          mapToggleBtn.setAttribute('aria-expanded', 'false');
          mapToggleBtn.title = 'Show layers';
          requestAnimationFrame(sizeLegend);
        });

        topbar.append(closeBtn);
        topbar.append(baseCtl);

        layersBox.prepend(topbar);
        requestAnimationFrame(sizeLegend);
      }
      mountBasemapInLegend();

      // ---- New UI Button Handlers -------------------------------------------
      function setupNewUIButtons() {
        // Air Quality (Smoke + AQHI + Fire Points) toggle button — the full
        // smoke picture in one tap, like firesmoke.ca
        const airQualityBtn = $('#airQualityBtn');
        if (airQualityBtn) {
          const airLayers = [
            [smokeLayer, 'Smoke'],
            [aqhiLayer, 'AQHI Risk'],
            [firePointsLayer, 'Fire Points (Canada)']
          ];
          function updateAirQualityBtn() {
            const on = airLayers.some(([lyr]) => map.hasLayer(lyr));
            airQualityBtn.setAttribute('aria-pressed', String(on));
            airQualityBtn.title = on ? 'Hide smoke, air quality & fire points' : 'Show smoke, air quality & fire points';
          }
          airQualityBtn.addEventListener('click', () => {
            const on = airLayers.some(([lyr]) => map.hasLayer(lyr));
            // Prevent Leaflet from calling _update() (which destroys custom groups);
            // overlayadd/overlayremove still fires so lazy-loading keeps working.
            layerControl._handlingClick = true;
            airLayers.forEach(([lyr]) => {
              if (on) { if (map.hasLayer(lyr)) map.removeLayer(lyr); }
              else if (!map.hasLayer(lyr)) map.addLayer(lyr);
            });
            layerControl._handlingClick = false;
            airLayers.forEach(([, name]) => syncLayerCheckbox(name, !on));
            updateAirQualityBtn();
          });
          map.on('overlayadd overlayremove', (e) => {
            if (airLayers.some(([lyr]) => e.layer === lyr)) updateAirQualityBtn();
          });
          updateAirQualityBtn();
        }

        // 511 Road Events toggle button
        const roadInfoBtn = $('#roadInfoBtn');
        if (roadInfoBtn) {
          function updateRoadInfoBtn() {
            const on = map.hasLayer(eventsCombined);
            roadInfoBtn.setAttribute('aria-pressed', String(on));
            roadInfoBtn.title = on ? 'Hide 511 Road Events' : 'Show 511 Road Events';
          }
          roadInfoBtn.addEventListener('click', () => {
            const on = map.hasLayer(eventsCombined);
            layerControl._handlingClick = true;
            if (on) map.removeLayer(eventsCombined);
            else    map.addLayer(eventsCombined);
            layerControl._handlingClick = false;
            syncLayerCheckbox('Road Events', !on);
            updateRoadInfoBtn();
          });
          map.on('overlayadd overlayremove', (e) => {
            if (e.layer === eventsCombined) updateRoadInfoBtn();
          });
          updateRoadInfoBtn();
        }

        // Fire Watch button - opens the GNB fire watch page
        const fireWatchBtn = $('#fireWatchBtn');
        if (fireWatchBtn) {
          fireWatchBtn.addEventListener('click', () => {
            window.open('https://www.gnb.ca/en/topic/laws-safety/emergency-preparedness-alerts/fire-watch.html', '_blank', 'noopener');
          });
        }

        // Help button in bottom panel
        const helpBtn = $('#helpBtn');
        if (helpBtn) {
          helpBtn.addEventListener('click', openHelp);
        }

        // Zoom buttons
        const zoomInBtn = D.querySelector('.control-btn i.fa-plus')?.parentElement;
        const zoomOutBtn = D.querySelector('.control-btn i.fa-minus')?.parentElement;
        if (zoomInBtn) {
          zoomInBtn.addEventListener('click', () => map.zoomIn());
        }
        if (zoomOutBtn) {
          zoomOutBtn.addEventListener('click', () => map.zoomOut());
        }

        // Location button
        const locationBtn = D.querySelector('.control-btn i.fa-location-crosshairs')?.parentElement;
        if (locationBtn) {
          locationBtn.addEventListener('click', () => {
            // If location marker exists, remove it
            if (userLocMarker) {
              LayerManager.layerState.clearLayerGroup(userLocLayer);
              userLocMarker = null;
              cityProximityLayer.clearLayers();
              closeNearbyPanel();
              return;
            }
            
            // Otherwise, get location, show the dot and list fires within 30 km
            // (cityToFires frames the user and those fires above the panel)
            if (navigator.geolocation) {
              showNearbyOnLocate = true;
              notify(i18n('loc_finding'), 2000);
              map.locate({
                setView: false,
                enableHighAccuracy: true,
                maximumAge: 30000,
                timeout: 15000
              });
            } else {
              notify(i18n('loc_unsupported'), 4000);
            }
          });
        }
      }
      setupNewUIButtons();

      // ---- Share button & menu ------------------------------------------------
      (function initShareFeature(){
        const shareBtn = $('#shareBtn');
        const shareMenu = $('#shareMenu');
        const shareLinkBtn = $('#shareLink');
        const shareMapPdfBtn = $('#shareMapPdf');
        if (!shareBtn || !shareMenu) return;

        // Position menu to the right of the share button
        function positionMenu(){
          const r = shareBtn.getBoundingClientRect();
          shareMenu.style.left = (r.right + 10) + 'px';
          shareMenu.style.top  = (r.top + r.height/2 - shareMenu.offsetHeight/2) + 'px';
        }

        let open = false;
        function toggleMenu(){
          open = !open;
          shareMenu.hidden = !open;
          if(open) requestAnimationFrame(positionMenu);
        }
        function closeMenu(){ open = false; shareMenu.hidden = true; }

        shareBtn.addEventListener('click', (e)=>{ e.stopPropagation(); toggleMenu(); });
        D.addEventListener('click', (e)=>{ if(open && !shareMenu.contains(e.target)) closeMenu(); });
        D.addEventListener('keydown', (e)=>{ if(e.key === 'Escape' && open) closeMenu(); });

        // Toast helper
        function showToast(msg){
          let t = D.querySelector('.share-toast');
          if(!t){ t = D.createElement('div'); t.className='share-toast'; D.body.appendChild(t); }
          t.textContent = msg;
          t.classList.add('show');
          clearTimeout(t._tid);
          t._tid = setTimeout(()=> t.classList.remove('show'), 2400);
        }

        // ---- Share Link ----
        shareLinkBtn.addEventListener('click', ()=>{
          const c = map.getCenter();
          const z = map.getZoom();
          const base = localStorage.getItem('basemap') || 'imagery';

          // Collect enabled overlay names
          const enabled = [];
          for(const [name, layer] of Object.entries(overlays)){
            if(map.hasLayer(layer)) enabled.push(name);
          }

          const params = new URLSearchParams();
          params.set('lat', c.lat.toFixed(5));
          params.set('lng', c.lng.toFixed(5));
          params.set('z', z);
          params.set('base', base);
          if(enabled.length) params.set('layers', enabled.join('|'));

          // Capture history mode state if active
          if(document.body.classList.contains('history-mode')){
            params.set('history', '1');
            const slider = D.getElementById('historyTime');
            if(slider){
              params.set('hslider', slider.value);
            }
          }

          const url = window.location.origin + window.location.pathname + '#' + params.toString();
          navigator.clipboard.writeText(url).then(()=>{
            showToast('Link copied to clipboard!');
          }).catch(()=>{
            // Fallback: prompt
            prompt('Copy this link:', url);
          });
          closeMenu();
        });

        // ---- Export Map PDF ----
        shareMapPdfBtn.addEventListener('click', async ()=>{
          closeMenu();
          showToast('Generating PDF…');

          try {
            await loadExportLibs();
            const { jsPDF } = window.jspdf;

            // ---- 1. Build a canvas from the map tiles + vectors + markers ----
            const mapEl = D.getElementById('map');
            const mapSize = map.getSize(); // L.Point
            const scale = 2; // retina sharpness
            const canvas = D.createElement('canvas');
            canvas.width  = mapSize.x * scale;
            canvas.height = mapSize.y * scale;
            const ctx = canvas.getContext('2d');
            ctx.scale(scale, scale);

            // Background fill (in case some tiles haven't loaded)
            ctx.fillStyle = '#dde3ef';
            ctx.fillRect(0, 0, mapSize.x, mapSize.y);

            // -- Draw basemap tiles --
            const activeTileLayer = map.hasLayer(basemaps.imagery) ? basemaps.imagery : basemaps.osm;
            const mapContainerRect = mapEl.getBoundingClientRect();

            // Helper: re-fetch a tile image with CORS enabled
            async function loadImgCORS(src){
              return new Promise(res => {
                const im = new Image();
                im.crossOrigin = 'anonymous';
                im.onload  = () => res(im);
                im.onerror = () => res(null);
                im.src = src;
              });
            }

            // Helper: draw a set of tiles, re-fetching with CORS if needed
            async function drawTilesToCanvas(tiles, ctx, mapRect){
              const ops = tiles.map(tileObj => {
                const img = tileObj.el;
                const r = img.getBoundingClientRect();
                return {
                  x: r.left - mapRect.left, y: r.top - mapRect.top,
                  w: r.width, h: r.height,
                  img, needsCORS: !(img.crossOrigin != null && img.crossOrigin !== '')
                };
              });
              // Pre-fetch CORS tiles in parallel
              await Promise.all(ops.filter(op => op.needsCORS)
                .map(async op => { op.corsImg = await loadImgCORS(op.img.src); }));
              for(const op of ops){
                const drawImg = op.needsCORS ? op.corsImg : op.img;
                if(drawImg) try { ctx.drawImage(drawImg, op.x, op.y, op.w, op.h); } catch(e){}
              }
            }

            if(activeTileLayer._tiles){
              const sortedTiles = Object.values(activeTileLayer._tiles)
                .filter(t => t.el && t.el.complete && t.el.naturalWidth > 0);
              await drawTilesToCanvas(sortedTiles, ctx, mapContainerRect);
            }

            // -- Draw other visible tile/WMS layers (fire weather, lightning radar, etc.) --
            const otherTileLayers = [];
            map.eachLayer(lyr => {
              if(lyr === activeTileLayer) return;
              if(lyr instanceof L.TileLayer && lyr._tiles) otherTileLayers.push(lyr);
            });
            for(const lyr of otherTileLayers){
              const tiles = Object.values(lyr._tiles).filter(t => t.el && t.el.complete && t.el.naturalWidth > 0);
              await drawTilesToCanvas(tiles, ctx, mapContainerRect);
            }

            // -- Draw ESRI Image/Dynamic Map Layers (smoke, radar, burn bans, sentinel-2, crown land raster) --
            // These layers render as a single <img> stretched to the map bounds, not as a tile grid.
            // Sort by pane z-index so they composite in the correct visual order.
            const paneZIndex = Object.fromEntries((CONFIG.PANES || []).map(([name, z]) => [name, z]));
            const imgLayers = [];
            map.eachLayer(lyr => {
              // Check the layer itself, then any direct children (e.g. crownProxy wraps a dynamicMapLayer).
              // Guard getLayers() — some plugin types return non-arrays or throw.
              const toCheck = [lyr];
              if(typeof lyr.getLayers === 'function'){
                try {
                  const children = lyr.getLayers();
                  if(Array.isArray(children)) toCheck.push(...children);
                } catch(e) { /* layer type doesn't support enumeration */ }
              }
              for(const candidate of toCheck){
                const img = candidate._image;
                if(!img || !img.complete || !img.naturalWidth) continue;
                const rawOpacity = parseFloat(img.style.opacity);
                const effectiveOpacity = Number.isFinite(rawOpacity) ? rawOpacity : (candidate.options?.opacity ?? 1);
                if(effectiveOpacity > 0){
                  imgLayers.push({ candidate, img, effectiveOpacity });
                }
              }
            });
            imgLayers.sort((a, b) =>
              (paneZIndex[a.candidate.options?.pane] ?? 500) - (paneZIndex[b.candidate.options?.pane] ?? 500)
            );
            for(const { candidate, img, effectiveOpacity } of imgLayers){
              ctx.globalAlpha = effectiveOpacity;
              // Plain image overlays (e.g. preloaded smoke frames) cover their own
              // bounds, which may extend beyond the viewport — draw them there.
              let dx = 0, dy = 0, dw = mapSize.x, dh = mapSize.y;
              if(candidate instanceof L.ImageOverlay && candidate.getBounds){
                try {
                  const b = candidate.getBounds();
                  const nw = map.latLngToContainerPoint(b.getNorthWest());
                  const se = map.latLngToContainerPoint(b.getSouthEast());
                  dx = nw.x; dy = nw.y; dw = se.x - nw.x; dh = se.y - nw.y;
                } catch(e){}
              }
              try { ctx.drawImage(img, dx, dy, dw, dh); } catch(e){}
              ctx.globalAlpha = 1;
            }

            // -- Draw vector overlays directly on canvas (boundary, perimeters, hotspots, etc.) --
            // This avoids SVG transform/viewBox misalignment that occurs with serialization.
            // Resolve CSS variable colors (e.g. 'var(--boundary)') to actual hex values
            function resolveColor(c){
              if(!c || typeof c !== 'string') return '#3388ff';
              if(c.startsWith('var(')) return getComputedStyle(D.documentElement).getPropertyValue(c.slice(4,-1)).trim() || '#3388ff';
              return c;
            }

            // Collect all vector layers currently on the map, recursing into LayerGroups so
            // that ESRI feature layers (boundary, counties, perimeters, CWFIS hotspots, etc.)
            // and plain L.geoJSON / L.layerGroup instances have their children included.
            const vecLayers = [];
            function collectVec(lyr) {
              if(lyr instanceof L.TileLayer) return;          // tiles already drawn
              if(lyr._image) return;                          // image layers already drawn above
              if(lyr instanceof L.Marker) return;             // fire markers drawn in step 4
              if(L.MarkerClusterGroup && lyr instanceof L.MarkerClusterGroup) return;
              if(lyr instanceof L.CircleMarker){ vecLayers.push(lyr); return; }
              if(lyr instanceof L.Polyline){ vecLayers.push(lyr); return; }
              // LayerGroup / FeatureGroup / ESRI FeatureLayer — recurse into children
              if(typeof lyr.getLayers === 'function'){
                try {
                  const children = lyr.getLayers();
                  if(Array.isArray(children)) children.forEach(child => collectVec(child));
                } catch(e) { /* layer type doesn't support enumeration */ }
              }
            }
            map.eachLayer(lyr => collectVec(lyr));

            // Trace LatLng arrays onto the canvas (handles nested rings / multi-polygons)
            function traceRings(arr, isPolygon){
              if(!arr || !arr.length) return;
              if(arr[0] && typeof arr[0].lat === 'number'){
                const first = map.latLngToContainerPoint(arr[0]);
                ctx.moveTo(first.x, first.y);
                for(let i = 1; i < arr.length; i++){
                  const p = map.latLngToContainerPoint(arr[i]);
                  ctx.lineTo(p.x, p.y);
                }
                if(isPolygon) ctx.closePath();
              } else {
                for(const sub of arr) traceRings(sub, isPolygon);
              }
            }

            for(const lyr of vecLayers){
              const opts = lyr.options || {};

              // Circle markers (VIIRS hotspots, historical hotspots, etc.)
              if(lyr instanceof L.CircleMarker && !(lyr instanceof L.Circle)){
                const pt = map.latLngToContainerPoint(lyr.getLatLng());
                const r = lyr.getRadius ? lyr.getRadius() : (opts.radius || 4);
                ctx.beginPath();
                ctx.arc(pt.x, pt.y, r, 0, Math.PI*2);
                if(opts.fill !== false){
                  ctx.fillStyle = resolveColor(opts.fillColor || opts.color);
                  ctx.globalAlpha = opts.fillOpacity ?? 0.8;
                  ctx.fill();
                }
                ctx.strokeStyle = resolveColor(opts.color);
                ctx.lineWidth = opts.weight ?? 1;
                ctx.globalAlpha = opts.opacity ?? 1;
                ctx.stroke();
                ctx.globalAlpha = 1;
                continue;
              }

              // Polylines / Polygons (boundary, perimeters, counties, etc.)
              if(lyr instanceof L.Polyline){
                const isPoly = lyr instanceof L.Polygon;
                ctx.beginPath();
                traceRings(lyr.getLatLngs(), isPoly);
                if(isPoly && opts.fill !== false){
                  ctx.fillStyle = resolveColor(opts.fillColor || opts.color);
                  ctx.globalAlpha = opts.fillOpacity ?? 0.2;
                  ctx.fill();
                  ctx.globalAlpha = 1;
                }
                if(opts.stroke !== false){
                  ctx.strokeStyle = resolveColor(opts.color);
                  ctx.lineWidth = opts.weight ?? 3;
                  ctx.globalAlpha = opts.opacity ?? 1;
                  ctx.stroke();
                  ctx.globalAlpha = 1;
                }
              }
            }

            // ---- 2. Determine which fire statuses are currently enabled ----
            const enabledStatuses = new Set();
            D.querySelectorAll('.fire-filter-block input[type="checkbox"]').forEach(cb => {
              if(cb.checked){
                const s = cb.getAttribute('data-status');
                if(s) enabledStatuses.add(norm(s));
              }
            });

            // ---- 3. Collect fires that are in-bounds AND pass the status filter ----
            const bounds = map.getBounds();
            const visibleFires = [];
            for(const rec of fireStore.values()){
              if(!rec.latlng || !bounds.contains(rec.latlng)) continue;
              const sk = norm(rec.statusKey || rec.props?.FIRE_STAT_DESC_E || '');
              if(!enabledStatuses.has(sk)) continue;
              visibleFires.push(rec);
            }

            // ---- 4. Draw fire markers + row-number labels on the canvas ----
            // Colors match web map CSS variables (--oc, --mon, etc.)
            const statusColorMap = {
              'out of control':'#ef4444', 'being monitored':'#9D00FF', 'contained':'#FFA500',
              'under control':'#facc15', 'being patrolled':'#22c55e', 'extinguished':'#0000FF'
            };
            const markerR = 11;

            // Severity ordering — lower index = higher severity.
            // Defined once here and reused for both canvas sort (step 4) and table sort (step 5).
            const STATUS_SEV_ORDER = {'out of control':0,'being monitored':1,'contained':2,'under control':3,'being patrolled':4,'extinguished':5};

            // Sort same order as PDF table so row numbers match for cross-reference
            const sortedVisibleFires = [...visibleFires].sort((a,b) =>
              (STATUS_SEV_ORDER[norm(a.statusKey||'')]??9) - (STATUS_SEV_ORDER[norm(b.statusKey||'')]??9)
            );

            // -- Cluster fires that fall within CLUSTER_R canvas pixels of each other --
            // Fires are already sorted by severity so the most severe anchors each cluster.
            const CLUSTER_R = 24; // px
            const clusters = [];
            for (const rec of sortedVisibleFires) {
              const pt = map.latLngToContainerPoint(rec.latlng);
              let assigned = false;
              for (const cl of clusters) {
                const dx = cl.cx - pt.x, dy = cl.cy - pt.y;
                if (Math.sqrt(dx*dx + dy*dy) < CLUSTER_R) {
                  cl.members.push({ rec, pt });
                  // Re-compute centroid
                  cl.cx = cl.members.reduce((s,m) => s + m.pt.x, 0) / cl.members.length;
                  cl.cy = cl.members.reduce((s,m) => s + m.pt.y, 0) / cl.members.length;
                  assigned = true; break;
                }
              }
              if (!assigned) clusters.push({ members:[{ rec, pt }], cx: pt.x, cy: pt.y });
            }

            // Map each fire record to its 0-based index in sortedVisibleFires (= PDF table row - 1)
            const fireIndexMap = new Map(sortedVisibleFires.map((rec, i) => [rec, i]));

            const _faReady = typeof document.fonts !== 'undefined' &&
                             document.fonts.check('900 12px "Font Awesome 6 Free"');

            // Helper: draw a single fire badge (white circle + coloured ring + flame icon)
            function drawFireBadge(px, py, sk) {
              const color = statusColorMap[sk] || '#ef4444';
              ctx.beginPath();
              ctx.arc(px, py, markerR, 0, Math.PI*2);
              ctx.fillStyle = '#ffffff'; ctx.fill();
              ctx.lineWidth = 2.5; ctx.strokeStyle = color; ctx.stroke();
              ctx.fillStyle = color;
              ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
              if (_faReady) {
                ctx.font = `900 ${Math.round(markerR)}px "Font Awesome 6 Free"`;
                ctx.fillText('\uf06d', px, py);
              } else {
                ctx.font = `${Math.round(markerR * 1.3)}px sans-serif`;
                ctx.fillText('\uD83D\uDD25', px, py);
              }
            }

            // Helper: draw a cluster count badge (halo + white circle + coloured ring + count)
            function drawClusterBadge(px, py, count, ringColor) {
              const cr = markerR + 3;
              ctx.beginPath();
              ctx.arc(px, py, cr + 4, 0, Math.PI*2);
              ctx.fillStyle = ringColor + '22'; ctx.fill();
              ctx.strokeStyle = ringColor + '55'; ctx.lineWidth = 3; ctx.stroke();
              ctx.beginPath();
              ctx.arc(px, py, cr, 0, Math.PI*2);
              ctx.fillStyle = '#ffffff'; ctx.fill();
              ctx.lineWidth = 2.5; ctx.strokeStyle = ringColor; ctx.stroke();
              ctx.fillStyle = ringColor;
              ctx.font = `bold ${Math.round(cr * 0.82)}px sans-serif`;
              ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
              ctx.fillText(String(count), px, py);
            }

            // Pass 1: draw individual fire badges (single-fire clusters only)
            const multiClusters = [];
            for (const cl of clusters) {
              if (cl.members.length === 1) {
                const { rec, pt } = cl.members[0];
                drawFireBadge(pt.x, pt.y, norm(rec.statusKey||''));
              } else {
                multiClusters.push(cl);
              }
            }

            // Pass 2: row-number labels for single fires (collision-avoiding)
            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            ctx.font = 'bold 11px sans-serif';
            const labelH = 12;
            const placedLabels = [];
            function labelOverlaps(box) {
              return placedLabels.some(b =>
                box.x < b.x + b.w + 2 && box.x + box.w + 2 > b.x &&
                box.y < b.y + b.h + 2 && box.y + box.h + 2 > b.y
              );
            }
            for (const cl of clusters) {
              if (cl.members.length !== 1) continue;
              const { rec, pt } = cl.members[0];
              const idx = fireIndexMap.get(rec);
              const _fp = rec.props || {};
              const label = _fp.FIRE_NUMBER_SHORT ?? _fp.FIRE_NUMBER ?? _fp.FIRE_ID ?? _fp.ID ?? (_fp.OBJECTID != null ? String(_fp.OBJECTID) : '') ?? String(idx + 1);
              const tw = ctx.measureText(label).width;
              const gap = 3;
              const labelCandidates = [
                { lx: pt.x + markerR + gap,      ly: pt.y - labelH/2 },
                { lx: pt.x + markerR + gap,      ly: pt.y - labelH - markerR },
                { lx: pt.x + markerR + gap,      ly: pt.y + markerR },
                { lx: pt.x - markerR - tw - gap, ly: pt.y - labelH/2 },
                { lx: pt.x - tw/2,               ly: pt.y - markerR - labelH - gap },
                { lx: pt.x - tw/2,               ly: pt.y + markerR + gap },
              ];
              let best = labelCandidates[0];
              for (const cand of labelCandidates) {
                if (!labelOverlaps({ x: cand.lx, y: cand.ly, w: tw, h: labelH })) { best = cand; break; }
              }
              placedLabels.push({ x: best.lx, y: best.ly, w: tw, h: labelH });
              ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 3;
              ctx.strokeText(label, best.lx, best.ly + labelH/2);
              ctx.fillStyle = '#1f2937';
              ctx.fillText(label, best.lx, best.ly + labelH/2);
            }

            // Pass 3: multi-fire cluster badges + leader lines + stacked row-number labels
            for (const cl of multiClusters) {
              const { members, cx, cy } = cl;

              // Ring colour = most severe status in the cluster
              let minSev = 99, ringColor = '#ef4444';
              for (const { rec } of members) {
                const s = STATUS_SEV_ORDER[norm(rec.statusKey||'')] ?? 9;
                if (s < minSev) { minSev = s; ringColor = statusColorMap[norm(rec.statusKey||'')] || '#ef4444'; }
              }
              drawClusterBadge(cx, cy, members.length, ringColor);

              // Stacked label dimensions
              const dotR    = 4;
              const itemFsz = 10;
              const itemH   = itemFsz + 7;
              const itemGap = 3;
              const totalSH = members.length * itemH + (members.length - 1) * itemGap;
              const labelW  = 96;
              const badgeCR = markerR + 3; // cluster badge drawn radius
              const reach   = badgeCR + 26; // centre → pivot point distance

              // Every individual fire position across all other clusters
              const otherPts = clusters.filter(c => c !== cl).flatMap(c => c.members.map(m => m.pt));

              // Score 12 clock-position angles (every 30°, canvas: 0=right, π/2=down).
              // Returns number of nearby fire points that would be overlapped (999 = off-canvas).
              function scorePlacement(θ) {
                const px = cx + reach * Math.cos(θ);
                const py = cy + reach * Math.sin(θ);
                const goR = Math.cos(θ) >= 0;
                const bx  = goR ? px : px - labelW;
                const by  = py - totalSH / 2;
                if (bx < 4 || bx + labelW > mapSize.x - 4 || by < 4 || by + totalSH > mapSize.y - 4) return 999;
                // Fires inside label bounding box (weighted ×3)
                const boxHits = otherPts.filter(p =>
                  p.x > bx - 10 && p.x < bx + labelW + 10 &&
                  p.y > by - 10 && p.y < by + totalSH + 10
                ).length;
                // Fires in a 60° cone pointing this direction
                const scanR2 = (reach + labelW) ** 2;
                const coneHits = otherPts.filter(p => {
                  const dx = p.x - cx, dy = p.y - cy;
                  if (dx*dx + dy*dy > scanR2) return false;
                  const a    = Math.atan2(dy, dx);
                  const diff = Math.abs(((a - θ) + 3 * Math.PI) % (2 * Math.PI) - Math.PI);
                  return diff < Math.PI / 3;
                }).length;
                return boxHits * 3 + coneHits;
              }

              let bestAngle = 0, bestScore = Infinity;
              for (let i = 0; i < 12; i++) {
                const θ = i * Math.PI / 6;
                const s = scorePlacement(θ);
                if (s < bestScore) { bestScore = s; bestAngle = θ; }
              }

              const cosB      = Math.cos(bestAngle), sinB = Math.sin(bestAngle);
              const pivotX    = cx + reach * cosB;
              const pivotY    = cy + reach * sinB;
              const goRight   = cosB >= 0;
              const stackTopY = Math.max(4, Math.min(pivotY - totalSH / 2, mapSize.y - totalSH - 4));
              const stackCtrY = stackTopY + totalSH / 2;
              const contactX  = cx + badgeCR * cosB;
              const contactY  = cy + badgeCR * sinB;

              // ── Leader: dark outer stroke + light (white) inner stroke ────────────
              // Drawn twice to be legible on any basemap colour.
              function tracePath() {
                ctx.beginPath();
                ctx.moveTo(contactX, contactY);
                ctx.lineTo(pivotX, pivotY);
                if (Math.abs(pivotY - stackCtrY) > 3) ctx.lineTo(pivotX, stackCtrY);
              }
              ctx.save();
              ctx.lineCap = 'round';
              ctx.setLineDash([6, 3]);
              ctx.strokeStyle = 'rgba(0,0,0,0.5)';  ctx.lineWidth = 5.5;
              tracePath(); ctx.stroke();
              ctx.strokeStyle = 'rgba(255,255,255,0.92)'; ctx.lineWidth = 3;
              tracePath(); ctx.stroke();
              ctx.setLineDash([]);

              // ── Bracket spine (solid vertical at pivotX) ─────────────────────────
              ctx.lineCap = 'butt';
              ctx.strokeStyle = 'rgba(0,0,0,0.4)'; ctx.lineWidth = 3;
              ctx.beginPath();
              ctx.moveTo(pivotX, stackTopY + itemH / 2);
              ctx.lineTo(pivotX, stackTopY + totalSH - itemH / 2);
              ctx.stroke();
              ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 1.5;
              ctx.beginPath();
              ctx.moveTo(pivotX, stackTopY + itemH / 2);
              ctx.lineTo(pivotX, stackTopY + totalSH - itemH / 2);
              ctx.stroke();
              ctx.restore();

              // ── Stacked label items: tick → status dot → row-number text ─────────
              ctx.font = `bold ${itemFsz}px sans-serif`;
              ctx.textBaseline = 'middle';
              for (let i = 0; i < members.length; i++) {
                const { rec } = members[i];
                const idx      = fireIndexMap.get(rec);
                const sk       = norm(rec.statusKey||'');
                const dotColor = statusColorMap[sk] || '#ef4444';
                const ly       = stackTopY + i * (itemH + itemGap) + itemH / 2;
                const dotX     = goRight ? pivotX + 5 + dotR : pivotX - 5 - dotR;
                const textX    = goRight ? dotX + dotR + 3   : dotX - dotR - 3;

                // Short horizontal tick from bracket to dot
                ctx.beginPath();
                ctx.strokeStyle = '#555'; ctx.lineWidth = 0.8;
                ctx.moveTo(pivotX, ly);
                ctx.lineTo(goRight ? dotX - dotR : dotX + dotR, ly);
                ctx.stroke();

                // Status colour dot
                ctx.beginPath();
                ctx.arc(dotX, ly, dotR, 0, Math.PI*2);
                ctx.fillStyle = dotColor; ctx.fill();

                // Row label — same Fire # value as the PDF table column
                ctx.textAlign = goRight ? 'left' : 'right';
                const fp       = rec.props || {};
                const fireNum  = fp.FIRE_NUMBER_SHORT ?? fp.FIRE_NUMBER ?? fp.FIRE_ID ?? fp.ID ?? (fp.OBJECTID != null ? String(fp.OBJECTID) : '') ?? '';
                const rowLabel = fireNum || String(idx + 1);
                ctx.strokeStyle = 'rgba(255,255,255,0.95)'; ctx.lineWidth = 3;
                ctx.strokeText(rowLabel, textX, ly);
                ctx.fillStyle = '#111';
                ctx.fillText(rowLabel, textX, ly);
              }
              ctx.textAlign = 'left';
            }

            // Encode canvas to image
            let mapImg;
            try {
              mapImg = canvas.toDataURL('image/jpeg', 0.92);
            } catch(taintErr){
              // Canvas tainted by cross-origin tiles — fall back to html2canvas
              console.warn('Canvas tainted, falling back to html2canvas:', taintErr);
              if(typeof window.html2canvas !== 'undefined'){
                const uiEls = [
                  D.getElementById('bottomPanel'), D.getElementById('leftControls'),
                  D.getElementById('mapLogo'), D.querySelector('.leaflet-control-layers'),
                  D.querySelector('.leaflet-control-zoom'), D.querySelector('.leaflet-control-attribution'),
                  D.getElementById('smokeControls'), D.querySelector('.nearby-panel'),
                  D.querySelector('.history-panel'), D.querySelector('.share-toast'), D.getElementById('shareMenu')
                ].filter(Boolean);
                const saved = uiEls.map(el => el.style.display);
                uiEls.forEach(el => el.style.display = 'none');
                await new Promise(r => setTimeout(r, 300));
                const fbCanvas = await html2canvas(mapEl, { useCORS:true, allowTaint:true, scale:2, logging:false, backgroundColor:'#f7f8fc' });
                uiEls.forEach((el, i) => el.style.display = saved[i]);
                mapImg = fbCanvas.toDataURL('image/jpeg', 0.92);
              } else {
                showToast('Export failed — cross-origin tiles.'); return;
              }
            }

            // ---- 5. Build PDF — page 1: map (landscape A4) ----
            const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
            const pageW = doc.internal.pageSize.getWidth();
            const pageH = doc.internal.pageSize.getHeight();
            const marginX = 30;
            let y = 30;

            // Title — show historical date if in history mode
            const inHistory = document.body.classList.contains('history-mode');
            let histDateStr = '';
            if(inHistory){
              const stamp = D.getElementById('historyStamp');
              if(stamp && stamp.textContent) histDateStr = stamp.textContent.trim();
            }
            doc.setFont('helvetica','bold');
            doc.setFontSize(18);
            doc.text(inHistory ? 'NB Fire Map — Historical' : 'NB Fire Map', marginX, y); y += 16;

            // Timestamp
            const atl = new Date().toLocaleString('en-CA', {
              timeZone:'America/Moncton', year:'numeric', month:'short',
              day:'2-digit', hour:'2-digit', minute:'2-digit'
            });
            doc.setFont('helvetica','normal');
            doc.setFontSize(10);
            doc.text(inHistory ? `Archive Date: ${histDateStr}  ·  Generated: ${atl}` : `Generated: ${atl}`, marginX, y);

            // Map location
            const ctr = map.getCenter();
            doc.text(`View: ${ctr.lat.toFixed(4)}°N, ${Math.abs(ctr.lng).toFixed(4)}°W  ·  Zoom ${map.getZoom()}`, pageW - marginX, y, { align:'right' });
            y += 16;

            // Map image (fill remaining page)
            const imgW = pageW - 2*marginX;
            const imgH = pageH - y - 20;
            const aspect = canvas.width / canvas.height;
            let drawW = imgW, drawH = imgW / aspect;
            if(drawH > imgH){ drawH = imgH; drawW = imgH * aspect; }
            const drawX = marginX + (imgW - drawW)/2;
            doc.addImage(mapImg, 'JPEG', drawX, y, drawW, drawH);

            // ---- Page 2: Fire details table (only enabled & in-view fires) ----
            if(visibleFires.length > 0){
              doc.addPage('a4', 'portrait');
              const p2W = doc.internal.pageSize.getWidth();
              const p2mx = 40;
              let p2y = 36;

              doc.setFont('helvetica','bold');
              doc.setFontSize(16);
              const p2Title = inHistory ? `Fires in View — ${histDateStr} (${visibleFires.length})` : `Fires in View (${visibleFires.length})`;
              doc.text(p2Title, p2mx, p2y); p2y += 14;
              doc.setFont('helvetica','normal');
              doc.setFontSize(9);
              doc.text(`Bounds: ${bounds.getSouth().toFixed(3)}°N to ${bounds.getNorth().toFixed(3)}°N, ${Math.abs(bounds.getWest()).toFixed(3)}°W to ${Math.abs(bounds.getEast()).toFixed(3)}°W`, p2mx, p2y);
              p2y += 4;

              // Show which statuses are included
              const statusList = [...enabledStatuses].map(s => s.replace(/\b\w/g, c => c.toUpperCase())).join(', ');
              doc.setFontSize(8);
              doc.text(`Showing: ${statusList}`, p2mx, p2y + 10);
              p2y += 20;

              // Build table rows — paired with status key for symbol colour in didDrawCell
              const fireData = visibleFires.map(rec => {
                const p = rec.props || {};
                const sk = norm(rec.statusKey || p.FIRE_STAT_DESC_E || '');
                const sizeHa = Number(p.FIRE_SIZE ?? p.SIZE_HA ?? p.AREA);
                const containPct = getContainPct(p);
                const detMs = getDetectedMs(p);
                return {
                  statusKey: sk,
                  row: [
                    '',  // symbol column — drawn via didDrawCell
                    p.FIRE_NUMBER_SHORT ?? p.FIRE_NUMBER ?? p.FIRE_ID ?? p.ID ?? (p.OBJECTID != null ? String(p.OBJECTID) : '') ?? '',
                    p.FIRE_NAME || p.FIRE_ID || 'Unnamed',
                    sk.replace(/\b\w/g, c => c.toUpperCase()),
                    Number.isFinite(sizeHa) ? sizeHa.toFixed(1) : '',
                    containPct != null ? containPct + '%' : '',
                    detMs ? new Date(detMs).toISOString().slice(0,10) : '',
                    rec.latlng ? rec.latlng.lat.toFixed(4) : '',
                    rec.latlng ? rec.latlng.lng.toFixed(4) : ''
                  ]
                };
              });

              // Sort by status severity (same order as canvas — row numbers stay consistent)
              fireData.sort((a,b) => (STATUS_SEV_ORDER[a.statusKey]??9) - (STATUS_SEV_ORDER[b.statusKey]??9));

              const fireRows = fireData.map(d => d.row);
              const fireStatusKeys = fireData.map(d => d.statusKey);

              // hexToRgb is defined in NBFireMapUtils (utils section) and accessible here via closure

              // Pre-render a small badge canvas for each status (flame icon + coloured ring).
              // Used as images in the symbol column so the table badge matches the map marker.
              const _badgeImgs = {};
              for (const [sk, color] of Object.entries(statusColorMap)) {
                const bc = document.createElement('canvas');
                bc.width = bc.height = 32;
                const bx = bc.getContext('2d');
                bx.beginPath();
                bx.arc(16, 16, 13, 0, Math.PI * 2);
                bx.fillStyle = '#ffffff'; bx.fill();
                bx.lineWidth = 2.5; bx.strokeStyle = color; bx.stroke();
                bx.fillStyle = color;
                bx.textBaseline = 'middle'; bx.textAlign = 'center';
                if (_faReady) {
                  bx.font = '900 11px "Font Awesome 6 Free"';
                  bx.fillText('\uf06d', 16, 16);
                } else {
                  bx.font = '14px sans-serif';
                  bx.fillText('\uD83D\uDD25', 16, 16);
                }
                _badgeImgs[sk] = bc.toDataURL('image/png');
              }

              doc.autoTable({
                startY: p2y,
                margin: { left: p2mx, right: p2mx },
                head: [['','Fire #','Name','Status','Size (ha)','Cont.','Detected','Lat','Lng']],
                body: fireRows,
                styles: { fontSize: 8, cellPadding: 4 },
                headStyles: { fillColor:[55,65,81], fontStyle:'bold' },
                columnStyles: {
                  0: { cellWidth: 20 },
                  4: { halign:'right' },
                  5: { halign:'right' },
                  7: { halign:'right' },
                  8: { halign:'right' }
                },
                didDrawCell: (data) => {
                  if(data.section === 'body' && data.column.index === 0){
                    const sk  = fireStatusKeys[data.row.index];
                    const img = _badgeImgs[sk];
                    const cx  = data.cell.x + data.cell.width / 2;
                    const cy  = data.cell.y + data.cell.height / 2;
                    const sz  = 8; // pt — badge diameter in PDF
                    if (img) {
                      doc.addImage(img, 'PNG', cx - sz / 2, cy - sz / 2, sz, sz);
                    } else {
                      // Fallback: vector circle when canvas is unavailable
                      const [rr,gg,bb] = hexToRgb(statusColorMap[sk] || '#ef4444');
                      doc.setFillColor(255,255,255); doc.setDrawColor(rr,gg,bb);
                      doc.setLineWidth(0.75); doc.circle(cx, cy, 4, 'FD');
                    }
                  }
                },
                didDrawPage: ()=>{
                  const pgSize = doc.internal.pageSize;
                  doc.setFontSize(8);
                  doc.text(`Page ${doc.internal.getNumberOfPages()}`, pgSize.getWidth() - p2mx, pgSize.getHeight() - 14, {align:'right'});
                  doc.text('nbfiremap.ca', p2mx, pgSize.getHeight() - 14);
                }
              });
            }

            // Footer on page 1
            doc.setPage(1);
            doc.setFontSize(8);
            doc.setFont('helvetica','normal');
            doc.text('nbfiremap.ca', marginX, pageH - 12);
            doc.text(`Page 1 of ${doc.internal.getNumberOfPages()}`, pageW - marginX, pageH - 12, {align:'right'});

            const dateSuffix = inHistory && histDateStr ? `_Historical_${histDateStr.replace(/[^a-zA-Z0-9]/g,'_')}` : '';
            const filename = `NB_Fire_Map_${new Date().toISOString().slice(0,10)}${dateSuffix}.pdf`;
            doc.save(filename);
            showToast('PDF saved!');
          } catch(err){
            console.error('Map PDF export error:', err);
            showToast('PDF export failed — please try again.');
          }
        });
      })();

      // ---- Restore shared URL state on load ---
      (function restoreSharedState(){
        if(!window.location.hash) return;
        try {
          const params = new URLSearchParams(window.location.hash.slice(1));
          const lat = parseFloat(params.get('lat'));
          const lng = parseFloat(params.get('lng'));
          const z   = parseInt(params.get('z'), 10);
          const base = params.get('base');
          const layerStr = params.get('layers');

          if(Number.isFinite(lat) && Number.isFinite(lng) && Number.isFinite(z)){
            map.setView([lat, lng], z);
          }
          if(base === 'osm' || base === 'imagery'){
            setBasemap(base);
            // Also sync the radio button in the legend
            const radio = D.querySelector(`input[name="basemap"][value="${base}"]`);
            if(radio) radio.checked = true;
          }
          if(layerStr){
            const requested = new Set(layerStr.split('|'));
            for(const [name, layer] of Object.entries(overlays)){
              if(requested.has(name)){
                if(!map.hasLayer(layer)) map.addLayer(layer);
              } else {
                if(map.hasLayer(layer)) map.removeLayer(layer);
              }
            }
            // Sync checkboxes in the legend control (skip fire-filter-block checkboxes)
            D.querySelectorAll('.leaflet-control-layers-overlays label').forEach(label => {
              if(label.closest('.fire-filter-block')) return;
              const text = label.querySelector('.text');
              const cb = label.querySelector('input[type="checkbox"]');
              if(text && cb){
                cb.checked = requested.has(text.textContent.trim());
              }
            });
          }

          // Restore history mode if it was shared
          const histFlag = params.get('history');
          const hslider = params.get('hslider');
          if(histFlag === '1'){
            // Store pending state for the history module to pick up on init
            window._pendingHistoryRestore = hslider || '0';
          }

          // Clean hash after restoring so it doesn't persist on refresh
          history.replaceState(null, '', window.location.pathname);
        } catch(e){ console.warn('Failed to restore shared state:', e); }
      })();

      // ---- Summary (benchmarks + current) -----------------------------------
      let SUMS_BENCH = null;
      async function loadSumsBenchmarks(){
        try{
          const data = await fetchLocalAny('sums_table');
          const attrs = data?.features?.[0]?.attributes || null;
          if (!attrs) return;
          SUMS_BENCH = {
            avg10Burn: attrs.AVG_10Y_BURN,
            avg10Fires: attrs.AVG_10Y_FIRES,
            lastCount: attrs.LAST_YEARS_COUNT,
            lastBurn: attrs.LAST_YEARS_BURN,
            thisCount: attrs.THIS_YEARS_COUNT,
            thisBurn: attrs.THIS_YEARS_BURN,
            fetchedAt: attrs.FETCHED_FROM_ERD ?? null
          };
          refreshSummary().catch(e => console.error('Failed to refresh summary:', e));
        } catch (e){ console.warn('sums_table load failed:', e); }
      }
      loadSumsBenchmarks();




      
      // ---- Weekly trend (new/out/active) -----------------------------------
      // Helpers: start of week (Mon) in UTC; week label (mm/dd)
      function startOfWeekUTC(ms){
                // normalize to 00:00 UTC of that date, then shift to Monday
        const d = new Date(ms);
        const z = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
        const day = new Date(z).getUTCDay();             // 0..6 (Sun..Sat)
        const diff = (day === 0 ? -6 : 1 - day);         // to Monday
        return z + diff * 86400000;
      }
      function weekLabel(ms){
        const d = new Date(ms);
        return d.toLocaleDateString(undefined,{month:'short',day:'2-digit'});
      }
      function sameWeek(a,b){ return startOfWeekUTC(a)===startOfWeekUTC(b); }
          function computeWeeklyTrend(){
        // Combine: detections from active + out; extinctions from out only
        const all = Array.from(fireStoreMap.values());
        const dets = all.map(it=>getDetectedMs(it.props||{})).filter(v=>v!=null);
        const outs = all.map(it=>getExtinguishedMs(it.props||{})).filter(v=>v!=null);
        if (!dets.length && !outs.length) return {weeks:[], newBy:[], outBy:[], actBy:[]};
        const minMs = Math.min(...dets, ...(outs.length ? [Math.min(...outs)] : [Infinity]));
        const maxMs = Math.max(Date.now(),
                               ...(dets.length ? [Math.max(...dets)] : [-Infinity]),
                               ...(outs.length ? [Math.max(...outs)] : [-Infinity]));
        // ✅ Start at the Monday of the earliest event (not the raw min timestamp)
        let w = startOfWeekUTC(minMs);
        const lastW = startOfWeekUTC(maxMs);
        const weeks=[]; const newBy=[]; const outBy=[]; const actBy=[];
        // Pre-bucket detections/extinctions by week start
        const nMap=new Map(), oMap=new Map();
        for(const ms of dets){ const k=startOfWeekUTC(ms); nMap.set(k,(nMap.get(k)||0)+1); }
        for(const ms of outs){ const k=startOfWeekUTC(ms); oMap.set(k,(oMap.get(k)||0)+1); }
        let active=0;
        while(w<=lastW){
          const n = nMap.get(w)||0;
          const o = oMap.get(w)||0;
          active = Math.max(0, active + n - o);
          weeks.push(w); newBy.push(n); outBy.push(o); actBy.push(active);
          w += 7*86400000;
        }
        return {weeks,newBy,outBy,actBy};
      }
      function buildWeeklyChartSVG(){
        const {weeks,newBy,outBy,actBy} = computeWeeklyTrend();
        if(!weeks.length) return '';
        const W = 640, H = 100, padL=10, padR=10, padT=8, padB=14;
        const innerW = W - padL - padR, innerH = H - padT - padB;
        const maxBar = Math.max(1, ...newBy, ...outBy);
        const maxAct = Math.max(1, ...actBy);
        const xStep = innerW / weeks.length;
        const cx = i => Math.round(padL + i*xStep + xStep/2);
        const y0 = Math.round(padT + innerH/2);                              // baseline
        const yUp = v => Math.round(y0 - (v/maxBar) * (innerH/2 - 4));       // bars up
        const yDn = v => Math.round(y0 + (v/maxBar) * (innerH/2 - 4));       // bars down
        const yAct = v => yUp(v); // line aligned to same 0 baseline as bars
        // Bars
        const bw = Math.max(2, Math.floor(xStep*0.55));
        let bars='';
        for(let i=0;i<weeks.length;i++){
          const x = cx(i) - Math.floor(bw/2);
          const n = newBy[i], o = outBy[i];
          if(n>0) bars += `<rect class="bar-new" x="${x}" width="${bw}" y="${yUp(n)}" height="${y0 - yUp(n)}" rx="1"/>`;
          if(o>0) bars += `<rect class="bar-out" x="${x}" width="${bw}" y="${y0}" height="${yDn(o) - y0}" rx="1"/>`;
        }
        // Active line
        const path = actBy.map((v,i)=>`${i?'L':'M'}${cx(i)},${yAct(v)}`).join('');
        // Baseline + end caps
        const caps = `<line class="axis" x1="${padL}" y1="${y0}" x2="${W-padR}" y2="${y0}"/>`;
                // Sparse labels at ~every 4th tick + last
        let labels=''; const last=weeks.length-1;
        for(let i=0;i<weeks.length;i++){
          if(i%4===0 || i===last){
            labels += `<text x="${cx(i)}" y="${H-4}" font-size="10" text-anchor="middle" fill="#6b7280">${weekLabel(weeks[i])}</text>`;
          }
        }
        
        // Left-side numeric axis + faint grid lines
        let axisLabels = '';
        let gridLines = '';
        const step = Math.max(1, Math.ceil(maxBar/4));
        for (let v=0; v<=maxBar; v+=step){
          const y = y0 - (v/maxBar) * (innerH/2 - 4);
          axisLabels += `<text x="0" y="${y+4}" font-size="10" text-anchor="start" fill="#6b7280">${v}</text>`;
          gridLines += `<line x1="${padL}" y1="${y}" x2="${W-padR}" y2="${y}" stroke="#e5e7eb" stroke-width="0.5" />`;
        }
        for (let v=step; v<=maxBar; v+=step){
          const y = y0 + (v/maxBar) * (innerH/2 - 4);
          axisLabels += `<text x="0" y="${y+4}" font-size="10" text-anchor="start" fill="#6b7280">-${v}</text>`;
          gridLines += `<line x1="${padL}" y1="${y}" x2="${W-padR}" y2="${y}" stroke="#e5e7eb" stroke-width="0.5" />`;
        }
        // Transparent hover bands with SVG-native <title> tooltips
        let hovers='';
        for(let i=0;i<weeks.length;i++){
          const x = padL + i*xStep;
          const lbl = weekLabel(weeks[i]);
          const tip = `Week: ${lbl}\nNew: ${newBy[i]}\nOut: ${outBy[i]}\nActive: ${actBy[i]}`;
          hovers += `
            <g class="hover-zone" aria-label="${lbl}">
              <rect x="${x}" y="0" width="${xStep}" height="${H}" fill="transparent"/>
              <desc class="tip">${tip}</desc>
            </g>`;
        }
                return `
          <div class="fs-mini-chart" aria-label="Weekly new/out and active fires">
            <div style="font-size:12px;font-weight:600;padding:4px 8px 0;color:#374151">
              Weekly Fires (New / Out / Active)
            </div>
            <svg viewBox="0 0 ${W} ${H}" role="img">
              ${caps}
              ${gridLines}
              ${bars}
              <path class="line-active" d="${path}"/>
              ${axisLabels}
              ${labels}
              ${hovers}
            </svg>
            <div class="fs-tip" style="position:absolute;display:none;left:0;top:0;transform:translate(0,0);font-size:12px;background:#fff;border:1px solid var(--border);box-shadow:var(--shadow-soft);border-radius:6px;padding:6px 8px;pointer-events:none;z-index:3;max-width:220px;white-space:pre-line"></div>
          </div>`;
      }

      // Fire size classes: NFDB-style decade classes above 1 ha, subdivided
      // below 1 ha where most fires land (≤0.1 ha ≈ NWCG Class A, the smallest
      // recorded size).
      const FIRE_SIZE_BINS = [
        { label: '≤ 0.1 ha',       max: 0.1 },
        { label: '0.1 – 0.5 ha',   max: 0.5 },
        { label: '0.5 – 1 ha',     max: 1 },
        { label: '1 – 10 ha',      max: 10 },
        { label: '10 – 100 ha',    max: 100 },
        { label: '100 – 1,000 ha', max: 1000 },
        { label: '> 1,000 ha',     max: Infinity }
      ];
      function buildFireSizeChartHTML(items){
        if (!items.length) return '';
        const counts = FIRE_SIZE_BINS.map(() => 0);
        for (const it of items){
          // Round to 5 decimals before binning: sizes arrive as float32
          // artifacts (0.1 ha is stored as 0.10000000149...)
          const ha = Math.round(sizeOf(it.props || {}) * 1e5) / 1e5;
          let i = FIRE_SIZE_BINS.findIndex(b => ha <= b.max);
          if (i < 0) i = FIRE_SIZE_BINS.length - 1;
          counts[i]++;
        }
        const maxC = Math.max(1, ...counts);
        const rows = FIRE_SIZE_BINS.map((b, i) => `
          <div class="fs-sizebar-row" title="${b.label}: ${counts[i]} fire${counts[i] === 1 ? '' : 's'}">
            <span class="fs-sizebar-label">${b.label}</span>
            <span class="fs-sizebar-track"><span class="fs-sizebar-fill" style="width:${Math.round(counts[i] / maxC * 100)}%"></span></span>
            <span class="fs-sizebar-count">${counts[i]}</span>
          </div>`).join('');
        return `
          <div style="margin:10px 0 2px"><b>Fires by Size</b> <span style="opacity:.7;font-size:12px">(all ${new Date().getFullYear()} fires)</span></div>
          <div class="fs-sizebar" role="img" aria-label="Bar chart of fire counts by size class">${rows}</div>`;
      }

      function pieCSSSegments(counts){
        const order = [
          ['out of control', 'Out of Control'],
          ['being monitored','Being Monitored'],
          ['contained', 'Contained'],
          ['under control', 'Under Control'],
          ['being patrolled', 'Being Patrolled']
        ];
        const total = order.reduce((sum,[k]) => sum + (counts[k]||0), 0);
        if (total === 0) return { css:'conic-gradient(#e5e7eb 0 360deg)', legendHTML:'<div class="legend-item"><span class="legend-swatch" style="background:#e5e7eb"></span><span>No active statuses</span></div>' };

        let acc = 0;
        const segs = [];
        const legend = [];
        for (const [k, label] of order){
          const val = counts[k] || 0;
          if (val <= 0) continue;
          const start = acc / total * 360;
          const end   = (acc + val) / total * 360;
          acc += val;
          const color = FireDataManager.getStatusColor(k);
          segs.push(`${color} ${start}deg ${end}deg`);
          legend.push(`
            <div class="legend-item" role="button" tabindex="0" data-status-key="${k}">
              <span class="legend-swatch" style="background:${color}"></span>
              <span>${label}</span>
              <span class="legend-count">${val}</span>
            </div>`);
        }
        return { css:`conic-gradient(${segs.join(',')})`, legendHTML:legend.join('') };
      }

      // ---- Cause pie colour palette (module-level constant, keyed by clean English cause) ----
      // Values mirror the ERD fire cause field after cleanFireCause() normalisation.
      const CAUSE_COLORS = {
        'Recreation':     '#10B981',  // Emerald  — outdoor activities
        'Resident':       '#EC4899',  // Pink     — residential activities
        'Lightning':      '#F59E0B',  // Amber    — natural/weather
        'Unknown':        '#9CA3AF',  // Gray     — cause unknown
        'Other Industry': '#14B8A6',  // Teal     — industrial (non-equipment)
        'Incendiary':     '#DC2626',  // Dark Red — intentional (arson-like)
        'Railroads':      '#6B7280',  // Cool Gray — transportation
        'Miscellaneous':  '#8B5CF6',  // Violet   — catch-all
        'Equipment':      '#3B82F6',  // Blue     — mechanical/industrial
        'Campfire':       '#F97316',  // Orange   — campfire
        'Debris Burning': '#A855F7',  // Purple   — controlled burns
        'Human':          '#EF4444',  // Red      — general human activity
        'Vehicle':        '#06B6D4',  // Cyan     — vehicles
        'Structure':      '#84CC16',  // Lime     — structure fires spreading
        'Arson':          '#B91C1C',  // Dark Red — confirmed arson
        'No cause data':  '#D1D5DB'   // Light Gray — no data available
      };

      function fireCausePieSegments(causeStats, causeAreas, totalArea, mode = 'area'){
        // Convert Map to array and sort by the selected mode (area or count)
        const sortedCauses = Array.from(causeStats.entries())
          .map(([cause, count]) => ({ cause, count, area: causeAreas.get(cause) || 0 }))
          .sort((a, b) => mode === 'area' ? b.area - a.area : b.count - a.count);
        
        const totalCount = Array.from(causeStats.values()).reduce((sum, count) => sum + count, 0);
        const totalValue = mode === 'area' ? totalArea : totalCount;
        
        if (totalCount === 0 || (mode === 'area' && totalArea === 0)) return { 
          css:'conic-gradient(#e5e7eb 0 360deg)', 
          legendHTML:'<div class="legend-item"><span class="legend-swatch" style="background:#e5e7eb"></span><span>No cause data available</span></div>',
          tableHTML:'<div style="text-align:center;color:#6b7280;padding:20px;">No cause data available</div>'
        };

        let acc = 0;
        const segs = [];
        const legend = [];
        const tableRows = [];
        
        for (const {cause, count, area} of sortedCauses){
          const value = mode === 'area' ? area : count;
          if (value <= 0) continue;
          const start = acc / totalValue * 360;
          const end   = (acc + value) / totalValue * 360;
          acc += value;
          
          // Calculate percentages
          const countPercentage = ((count / totalCount) * 100).toFixed(1);
          const areaPercentage = totalArea > 0 ? ((area / totalArea) * 100).toFixed(1) : '0.0';
          const valuePercentage = ((value / totalValue) * 100).toFixed(1);
          
          // Get color for this cause; fall back to a deterministic hue if not in palette
          const color = CAUSE_COLORS[cause] || `hsl(${(cause.charCodeAt(0) * 137) % 360}, 70%, 50%)`;
          
          segs.push(`${color} ${start}deg ${end}deg`);
          
          // Legend format - show current mode value in legend
          const legendValue = mode === 'area' ? `${toNum(area)} ha` : `${count} fires`;
          legend.push(`
            <div class="legend-item">
              <span class="legend-swatch" style="background:${color}"></span>
              <span>${cause}</span>
              <span class="legend-count">${legendValue} (${valuePercentage}%)</span>
            </div>`);
          
          // Table row format (for detailed breakdown)
          tableRows.push(`
            <tr>
              <td>
                <span class="legend-swatch" style="background:${color};display:inline-block;width:12px;height:12px;border-radius:2px;margin-right:6px;"></span>
                ${cause}
              </td>
              <td>${count}</td>
              <td>${countPercentage}%</td>
              <td>${toNum(area)} ha</td>
              <td>${areaPercentage}%</td>
            </tr>`);
        }
        
        const tableHTML = `
          <table class="pro-table compact" aria-label="Fire causes breakdown table">
            <thead>
              <tr>
                <th>Cause</th>
                <th>Count</th>
                <th>%</th>
                <th>Area</th>
                <th>%</th>
              </tr>
            </thead>
            <tbody>
              ${tableRows.join('')}
            </tbody>
          </table>`;
        
        return { css:`conic-gradient(${segs.join(',')})`, legendHTML:legend.join(''), tableHTML };
      }



      async function buildSummaryHTML(){
        const items=[...fireStoreMap.values()]; const year = new Date().getFullYear();
        let totalArea=0, counts={'out of control':0,'being monitored':0,contained:0,'under control':0,'being patrolled':0,extinguished:0,other:0};
        let newToday=0, newYesterday=0, extToday=0, extYesterday=0, totalActive=0, totalExt=0;
        
        // Get fire cause statistics
        const causeStatistics = await FireDataManager.getFireCauseStatistics();

        for(const it of items){
          const p=it.props||{};
          totalArea += sizeOf(p);
          const key=norm(it.statusKey || p.FIRE_STAT_DESC_E);
          if (key in counts) counts[key]++; else counts.other++;
          if (key === 'extinguished') totalExt++; else totalActive++;

          const det = getDetectedMs(p);
          if(det!=null){ if(isToday(det)) newToday++; else if(isYesterday(det)) newYesterday++; }

          if (key === 'extinguished') {
            const outMs = getExtinguishedMs(p);
            if (outMs!=null){ if (isToday(outMs)) extToday++; else if (isYesterday(outMs)) extYesterday++; }
          }
        }

        const { css:pieCSS, legendHTML } = pieCSSSegments(counts);
        // Use global toggle mode
        const { css:causePieCSS, legendHTML:causeLegendHTML } = fireCausePieSegments(causeStatistics.causeStats, causeStatistics.causeAreas, causeStatistics.totalArea, fireCauseToggleMode);
        const totalFiresYear = totalActive + totalExt;

        const tableHTML = `
          <table class="pro-table compact" aria-label="Fire summary table">
            <thead><tr><th>Current</th><th>Value</th></tr></thead>
            <tbody>
              <tr><td>Total (${year})</td><td class="pro-kpi">${toNum(totalFiresYear,0)}</td></tr>
              <tr><td>Active</td><td class="pro-kpi">${toNum(totalActive,0)}</td></tr>
              <tr><td>Out</td><td class="pro-kpi">${toNum(totalExt,0)}</td></tr>
              <tr><td>New Today</td><td>${toNum(newToday,0)}</td></tr>
              <tr><td>New Yesterday</td><td>${toNum(newYesterday,0)}</td></tr>
              <tr><td>Out Today</td><td>${toNum(extToday,0)}</td></tr>
              <tr><td>Out Yesterday</td><td>${toNum(extYesterday,0)}</td></tr>
              <tr><td>Area Burned</td><td>${toNum(totalArea,1)} ha</td></tr>
            </tbody>
          </table>`;

        const byStatus = new Map();
        for (const it of items) {
          const st = norm(it.statusKey || it.props?.FIRE_STAT_DESC_E || 'other');
          if (!byStatus.has(st)) byStatus.set(st, []);
          byStatus.get(st).push(it);
        }
        for (const [k, arr] of byStatus.entries()){
          if (k === 'extinguished'){ arr.sort((a,b) => (getExtinguishedMs(b.props)??-Infinity) - (getExtinguishedMs(a.props)??-Infinity)); }
          else { arr.sort((a,b)=> sizeOf(b.props) - sizeOf(a.props)); }
        }
        const statusOrder = ['out of control','being monitored','contained','under control','being patrolled','extinguished','other'];
        const detailSections = statusOrder
          .filter(k => byStatus.has(k))
          .map(k => {
            const label = k==='other' ? 'Other' : k.replace(/\b\w/g, c=>c.toUpperCase());
            const list = byStatus.get(k).map((it) => {
              const p=it.props||{};
              const fireNumShort = p.FIRE_NUMBER_SHORT || '';
              const name = p.FIRE_NAME || p.FIRE_ID || 'Unnamed Fire';
              const size = toNum(sizeOf(p),1);
              const det  = fmtDateTZ(getDetectedMs(p));
              const extra = (k==='extinguished') ? ` • Out: ${fmtDateTZ(getExtinguishedMs(p))}` : '';
              
              // Get fire cause
              const erdLocation = FireDataManager.findERDFireLocation(p);
              const cleanedCause = FireDataManager.cleanFireCause(erdLocation?.FIELD_AGENCY_FIRE_CAUSE);
              const causeText = cleanedCause ? ` • Cause: ${cleanedCause}` : '';
              
              return `<li style="margin:4px 0;">
                <a href="#" data-fireid="${it.id}">
                  <span style="font-weight:700">${fireNumShort} • ${name}</span>&nbsp; • &nbsp;${size} ha
                  <span style="opacity:.8">• ${label}${causeText}</span>
                  <span style="opacity:.8">• Detected: ${det}${extra}</span>
                </a>
              </li>`;
            }).join('') || '<li>None</li>';

            const openAttr = (k === 'extinguished') ? '' : ' open';
            return `
              <details class="fs-section"${openAttr} style="margin:10px 0">
                <summary style="cursor:pointer;font-weight:800">${label}</summary>
                <ol class="summary-list">${list}</ol>
              </details>`;
          }).join('');

                const trendSVG = buildWeeklyChartSVG();
        return `
          ${emergencyNoteHTML()}
          ${trendSVG}
          <div style="margin:10px 0"><b>Status (Active Only)</b></div>
          <div class="pie-wrap" aria-label="Fires by status pie chart">
            <div class="pie" style="background:${pieCSS}"></div>
            <div class="pie-legend">${legendHTML}</div>
          </div>

          ${buildFireSizeChartHTML(items)}

          <div style="margin:10px 0 2px"><b>Overview</b></div>
          ${tableHTML}

          ${buildBenchmarksHTML()}

          <div style="margin:10px 0"><b>Fire Causes</b></div>
          <div style="margin-bottom:12px;">
            <div id="fire-cause-toggle" class="modern-toggle" data-mode="area" style="display:inline-flex;align-items:center;cursor:pointer;user-select:none;font-size:11px;">
              <div class="toggle-track" style="width:90px;height:28px;background:#e5e7eb;border-radius:14px;position:relative;transition:all 0.2s ease;display:flex;align-items:center;padding:0;">
                <div class="toggle-slider" style="width:43px;height:22px;background:white;border-radius:11px;position:absolute;top:3px;left:3px;transition:all 0.2s ease;box-shadow:0 1px 3px rgba(0,0,0,0.3);"></div>
                <span class="toggle-area-label" style="font-size:10px;font-weight:600;color:#374151;z-index:2;position:absolute;left:12px;pointer-events:none;">Area</span>
                <span class="toggle-count-label" style="font-size:10px;font-weight:400;color:#9CA3AF;z-index:2;position:absolute;right:10px;pointer-events:none;">Count</span>
              </div>
            </div>
          </div>
          <div class="pie-wrap" aria-label="Fires by cause pie chart">
            <div class="pie" style="background:${causePieCSS}"></div>
            <div class="pie-legend">${causeLegendHTML}</div>
          </div>
          <div style="margin-bottom:10px;font-size:12px;opacity:0.8;text-align:center;">
            ${fireCauseToggleMode === 'area' ? `
              Natural: ${toNum(causeStatistics.naturalArea)} ha (${(causeStatistics.naturalArea/causeStatistics.totalArea*100).toFixed(1)}%) • 
              Human: ${toNum(causeStatistics.humanArea)} ha (${(causeStatistics.humanArea/causeStatistics.totalArea*100).toFixed(1)}%) • 
              Unknown: ${toNum(causeStatistics.unknownArea)} ha (${(causeStatistics.unknownArea/causeStatistics.totalArea*100).toFixed(1)}%) • 
              No data: ${toNum(causeStatistics.noCauseArea)} ha (${(causeStatistics.noCauseArea/causeStatistics.totalArea*100).toFixed(1)}%)
            ` : `
              Natural: ${causeStatistics.naturalCount} (${(causeStatistics.naturalCount/causeStatistics.totalFires*100).toFixed(1)}%) • 
              Human: ${causeStatistics.humanCount} (${(causeStatistics.humanCount/causeStatistics.totalFires*100).toFixed(1)}%) • 
              Unknown: ${causeStatistics.unknownCount} (${(causeStatistics.unknownCount/causeStatistics.totalFires*100).toFixed(1)}%) • 
              No data: ${causeStatistics.noCauseCount} (${(causeStatistics.noCauseCount/causeStatistics.totalFires*100).toFixed(1)}%)
            `}
          </div>

          <div style="margin-top:10px"><b>Fires by status</b> <span style="opacity:.8">(active: largest first; extinguished: most recent first)</span></div>
          <div class="fs-scroll" id="fs-scroll">
            ${detailSections}
          </div>`;
      }

                  async function refreshSummary(){
        const htmlContent = await buildSummaryHTML();
        UIPanelManager.updateFireSummaryContent(htmlContent);
        wireSummaryClicks();
        wirePieLegendClicks();
        wireTrendHover();
        wireFireCauseToggle();
      }

      
      function wireTrendHover(){
        const wrap = $('.fs-mini-chart');
        if(!wrap) return;
        const tip = wrap.querySelector('.fs-tip');
        if(!tip) return;
        const zones = wrap.querySelectorAll('.hover-zone rect');
        zones.forEach((r) => {
          const g = r.parentElement;
          const desc = g.querySelector('desc.tip');
          const text = desc ? desc.textContent : '';
          const show = (ev) => {
            const b = wrap.getBoundingClientRect();
            const clientX = (ev.touches && ev.touches[0] ? ev.touches[0].clientX : ev.clientX);
            const clientY = (ev.touches && ev.touches[0] ? ev.touches[0].clientY : ev.clientY);
            tip.style.display = 'block';
            tip.textContent = text;
            let x = clientX - b.left + 10;
            let y = clientY - b.top + 10;
            if (x + tip.offsetWidth > b.width - 8) x = b.width - tip.offsetWidth - 8;
            if (y + tip.offsetHeight > b.height - 8) y = b.height - tip.offsetHeight - 8;
            tip.style.left = x + 'px';
            tip.style.top = y + 'px';
          };
          const hide = () => { tip.style.display = 'none'; };
          r.addEventListener('mouseenter', show);
          r.addEventListener('mousemove', show);
          r.addEventListener('mouseleave', hide);
          r.addEventListener('touchstart', show, {passive:true});
          r.addEventListener('touchmove', show, {passive:true});
          r.addEventListener('touchend', hide);
          r.addEventListener('touchcancel', hide);
        });
      }

      // Store fire cause toggle mode globally
      let fireCauseToggleMode = 'area';

      function wireFireCauseToggle(){
        const toggle = document.getElementById('fire-cause-toggle');
        if (!toggle) return;
        
        // Initialize toggle state based on global mode
        const initializeToggle = () => {
          const track = toggle.querySelector('.toggle-track');
          const slider = toggle.querySelector('.toggle-slider');
          const areaLabel = toggle.querySelector('.toggle-area-label');
          const countLabel = toggle.querySelector('.toggle-count-label');
          
          // Set the data attribute to match global state
          toggle.dataset.mode = fireCauseToggleMode;
          
          if (fireCauseToggleMode === 'count') {
            // Count mode - move slider to right
            slider.style.transform = 'translateX(44px)';
            // Highlight count, dim area
            countLabel.style.color = '#374151';
            countLabel.style.fontWeight = '600';
            areaLabel.style.color = '#9CA3AF';
            areaLabel.style.fontWeight = '400';
          } else {
            // Area mode - slider on left
            slider.style.transform = 'translateX(0px)';
            // Highlight area, dim count
            areaLabel.style.color = '#374151';
            areaLabel.style.fontWeight = '600';
            countLabel.style.color = '#9CA3AF';
            countLabel.style.fontWeight = '400';
          }
        };
        
        // Initialize on load
        initializeToggle();
        
        toggle.addEventListener('click', async () => {
          const track = toggle.querySelector('.toggle-track');
          const slider = toggle.querySelector('.toggle-slider');
          const areaLabel = toggle.querySelector('.toggle-area-label');
          const countLabel = toggle.querySelector('.toggle-count-label');
          
          // Toggle the global mode
          fireCauseToggleMode = fireCauseToggleMode === 'area' ? 'count' : 'area';
          toggle.dataset.mode = fireCauseToggleMode;
          
          if (fireCauseToggleMode === 'count') {
            // Count mode - move slider to right
            slider.style.transform = 'translateX(44px)';
            // Highlight count, dim area
            countLabel.style.color = '#374151';
            countLabel.style.fontWeight = '600';
            areaLabel.style.color = '#9CA3AF';
            areaLabel.style.fontWeight = '400';
          } else {
            // Area mode - slider on left
            slider.style.transform = 'translateX(0px)';
            // Highlight area, dim count
            areaLabel.style.color = '#374151';
            areaLabel.style.fontWeight = '600';
            countLabel.style.color = '#9CA3AF';
            countLabel.style.fontWeight = '400';
          }
          
          // Refresh the summary to update the pie chart
          await refreshSummary();
        });
      }

    function ensureStatusEnabled(statusKey){
        const target = norm(statusKey);
        const cbs = $$('.fire-filter-block input[type="checkbox"]'); if (!cbs.length) return;
        let changed = false;
        cbs.forEach(cb => {
          const k = norm(cb.getAttribute('data-status'));
          if (k === target && !cb.checked) { cb.checked = true; changed = true; }
        });
        if (changed) applyFireFilter();
      }
      function enableAllActiveStatuses(){
        const set = new Set(['out of control','being monitored','contained','under control','being patrolled']);
        const cbs = $$('.fire-filter-block input[type="checkbox"]');
        let changed=false;
        cbs.forEach(cb=>{ const k = norm(cb.getAttribute('data-status')); if (set.has(k) && !cb.checked){ cb.checked = true; changed = true; } });
        if (changed) applyFireFilter();
      }

      function wireSummaryClicks(){
        const cont = $('#fs-scroll'); if(!cont) return;
        cont.addEventListener('click', (e)=>{
          const a = e.target.closest('a[data-fireid]'); if(!a) return;
          e.preventDefault();
          const rec = fireStore.get(a.getAttribute('data-fireid')); if(!rec) return;
          const statusKey = rec.statusKey || norm(rec.props?.FIRE_STAT_DESC_E || '');
          if (statusKey) ensureStatusEnabled(statusKey);
          closeSummary();
          hideOverviewPanel();
          zoomUtils.flyToTarget(rec.latlng);
          map.once('moveend', ()=> rec.layer?.openPopup && rec.layer.openPopup());
        }, { passive: false });
      }

      function setExclusiveStatusAndZoom(statusKey){
        const target = norm(statusKey);
        const cbs = $$('.fire-filter-block input[type="checkbox"]');
        if (!cbs.length) return;
        cbs.forEach(cb => { cb.checked = (norm(cb.getAttribute('data-status')) === target); });
        applyFireFilter();
        closeSummary();
        hideOverviewPanel();
        const matches = [];
        for (const m of activeFireMarkers) if (m.options._statusKey === target) matches.push(m);
        if (!matches.length) return;
        if (matches.length === 1){
          zoomUtils.flyToControlled(matches[0].getLatLng(), { minZoom: 9, duration: 0.6 });
          return;
        }
        const latlngs = matches.map(m => m.getLatLng());
        const bounds = L.latLngBounds(latlngs);
        const padX = Math.round(innerWidth * 0.06);
        const padY = Math.round(innerHeight * 0.06);
        map.fitBounds(bounds, { paddingTopLeft: [padX,padY], paddingBottomRight: [padX,padY], animate:true });
      }

      function wirePieLegendClicks(){
        const legend = fsBody.querySelector('.pie-legend'); if(!legend) return;
        const handler = (el) => {
          const key = el.getAttribute('data-status-key');
          if (!key) return;
          setExclusiveStatusAndZoom(key);
        };
        legend.addEventListener('click', (e)=>{ const item = e.target.closest('.legend-item[data-status-key]'); if(item) handler(item); });
        legend.addEventListener('keydown', (e)=>{ if (e.key === 'Enter' || e.key === ' ') { const item = e.target.closest('.legend-item[data-status-key]'); if(item){ e.preventDefault(); handler(item); } } });
      }

            // ==== Export helpers (Excel & PDF) ====================================
      // Gather full dataset: all fires (active+extinguished), with XY and derived fields.
      function collectFireRows() {
        const rows = [];
        for (const rec of fireStore.values()) {
          const p = rec.props || {};
          const lat = rec.latlng?.lat ?? null;
          const lng = rec.latlng?.lng ?? null;
          const statusKey = norm(rec.statusKey || p.FIRE_STAT_DESC_E || '—');
          const sizeHa = (p.FIRE_SIZE ?? p.SIZE_HA ?? p.AREA);
          const containPct = getContainPct(p);
          const detMs = getDetectedMs(p);
          const outMs = getExtinguishedMs(p);

          // Flatten a subset of "nice" columns first, then spread all original props for completeness.
          const base = {
            FireNumberShort: p.FIRE_NUMBER_SHORT ?? null,
            FireName: p.FIRE_NAME || p.FIRE_ID || 'Unnamed Fire',
            FireID: p.FIRE_ID ?? p.GlobalID ?? p.OBJECTID ?? null,
            Status: statusKey.replace(/\b\w/g, c => c.toUpperCase()),
            Size_ha: Number.isFinite(Number(sizeHa)) ? Number(sizeHa) : null,
            Contained_pct: containPct != null ? containPct : null,
            Detected_at: detMs != null ? new Date(detMs).toISOString() : null,
            Extinguished_at: (statusKey !== 'extinguished') ? null : (outMs != null ? new Date(outMs).toISOString() : null),
            X: lng,  // "X" then "Y" (typical GIS order)
            Y: lat
          };
          rows.push({ ...base, ...p });
        }
        return rows;
      }

      // Compute the key stats (keep it aligned with your summary UI)
      function collectSummaryStats() {
        // Rebuild the same "items" list that buildSummaryHTML uses
        const items = Array.from(fireStore.values()).map(rec => ({
          id: rec.id, props: rec.props || {}, statusKey: norm(rec.statusKey || rec.props?.FIRE_STAT_DESC_E || '—')
        }));
        const sizeOf = (p) => Number(p.FIRE_SIZE ?? p.SIZE_HA ?? p.AREA) || 0;
        const active = items.filter(i => i.statusKey !== 'extinguished');
        const extinct = items.filter(i => i.statusKey === 'extinguished');
        const totalArea = items.reduce((s,i)=> s + sizeOf(i.props), 0);

        const today = new Date();
        const wasToday = (ms) => isToday(ms, ATLANTIC_TZ);
        const wasYesterday = (ms) => isYesterday(ms, ATLANTIC_TZ);

        const detToday = items.filter(i => wasToday(getDetectedMs(i.props))).length;
        const detYesterday = items.filter(i => wasYesterday(getDetectedMs(i.props))).length;
        const extToday = extinct.filter(i => wasToday(getExtinguishedMs(i.props))).length;
        const extYesterday = extinct.filter(i => wasYesterday(getExtinguishedMs(i.props))).length;

        const byStatus = {};
        for (const it of items) {
          const k = it.statusKey || 'other';
          byStatus[k] = (byStatus[k] || 0) + 1;
        }
        return {
          generatedAt: new Date().toISOString(),
          totalFires: items.length,
          activeFires: active.length,
          extinguishedFires: extinct.length,
          detectedToday: detToday,
          detectedYesterday: detYesterday,
          outToday: extToday,
          outYesterday: extYesterday,
          areaHaTotal: totalArea,
          byStatus
        };
      }

      // ---- Excel (.xlsx) export via SheetJS ----
      async function exportSummaryExcel() {
        await loadExportLibs();
        const rows = collectFireRows();
        const stats = collectSummaryStats();
        // Sheet 1: Stats (K/V)
        const statsRows = Object.entries({
          'Generated At (UTC)': stats.generatedAt,
          'Total Fires': stats.totalFires,
          'Active Fires': stats.activeFires,
          'Extinguished Fires': stats.extinguishedFires,
          'Detected Today': stats.detectedToday,
          'Detected Yesterday': stats.detectedYesterday,
          'Out Today': stats.outToday,
          'Out Yesterday': stats.outYesterday,
          'Area Burned (ha)': stats.areaHaTotal
        }).map(([k,v]) => ({ Metric: k, Value: v }));
        // Add status breakdown
        for (const [k,v] of Object.entries(stats.byStatus)) {
          statsRows.push({ Metric: `Status — ${k}`, Value: v });
        }

        const wb = XLSX.utils.book_new();
        const wsStats = XLSX.utils.json_to_sheet(statsRows);
        const wsFires = XLSX.utils.json_to_sheet(rows);
        XLSX.utils.book_append_sheet(wb, wsStats, 'Stats');
        XLSX.utils.book_append_sheet(wb, wsFires, 'Fires');
        const filename = `NB_Fire_Summary_${new Date().toISOString().slice(0,10)}.xlsx`;
        XLSX.writeFile(wb, filename);
      }

      // ---- PDF export via jsPDF + AutoTable ----
      async function exportSummaryPDF() {
  await loadExportLibs();
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const marginX = 40;
  let y = 42;

  // ---------- Data ----------
  const stats = collectSummaryStats();
  const rows  = collectFireRows();

  // ---------- Helpers ----------
  function cssVar(name, fallback) {
    try { const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim(); return v || fallback; }
    catch(e){ return fallback; }
  }

  function _drawTrendCanvasPDF(scale=2){
    const {weeks,newBy,outBy,actBy} = computeWeeklyTrend();
    if (!weeks.length) return null;
    const W=640*scale, H=200*scale, padL=56*scale, padR=16*scale, padT=12*scale, padB=24*scale;
    const innerW = W - padL - padR, innerH = H - padT - padB;
    const maxBar = Math.max(1, ...newBy, ...outBy);
    const xStep = innerW / weeks.length;
    const cx = i => Math.round(padL + i*xStep + xStep/2);
    const y0 = Math.round(padT + innerH/2);
    const yUp = v => Math.round(y0 - (v/maxBar) * (innerH/2 - 4*scale));
    const yDn = v => Math.round(y0 + (v/maxBar) * (innerH/2 - 4*scale));

    const canvas = document.createElement('canvas');
    canvas.width=W; canvas.height=H;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0,0,W,H);

    // Grid
    ctx.strokeStyle = '#e5e7eb'; ctx.lineWidth = 1*scale;
    ctx.fillStyle = '#6b7280'; ctx.font = `${10*scale}px Inter, Arial`;
    const step = Math.max(1, Math.ceil(maxBar/4));
    for(let v=0; v<=maxBar; v+=step){
      const yv = y0 - (v/maxBar) * (innerH/2 - 4*scale);
      ctx.beginPath(); ctx.moveTo(padL, yv); ctx.lineTo(W-padR, yv); ctx.stroke();
          // X-axis week labels (every 4th + last)
          ctx.fillStyle = '#6b7280'; ctx.font = `${10*scale}px Inter, Arial`;
          for(let i=0;i<weeks.length;i++){
            if(i%4===0 || i===weeks.length-1){
              const lbl = weekLabel(weeks[i]);
              const tx = cx(i);
              const ty = padT + innerH + 14*scale;
              const tw = ctx.measureText(lbl).width;
              ctx.fillText(lbl, tx - tw/2, ty);
            }
          }
      ctx.fillText(String(v), 8*scale, yv+4*scale);
    }
    for(let v=step; v<=maxBar; v+=step){
      const yv = y0 + (v/maxBar) * (innerH/2 - 4*scale);
      ctx.beginPath(); ctx.moveTo(padL, yv); ctx.lineTo(W-padR, yv); ctx.stroke();
      ctx.fillText('-'+String(v), 8*scale, yv+4*scale);
    }
    // Baseline
    ctx.beginPath(); ctx.moveTo(padL, y0); ctx.lineTo(W-padR, y0); ctx.stroke();

    // Bars
    const colNew = cssVar('--oc', '#ef4444');
    const colOut = cssVar('--pat', '#10b981');
    const bw = Math.max(2*scale, Math.floor(xStep*0.55));
    for(let i=0;i<weeks.length;i++){
      const x = cx(i) - Math.floor(bw/2);
      const n = newBy[i], o = outBy[i];
      if(n>0){ ctx.fillStyle = colNew; ctx.fillRect(x, yUp(n), bw, y0 - yUp(n)); }
      if(o>0){ ctx.fillStyle = colOut; ctx.fillRect(x, y0, bw, yDn(o) - y0); }
    }

    // Active line (aligned to baseline scale)
    ctx.strokeStyle = 'orange'; ctx.lineWidth = 2*scale; ctx.beginPath();
    for(let i=0;i<weeks.length;i++){
      const v = actBy[i];
      const yv = yUp(v); const x = cx(i);
      if(i===0) ctx.moveTo(x,yv); else ctx.lineTo(x,yv);
    }
    ctx.stroke();

    // Legend (top-left, not overlapping title)
    const legendX = padL, legendY = padT + 16*scale;
    const sw = 16*scale, sh = 8*scale, gap = 8*scale, lh = 16*scale;
    ctx.font = `${11*scale}px Inter, Arial`;
    ctx.fillStyle = colNew; ctx.fillRect(legendX, legendY, sw, sh);
    ctx.fillStyle = '#374151'; ctx.fillText('New', legendX + sw + gap, legendY + sh);
    const y2 = legendY + lh; ctx.fillStyle = colOut; ctx.fillRect(legendX, y2, sw, sh);
    ctx.fillStyle = '#374151'; ctx.fillText('Extinguished', legendX + sw + gap, y2 + sh);
    const y3 = legendY + 2*lh + sh/2; ctx.strokeStyle='orange'; ctx.lineWidth = 2*scale;
    ctx.beginPath(); ctx.moveTo(legendX, y3); ctx.lineTo(legendX + sw, y3); ctx.stroke();
    ctx.fillStyle = '#374151'; ctx.fillText('Active', legendX + sw + gap, y3 + sh/2);

    return canvas;
  }

  function _drawPieCanvasPDF(scale=2){
    const counts = {'out of control':0,'being monitored':0,'contained':0,'under control':0,'being patrolled':0};
    for(const rec of fireStore.values()){
      const st = norm(rec.statusKey || rec.props?.FIRE_STAT_DESC_E || ''); 
      if(counts.hasOwnProperty(st)) counts[st]++;
    }
    const total = Object.values(counts).reduce((a,b)=>a+b,0);
    if (!total) return null;

    const order = [
      ['out of control','Out of Control'],
      ['being monitored','Being Monitored'],
      ['contained','Contained'],
      ['under control','Under Control'],
      ['being patrolled','Being Patrolled']
    ];

    const W=520*scale, H=300*scale, R=110*scale, CX=W - (R + 36*scale), CY=H/2;
    const canvas = document.createElement('canvas'); canvas.width=W; canvas.height=H;
    const ctx = canvas.getContext('2d'); ctx.fillStyle='#ffffff'; ctx.fillRect(0,0,W,H);

    const statusColorMap = {
      'out of control': FireDataManager.getStatusColor('out of control'),
      'being monitored': FireDataManager.getStatusColor('being monitored'),
      'contained': FireDataManager.getStatusColor('contained'),
      'under control': FireDataManager.getStatusColor('under control'),
      'being patrolled': FireDataManager.getStatusColor('being patrolled')
    };

    // Draw pie (true circle)
    let startA = -Math.PI/2;
    order.forEach(([k,label])=>{
      const val = counts[k]||0; if(!val) return;
      const ang = (val/total)*Math.PI*2; const endA = startA+ang;
      ctx.beginPath(); ctx.moveTo(CX,CY); ctx.arc(CX,CY,R,startA,endA); ctx.closePath();
      ctx.fillStyle = statusColorMap[k] || '#ddd'; ctx.fill();
      startA=endA;
    });

    // Legend (left side)
    ctx.font = `${12*scale}px Inter, Arial`; ctx.fillStyle='#374151';
    let ly = 28*scale, lx = 20*scale;
    order.forEach(([k,label])=>{
      const val = counts[k]||0; if(!val) return;
      ctx.fillStyle = statusColorMap[k] || '#ddd';
      ctx.fillRect(lx, ly-10*scale, 14*scale, 10*scale);
      ctx.fillStyle = '#374151';
      ctx.fillText(`${label}: ${val}`, lx + 22*scale, ly);
      ly += 18*scale;
    });

    return canvas;
  }

  // ---------- Charts (titles: bold & slightly larger, extra gap above images) ----------

  // ---------- Show "Generated At" at top in Atlantic time ----------
  const atlanticDate = new Date(stats.generatedAt).toLocaleString('en-CA', {
    timeZone: 'America/Moncton',
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(11);
  doc.text(`Generated At: ${atlanticDate}`, marginX, y);
  y += 18;

  const titleFont = 14;
  const titleGap  = 16; // space between title and image

  doc.setFont('helvetica','bold'); doc.setFontSize(titleFont);
  doc.text('Weekly Fires (New / Out / Active)', marginX, y);
  const tCan = _drawTrendCanvasPDF(2);
  if (tCan){ const tImg = tCan.toDataURL('image/png'); doc.addImage(tImg, 'PNG', marginX, y + titleGap, 520, 200); }
  y += titleGap + 200 + 28;

  doc.setFont('helvetica','bold'); doc.setFontSize(titleFont);
  doc.text('Active Fires by Status', marginX, y);
  const pCan = _drawPieCanvasPDF(2);
  if (pCan){ const pImg = pCan.toDataURL('image/png'); doc.addImage(pImg, 'PNG', marginX, y + titleGap, 520, 300); }
  y += titleGap + 300 + 28;

  // ---------- Stats table ----------
  const statEntries = [];
  const baseStats = {
    'Total Fires': stats.totalFires,
    'Active Fires': stats.activeFires,
    'Extinguished Fires': stats.extinguishedFires,
    'Detected Today': stats.detectedToday,
    'Detected Yesterday': stats.detectedYesterday,
    'Out Today': stats.outToday,
    'Out Yesterday': stats.outYesterday,
    'Area Burned (ha)': stats.areaHaTotal.toFixed(1)
  };
  for(const [k,v] of Object.entries(baseStats)){ statEntries.push([k, String(v ?? '')]); }
  doc.autoTable({
    head: [['Metric', 'Value']],
    body: statEntries,
    startY: y,
    styles: { fontSize: 9, cellPadding: 4 },
    headStyles: { fontStyle: 'bold' }
  });
  y = doc.lastAutoTable.finalY + 16;

  // ---------- Sums Table ----------
  if (typeof SUMS_BENCH === 'object' && SUMS_BENCH !== null) {
    const sumsEntries = [
      ['10-year Avg YTD Fires', SUMS_BENCH.avg10Fires ?? ''],
      ['10-year Avg YTD Area Burned', SUMS_BENCH.avg10Burn != null ? SUMS_BENCH.avg10Burn + ' ha' : ''],
      ['Last Year YTD Fires', SUMS_BENCH.lastCount ?? ''],
      ['Last Year YTD Area Burned', SUMS_BENCH.lastBurn != null ? SUMS_BENCH.lastBurn + ' ha' : ''],
      ['YTD Fires', SUMS_BENCH.thisCount ?? ''],
      ['YTD Area Burned', SUMS_BENCH.thisBurn != null ? SUMS_BENCH.thisBurn + ' ha' : '']
    ];
    doc.autoTable({
      head: [['Historic/Season Benchmarks', 'Value']],
      body: sumsEntries,
      startY: y,
      styles: { fontSize: 9, cellPadding: 4 },
      headStyles: { fontStyle: 'bold' }
    });
    y = doc.lastAutoTable.finalY + 16;
  }

  // ---------- Fires table ----------
  const fireBody = rows.map(r => {
  const shortNum = r.FireNumberShort ?? r.FIRE_NUMBER_SHORT ?? '';
  const fireName = r.FireName ?? r.FIRE_NAME ?? (r.FireID ?? '');
  const containedPct = r.PERCENT_CONTAINED != null ? r.PERCENT_CONTAINED : (r.Contained_pct != null ? r.Contained_pct : '');
  return [
    shortNum,
    fireName,
    r.Status,
    Number.isFinite(r.Size_ha) ? r.Size_ha : '',
    containedPct !== '' ? `${containedPct}%` : '',
    r.Detected_at ? r.Detected_at.slice(0,10) : '',
    r.Extinguished_at ? r.Extinguished_at.slice(0,10) : '',
    r.X ?? '',
    r.Y ?? ''
  ];
});
doc.autoTable({
  startY: y,
  head: [['Fire Number', 'Fire Name', 'Status', 'Size (ha)', 'Contained (%)', 'Detected', 'Out', 'X', 'Y']],
  body: fireBody,
  styles: { fontSize: 8, cellPadding: 3 },
  headStyles: { fontStyle:'bold' },
  columnStyles: { 3: { halign: 'right' }, 4: { halign: 'right' }, 7: { halign: 'right' }, 8: { halign: 'right' } },
  didDrawPage: (data) => {
    const pageSize = doc.internal.pageSize;
    const str = `Page ${doc.internal.getNumberOfPages()}`;
    doc.setFontSize(8);
    doc.text(str, pageSize.getWidth() - marginX, pageSize.getHeight() - 14, { align: 'right' });
  }
});

  // ---------- Save ----------
  const filename = `NB_Fire_Summary_${new Date().toISOString().slice(0,10)}.pdf`;
  doc.save(filename);
}

      // Wire up buttons when modal exists
      const fsExportExcelBtn = D.getElementById('fs-export-excel');
      const fsExportPdfBtn   = D.getElementById('fs-export-pdf');
      fsExportExcelBtn?.addEventListener('click', exportSummaryExcel);
      fsExportPdfBtn?.addEventListener('click', exportSummaryPDF);


      // Fire summary functions using UI Panel Manager
      const openSummary = () => UIPanelManager.openFireSummary(refreshSummary);
      const closeSummary = () => UIPanelManager.closeFireSummary();

      // ---- Help modal -------------------------------------------------------
      const mhOverlay = $('#mapHelpOverlay');
      const mhBody = $('#mh-body');
      const mhClose = $('#mh-close');

      function buildHelpHTML(){
  // Helper to render an NB status row using the same colors as the Overview
  const st = (label, key, text, abbr='') => `
    <li style="margin:6px 0; display:flex; gap:10px; align-items:flex-start;">
      <span class="legend-swatch" style="background:${FireDataManager.getStatusColor(key)}; flex:0 0 12px; margin-top:4px"></span>
      <div><b>${label}${abbr ? ` (${abbr})` : ''}</b> — ${text}</div>
    </li>`;

  // Layers list (match your actual overlays + source links)
  const layersHTML = `
    <ul>
      <li><b>Smoke (Surface)</b> — Environment Canada surface smoke (PM2.5) forecast (RAQDPS with FireWork wildfire emissions), built from the same CWFIS fire detections used by firesmoke.ca. When enabled, an animated timeline appears at the bottom of the map — frames preload for smooth playback; scrub or press ▶ to play. Source:
        <a href="https://weather.gc.ca/firework/" target="_blank" rel="noopener">ECCC FireWork</a>.
      </li>
      <li><b>Fire Points (Canada)</b> — Canada-wide active fire locations, sized by fire area. Source:
        <a href="https://cwfis.cfs.nrcan.gc.ca/" target="_blank" rel="noopener">CWFIS © Natural Resources Canada</a>.
      </li>
      <li><b>CWFIS Hotspots — Last 24 hours</b> — Thermal anomalies (VIIRS/MODIS). Source:
        <a href="https://cwfis.cfs.nrcan.gc.ca/ha/hotspots" target="_blank" rel="noopener">CWFIS</a>,
        <a href="https://firms.modaps.eosdis.nasa.gov/" target="_blank" rel="noopener">NASA FIRMS</a>.
      </li>
      <li><b>CWFIS Hotspots — Last 7 days</b> — Same as above but a longer window.</li>
      <li><b>Fire Perimeters</b> — Current wildfire polygons with area labels at higher zooms. Source:
        <a href="https://cwfis.cfs.nrcan.gc.ca/maps/fires" target="_blank" rel="noopener">CWFIS</a>.
      </li>
      <li><b>Fire Risk (FDR)</b> — Daily Fire Danger Rating (history & forecast). Source:
        <a href="https://cwfis.cfs.nrcan.gc.ca/maps/fdr" target="_blank" rel="noopener">CWFIS</a>.
      </li>
      <li><b>Fire Weather</b> — FWI components (choose component + date). Source:
        <a href="https://cwfis.cfs.nrcan.gc.ca/background/summary/fwi" target="_blank" rel="noopener">FWI @ CWFIS</a>.
      </li>
      <li><b>Fire Behavior</b> — FBP metrics (choose metric + date). Source:
        <a href="https://cwfis.cfs.nrcan.gc.ca/background/summary/fbp" target="_blank" rel="noopener">FBP @ CWFIS</a>.
      </li>
      <li><b>Cities &amp; Towns</b> — Click a name to see <i>Nearby Fires</i> within 30 km with distance lines.</li>
      <li><b>Aircraft</b> — Aircraft positions from the OpenSky network. Source:
        <a href="https://opensky-network.org/" target="_blank" rel="noopener">OpenSky</a>.
      </li>
      <li><b>Weather Stations</b> — Environment Canada stations (wind/temp/humidity). Source:
        <a href="https://weather.gc.ca/" target="_blank" rel="noopener">ECCC</a>.
      </li>
      <li><b>AQHI Risk</b> — Air Quality Health Index observations. Source:
        <a href="https://www.canada.ca/en/environment-climate-change/services/air-quality-health-index.html" target="_blank" rel="noopener">ECCC</a>.
      </li>
      <li><b>Weather Radar</b> — Base reflectivity mosaic. Source:
        <a href="https://www.weather.gov/radar" target="_blank" rel="noopener">NOAA</a>.
      </li>
      <li><b>Lightning Density</b> — Recent lightning strike density. Source:
        <a href="https://weather.gc.ca/lighting/index_e.html" target="_blank" rel="noopener">ECCC</a>.
      </li>
      <li><b>NB Burn Bans</b> — Official burn restriction map. Source:
        <a href="https://www.gnb.ca/en/topic/laws-safety/emergency-preparedness-alerts/fire-watch.html" target="_blank" rel="noopener">GNB ERD</a>.
      </li>
      <li><b>Crown Land</b> — Provincial Crown land parcels. Source:
        <a href="https://www2.gnb.ca/content/gnb/en/departments/erd.html" target="_blank" rel="noopener">GNB ERD</a>.
      </li>
      <li><b>Counties</b> — County boundaries (large labels when zoomed in).</li>
      <li><b>Sentinel-2 Imagery</b> — Recent hi-res satellite imagery. Source:
        <a href="https://www.esri.com/arcgis-blog/products/arcgis-living-atlas/imagery/sentinel-2-landsat/" target="_blank" rel="noopener">Esri Living Atlas</a>.
      </li>
    </ul>`;

  // NB Fire States (exactly what your Overview uses)
  const fireStatesHTML = `
    <ul style="list-style:none; padding-left:0; margin:6px 0;">
      ${st('Out of Control',   'out of control',  'Not contained and still growing.')}
      ${st('Being Monitored',  'being monitored', 'Known fire being watched; not immediately threatening.')}
      ${st('Contained',        'contained',       'Within a break/wet line that should restrict growth.')}
      ${st('Under Control',    'under control',   'Control line established; not spreading.')}
      ${st('Being Patrolled',  'being patrolled', 'Secured within breaks; minimal activity.')}
      ${st('Extinguished',     'extinguished',    'Fire is out.')}
    </ul>`;

  // FDR / FWI / FBP glossary with links
  const glossaryHTML = `
    <h3>Fire Risk (FDR)</h3>
    <p>A general daily danger rating based on expected fire behaviour. See
      <a href="https://cwfis.cfs.nrcan.gc.ca/maps/fdr" target="_blank" rel="noopener">CWFIS Fire Danger Rating</a>.
    </p>
    <h3><a href="https://cwfis.cfs.nrcan.gc.ca/background/summary/fwi" target="_blank" rel="noopener">Fire Weather Index (FWI) Components</a></h3>
    <ul>
      <li><b>FWI</b> — Fire Weather Index (overall intensity)</li>
      <li><b>FFMC</b> — Fine Fuel Moisture Code</li>
      <li><b>DMC</b> — Duff Moisture Code</li>
      <li><b>DC</b> — Drought Code</li>
      <li><b>ISI</b> — Initial Spread Index</li>
      <li><b>BUI</b> — Buildup Index</li>
      <li><b>DSR</b> — Daily Severity Rating</li>
    </ul>
    <h3><a href="https://cwfis.cfs.nrcan.gc.ca/background/summary/fbp" target="_blank" rel="noopener">Fire Behaviour Prediction (FBP) Metrics</a></h3>
    <ul>
      <li><b>HFI</b> — Head Fire Intensity</li>
      <li><b>ROS</b> — Rate of Spread</li>
      <li><b>SFC</b> — Surface Fuel Consumption</li>
      <li><b>TFC</b> — Total Fuel Consumption</li>
      <li><b>CFB</b> — Crown Fraction Burned</li>
      <li><b>FMC</b> — Fine Fuel Moisture Content</li>
      <li><b>FT</b> — Fire Type</li>
    </ul>`;

  // Final composed help HTML
  return `
    <h2>🗺️ How to Use This Map</h2>
    
    <p><a href="https://github.com/jtgis/nbfiremap" target="_blank" rel="noopener"><i class="fa-brands fa-github"></i> github.com/jtgis/nbfiremap</a> · Part of <a href="https://nbapps.ca" target="_blank" rel="noopener">nbapps.ca</a>, a set of free New Brunswick maps.</p>

    ${emergencyNoteHTML()}
    <p><strong>⚠️ Important:</strong> <em>This is an unofficial viewer created for educational and informational purposes. It does not show evacuation orders or road closures caused by fires. For official emergency information, always consult <a href="https://www.gnb.ca/en/topic/laws-safety/emergency-preparedness-alerts/fire-watch.html" target="_blank" rel="noopener">GNB Fire Watch</a>.</em></p>

    <h3>Buttons</h3>
    <ul class="help-buttons">
      <li><i class="fa-solid fa-refresh"></i> <b>Reset</b> — zoom back out to all of New Brunswick.</li>
      <li><i class="fa-solid fa-plus"></i> <i class="fa-solid fa-minus"></i> <b>Zoom</b> — or pinch / scroll. Drag to move the map.</li>
      <li><i class="fa-solid fa-layer-group"></i> <b>Layers</b> — choose the base map and turn layers on or off (smoke, hotspots, perimeters, weather…).</li>
      <li><i class="fa-solid fa-share-nodes"></i> <b>Share</b> — copy a link to this exact view, or save the map as a PDF.</li>
      <li><i class="fa-solid fa-location-crosshairs"></i> <b>My location</b> — shows where you are and lists active fires within 30&nbsp;km, with distances. Tap it again to clear.</li>
      <li><i class="fa-solid fa-smog"></i> <b>Smoke &amp; air quality</b> — smoke forecast with a timeline, plus air quality (AQHI) stations.</li>
      <li><i class="fa-solid fa-road"></i> <b>Road events (511)</b> — closures, incidents, webcams and ferries.</li>
      <li><i class="fa-solid fa-fire"></i> <b>nb fire watch</b> — opens the official GNB Fire Watch page.</li>
      <li><i class="fa-solid fa-list"></i> <b>fire summary</b> — totals, area burned, fires by status, size and cause, with Excel/PDF export.</li>
      <li><i class="fa-solid fa-clock-rotate-left"></i> <b>history</b> — step back through past days of the season and build a season report.</li>
    </ul>
    <p>📍 <strong>Nearby Fires:</strong> Tap any city or town name on the map (or use <b>My location</b>) to list active fires within 30&nbsp;km, with distance lines; tap an entry to zoom to that fire.</p>
    <p>🕒 <strong>How current is it?</strong> The line under the buttons shows the number of active fires and when the fire data was last downloaded from the province (this happens automatically several times a day). If it turns amber the data may be out of date — tap it to reload, and check NB Fire Watch for the latest.</p>
    <p>⏰ <strong>Time Controls:</strong> The Smoke layer shows an animated timeline at the bottom of the map; Fire Risk, Fire Weather, and Fire Behavior show inline controls under their row. Use ▶ play or the slider to change the time.</p>
    <p>🇫🇷 <strong>Français:</strong> Use the <b>FR</b> button beside the update line to switch the map, fire details and Nearby Fires to French.</p>
    
    <h3>📊 Available Layers</h3>
    ${layersHTML}
    
    <h3>🔥 Fire Status Guide</h3>
    ${fireStatesHTML}
    
    ${glossaryHTML}
    
    <h3>📚 Map Credits & Data Sources</h3>
    <p><strong>🗺️ Base Maps:</strong></p>
    <ul>
      <li><strong>🛰️ Satellite Imagery:</strong> Esri World Imagery © Esri, DigitalGlobe, GeoEye, Earthstar Geographics, CNES/Airbus DS, USDA, USGS, AeroGRID, IGN, and the GIS User Community</li>
      <li><strong>🛣️ Street Map:</strong> © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a></li>
    </ul>
    
    <p><strong>🔗 Data Sources:</strong></p>
    <ul>
      <li><strong>🔥 Fire Data:</strong> <a href="https://cwfis.cfs.nrcan.gc.ca/interactive-map" target="_blank" rel="noopener">CWFIS Interactive Map</a> & <a href="https://cwfis.cfs.nrcan.gc.ca/datamart" target="_blank" rel="noopener">Data Services</a></li>
      <li><strong>🌡️ Thermal Hotspots:</strong> <a href="https://firms.modaps.eosdis.nasa.gov/" target="_blank" rel="noopener">NASA Fire Information for Resource Management System (FIRMS)</a></li>
      <li><strong>🌤️ Weather Data:</strong> <a href="https://weather.gc.ca/" target="_blank" rel="noopener">Environment and Climate Change Canada (ECCC)</a></li>
      <li><strong>💨 Smoke Forecasts:</strong> <a href="https://firesmoke.ca/" target="_blank" rel="noopener">Canadian Smoke Forecast</a> & <a href="https://www.arl.noaa.gov/hysplit/smoke-forecasting/" target="_blank" rel="noopener">NOAA HYSPLIT</a></li>
      <li><strong>📡 Weather Radar:</strong> <a href="https://weather.gc.ca/satellite/index_e.html" target="_blank" rel="noopener">ECCC Weather Radar & Satellite</a></li>
      <li><strong>✈️ Aircraft Tracking:</strong> <a href="https://opensky-network.org/" target="_blank" rel="noopener">OpenSky Network</a></li>
      <li><strong>🏛️ Provincial Data:</strong> <a href="https://www.gnb.ca/en/topic/laws-safety/emergency-preparedness-alerts" target="_blank" rel="noopener">GNB Emergency Management</a></li>
      <li><strong>🛰️ High-Res Imagery:</strong> <a href="https://livingatlas.arcgis.com/en/browse/" target="_blank" rel="noopener">Esri Living Atlas</a> (Sentinel-2 & Landsat)</li>
      <li><strong>⚡ Lightning Data:</strong> <a href="https://weather.gc.ca/" target="_blank" rel="noopener">ECCC Weather & Lightning</a></li>
    </ul>
    
    <p><strong>⚙️ Technology:</strong> Powered by <a href="https://leafletjs.com/" target="_blank" rel="noopener">Leaflet</a> open-source mapping library</p>
  `;
}

      function openHelp(){ mhBody.innerHTML = buildHelpHTML(); mhOverlay.hidden=false; mhOverlay.style.display='flex'; mhClose.focus(); }
      function closeHelp(){ mhOverlay.style.display='none'; mhOverlay.hidden=true; }
      mhClose.addEventListener('click', closeHelp);
      mhOverlay.addEventListener('click', (e)=>{ if(e.target === mhOverlay) closeHelp(); });
      window.addEventListener('keydown', (e)=>{ if(e.key==='Escape' && !mhOverlay.hidden) closeHelp(); });

      // ---- Overview toggle & reset -----------------------------------------
      const mapToggleBtn = $('#mapToggleBtn');
      const updateOverviewButton=()=>{
        const hidden = D.body.classList.contains('map-ui-hidden');
        const label = hidden ? 'Show layers' : 'Hide layers';
        mapToggleBtn.setAttribute('aria-pressed', String(!hidden));
        mapToggleBtn.setAttribute('aria-expanded', String(!hidden));
        mapToggleBtn.title = label;
      };
      D.body.classList.add('map-ui-hidden');
      updateOverviewButton();

      mapToggleBtn.addEventListener('click', () => { D.body.classList.toggle('map-ui-hidden'); updateOverviewButton(); requestAnimationFrame(sizeLegend); });
      $('#resetViewBtn').addEventListener('click', () => { localStorage.removeItem(LS_KEY); fitProvinceToView({ animate:true }); });

      function hideOverviewPanel(){
        if (!D.body.classList.contains('map-ui-hidden')){
          D.body.classList.add('map-ui-hidden'); updateOverviewButton(); requestAnimationFrame(sizeLegend);
        }
      }

      // ---- City → Fires proximity ------------------------------------------
      const CITY_RADIUS_M = 30_000;
      // Ensure cityProximityLayer is added to map
      if (!map.hasLayer(cityProximityLayer)) {
        cityProximityLayer.addTo(map);
      }
      let cityProximityPopup = null;

      const kmStr = (meters) => (meters / 1000).toFixed(1);

      function cityToFires(name, cityLatLng) {
        enableAllActiveStatuses();
        cityProximityLayer.clearLayers();
        cityProximityPopup = null;

        const nearby = [];
        for (const rec of fireStore.values()) {
          const statusKey = norm(rec.statusKey || rec.props?.FIRE_STAT_DESC_E || '');
          if (statusKey === 'extinguished') continue;
          const d = map.distance(cityLatLng, rec.latlng);
          if (Number.isFinite(d) && d <= CITY_RADIUS_M) nearby.push({ rec, d });
        }

        // Build the list (or empty state) for the bottom sheet
        const listItems = [];
        const bounds = L.latLngBounds([cityLatLng]);
        if (!nearby.length) {
          openNearbyPanel(name, `<div><b>${escHTML(name)}</b><br>${i18n('nb_none')}</div>${emergencyNoteHTML()}`);
          hideOverviewPanel();
          // Keep the city above the panel
          const pad = Math.round(Math.min(innerWidth, innerHeight) * 0.08);
          const pb = nearbyPanelHeight();
          zoomUtils.flyToControlled(cityLatLng, { minZoom: 8 });
          map.once('moveend', () => {
            zoomUtils.fitBoundsControlled(L.latLngBounds([cityLatLng]), {
              paddingTopLeft: [pad, pad],
              paddingBottomRight: [pad, pad + pb]
            });
          });
          return;
        }

        nearby.sort((a, b) => a.d - b.d);
        const listHTML = nearby.map(({ rec, d }) => {
          const km = kmStr(d);

          L.polyline([cityLatLng, rec.latlng], { color: '#000000', weight: 6, opacity: 0.55 }).addTo(cityProximityLayer);
          L.polyline([cityLatLng, rec.latlng], { color: '#ffffff', weight: 3, opacity: 0.95, dashArray: '6,8' }).addTo(cityProximityLayer);

          const mid = L.latLng((cityLatLng.lat + rec.latlng.lat) / 2, (cityLatLng.lng + rec.latlng.lng) / 2);
          L.tooltip({ permanent: true, direction: 'center', className: 'distance-label-tooltip', opacity: 1 })
            .setLatLng(mid)
            .setContent(`<span class="distance-label">${km} km</span>`)
            .addTo(cityProximityLayer);

          bounds.extend(rec.latlng);

          const fname = rec.props.FIRE_NAME || rec.props.FIRE_ID || 'Fire';
          const statusKey = norm(rec.statusKey || rec.props?.FIRE_STAT_DESC_E || '—');
          const statusLabel = statusText(statusKey);
          const color = FireDataManager.getStatusColor(statusKey);
          return `<li>
            <a href="#" data-fireid="${rec.id}">
              <span class="dot" style="background:${color}; margin-right:6px"></span>
              <b>${fname}</b>
              <span style="opacity:.85">• ${statusLabel}</span>
              <span style="opacity:.85">• ${km} km</span>
            </a>
          </li>`;
        }).join('');

                const html = `
          <div><b>${escHTML(name)}</b></div>
          <div><b>${i18n('nb_within')}</b></div>
          <ol class="nearby-list">${listHTML}</ol>
          ${emergencyNoteHTML()}`;
        openNearbyPanel(i18n('nb_title'), html);
        // Click handling for list items (delegate)
                nearbyBody.addEventListener('click', (evt) => {
          const a = evt.target.closest('a[data-fireid]'); 
          if (!a) return;
          evt.preventDefault();
          const rec = fireStore.get(a.getAttribute('data-fireid')); 
          if (!rec) return;
          ensureStatusEnabled(rec.statusKey || norm(rec.props?.FIRE_STAT_DESC_E || ''));
          hideOverviewPanel();
          // close the sheet + clear the lines immediately
          closeNearbyPanel();
          zoomUtils.flyToTarget(rec.latlng, { duration: 0.6 });
          map.once('moveend', () => {
            rec.layer?.openPopup?.();
          });
        }, { passive: false, once: true });

                // Fit all lines above the panel
        const pad = Math.round(Math.min(innerWidth, innerHeight) * 0.08);
        const pb = nearbyPanelHeight();
        hideOverviewPanel();
        zoomUtils.fitBoundsControlled(bounds, {
          paddingTopLeft: [pad, pad],
          paddingBottomRight: [pad, pad + pb]
        });
      }

      // ---- Smoke timeline visibility ----------------------------------------
      // The timeline bar lives on the map pane (docked above the bottom panel,
      // firesmoke.ca-style) and simply shows/hides with the layer. Frame
      // loading and playback are handled by smokeOnEnabled/smokeOnDisabled.
      function findOverlayLabelRow(name){
        const rows = document.querySelectorAll('.leaflet-control-layers-overlays label');
        for (const row of rows){
          const t = row.querySelector('.text') || row;
          if (t && t.textContent.trim() === name) return row;
        }
        return null;
      }

      map.on('overlayadd', (e) => {
        if (e.layer === smokeLayer) {
          smokeControls.style.display = 'flex';
          if (!smokeTimesMs.length) smokeTsLabel.textContent = 'Loading…';
          requestAnimationFrame(updateBottomStackAndLegend);
        }
      });
      map.on('overlayremove', (e) => {
        if (e.layer === smokeLayer) {
          smokeControls.style.display = 'none';
          requestAnimationFrame(updateBottomStackAndLegend);
        }
      });

      // If Smoke starts enabled, show the bar now
      if (map.hasLayer(smokeLayer)) {
        smokeControls.style.display = 'flex';
        smokeTsLabel.textContent = smokeTimesMs.length ? smokeFmt(smokeTimesMs[smokeIdx]) : 'Loading…';
        requestAnimationFrame(updateBottomStackAndLegend);
      }


  
      // === Inline legend for "Winter Road Conditions" ==============================
      const WINTER_LABEL = 'Winter Road Conditions';
      let winterLegendEl = null;

      function buildWinterLegendEl(){
        if (winterLegendEl) return winterLegendEl;
        const wrap = document.createElement('div');
        wrap.className = 'winter-legend inline';
        wrap.setAttribute('aria-live','polite');
        wrap.style.display = 'none';

        const rowsHtml = Object.entries(WINTER_COLORS).map(([label, col]) => `
          <div class="wl-row" style="display:flex;align-items:center;gap:8px;margin:2px 0">
            <span class="wl-swatch" style="width:12px;height:12px;border-radius:3px;border:1px solid var(--border);background:${col}"></span>
            <span>${label}</span>
          </div>
        `).join('');

        wrap.innerHTML = `
          <div style="font-weight:800;margin:6px 0 4px">Winter Road Conditions</div>
          ${rowsHtml}
        `;
        winterLegendEl = wrap;
        return wrap;
      }

      function mountWinterLegendInline(){
        const row = findOverlayLabelRow(WINTER_LABEL);
        if (!row) return;
        const el = buildWinterLegendEl();
        if (el.parentElement !== row.parentElement || el.previousElementSibling !== row){
          row.after(el);
        }
      }

      map.on('overlayadd',   (e) => {
        if (e.layer === winterRoadsLayer){
          mountWinterLegendInline();
          buildWinterLegendEl().style.display = 'block';
          requestAnimationFrame(sizeLegend);
        }
      });
      map.on('overlayremove',(e) => {
        if (e.layer === winterRoadsLayer){
          if (winterLegendEl) winterLegendEl.style.display = 'none';
          requestAnimationFrame(sizeLegend);
        }
      });
      if (map.hasLayer(winterRoadsLayer)){
        mountWinterLegendInline();
        buildWinterLegendEl().style.display = 'block';
        requestAnimationFrame(sizeLegend);
      }

      // ----- Inline legend for Road Events (matches events.html) -----
      const EVENTS_LABEL = 'Road Events';

      function buildEventsLegendEl(){
        const el = document.createElement('div');
        el.id = 'eventsLegend';
        el.className = 'inline-legend';
        el.style.cssText = [
          'display:none;margin:6px 0 0 0;padding:8px;',
          'border:1px solid var(--btn-border);border-radius:8px;background:var(--btn-bg);',
          'font-size:11px;line-height:1.2'
        ].join('');
        el.innerHTML = [
          '<div style="font-weight:800;margin-bottom:8px;display:flex;align-items:center;gap:6px;">',
          '<i class="fas fa-road" style="color:#fd7e14;"></i> Road Events Legend</div>',
          
          // EventType-based categories from events.json
          '<label style="display:flex;align-items:center;gap:4px;margin:4px 0;cursor:pointer;">',
          '<input type="checkbox" id="closuresToggle" checked style="margin:0;">',
          '<div style="width:16px;height:16px;background:#dc2626;border:2px solid white;border-radius:3px;box-shadow:0 1px 3px rgba(0,0,0,0.3);display:flex;align-items:center;justify-content:center;color:white;font-size:8px;font-weight:bold;"><i class="fa-solid fa-ban"></i></div>',
          'Closures</label>',
          
          '<label style="display:flex;align-items:center;gap:4px;margin:4px 0;cursor:pointer;">',
          '<input type="checkbox" id="futureClosuresToggle" style="margin:0;">',
          '<div style="width:16px;height:16px;background:#2563eb;border:2px solid white;border-radius:3px;box-shadow:0 1px 3px rgba(0,0,0,0.3);display:flex;align-items:center;justify-content:center;color:white;font-size:8px;font-weight:bold;"><i class="fa-solid fa-ban"></i></div>',
          'Future Closures</label>',
          
          '<label style="display:flex;align-items:center;gap:4px;margin:4px 0;cursor:pointer;">',
          '<input type="checkbox" id="constructionToggle" checked style="margin:0;">',
          '<div style="width:16px;height:16px;background:#ea580c;border:2px solid white;border-radius:3px;box-shadow:0 1px 3px rgba(0,0,0,0.3);display:flex;align-items:center;justify-content:center;color:white;font-size:7px;font-weight:bold;"><i class="fa-solid fa-person-digging"></i></div>',
          'Construction</label>',
          
          '<label style="display:flex;align-items:center;gap:4px;margin:4px 0;cursor:pointer;">',
          '<input type="checkbox" id="futureConstructionToggle" style="margin:0;">',
          '<div style="width:16px;height:16px;background:#2563eb;border:2px solid white;border-radius:3px;box-shadow:0 1px 3px rgba(0,0,0,0.3);display:flex;align-items:center;justify-content:center;color:white;font-size:7px;font-weight:bold;"><i class="fa-solid fa-person-digging"></i></div>',
          'Future Construction</label>'
        ].join('');
        return el;
      }

      function mountEventsLegendInline(){
        const row = findOverlayLabelRow(EVENTS_LABEL);
        if (!row) return;
        if (!document.getElementById('eventsLegend')){
          const el = buildEventsLegendEl();
          row.insertAdjacentElement('afterend', el);
          
          // Add event listeners for layer controls
          setTimeout(() => {
            
            // Storage arrays are already initialized in loadEvents() function
            // Don't reinitialize them here or we'll lose all the stored markers!
            
            // Simple category toggles - each controls both points and lines
            const categoryMappings = [
              { id: 'closuresToggle', category: 'closures' },
              { id: 'futureClosuresToggle', category: 'futureClosures' },
              { id: 'constructionToggle', category: 'construction' },
              { id: 'futureConstructionToggle', category: 'futureConstruction' }
            ];
            
            // Use setTimeout to ensure DOM elements are ready and use event delegation
            setTimeout(() => {
              const eventsLegend = document.getElementById('eventsLegend');
              if (eventsLegend && !window._eventsLegendDelegationSetup) {
                eventsLegend.addEventListener('change', (e) => {
                  if (e.target.type === 'checkbox' && e.target.id.endsWith('Toggle')) {
                    setTimeout(() => {
                      filterMarkersAndLinesByCategory();
                    }, 10);
                  }
                });
                window._eventsLegendDelegationSetup = true;
              }
            }, 100);
            
            // Combined marker and line filtering function
            window.filterMarkersAndLinesByCategory = function() {
              if (!window._eventMarkersByCategory || !window._eventLinesByCategory) {
                console.warn('Event storage objects not initialized yet');
                return;
              }
              
              // Clear all markers and lines
              eventsPointLayer.clearLayers();
              eventsLineLayer.clearLayers();
              eventsDetourLayer.clearLayers();
              
              // Re-add markers and lines based on category settings
              Object.keys(window._eventMarkersByCategory).forEach(category => {
                const toggle = document.getElementById(category + 'Toggle');
                const shouldShow = toggle?.checked === true;
                
                if (shouldShow && window._eventMarkersByCategory[category]) {
                  
                  // Add markers
                  let addedMarkers = 0;
                  window._eventMarkersByCategory[category].forEach(marker => {
                    if (marker && eventsPointLayer) {
                      eventsPointLayer.addLayer(marker);
                      addedMarkers++;
                    }
                  });
                  
                  // Add lines
                  let addedLines = 0;
                  if (window._eventLinesByCategory[category]) {
                    window._eventLinesByCategory[category].forEach(line => {
                      if (line) {
                        if (line._isDetour && eventsDetourLayer) {
                          eventsDetourLayer.addLayer(line);
                          addedLines++;
                        } else if (!line._isDetour && eventsLineLayer) {
                          eventsLineLayer.addLayer(line);
                          addedLines++;
                        }
                      }
                    });
                  }
                } else if (shouldShow) {
                }
              });
              
              // Update line visibility based on zoom
              if (window.updateLineVisibility) {
                window.updateLineVisibility();
              }
            };
          }, 100);
        }
      }

      function setEventsLegendVisible(show){
        const el = document.getElementById('eventsLegend');
        if (el) el.style.display = show ? 'block' : 'none';
      }

      map.on('overlayadd', (e) => {
        if (e.layer === eventsCombined){
          mountEventsLegendInline();
          setEventsLegendVisible(true);
          requestAnimationFrame(sizeLegend);
        }
      });
      map.on('overlayremove', (e) => {
        if (e.layer === eventsCombined){
          setEventsLegendVisible(false);
          requestAnimationFrame(sizeLegend);
          // Reset delegation flag to allow re-initialization if layer is re-added
          window._eventsLegendDelegationSetup = false;
        }
      });
      if (map.hasLayer(eventsCombined)){
        mountEventsLegendInline();
        setEventsLegendVisible(true);
        requestAnimationFrame(sizeLegend);
      }
/* ===================== Inline mount + logic for CWFIS controls ===================== */
  const riskControls = $('#riskControls'), riskTime = $('#riskTime'), riskStamp = $('#riskStamp'), riskLegend = $('#riskLegend'), riskErr = $('#riskErr');
  const fwiControls  = $('#fwiControls'),  fwiTime  = $('#fwiTime'),  fwiStamp  = $('#fwiStamp'),  fwiLegend  = $('#fwiLegend'), fwiErr  = $('#fwiErr'),  fwiComp = $('#fwiComp');
  const fbpControls  = $('#fbpControls'),  fbpTime  = $('#fbpTime'),  fbpStamp  = $('#fbpStamp'),  fbpLegend  = $('#fbpLegend'), fbpErr  = $('#fbpErr'),  fbpMetric = $('#fbpMetric');


// === Responsive option labels: full names on desktop, codes on mobile ===
function setSelectOptionLabels(selectEl, useShort){
  if (!selectEl) return;
  for (const opt of selectEl.options){
    const longTxt = opt.dataset.long || opt.textContent;
    const shortTxt = opt.dataset.short || (opt.value || '').toUpperCase();
    opt.textContent = useShort ? shortTxt : longTxt;
    // Keep full name as tooltip even when short is shown
    opt.title = longTxt;
  }
}
function applyResponsiveOptionLabels(){
  const isMobile = window.matchMedia('(max-width: 480px)').matches;
  setSelectOptionLabels(fwiComp,  isMobile);
  setSelectOptionLabels(fbpMetric, isMobile);
}
// Run now and on viewport changes
applyResponsiveOptionLabels();
window.addEventListener('resize', applyResponsiveOptionLabels, { passive:true });
window.addEventListener('orientationchange', applyResponsiveOptionLabels, { passive:true });
if (window.visualViewport){
  visualViewport.addEventListener('resize', applyResponsiveOptionLabels, { passive:true });
  visualViewport.addEventListener('scroll', applyResponsiveOptionLabels, { passive:true });
}

  // Initialize slider ranges
  [riskTime, fwiTime, fbpTime].forEach(sl => { sl.min = 0; sl.max = String(dates.length - 1); sl.value = String(CWFIS_PAST); });

  function mountControlsInline(layerName, el){
    const row = findOverlayLabelRow(layerName);
    if (!row || !el) return;
    if (el.parentElement !== row.parentElement || el.previousElementSibling !== row) row.after(el);
  }
  // Update on zoom (legend SCALE)
  map.on('zoomend', ()=>{
    riskLegend.src = legendURLForLayer( cwfisLayerName('fdr', dates[+riskTime.value]) );
fwiLegend.src  = legendURLForLayer( cwfisLayerName(fwiComp.value, dates[+fwiTime.value]) );
fbpLegend.src  = legendURLForLayer( cwfisLayerName(fbpMetric.value, dates[+fbpTime.value]) );

  });

  // --- Fire Risk handlers ---
  function updateRisk(){
    const d = dates[parseInt(riskTime.value,10)];
    riskStamp.textContent = annotate(d);
    try{
      riskLayer.setParams({ layers: cwfisLayerName('fdr', d) });
      riskLegend.src = legendURLForLayer( cwfisLayerName('fdr', d) );
      riskErr.style.display = 'none';
    }catch{ riskErr.style.display = 'block'; }
  }
  riskTime.addEventListener('input', ()=>{ updateRisk(); });

  // --- FWI handlers ---
  function updateFWI(){
    const d = dates[parseInt(fwiTime.value,10)], comp = fwiComp.value;
    fwiStamp.textContent = annotate(d);
    try{
      fwiLayer.setParams({ layers: cwfisLayerName(comp, d) });
      fwiLegend.src = legendURLForLayer( cwfisLayerName(comp, d) );
      fwiErr.style.display = 'none';
    }catch{ fwiErr.style.display = 'block'; }
  }
  fwiTime.addEventListener('input', updateFWI);
  fwiComp.addEventListener('change', updateFWI);

  // --- FBP handlers ---
  function updateFBP(){
    const d = dates[parseInt(fbpTime.value,10)], metric = fbpMetric.value;
    fbpStamp.textContent = annotate(d);
    try{
      fbpLayer.setParams({ layers: cwfisLayerName(metric, d) });
      fbpLegend.src = legendURLForLayer( cwfisLayerName(metric, d) );

      fbpErr.style.display = 'none';
    }catch{ fbpErr.style.display = 'block'; }
  }
  fbpTime.addEventListener('input', updateFBP);
  fbpMetric.addEventListener('change', updateFBP);

  
// ---------- Simple player helper (mirrors smoke play/pause) ----------
const CWFIS_FRAME_MS = 3000;
function setupCwfisPlayer(playBtn, slider, onTick){
  let timer=null;
  const play = () => {
    if (timer) return;
    playBtn.textContent='⏸';
    timer = setInterval(() => {
      const max = parseInt(slider.max,10);
      let i = parseInt(slider.value,10);
      i = (i + 1) % (max + 1);
      slider.value = String(i);
      onTick();
    }, CWFIS_FRAME_MS);
  };
  const pause = () => {
    if (!timer) return;
    clearInterval(timer);
    timer = null;
    playBtn.textContent='▶';
  };
  playBtn.addEventListener('click', () => (timer ? pause() : play()));
  slider.addEventListener('input', pause); // scrubbing pauses playback
  return { play, pause, isPlaying:()=>!!timer };
}

// Grab play buttons & create players
const riskPlay = $('#riskPlay');
const fwiPlay  = $('#fwiPlay');
const fbpPlay  = $('#fbpPlay');
const riskPlayer = setupCwfisPlayer(riskPlay, riskTime, updateRisk);
const fwiPlayer  = setupCwfisPlayer(fwiPlay,  fwiTime, updateFWI);
const fbpPlayer  = setupCwfisPlayer(fbpPlay,  fbpTime, updateFBP);

  // Mount + show/hide just like Smoke
  map.on('overlayadd', (e)=>{
    if (e.layer === riskLayer){
      mountControlsInline('Fire Risk', riskControls);
      riskControls.style.display = 'block';
      updateRisk();
      requestAnimationFrame(sizeLegend);
    }
    if (e.layer === fwiLayer){
      mountControlsInline('Fire Weather', fwiControls);
      fwiControls.style.display = 'block';
      updateFWI();
      requestAnimationFrame(sizeLegend);
    }
    if (e.layer === fbpLayer){
      mountControlsInline('Fire Behavior', fbpControls);
      fbpControls.style.display = 'block';
      updateFBP();
      requestAnimationFrame(sizeLegend);
    }
  });
  map.on('overlayremove', (e)=>{
    if (e.layer === riskLayer){ riskControls.style.display = 'none'; riskPlayer.pause(); requestAnimationFrame(sizeLegend); }
    if (e.layer === fwiLayer){  fwiControls.style.display  = 'none'; fwiPlayer.pause(); requestAnimationFrame(sizeLegend); }
    if (e.layer === fbpLayer){  fbpControls.style.display  = 'none'; fbpPlayer.pause(); requestAnimationFrame(sizeLegend); }
  });

  // If any start enabled (unlikely), show inline immediately
  if (map.hasLayer(riskLayer)){ mountControlsInline('Fire Risk', riskControls); riskControls.style.display='block'; updateRisk(); }
  if (map.hasLayer(fwiLayer)){  mountControlsInline('Fire Weather', fwiControls); fwiControls.style.display='block'; updateFWI(); }
  if (map.hasLayer(fbpLayer)){  mountControlsInline('Fire Behavior', fbpControls); fbpControls.style.display='block'; updateFBP(); }

  // Let ResizeObserver size the Overview when legends change
  ro?.observe(riskControls); ro?.observe(fwiControls); ro?.observe(fbpControls);

  // ---- NB Burn Bans map legend (bottom panel row) ----
  const burnBanLegendRow = $('#burnBanLegendRow');
  map.on('overlayadd',    (e) => { if (e.layer === nbBurnBans && burnBanLegendRow) burnBanLegendRow.style.display = 'flex'; });
  map.on('overlayremove', (e) => { if (e.layer === nbBurnBans && burnBanLegendRow) burnBanLegendRow.style.display = 'none'; });
  if (map.hasLayer(nbBurnBans) && burnBanLegendRow) burnBanLegendRow.style.display = 'flex';

      // Final sizing after legend mount
      requestAnimationFrame(() => { sizeLegend(); });

// ===========================================================================
// SECTION 11: HISTORICAL VIEWER & SEASON REPORT
// ===========================================================================
// Loads archived fire data (points + perimeters) from archive/ directory.
// Defaults to live data; history mode replaces map markers with archive data.
// Season report aggregates archive data to generate an end-of-season summary.

(function initHistoricalViewer() {
  // ---- DOM Elements ----
  const historyBtn     = $('#historyBtn');
  const historyPanel   = $('#historyPanel');
  const historyPrev    = $('#historyPrev');
  const historyNext    = $('#historyNext');
  const historyTime    = $('#historyTime');
  const historyStamp   = $('#historyStamp');
  const historyStats   = $('#historyStats');
  const historyLiveBtn = $('#historyLiveBtn');
  const historySeasonBtn = $('#historySeasonBtn');
  const seasonOverlay  = $('#seasonReportOverlay');
  const srBody         = $('#sr-body');
  const srClose        = $('#sr-close');
  const srExportPdf    = $('#sr-export-pdf');

  if (!historyBtn || !historyPanel) return;

  // ---- State ----
  let archiveDates = [];        // sorted YYYYMMDD strings
  let isHistoryMode = false;
  let historyPerimeterLayer = null;
  let historyHotspotLayer = null;
  let lastReportYear = null;    // year selected for most recent season report
  let lastReportDates = [];     // archive dates for that year
  const archiveCache = new Map();

  // ---- Load manifest ----
  async function loadManifest() {
    try {
      const r = await fetch('archive/manifest.json');
      if (!r.ok) throw new Error('manifest fetch failed');
      const data = await r.json();
      archiveDates = (data.dates || []).sort();
      return true;
    } catch (e) {
      console.warn('Could not load archive manifest, falling back to date scan:', e);
      return false;
    }
  }

  // ---- Fetch archived data with cache ----
  async function fetchArchive(path) {
    if (archiveCache.has(path)) return archiveCache.get(path);
    try {
      const r = await fetch(path);
      if (!r.ok) return null;
      const data = await r.json();
      archiveCache.set(path, data);
      return data;
    } catch { return null; }
  }

  // ---- Format YYYYMMDD → display string ----
  function formatArchiveDate(d) {
    return `${d.slice(0,4)}-${d.slice(4,6)}-${d.slice(6,8)}`;
  }

  function formatArchiveDateLong(d) {
    const dt = new Date(+d.slice(0,4), +d.slice(4,6)-1, +d.slice(6,8));
    return dt.toLocaleDateString('en-CA', { year:'numeric', month:'long', day:'numeric' });
  }

  // ---- Enter history mode ----
  async function enterHistoryMode() {
    if (archiveDates.length === 0) {
      const ok = await loadManifest();
      if (!ok || archiveDates.length === 0) {
        alert('No archived data available.');
        return;
      }
    }

    isHistoryMode = true;
    document.body.classList.add('history-mode');

    // Setup slider
    historyTime.min = '0';
    historyTime.max = String(archiveDates.length - 1);
    historyTime.value = String(archiveDates.length - 1); // start at most recent

    // Create perimeter layer if needed
    if (!historyPerimeterLayer) {
      historyPerimeterLayer = L.geoJSON(null, {
        pane: 'perimetersPane',
        className: 'history-perimeter',
        style: () => ({
          color: '#ef4444', weight: 2, opacity: 0.8,
          fillColor: '#ef4444', fillOpacity: 0.15
        }),
        onEachFeature: (feature, layer) => {
          const p = feature.properties || {};
          const area = p.area ? toNum(p.area, 1) + ' ha' : 'Unknown';
          const first = p.firstdate ? new Date(p.firstdate).toLocaleDateString() : '—';
          const last = p.lastdate ? new Date(p.lastdate).toLocaleDateString() : '—';
          layer.bindPopup(`
            <div class="popup-header">Archived Perimeter</div>
            <div class="popup-body">
              <p><strong>Area:</strong> ${area}</p>
              <p><strong>First detected:</strong> ${first}</p>
              <p><strong>Last detected:</strong> ${last}</p>
              <p><strong>Hotspot count:</strong> ${p.hcount || '—'}</p>
            </div>
          `);
        }
      }).addTo(map);
    }

    // Create hotspot layer if needed
    if (!historyHotspotLayer) {
      historyHotspotLayer = L.geoJSON(null, {
        pane: 'viirsPane',
        pointToLayer: (f, latlng) => {
          // Scale radius by fire size: 3px min → 12px max
          const area = Number(f.properties?.area ?? f.properties?.AREA ?? f.properties?.SIZE_HA ?? 0) || 0;
          const r = Math.round(3 + 9 * Math.min(Math.sqrt(area) / Math.sqrt(1000), 1));
          return L.circleMarker(latlng, { radius: r, color: 'var(--modis)', fillColor: 'var(--modis)', fillOpacity: 0.8 });
        }
      }).addTo(map);
    }

    // Clear live fire data from map
    if (fireClusters) fireClusters.clearLayers();

    // Show panel, hide bottom panel
    historyPanel.hidden = false;
    historyPanel.style.display = 'block';
    $('#bottomPanel').style.display = 'none';

    // Load initial date
    await loadHistoricalDate(archiveDates[+historyTime.value]);
  }

  // ---- Exit history mode ----
  function exitHistoryMode() {
    isHistoryMode = false;
    document.body.classList.remove('history-mode');

    // Remove history layers
    if (historyPerimeterLayer) { historyPerimeterLayer.clearLayers(); }
    if (historyHotspotLayer) { historyHotspotLayer.clearLayers(); }

    // Hide panel, restore bottom panel
    historyPanel.hidden = true;
    historyPanel.style.display = 'none';
    $('#bottomPanel').style.display = '';

    // Restore live fire data
    fireStore.clear();
    activeFireMarkers.length = 0;
    outFireMarkers.length = 0;
    loadLocalFires();
  }

  // ---- Load data for a specific archived date ----
  async function loadHistoricalDate(dateStr) {
    historyStamp.textContent = formatArchiveDateLong(dateStr);
    historyStats.textContent = 'Loading…';

    const [activeData, outData, perimData, hotspotsData] = await Promise.all([
      fetchArchive(`archive/erd/active_fires_${dateStr}.geojson`),
      fetchArchive(`archive/erd/out_fires_${dateStr}.geojson`),
      fetchArchive(`archive/cwfis/fire_perimeters_${dateStr}.geojson`),
      fetchArchive(`archive/cwfis/24_hour_spots_${dateStr}.geojson`)
    ]);

    // Clear existing markers
    fireStore.clear();
    activeFireMarkers.length = 0;
    outFireMarkers.length = 0;

    // Identify same-day fires: detected AND extinguished on the archive date.
    // These only appear in out_fires but should display as active so the user
    // can see they existed that day.
    const archiveYear  = +dateStr.slice(0, 4);
    const archiveMonth = +dateStr.slice(4, 6) - 1;
    const archiveDay   = +dateStr.slice(6, 8);
    const dayStart = Date.UTC(archiveYear, archiveMonth, archiveDay);
    const dayEnd   = dayStart + 86400000;

    const sameDayFeatures = [];
    const regularOutFeatures = [];

    if (outData?.features) {
      for (const f of outData.features) {
        const p = f.properties || {};
        const det = FireDataManager.getDetectedMs(p);
        const ext = FireDataManager.getExtinguishedMs(p);
        // Both detected and extinguished fall within the archive day
        if (det != null && ext != null && det >= dayStart && det < dayEnd && ext >= dayStart && ext < dayEnd) {
          sameDayFeatures.push(f);
        } else {
          regularOutFeatures.push(f);
        }
      }
    }

    // Process fire points
    const activeMarkers = FireDataManager.processFireGeoJSON(activeData, null, false);

    // Same-day fires render as "Under Control" style so they're visible as active
    if (sameDayFeatures.length) {
      const sameDayGeoJSON = { type: 'FeatureCollection', features: sameDayFeatures };
      const sameDayMarkers = FireDataManager.processFireGeoJSON(sameDayGeoJSON, 'Under Control', false);
      activeMarkers.push(...sameDayMarkers);
    }

    const regularOutGeoJSON = regularOutFeatures.length
      ? { type: 'FeatureCollection', features: regularOutFeatures }
      : outData;
    const outMarkers = FireDataManager.processFireGeoJSON(regularOutGeoJSON, 'Extinguished', true);
    activeFireMarkers.push(...activeMarkers);
    outFireMarkers.push(...outMarkers);
    applyFireFilter();

    // Process perimeters — only show those with a nearby active fire whose
    // detection time falls within the perimeter's date range.
    // Archived CWFIS perimeters use lowercase ISO-string props (firstdate/lastdate)
    // while ERD active fires use uppercase epoch-ms props (TIME_DETECTED).
    // The perimeter dataset accumulates all season's burns, so temporal matching
    // prevents old perimeters from re-appearing when a new fire ignites nearby.
    if (historyPerimeterLayer) {
      historyPerimeterLayer.clearLayers();
      if (perimData?.features && activeData?.features) {
        const activePts = activeData.features.filter(f => f.geometry?.coordinates);
        const DAY_MS = 86400000;

        const filtered = perimData.features.filter(perim => {
          if (!perim.geometry) return false;
          const props = perim.properties || {};

          // Parse perimeter date range (ISO strings, lowercase)
          const fd = props.firstdate || props.FIRSTDATE;
          const ld = props.lastdate || props.LASTDATE;
          if (!fd || !ld) return false;

          const perimStart = new Date(typeof fd === 'number' ? fd : fd).getTime();
          const perimEnd   = new Date(typeof ld === 'number' ? ld : ld).getTime();
          if (isNaN(perimStart) || isNaN(perimEnd)) return false;

          // ±2 day tolerance around the perimeter window
          const rangeStart = perimStart - 2 * DAY_MS;
          const rangeEnd   = perimEnd   + 2 * DAY_MS;

          // Extract polygon ring(s)
          let rings = [];
          if (perim.geometry.type === 'Polygon') {
            rings = [perim.geometry.coordinates[0]];
          } else if (perim.geometry.type === 'MultiPolygon') {
            rings = perim.geometry.coordinates.map(p => p[0]);
          }
          if (!rings.length) return false;

          // Need at least one active fire that is both temporally and spatially matched
          for (const fire of activePts) {
            const fp = fire.properties || {};

            // Parse fire detection time (epoch ms or ISO string)
            const td = fp.TIME_DETECTED || fp.time_detected;
            if (!td) continue;
            const fireTime = typeof td === 'number' ? td : new Date(td).getTime();
            if (isNaN(fireTime)) continue;

            // Temporal check — fire detected within perimeter's active window
            if (fireTime < rangeStart || fireTime > rangeEnd) continue;

            // Spatial check — fire point within 5 km of perimeter edge
            const [fLng, fLat] = fire.geometry.coordinates;
            for (const ring of rings) {
              if (pointToPolygonDistance(fLat, fLng, ring) <= 5000) return true;
            }
          }
          return false;
        });
        if (filtered.length) {
          historyPerimeterLayer.addData({ type: 'FeatureCollection', features: filtered });
        }
      }
    }

    // Process hotspots
    if (historyHotspotLayer) {
      historyHotspotLayer.clearLayers();
      if (hotspotsData?.features) historyHotspotLayer.addData(hotspotsData);
    }

    // Update stats display
    const activeCount = (activeData?.features?.length || 0) + sameDayFeatures.length;
    const outCount = regularOutFeatures.length;
    const sameDayNote = sameDayFeatures.length ? ` (${sameDayFeatures.length} same-day)` : '';
    const perimCount = historyPerimeterLayer ? historyPerimeterLayer.getLayers().length : 0;
    const hotspotCount = hotspotsData?.features?.length || 0;
    const totalArea = (activeData?.features || []).concat(sameDayFeatures).reduce((sum, f) => sum + (Number(f.properties?.FIRE_SIZE) || 0), 0);
    historyStats.textContent = `${activeCount} active${sameDayNote} · ${outCount} out · ${toNum(totalArea,0)} ha · ${perimCount} perimeters · ${hotspotCount} hotspots`;
  }

  // ---- Step controls ----
  function stepHistory(delta) {
    const max = parseInt(historyTime.max, 10);
    let i = parseInt(historyTime.value, 10) + delta;
    if (i < 0) i = 0;
    if (i > max) i = max;
    historyTime.value = String(i);
    loadHistoricalDate(archiveDates[i]);
  }

  // ---- Event bindings ----
  historyBtn.addEventListener('click', () => {
    if (isHistoryMode) {
      exitHistoryMode();
    } else {
      enterHistoryMode();
    }
  });

  historyLiveBtn.addEventListener('click', exitHistoryMode);

  historyPrev.addEventListener('click', () => stepHistory(-1));
  historyNext.addEventListener('click', () => stepHistory(1));

  historyTime.addEventListener('input', () => {
    const dateStr = archiveDates[+historyTime.value];
    if (dateStr) loadHistoricalDate(dateStr);
  });

  // ---- Season Report ----

  /** Show year picker, then generate report for the chosen year */
  async function generateSeasonReport() {
    if (archiveDates.length === 0) {
      const ok = await loadManifest();
      if (!ok || archiveDates.length === 0) { alert('No archived data available.'); return; }
    }

    // Determine which years are available in the archive
    const yearSet = new Set(archiveDates.map(d => d.slice(0,4)));
    const availableYears = [...yearSet].sort();

    // If only one year, skip the picker
    let selectedYear;
    if (availableYears.length === 1) {
      selectedYear = availableYears[0];
    } else {
      // Show year picker inside the overlay
      seasonOverlay.hidden = false;
      seasonOverlay.style.display = 'flex';
      selectedYear = await new Promise(resolve => {
        srBody.innerHTML = `
          <div style="text-align:center;padding:32px 16px;">
            <div style="font-size:20px;font-weight:700;margin-bottom:6px;">Select Report Year</div>
            <p style="color:var(--muted);font-size:13px;margin-bottom:20px;">
              Choose the fire season year to generate a report for.
            </p>
            <div id="sr-year-picker" style="display:flex;flex-wrap:wrap;gap:10px;justify-content:center;">
              ${availableYears.map(y => {
                const count = archiveDates.filter(d => d.slice(0,4) === y).length;
                return `<button class="sr-year-btn" data-year="${y}" style="
                  padding:14px 28px;border-radius:12px;border:2px solid var(--border);
                  background:var(--glass);cursor:pointer;font-size:16px;font-weight:700;
                  transition:all .15s;min-width:120px;
                ">
                  ${y}
                  <div style="font-size:11px;font-weight:400;color:var(--muted);margin-top:2px;">
                    ${count} snapshot${count !== 1 ? 's' : ''}
                  </div>
                </button>`;
              }).join('')}
            </div>
          </div>`;

        srBody.querySelectorAll('.sr-year-btn').forEach(btn => {
          btn.addEventListener('mouseenter', () => { btn.style.borderColor = '#ef4444'; btn.style.background = 'rgba(239,68,68,0.06)'; });
          btn.addEventListener('mouseleave', () => { btn.style.borderColor = ''; btn.style.background = ''; });
          btn.addEventListener('click', () => resolve(btn.dataset.year));
        });

        // Allow closing without picking (resolves null)
        const closeHandler = () => { resolve(null); };
        srClose.addEventListener('click', closeHandler, { once: true });
      });

      if (!selectedYear) {
        seasonOverlay.style.display = 'none';
        seasonOverlay.hidden = true;
        return;
      }
    }

    // Filter archive dates to the selected year
    const yearDates = archiveDates.filter(d => d.slice(0,4) === selectedYear);
    lastReportYear = selectedYear;
    lastReportDates = yearDates;
    if (yearDates.length === 0) { alert(`No archive data for ${selectedYear}.`); return; }

    seasonOverlay.hidden = false;
    seasonOverlay.style.display = 'flex';
    srBody.innerHTML = `<div style="text-align:center;padding:40px;"><i class="fa-solid fa-spinner fa-spin" style="font-size:24px;"></i><p style="margin-top:12px;">Analyzing ${selectedYear} archive data…</p></div>`;

    const firstDate = yearDates[0];
    const lastDate = yearDates[yearDates.length - 1];

    // Gather daily snapshots for timeline analysis
    const dailyStats = [];
    let peakActive = 0, peakDate = '', peakArea = 0, peakAreaDate = '';
    let allFireNumbers = new Set();
    let totalAreaBurned = 0;
    const causeMap = new Map();

    // Sample every Nth date for efficiency (or all if < 60)
    const step = yearDates.length > 60 ? Math.max(1, Math.floor(yearDates.length / 60)) : 1;
    const sampled = yearDates.filter((_, i) => i % step === 0 || i === yearDates.length - 1);

    for (const dateStr of sampled) {
      const [activeData, outData] = await Promise.all([
        fetchArchive(`archive/erd/active_fires_${dateStr}.geojson`),
        fetchArchive(`archive/erd/out_fires_${dateStr}.geojson`)
      ]);

      const activeCount = activeData?.features?.length || 0;
      const outCount = outData?.features?.length || 0;
      let dayArea = 0;

      if (activeData?.features) {
        for (const f of activeData.features) {
          const p = f.properties || {};
          const size = Number(p.FIRE_SIZE) || 0;
          dayArea += size;
          if (p.FIRE_NUMBER) allFireNumbers.add(p.FIRE_NUMBER);
        }
      }
      if (outData?.features) {
        for (const f of outData.features) {
          const p = f.properties || {};
          if (p.FIRE_NUMBER) allFireNumbers.add(p.FIRE_NUMBER);
        }
      }

      dailyStats.push({ date: dateStr, active: activeCount, out: outCount, area: dayArea });

      if (activeCount > peakActive) { peakActive = activeCount; peakDate = dateStr; }
      if (dayArea > peakArea) { peakArea = dayArea; peakAreaDate = dateStr; }
    }

    // Load the last out_fires for total extinguished count and cause data
    const lastOutData = await fetchArchive(`archive/erd/out_fires_${lastDate}.geojson`);
    const totalExtinguished = lastOutData?.features?.length || 0;
    if (lastOutData?.features) {
      for (const f of lastOutData.features) {
        const p = f.properties || {};
        totalAreaBurned += Number(p.FIRE_SIZE) || 0;
        if (p.FIRE_NUMBER) allFireNumbers.add(p.FIRE_NUMBER);
      }
    }

    // Try to load fire_locations for cause data
    const lastLocDate = yearDates.find(d => d >= '20251009') ? yearDates[yearDates.length - 1] : null;
    if (lastLocDate) {
      const locData = await fetchArchive(`archive/erd/fire_locations_${lastLocDate}.geojson`);
      if (locData?.features) {
        for (const f of locData.features) {
          const cause = f.properties?.FIELD_AGENCY_FIRE_CAUSE || 'Unknown';
          const cleaned = FireDataManager.cleanFireCause ? FireDataManager.cleanFireCause(cause) : cause;
          causeMap.set(cleaned, (causeMap.get(cleaned) || 0) + 1);
        }
      }
    }

    // Also add area from the last active fires
    const lastActiveData = await fetchArchive(`archive/erd/active_fires_${lastDate}.geojson`);
    if (lastActiveData?.features) {
      for (const f of lastActiveData.features) {
        totalAreaBurned += Number(f.properties?.FIRE_SIZE) || 0;
      }
    }

    // Build chart SVG (active fires over time)
    const chartW = 640, chartH = 160, padL = 50, padR = 16, padT = 20, padB = 28;
    const innerW = chartW - padL - padR, innerH = chartH - padT - padB;
    const maxActive = Math.max(1, ...dailyStats.map(s => s.active));
    const xStep = innerW / Math.max(1, dailyStats.length - 1);

    let pathD = '';
    let areaD = '';
    const labels = [];
    dailyStats.forEach((s, i) => {
      const x = Math.round(padL + i * xStep);
      const y = Math.round(padT + innerH - (s.active / maxActive) * innerH);
      pathD += (i === 0 ? 'M' : 'L') + `${x},${y}`;
      if (i === 0) areaD += `M${x},${padT + innerH}L${x},${y}`;
      else areaD += `L${x},${y}`;
      if (i === dailyStats.length - 1) areaD += `L${x},${padT + innerH}Z`;

      // Add month labels
      if (i === 0 || (i > 0 && s.date.slice(4,6) !== dailyStats[i-1].date.slice(4,6))) {
        const monthName = new Date(+s.date.slice(0,4), +s.date.slice(4,6)-1, 1).toLocaleDateString('en-CA', { month:'short' });
        labels.push(`<text x="${x}" y="${chartH - 4}" text-anchor="middle" font-size="10" fill="#6b7280">${monthName}</text>`);
      }
    });

    // Y-axis ticks
    const yTicks = [];
    for (let v = 0; v <= maxActive; v += Math.max(1, Math.ceil(maxActive / 4))) {
      const y = Math.round(padT + innerH - (v / maxActive) * innerH);
      yTicks.push(`<text x="${padL - 6}" y="${y + 4}" text-anchor="end" font-size="10" fill="#6b7280">${v}</text>`);
      yTicks.push(`<line x1="${padL}" y1="${y}" x2="${chartW - padR}" y2="${y}" stroke="#e5e7eb" stroke-width="1"/>`);
    }

    const chartSVG = `
      <div style="border:1px solid var(--border);border-radius:12px;background:#fff;overflow:hidden;box-shadow:var(--shadow-soft);margin:10px 0">
        <div style="font-size:12px;font-weight:600;padding:6px 10px;color:#374151">Active Fires Over Time</div>
        <svg viewBox="0 0 ${chartW} ${chartH}" style="display:block;width:100%;height:auto">
          ${yTicks.join('')}
          <path d="${areaD}" fill="rgba(239,68,68,0.1)"/>
          <path d="${pathD}" fill="none" stroke="#ef4444" stroke-width="2"/>
          ${labels.join('')}
        </svg>
      </div>`;

    // Build cause breakdown
    let causeHTML = '';
    if (causeMap.size > 0) {
      const causeArr = [...causeMap.entries()].sort((a, b) => b[1] - a[1]);
      const totalCause = causeArr.reduce((s, [, v]) => s + v, 0);
      causeHTML = `
        <div style="margin:10px 0"><b>Fire Causes</b></div>
        <table class="pro-table compact">
          <thead><tr><th>Cause</th><th>Count</th><th>%</th></tr></thead>
          <tbody>
            ${causeArr.map(([cause, count]) => `
              <tr>
                <td>${cause}</td>
                <td style="text-align:right">${count}</td>
                <td style="text-align:right">${((count / totalCause) * 100).toFixed(1)}%</td>
              </tr>
            `).join('')}
          </tbody>
        </table>`;
    }

    // Build final report HTML
    srBody.innerHTML = `
      <div style="text-align:center;margin-bottom:16px;">
        <div style="font-size:24px;font-weight:800;margin-bottom:4px">${selectedYear} Fire Season Report</div>
        <div style="color:var(--muted);font-size:13px">New Brunswick, Canada</div>
        <div style="color:var(--muted);font-size:12px;margin-top:4px">
          Archive period: ${formatArchiveDateLong(firstDate)} — ${formatArchiveDateLong(lastDate)}
          (${yearDates.length} snapshots)
        </div>
      </div>

      <div style="margin:10px 0"><b>Season Summary</b></div>
      <table class="pro-table compact">
        <thead><tr><th>Metric</th><th>Value</th></tr></thead>
        <tbody>
          <tr><td>Total Unique Fires Tracked</td><td class="pro-kpi">${toNum(allFireNumbers.size, 0)}</td></tr>
          <tr><td>Total Extinguished (latest snapshot)</td><td>${toNum(totalExtinguished, 0)}</td></tr>
          <tr><td>Total Area Burned (latest snapshot)</td><td class="pro-kpi">${toNum(totalAreaBurned, 1)} ha</td></tr>
          <tr><td>Peak Active Fires</td><td>${peakActive} on ${formatArchiveDateLong(peakDate)}</td></tr>
          <tr><td>Peak Area Under Active Fire</td><td>${toNum(peakArea, 1)} ha on ${formatArchiveDateLong(peakAreaDate)}</td></tr>
          <tr><td>Archive Coverage</td><td>${yearDates.length} days from ${formatArchiveDate(firstDate)} to ${formatArchiveDate(lastDate)}</td></tr>
        </tbody>
      </table>

      ${chartSVG}
      ${causeHTML}

      <div style="margin:16px 0 6px"><b>Daily Snapshots (sampled)</b></div>
      <div style="max-height:300px;overflow:auto;border:1px solid var(--border);border-radius:12px;">
        <table class="pro-table compact" style="margin:0;border:none;border-radius:0;">
          <thead style="position:sticky;top:0;z-index:1"><tr><th>Date</th><th>Active</th><th>Out</th><th style="text-align:right">Area (ha)</th></tr></thead>
          <tbody>
            ${dailyStats.map(s => `
              <tr>
                <td>${formatArchiveDate(s.date)}</td>
                <td style="text-align:right">${s.active}</td>
                <td style="text-align:right">${s.out}</td>
                <td style="text-align:right">${toNum(s.area, 1)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>

      <div style="margin-top:16px;font-size:11px;color:var(--muted);text-align:center;">
        Generated ${new Date().toLocaleDateString('en-CA', { year:'numeric', month:'long', day:'numeric', hour:'2-digit', minute:'2-digit', timeZone: ATLANTIC_TZ })} AT
        · Data from GNB ERD & CWFIS archives
      </div>
    `;
  }

  // ---- Restore shared history state if pending ----
  if(window._pendingHistoryRestore){
    const pendingSlider = window._pendingHistoryRestore;
    delete window._pendingHistoryRestore;
    (async ()=>{
      await enterHistoryMode();
      // Seek to the requested slider position
      const idx = parseInt(pendingSlider, 10);
      if(Number.isFinite(idx) && idx >= 0 && idx < archiveDates.length){
        historyTime.value = String(idx);
        await loadHistoricalDate(archiveDates[idx]);
      }
    })();
  }

  // ---- Season report events ----
  historySeasonBtn.addEventListener('click', generateSeasonReport);

  srClose.addEventListener('click', () => {
    seasonOverlay.style.display = 'none';
    seasonOverlay.hidden = true;
  });
  seasonOverlay.addEventListener('click', (e) => {
    if (e.target === seasonOverlay) {
      seasonOverlay.style.display = 'none';
      seasonOverlay.hidden = true;
    }
  });

  // ---- Season report PDF export ----
  if (srExportPdf) {
    srExportPdf.addEventListener('click', async () => {
      await loadExportLibs();
      const { jsPDF } = window.jspdf;
      const doc = new jsPDF({ unit: 'pt', format: 'a4' });
      const marginX = 40;
      let y = 42;

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(18);
      doc.text('NB Fire Season Report', marginX, y); y += 24;

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(10);
      doc.text(`Generated: ${new Date().toISOString().slice(0,10)}`, marginX, y); y += 16;
      doc.text(`Archive: ${formatArchiveDate(lastReportDates[0])} to ${formatArchiveDate(lastReportDates[lastReportDates.length - 1])} (${lastReportDates.length} snapshots)`, marginX, y); y += 20;

      // Extract table data from the rendered report
      const tables = srBody.querySelectorAll('table.pro-table');
      tables.forEach((tbl) => {
        const headers = [...tbl.querySelectorAll('thead th')].map(th => th.textContent.trim());
        const rows = [...tbl.querySelectorAll('tbody tr')].map(tr =>
          [...tr.querySelectorAll('td')].map(td => td.textContent.trim())
        );
        if (headers.length && rows.length) {
          doc.autoTable({
            head: [headers],
            body: rows,
            startY: y,
            margin: { left: marginX, right: marginX },
            styles: { fontSize: 9, cellPadding: 4 },
            headStyles: { fillColor: [55, 65, 81], fontStyle: 'bold' }
          });
          y = doc.lastAutoTable.finalY + 16;
        }
      });

      const filename = `NB_Fire_Season_Report_${lastReportYear}.pdf`;
      doc.save(filename);
    });
  }

})();

});
