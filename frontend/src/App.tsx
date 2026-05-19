import React, { useCallback, useEffect, useRef, useState } from 'react'
import './App.css'

type DocKind = 'aadhar' | 'pan' | 'driving_license'
type Stage = 'upload' | 'analyzing' | 'results' | 'cross_verify' | 'done'
type TabKey = 'name' | 'dob' | 'address'
type NavTab = 'extract' | 'reports'

type DocSlot = {
  kind: DocKind
  label: string
  file: File | null
  previewUrl: string | null
}

type DocValue = {
  raw: string
  normalized?: string
  mismatch?: boolean
}

type FieldData = {
  status: 'verified' | 'discrepancy'
  confidence?: number
  insight: string
  values: Record<DocKind, DocValue>
}

const FIGMA = {
  uploadIcon: '/upload-icon.svg',
  placeholderDoc: 'https://www.figma.com/api/mcp/asset/9b7019df-4afb-46d9-aec6-aa7862d900eb',
  aadhar: 'https://www.figma.com/api/mcp/asset/4bcad038-6461-4309-8f3b-e8ddf08698d1',
  pan: 'https://www.figma.com/api/mcp/asset/d746c2f5-3533-4947-a263-5556eece4658',
  drivingLicense: 'https://www.figma.com/api/mcp/asset/1137c285-23cf-4c36-b69f-5f0db5690749',
}

const DOC_LABELS: Record<DocKind, string> = {
  aadhar: 'AADHAAR',
  pan: 'PAN',
  driving_license: 'DRIVING LIC.',
}

const TABS: { key: TabKey; label: string }[] = [
  { key: 'name', label: 'Name' },
  { key: 'dob', label: 'Date of Birth' },
  { key: 'address', label: 'Address' },
]

const FIELD_DATA: Record<TabKey, FieldData> = {
  name: {
    status: 'verified',
    confidence: 94,
    insight:
      'Abbreviation pattern detected (M Z → Modan Zehan). Driving Licence omits surname. All 3 documents normalize to the same identity.',
    values: {
      aadhar: { raw: 'Modan Zehan Jahidhusen' },
      pan: { raw: 'M Z JAHIDHUSEN', normalized: 'Modan Zehan Jahidhusen' },
      driving_license: { raw: 'Modan Zehan', normalized: 'Modan Zehan Jahidhusen' },
    },
  },
  dob: {
    status: 'verified',
    confidence: 100,
    insight:
      'Date format varies across documents (DD/MM/YYYY vs DD-MM-YYYY), but all resolve to the same date — 15 March 2001.',
    values: {
      aadhar: { raw: '15/03/2001', normalized: '15 Mar 2001' },
      pan: { raw: '15-03-2001', normalized: '15 Mar 2001' },
      driving_license: { raw: '15/03/2001', normalized: '15 Mar 2001' },
    },
  },
  address: {
    status: 'discrepancy',
    insight:
      'Flat number mismatch — Aadhaar & Driving Licence show "703" but PAN shows "704". Manual review required before approval.',
    values: {
      aadhar: { raw: '703 Sunflower Enclave, Sarkhej, Ahmedabad' },
      pan: { raw: '704 Sunflower Enclave, Sarkhej, Ahmedabad', mismatch: true },
      driving_license: {
        raw: '703 Sunflower Enclave flat, Sarkhej, Ahmedabad 382210',
        normalized: '703 Sunflower Enclave, Sarkhej, Ahmedabad',
      },
    },
  },
}

const DOC_ID: Record<DocKind, string> = {
  aadhar: 'XXXX XXXX 4821',
  pan: 'ABCDE1234F',
  driving_license: 'KL01-2019-5000',
}

function createInitialSlots(): DocSlot[] {
  return [
    { kind: 'aadhar', label: 'Aadhar', file: null, previewUrl: null },
    { kind: 'pan', label: 'PAN', file: null, previewUrl: null },
    { kind: 'driving_license', label: 'Driving License', file: null, previewUrl: null },
  ]
}

function kindFallback(kind: DocKind): string {
  if (kind === 'aadhar') return FIGMA.aadhar
  if (kind === 'pan') return FIGMA.pan
  return FIGMA.drivingLicense
}

function nextEmptyIndex(slots: DocSlot[]): number | null {
  const idx = slots.findIndex((s) => !s.file)
  return idx === -1 ? null : idx
}

function App() {
  const [navTab, setNavTab] = useState<NavTab>('extract')
  const [slots, setSlots] = useState<DocSlot[]>(() => createInitialSlots())
  const [stage, setStage] = useState<Stage>('upload')
  const [activeAnalyzeIndex, setActiveAnalyzeIndex] = useState<number>(0)
  const [crossVerifyProgress, setCrossVerifyProgress] = useState<number>(0)
  const [dragActive, setDragActive] = useState(false)
  const inputRef = useRef<HTMLInputElement | null>(null)

  const allUploaded = slots.every((s) => !!s.file)

  useEffect(() => {
    if (stage !== 'upload') return
    if (!allUploaded) return
    setStage('analyzing')
    setActiveAnalyzeIndex(0)
  }, [allUploaded, stage])

  useEffect(() => {
    if (stage !== 'analyzing') return
    const t = window.setTimeout(() => {
      setActiveAnalyzeIndex((i) => {
        const next = i + 1
        if (next >= slots.length) {
          setStage('results')
          return i
        }
        return next
      })
    }, 2600)
    return () => window.clearTimeout(t)
  }, [stage, activeAnalyzeIndex, slots.length])

  useEffect(() => {
    if (stage !== 'results') return
    const t = window.setTimeout(() => {
      setStage('cross_verify')
      setCrossVerifyProgress(0)
    }, 650)
    return () => window.clearTimeout(t)
  }, [stage])

  useEffect(() => {
    if (stage !== 'cross_verify') return
    const startedAt = Date.now()
    const durationMs = 4200
    const raf = () => {
      const elapsed = Date.now() - startedAt
      const p = Math.min(1, elapsed / durationMs)
      setCrossVerifyProgress(p)
      if (p >= 1) {
        setStage('done')
        return
      }
      requestAnimationFrame(raf)
    }
    const id = requestAnimationFrame(raf)
    return () => cancelAnimationFrame(id)
  }, [stage])

  useEffect(() => {
    return () => {
      for (const s of slots) {
        if (s.previewUrl) URL.revokeObjectURL(s.previewUrl)
      }
    }
  }, [slots])

  const acceptFiles = useCallback((files: File[]) => {
    const images = files.filter((f) => f.type.startsWith('image/'))
    if (images.length === 0) return
    setSlots((prev) => {
      const next = prev.map((s) => ({ ...s }))
      let cursor = nextEmptyIndex(next)
      for (const file of images) {
        if (cursor === null) break
        const existing = next[cursor]
        if (existing.previewUrl) URL.revokeObjectURL(existing.previewUrl)
        next[cursor] = { ...existing, file, previewUrl: URL.createObjectURL(file) }
        cursor = nextEmptyIndex(next)
      }
      return next
    })
  }, [])

  const reset = useCallback(() => {
    setSlots((prev) => {
      for (const s of prev) {
        if (s.previewUrl) URL.revokeObjectURL(s.previewUrl)
      }
      return createInitialSlots()
    })
    setStage('upload')
    setActiveAnalyzeIndex(0)
    setCrossVerifyProgress(0)
  }, [])

  const onDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault()
      if (stage !== 'upload') return
      setDragActive(false)
      acceptFiles(Array.from(e.dataTransfer.files))
    },
    [stage, acceptFiles],
  )

  const onDragOver = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault()
      if (stage !== 'upload') return
      setDragActive(true)
    },
    [stage],
  )

  const onDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    setDragActive(false)
  }, [])

  const onChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      if (stage !== 'upload') return
      acceptFiles(Array.from(e.target.files ?? []))
      e.target.value = ''
    },
    [stage, acceptFiles],
  )

  const centerDoc = stage === 'upload' ? null : slots[Math.min(activeAnalyzeIndex, slots.length - 1)]
  const centerDocSrc = centerDoc ? centerDoc.previewUrl ?? kindFallback(centerDoc.kind) : null
  const rightDocs = stage === 'analyzing' ? slots.filter((_, idx) => idx > activeAnalyzeIndex) : []

  const scannerVisible = stage === 'analyzing' || stage === 'results'
  const scannerExiting = stage === 'results'

  return (
    <div className="page">
      <LeftNav activeTab={navTab} onTabChange={setNavTab} stage={stage} onReset={reset} />

      <main className="main">
        {navTab === 'reports' ? (
          <div className="comingSoonView">
            <svg className="comingSoonIcon" width="52" height="52" viewBox="0 0 52 52" fill="none">
              <rect x="4" y="34" width="9" height="14" rx="2.5" fill="#c7cfe8" />
              <rect x="21" y="22" width="9" height="26" rx="2.5" fill="#b0baea" />
              <rect x="38" y="10" width="9" height="38" rx="2.5" fill="#9aaae2" />
            </svg>
            <p className="comingSoonTitle">Coming Soon</p>
            <p className="comingSoonSub">Reports &amp; Audits will be available in an upcoming release.</p>
          </div>
        ) : (
          <div
            className={`canvas ${stage === 'upload' && dragActive ? 'canvas--drag' : ''}`}
            onDrop={stage === 'upload' ? onDrop : undefined}
            onDragOver={stage === 'upload' ? onDragOver : undefined}
            onDragLeave={stage === 'upload' ? onDragLeave : undefined}
          >
            <input ref={inputRef} className="dropInput" type="file" accept="image/*" multiple onChange={onChange} />

            {stage === 'upload' ? (
              <div className="uploadContent">
                <div className="idleMark" aria-hidden="true">
                  <img src={FIGMA.placeholderDoc} alt="" />
                </div>
                <div className="uploadControls">
                  <button type="button" className="uploadBtn" onClick={() => inputRef.current?.click()}>
                    <img src={FIGMA.uploadIcon} className="uploadBtnIcon" alt="" />
                    Upload Documents
                  </button>
                  <div className="uploadHint">
                    <span className="dropHintLabel">Required documents</span>
                    <div className="dropPills">
                      {slots.map((s) => (
                        <div key={s.kind} className={s.file ? 'docPill docPill--done' : 'docPill'}>
                          {s.label}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <>
                {(stage === 'analyzing' || stage === 'results') && (
                  <div className="analyzeContent">
                    <div className="analyzeStage">
                      {scannerVisible && (
                        <div className={`scanner ${scannerExiting ? 'scanner--exit' : ''}`}>
                          <div className="scannerDoc">
                            {centerDocSrc ? (
                              <div key={activeAnalyzeIndex} className="scannerDocInner">
                                <img src={centerDocSrc} alt="" />
                              </div>
                            ) : null}
                          </div>
                          <div className={stage === 'analyzing' ? 'scanLine scanLine--active' : 'scanLine'} />
                        </div>
                      )}

                      {rightDocs.length > 0 && (
                        <div className="rightStrip" aria-hidden="true">
                          {rightDocs.slice(0, 2).map((d) => (
                            <div key={d.kind} className="rightThumb">
                              <img src={d.previewUrl ?? kindFallback(d.kind)} alt="" />
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {stage === 'analyzing' && (
                      <div className="analyzeTray" aria-hidden="true">
                        {slots.map((s, idx) => (
                          <AnalyzeCard
                            key={s.kind}
                            doc={s}
                            state={idx < activeAnalyzeIndex ? 'done' : idx === activeAnalyzeIndex ? 'active' : 'pending'}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {(stage === 'cross_verify' || stage === 'done') && (
                  <CrossVerifyPanel
                    slots={slots}
                    stage={stage}
                    crossVerifyProgress={crossVerifyProgress}
                  />
                )}

                {stage === 'done' && (
                  <button type="button" className="resetFab" onClick={reset}>
                    Reset
                  </button>
                )}
              </>
            )}
          </div>
        )}
      </main>
    </div>
  )
}

export default App

// ─── LeftNav ──────────────────────────────────────────────────────────────────

function LeftNav({
  activeTab,
  onTabChange,
  stage,
  onReset,
}: {
  activeTab: NavTab
  onTabChange: (t: NavTab) => void
  stage: Stage
  onReset: () => void
}) {
  return (
    <nav className="leftNav">
      <div className="leftNavBrand">
        <svg width="28" height="28" viewBox="0 0 28 28" fill="none" className="leftNavLogoMark">
          <rect x="2" y="2" width="11" height="11" rx="3" fill="#4a68f0" />
          <rect x="15" y="2" width="11" height="11" rx="3" fill="#4a68f0" fillOpacity="0.45" />
          <rect x="2" y="15" width="11" height="11" rx="3" fill="#4a68f0" fillOpacity="0.45" />
          <rect x="15" y="15" width="11" height="11" rx="3" fill="#4a68f0" fillOpacity="0.2" />
        </svg>
        <span className="leftNavBrandName">Docusense</span>
      </div>

      <div className="leftNavSection">
        <span className="leftNavSectionLabel">Workspace</span>
        <div className="leftNavItems">
          <button
            type="button"
            className={`leftNavItem ${activeTab === 'extract' ? 'leftNavItem--active' : ''}`}
            onClick={() => onTabChange('extract')}
          >
            <svg className="leftNavIcon" width="18" height="18" viewBox="0 0 18 18" fill="none">
              <path
                d="M4 2.5h6.5l4 4V15a.5.5 0 01-.5.5H4a.5.5 0 01-.5-.5V3a.5.5 0 01.5-.5z"
                stroke="currentColor"
                strokeWidth="1.4"
                strokeLinejoin="round"
              />
              <path d="M10.5 2.5V6.5h4" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
              <path d="M6 9.5h6M6 12h4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
            </svg>
            <span className="leftNavItemLabel">Extract &amp; Cross Verify</span>
          </button>

          <button
            type="button"
            className={`leftNavItem ${activeTab === 'reports' ? 'leftNavItem--active' : ''}`}
            onClick={() => onTabChange('reports')}
          >
            <svg className="leftNavIcon" width="18" height="18" viewBox="0 0 18 18" fill="none">
              <rect x="2" y="11" width="3.5" height="5" rx="1" fill="currentColor" fillOpacity="0.55" />
              <rect x="7.25" y="7" width="3.5" height="9" rx="1" fill="currentColor" fillOpacity="0.75" />
              <rect x="12.5" y="3" width="3.5" height="13" rx="1" fill="currentColor" />
            </svg>
            <span className="leftNavItemLabel">Reports &amp; Audits</span>
          </button>
        </div>
      </div>

      {stage !== 'upload' && activeTab === 'extract' && (
        <div className="leftNavFooter">
          <button type="button" className="leftNavReset" onClick={onReset}>
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
              <path
                d="M2 7a5 5 0 105-5H5M5 2L3 4l2 2"
                stroke="currentColor"
                strokeWidth="1.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            Start Over
          </button>
        </div>
      )}
    </nav>
  )
}

// ─── AnalyzeCard ─────────────────────────────────────────────────────────────

function AnalyzeCard({ doc, state }: { doc: DocSlot; state: 'pending' | 'active' | 'done' }) {
  const imgSrc = doc.previewUrl ?? kindFallback(doc.kind)
  return (
    <div className={['aCard', `aCard--${state}`].join(' ')}>
      <div className="aThumbWrap">
        <img src={imgSrc} alt="" />
      </div>
      <div className="aSkeleton">
        {state === 'done' ? (
          <div className="aCardData">
            <div className="aCardRow">
              <span className="aCardLabel">Name</span>
              <span className="aCardVal">Modan Zehan</span>
            </div>
            <div className="aCardRow">
              <span className="aCardLabel">Age</span>
              <span className="aCardVal">24</span>
            </div>
            <div className="aCardRow">
              <span className="aCardLabel">ID</span>
              <span className="aCardVal">{DOC_ID[doc.kind]}</span>
            </div>
          </div>
        ) : (
          <>
            <div className="skLine skLine--w1" />
            <div className="skLine skLine--w2" />
            <div className="skLine skLine--w1" />
            <div className="skLine skLine--w3" />
          </>
        )}
      </div>
    </div>
  )
}

const STATUS_MESSAGES: Record<TabKey, string[]> = {
  name:    ['Verifying name across documents…', 'Normalising abbreviations…', 'Checking name consistency…'],
  dob:     ['Cross-checking date of birth…',   'Parsing date formats…',       'Confirming date match…'],
  address: ['Comparing address records…',      'Detecting field differences…', 'Flagging discrepancies…'],
}

// ─── CrossVerifyPanel ─────────────────────────────────────────────────────────

function CrossVerifyPanel({
  slots,
  stage,
  crossVerifyProgress,
}: {
  slots: DocSlot[]
  stage: Stage
  crossVerifyProgress: number
}) {
  const isDone = stage === 'done'

  const activeField: TabKey =
    crossVerifyProgress < 0.35 ? 'name' : crossVerifyProgress < 0.68 ? 'dob' : 'address'

  const fieldDone: Record<TabKey, boolean> = {
    name: isDone || crossVerifyProgress >= 0.35,
    dob: isDone || crossVerifyProgress >= 0.68,
    address: isDone,
  }

  const insightField: TabKey = isDone ? 'address' : activeField

  return (
    <div className="cvPanel">
      <div className="cvTable">

        {/* ── Header: doc thumbnails ── */}
        <div className="cvRow cvRow--header">
          <div className="cvCell cvCell--corner">
            <span className="cvCornerLabel">Extracted fields</span>
          </div>
          {slots.map((slot) => (
            <div key={slot.kind} className="cvCell cvCell--docHeader">
              <div className="cvDocThumb">
                <img src={slot.previewUrl ?? kindFallback(slot.kind)} alt="" />
              </div>
              <span className="cvDocLabel">{DOC_LABELS[slot.kind]}</span>
            </div>
          ))}
        </div>

        {/* ── Field rows ── */}
        {TABS.map(({ key, label }) => {
          const field = FIELD_DATA[key]
          const isActive = activeField === key && stage === 'cross_verify'
          const isComplete = fieldDone[key]

          return (
            <div key={key} className={['cvRow', isActive ? 'cvRow--active' : ''].join(' ')}>
              <div className="cvCell cvCell--fieldLabel">
                <span className="cvFieldName">{label}</span>
                {isComplete && (
                  <span className={`cvBadge cvBadge--${field.status === 'verified' ? 'ok' : 'warn'}`}>
                    {field.status === 'verified'
                      ? `Verified${field.confidence ? ` (${field.confidence}%)` : ''}`
                      : 'Discrepancy Found'}
                  </span>
                )}
              </div>
              {slots.map((slot) => {
                const val = field.values[slot.kind]
                return (
                  <div
                    key={slot.kind}
                    className={['cvCell', 'cvCell--data', val.mismatch ? 'cvCell--mismatch' : ''].join(' ')}
                  >
                    <span className="cvRaw">{val.raw}</span>
                    {val.normalized && <span className="cvNorm">→ {val.normalized}</span>}
                  </div>
                )
              })}
            </div>
          )
        })}

        {/* ── Insight footer ── */}
        <div className="cvInsightRow">
          <div className="cvCell cvCell--corner" />
          <div className="cvInsightCell">
            <span className="cvInsightBulb">💡</span>
            <span className="cvInsightText">{FIELD_DATA[insightField].insight}</span>
          </div>
        </div>

      </div>

      {stage === 'cross_verify' && (
        <div className="cvStatusLine">
          <span key={activeField} className="cvStatusText">
            {STATUS_MESSAGES[activeField][0]}
          </span>
        </div>
      )}
    </div>
  )
}
