import { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import ApplianceForm from './components/ApplianceForm';
import ApplianceList from './components/ApplianceList';
import DocumentUpload from './components/DocumentUpload';
import ResultsPanel from './components/ResultsPanel';
import SettingsPanel from './components/SettingsPanel';
import { ChristmasBackdrop, ChristmasLights, ChristmasCountdown, SantaHat, ToggleLights, WinterScene } from './components/ChristmasDecor';
import {
  NewYearBackdrop, NewYearLights, NewYearClock, NewYearCountdown, PartyHat, ToggleSparkles, NewYearScene,
} from './components/NewYearDecor';
import { calculateAll } from './utils/calculator';
import { warmPdfEngine } from './utils/pdfEngine';
import { WARRANTY_YEARS } from './data/warrantyPricing';
import { loadSettings, saveSettings, DEFAULT_SETTINGS, SEASONAL_THEMES } from './utils/displaySettings';

export default function App() {
  const [appliances, setAppliances] = useState([]);
  const [activeYear, setActiveYear] = useState(4);
  const [inputMode, setInputMode] = useState('manual');
  const [calculating, setCalculating] = useState(false);
  const [excludedIds, setExcludedIds] = useState(new Set());
  const [save3Active, setSave3Active] = useState(false);
  const [save3Exclusions, setSave3Exclusions] = useState(new Set());
  const [essentialIds, setEssentialIds] = useState(new Set());
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settings, setSettings] = useState(loadSettings);
  const [lightMode, setLightMode] = useState(() => {
    try { return localStorage.getItem('wlc-theme') === 'light'; } catch { return false; }
  });
  // Whether the seasonal theme chosen in settings is on, over either dark or
  // light mode. Looks only: pricing is the same either way. (Remembers the
  // old Christmas-only switch too.)
  const [seasonOn, setSeasonOn] = useState(() => {
    try {
      const saved = localStorage.getItem('wlc-seasonal') ?? localStorage.getItem('wlc-christmas');
      return saved === 'on';
    } catch {
      return false;
    }
  });

  // Progressive results: built year-by-year
  const [normalByYear, setNormalByYear] = useState({});
  const [save3ByYear, setSave3ByYear] = useState({});
  const [save3OrigByYear, setSave3OrigByYear] = useState({});
  const [productSavings, setProductSavings] = useState(0);
  const [precomputing, setPrecomputing] = useState(false);
  const [hasResults, setHasResults] = useState(false);

  const calcIdRef = useRef(0);
  const pregenIdRef = useRef(0);

  // Start the PDF reading engine on page open, whichever tab you land on, so
  // reading a document later needs no network at all.
  useEffect(() => {
    warmPdfEngine();
  }, []);

  useEffect(() => {
    saveSettings(settings);
  }, [settings]);

  function updateSetting(key, value) {
    setSettings((prev) => ({ ...prev, [key]: value }));
    // Picking a seasonal theme shows it.
    if (key === 'seasonalTheme') setSeasonOn(true);
    // Simple hides the Save 3% switch, so it can't be left on out of sight.
    if (key === 'homeMode' && value === 'simple' && save3Active) turnOffSave3();
  }

  function turnOffSave3() {
    setSave3Active(false);
    setSave3Exclusions(new Set());
    ++pregenIdRef.current;
    setPrecomputing(false);

    if (calculating) {
      // A calculation with 3% on is in progress: start it again without.
      runProgressiveCalc({ forSave3: false });
    } else if (Object.keys(normalByYear).length === 0 && Object.keys(save3OrigByYear).length > 0) {
      // Results calculated with 3% on also hold the undiscounted figures; show
      // those rather than leaving the results blank until the next Calculate.
      setNormalByYear(save3OrigByYear);
    }
  }

  const resetSettings = useCallback(() => setSettings({ ...DEFAULT_SETTINGS }), []);

  const toggleEssential = useCallback((id) => {
    setEssentialIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  // Theme toggle
  useEffect(() => {
    document.documentElement.classList.toggle('light-mode', lightMode);
    try { localStorage.setItem('wlc-theme', lightMode ? 'light' : 'dark'); } catch {}
  }, [lightMode]);

  // The seasonal theme on show, if any, as a class on the page: 'christmas' or
  // 'newyear'.
  const seasonTheme = SEASONAL_THEMES.find((theme) => theme.key === settings.seasonalTheme) ?? SEASONAL_THEMES[0];
  const activeSeason = seasonOn ? seasonTheme.key : null;
  const christmas = activeSeason === 'christmas';
  const newYear = activeSeason === 'newyear';

  useEffect(() => {
    for (const theme of SEASONAL_THEMES) {
      document.documentElement.classList.toggle(theme.key, theme.key === activeSeason);
    }
  }, [activeSeason]);

  useEffect(() => {
    try {
      localStorage.setItem('wlc-seasonal', seasonOn ? 'on' : 'off');
    } catch {
      // Storage can be unavailable; the theme still applies for this visit.
    }
  }, [seasonOn]);

  // Separate memos so pregenerate doesn't cause re-renders when save3 is off
  const normalResults = useMemo(() => {
    if (Object.keys(normalByYear).length === 0) return null;
    return { byYear: normalByYear, originalByYear: null, productSavings: 0 };
  }, [normalByYear]);

  const save3Results = useMemo(() => {
    if (Object.keys(save3ByYear).length === 0) return null;
    return {
      byYear: save3ByYear,
      originalByYear: Object.keys(save3OrigByYear).length > 0 ? save3OrigByYear : null,
      productSavings,
    };
  }, [save3ByYear, save3OrigByYear, productSavings]);

  const allResults = save3Active ? save3Results : normalResults;

  function clearResults() {
    setNormalByYear({});
    setSave3ByYear({});
    setSave3OrigByYear({});
    setProductSavings(0);
    setHasResults(false);
  }

  function addAppliance(appliance) {
    setAppliances((prev) => [...prev, appliance]);
    clearResults();
  }

  function removeAppliance(id) {
    setAppliances((prev) => prev.filter((a) => a.id !== id));
    setExcludedIds((prev) => { const n = new Set(prev); n.delete(id); return n; });
    setSave3Exclusions((prev) => { const n = new Set(prev); n.delete(id); return n; });
    setEssentialIds((prev) => { const n = new Set(prev); n.delete(id); return n; });
    clearResults();
  }

  function updateAppliance(id, updates) {
    setAppliances((prev) => prev.map((a) => (a.id === id ? { ...a, ...updates } : a)));
    clearResults();
  }

  function addParsedItems(items) {
    setAppliances((prev) => [...prev, ...items]);
    clearResults();
  }

  function clearAll() {
    setAppliances([]);
    setExcludedIds(new Set());
    setSave3Exclusions(new Set());
    setEssentialIds(new Set());
    clearResults();
  }

  function toggleAppliance(id) {
    setExcludedIds((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id); else n.add(id);
      return n;
    });
    clearResults();
  }

  // Refs for accessing latest state in async callbacks
  const appliancesRef = useRef(appliances);
  const excludedIdsRef = useRef(excludedIds);
  const save3ActiveRef = useRef(save3Active);
  const save3ExclusionsRef = useRef(save3Exclusions);
  useEffect(() => { appliancesRef.current = appliances; }, [appliances]);
  useEffect(() => { excludedIdsRef.current = excludedIds; }, [excludedIds]);
  useEffect(() => { save3ActiveRef.current = save3Active; }, [save3Active]);
  useEffect(() => { save3ExclusionsRef.current = save3Exclusions; }, [save3Exclusions]);

  // Progressive calculation: one year at a time (4→3→2)
  // Each year result is available immediately — user can switch tabs while remaining years load
  const runProgressiveCalc = useCallback((opts = {}) => {
    const { forSave3 = false } = opts;
    const apps = appliancesRef.current;
    const excluded = excludedIdsRef.current;
    const s3Exclusions = save3ExclusionsRef.current;

    const active = apps.filter((a) => !excluded.has(a.id));
    if (active.length === 0) return;

    const id = ++calcIdRef.current;
    setCalculating(true);

    if (forSave3) {
      setSave3ByYear({});
      setSave3OrigByYear({});
    } else {
      setNormalByYear({});
    }

    const prepared = forSave3
      ? active.map((a) => {
          const discounted = !s3Exclusions.has(a.id);
          return {
            ...a,
            originalCost: a.cost,
            cost: discounted ? Math.round(a.cost * 0.97 * 100) / 100 : a.cost,
          };
        })
      : active;

    if (forSave3) {
      const origTotal = active.reduce((s, a) => s + a.cost, 0);
      const discTotal = prepared.reduce((s, a) => s + a.cost, 0);
      setProductSavings(origTotal - discTotal);
    }

    const years = [4, 3, 2];
    let idx = 0;

    function computeNext() {
      if (calcIdRef.current !== id) return; // cancelled
      if (idx >= years.length) {
        setCalculating(false);
        setHasResults(true);
        return;
      }

      const yr = years[idx];
      const result = calculateAll(prepared, yr);

      if (forSave3) {
        setSave3ByYear((prev) => ({ ...prev, [yr]: result }));
        const origResult = calculateAll(active, yr);
        setSave3OrigByYear((prev) => ({ ...prev, [yr]: origResult }));
      } else {
        setNormalByYear((prev) => ({ ...prev, [yr]: result }));
      }

      idx++;
      setTimeout(computeNext, 15);
    }

    setTimeout(computeNext, 15);
  }, []);

  function handleCalculate() {
    const active = appliances.filter((a) => !excludedIds.has(a.id));
    if (active.length === 0) return;

    clearResults();
    setActiveYear(4);

    if (save3Active) {
      runProgressiveCalc({ forSave3: true });
    } else {
      runProgressiveCalc({ forSave3: false });
    }
  }

  // Auto-recalculate when save3 toggles (if results exist)
  function toggleSave3() {
    const wasActive = save3Active;
    const nowActive = !wasActive;
    setSave3Active(nowActive);
    setSave3Exclusions(new Set());

    // Cancel any running pregenerate
    ++pregenIdRef.current;
    setPrecomputing(false);

    if (hasResults || Object.keys(normalByYear).length > 0) {
      if (nowActive) {
        if (Object.keys(save3ByYear).length === 3) {
          return;
        }
      }
    }
  }

  // Auto-recalculate when save3 per-item exclusion changes
  function toggleSave3ForItem(id) {
    setSave3Exclusions((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id); else n.add(id);
      return n;
    });
    if (hasResults && save3Active) {
      setTimeout(() => {
        runProgressiveCalc({ forSave3: true });
      }, 20);
    }
  }

  // Auto-recalculate when save3 is turned on and no cache exists
  useEffect(() => {
    if (save3Active && hasResults && Object.keys(save3ByYear).length < 3 && !calculating) {
      runProgressiveCalc({ forSave3: true });
    }
  }, [save3Active, hasResults, calculating, runProgressiveCalc]);

  const activeCount = appliances.filter((a) => !excludedIds.has(a.id)).length;

  return (
    <div className="min-h-screen relative" style={{ backgroundColor: 'var(--bg-base)' }}>
      {christmas && <ChristmasBackdrop />}
      {newYear && <NewYearBackdrop />}
      {/* Header */}
      <header className="app-header border-b backdrop-blur-sm sticky top-0 z-50" style={{ borderColor: 'var(--border-main)', backgroundColor: 'var(--bg-base)' }}>
        {christmas && <ChristmasLights />}
        {newYear && <NewYearLights />}
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="app-logo relative w-10 h-10 bg-gradient-to-br from-blue-500 to-blue-700 rounded-xl flex items-center justify-center shadow-lg shadow-blue-600/20">
              {christmas && <SantaHat />}
              {newYear && <PartyHat />}
              <svg className="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z"
                />
              </svg>
            </div>
            <div>
              <h1 className="app-title text-xl font-bold" style={{ color: 'var(--text-primary)' }}>Brads Handy Dandy Protection Calculator</h1>
              <p className="app-subtitle text-xs flex items-center gap-2" style={{ color: 'var(--text-muted)' }}>
                Warranty List Options 6.01
                {christmas && <ChristmasCountdown />}
              </p>
            </div>
          </div>

          {/* New Year's: the countdown, in the middle on wide screens */}
          {newYear && (
            <div className="hidden lg:flex flex-1 justify-center px-4 min-w-0">
              <NewYearClock />
            </div>
          )}

          <div className="flex items-center gap-2">
          {/* The seasonal theme chosen in settings, on or off */}
          <button
            onClick={() => setSeasonOn(!seasonOn)}
            className={`season-toggle p-2.5 rounded-xl transition-all duration-200 hover:scale-105 ${seasonOn ? 'season-toggle-on' : 'season-toggle-idle'}`}
            style={seasonOn ? undefined : { background: 'var(--bg-card-inner)', border: '1px solid var(--border-main)' }}
            title={seasonOn ? `Turn off the ${seasonTheme.label} theme` : `${seasonTheme.label} theme`}
            aria-pressed={seasonOn}
          >
            {!seasonOn && seasonTheme.key === 'christmas' && <ToggleLights />}
            {!seasonOn && seasonTheme.key === 'newyear' && <ToggleSparkles />}
            <span className="block w-5 h-5 text-[17px] leading-5 text-center" aria-hidden="true">{seasonTheme.icon}</span>
            <span className="sr-only">{seasonTheme.label} theme</span>
          </button>

          <button
            onClick={() => setSettingsOpen(true)}
            className="p-2.5 rounded-xl transition-all duration-200 hover:scale-105"
            style={{ background: 'var(--bg-card-inner)', border: '1px solid var(--border-main)', color: 'var(--text-muted)' }}
            title="Display settings"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
            </svg>
          </button>

          {/* Day/Night mode toggle */}
          <button
            onClick={() => setLightMode(!lightMode)}
            className="p-2.5 rounded-xl transition-all duration-200 hover:scale-105"
            style={{ background: 'var(--bg-card-inner)', border: '1px solid var(--border-main)' }}
            title={lightMode ? 'Switch to dark mode' : 'Switch to light mode'}
          >
            {lightMode ? (
              <svg className="w-5 h-5 text-amber-500" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M10 2a1 1 0 011 1v1a1 1 0 11-2 0V3a1 1 0 011-1zm4 8a4 4 0 11-8 0 4 4 0 018 0zm-.464 4.95l.707.707a1 1 0 001.414-1.414l-.707-.707a1 1 0 00-1.414 1.414zm2.12-10.607a1 1 0 010 1.414l-.706.707a1 1 0 11-1.414-1.414l.707-.707a1 1 0 011.414 0zM17 11a1 1 0 100-2h-1a1 1 0 100 2h1zm-7 4a1 1 0 011 1v1a1 1 0 11-2 0v-1a1 1 0 011-1zM5.05 6.464A1 1 0 106.465 5.05l-.708-.707a1 1 0 00-1.414 1.414l.707.707zm1.414 8.486l-.707.707a1 1 0 01-1.414-1.414l.707-.707a1 1 0 011.414 1.414zM4 11a1 1 0 100-2H3a1 1 0 000 2h1z" clipRule="evenodd" />
              </svg>
            ) : (
              <svg className="w-5 h-5 text-blue-300" fill="currentColor" viewBox="0 0 20 20">
                <path d="M17.293 13.293A8 8 0 016.707 2.707a8.001 8.001 0 1010.586 10.586z" />
              </svg>
            )}
          </button>
          </div>
        </div>
        {/* New Year's: the countdown on its own line on narrower screens */}
        {newYear && (
          <div className="lg:hidden flex justify-center pb-2 -mt-1 px-4">
            <NewYearCountdown />
          </div>
        )}
      </header>

      {settingsOpen && (
        <SettingsPanel
          settings={settings}
          onChange={updateSetting}
          onReset={resetSettings}
          onClose={() => setSettingsOpen(false)}
          essentialCount={essentialIds.size}
          seasonOn={seasonOn}
          onToggleSeason={() => setSeasonOn(!seasonOn)}
        />
      )}

      <main className="relative z-[1] max-w-7xl mx-auto px-6 py-8 space-y-6">
        {/* Input Section */}
        <div className="card">
          <div className="card-header flex items-center justify-between">
            <div className="flex items-center gap-3">
              <h2 className="text-lg font-semibold" style={{ color: 'var(--text-primary)' }}>Appliances</h2>
              {appliances.length > 0 && (
                <span className="bg-blue-500/20 text-blue-300 text-xs font-bold px-2.5 py-0.5 rounded-full">
                  {excludedIds.size > 0 ? `${activeCount}/${appliances.length}` : appliances.length}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => setInputMode('manual')}
                className={inputMode === 'manual' ? 'tab-button-active' : 'tab-button-inactive'}
              >
                <span className="flex items-center gap-1.5">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                  </svg>
                  Manual Entry
                </span>
              </button>
              <button
                onClick={() => setInputMode('upload')}
                className={inputMode === 'upload' ? 'tab-button-active' : 'tab-button-inactive'}
              >
                <span className="flex items-center gap-1.5">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                  </svg>
                  Read Document
                </span>
              </button>
              <button
                onClick={() => setInputMode('paste')}
                className={inputMode === 'paste' ? 'tab-button-active' : 'tab-button-inactive'}
              >
                <span className="flex items-center gap-1.5">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
                  </svg>
                  Paste Text
                </span>
              </button>

              {appliances.length > 0 && (
                <button onClick={clearAll} className="btn-danger text-xs ml-2">
                  Clear All
                </button>
              )}
            </div>
          </div>

          <div className="card-body space-y-6">
            {inputMode === 'manual' ? (
              <ApplianceForm onAdd={addAppliance} />
            ) : (
              <DocumentUpload
                key={inputMode}
                mode={inputMode === 'paste' ? 'paste' : 'file'}
                onParsedItems={addParsedItems}
              />
            )}

            <ApplianceList
              appliances={appliances}
              onRemove={removeAppliance}
              onUpdate={updateAppliance}
              excludedIds={excludedIds}
              onToggle={toggleAppliance}
              save3Active={save3Active}
              save3Exclusions={save3Exclusions}
              onToggle3={toggleSave3ForItem}
              essentialIds={essentialIds}
              onToggleEssential={toggleEssential}
              layout={settings.applianceLayout}
            />
          </div>
        </div>

        {/* Save 3% + Calculate */}
        <div className="flex flex-col items-center gap-4">
          {settings.homeMode !== 'simple' && (
          <div className="flex items-center gap-4">
            <label className="flex items-center gap-2.5 cursor-pointer select-none rounded-xl px-5 py-2.5 hover:opacity-80 transition-all" style={{ background: 'var(--bg-card)', border: '1px solid var(--border-main)' }}>
              <input
                type="checkbox"
                checked={save3Active}
                onChange={toggleSave3}
                className="w-4 h-4 rounded border-slate-600 text-amber-500 focus:ring-amber-500/50 bg-slate-700 cursor-pointer accent-amber-500"
              />
              <span className={`text-sm font-medium ${save3Active ? 'text-amber-400' : ''}`} style={!save3Active ? { color: 'var(--text-muted)' } : {}}>
                Save 3%
              </span>
              {save3Active && (
                <span className="text-[10px] bg-amber-500/20 text-amber-300 border border-amber-500/30 px-2 py-0.5 rounded-full font-bold">
                  ON
                </span>
              )}
              {precomputing && !save3Active && (
                <div className="w-3 h-3 border-2 border-amber-400/30 border-t-amber-400 rounded-full animate-spin" title="Pre-generating 3% results..." />
              )}
            </label>
          </div>
          )}

          <button
            onClick={handleCalculate}
            disabled={activeCount === 0 || calculating}
            className="btn-primary text-lg px-10 py-4 flex items-center gap-3"
          >
            {calculating ? (
              <>
                <div className="w-6 h-6 border-[3px] border-white/30 border-t-white rounded-full animate-spin" />
                Calculating...
              </>
            ) : (
              <>
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 7h6m0 10v-3m-3 3h.01M9 17h.01M9 14h.01M12 14h.01M15 11h.01M12 11h.01M9 11h.01M7 21h10a2 2 0 002-2V5a2 2 0 00-2-2H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
                </svg>
                Calculate All Plans
              </>
            )}
          </button>
        </div>

        {/* Results */}
        {allResults && (
          <div className="card">
            <div className="card-body">
              <ResultsPanel
                allResults={allResults}
                activeYear={activeYear}
                onYearChange={setActiveYear}
                appliances={appliances.filter((a) => !excludedIds.has(a.id))}
                save3Active={save3Active}
                calculating={calculating}
                excludedIds={excludedIds}
                allAppliances={appliances}
                settings={settings}
                essentialIds={essentialIds}
                onToggleEssential={toggleEssential}
              />
            </div>
          </div>
        )}
      </main>

      {christmas && <WinterScene />}
      {newYear && <NewYearScene />}

      <footer className="app-footer relative z-[1] border-t mt-12 py-6" style={{ borderColor: 'var(--border-main)' }}>
        <p className="text-center text-sm" style={{ color: 'var(--text-faint)' }}>Brads Handy Dandy Protection Calculator — Warranty List Options 6.01</p>
      </footer>
    </div>
  );
}
