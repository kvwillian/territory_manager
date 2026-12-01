import {
  AlertTriangle,
  CalendarDays,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Download,
  Eye,
  FileJson,
  FileText,
  History,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { addDays, isoFromDate } from '../../../domain/dates'
import {
  buildTerritoryHistoryCsv,
  buildTerritoryHistoryTxt,
} from '../historyExportCsv'
import {
  buildTerritoryTimeline,
  formatFullDateBr,
  formatShortDayMonth,
  periodTypeLabel,
  weekdayKeyFromIso,
  weekdayLabelLong,
  weekdayLabelShort,
} from '../status'
import { useTerritories } from '../store'
import type {
  ConductorOption,
  DeparturePeriodType,
  MeetingLocationRecord,
  TerritoryAssignmentRecord,
  TerritoryRecord,
  TerritorySegmentRecord,
  WorkSessionRecord,
} from '../types'
import { buildTerritoryWhatsappMessage } from '../whatsapp'
import { HistoryImportModal } from './HistoryImportModal'
import { DeparturePeriodBadge } from './SharedPieces'

type PeriodPreset = '15d' | '30d' | '60d' | '90d' | 'all' | 'custom'

export function TerritoryHistoryTab({
  initialLocationFilter = '',
  initialTerritoryFilter = '',
  onOpenDateInPlanner,
}: {
  initialLocationFilter?: string
  initialTerritoryFilter?: string
  onOpenDateInPlanner?: (isoDate: string) => void
}) {
  const {
    canManage,
    regions,
    locations,
    conductorOptions,
    territories,
    segments,
    assignments,
    workSessions,
    resolveConductors,
    recordTerritoryExecution,
    markAssignmentFeedback,
    deleteAssignment,
    deleteWorkSession,
    clearHistory,
  } = useTerritories()

  const [historyView, setHistoryView] = useState<
    'confirmed' | 'assignments' | 'feedback'
  >('confirmed')
  const [feedbackFilter, setFeedbackFilter] = useState<'pending' | 'all'>('pending')
  const [execOutcomeByKey, setExecOutcomeByKey] = useState<
    Record<string, 'completed' | 'partial' | 'skipped'>
  >({})
  const [execDoneByKey, setExecDoneByKey] = useState<Record<string, string[]>>({})
  const [execPartialByKey, setExecPartialByKey] = useState<Record<string, boolean>>({})
  const [execCommentByKey, setExecCommentByKey] = useState<Record<string, string>>({})
  const [savingAssignmentId, setSavingAssignmentId] = useState<string | null>(null)
  const [feedbackBannerMsg, setFeedbackBannerMsg] = useState('')
  const [feedbackErrorMsg, setFeedbackErrorMsg] = useState('')
  const [periodPreset, setPeriodPreset] = useState<PeriodPreset>('30d')
  const [customFrom, setCustomFrom] = useState('')
  const [customTo, setCustomTo] = useState('')
  const [locationFilter, setLocationFilter] = useState(initialLocationFilter)
  const [conductorFilter, setConductorFilter] = useState('')
  const [regionFilter, setRegionFilter] = useState('')
  const [territoryFilter, setTerritoryFilter] = useState('')
  const [selectedEntryId, setSelectedEntryId] = useState<string | null>(null)
  const [importModalOpen, setImportModalOpen] = useState(false)
  const [manualModalOpen, setManualModalOpen] = useState(false)
  const [clearModalOpen, setClearModalOpen] = useState(false)
  const [clearWorkSessionsChecked, setClearWorkSessionsChecked] = useState(true)
  const [clearAssignmentsChecked, setClearAssignmentsChecked] = useState(false)
  const [resetSegmentsChecked, setResetSegmentsChecked] = useState(true)
  const [clearingBusy, setClearingBusy] = useState(false)
  const [clearBannerMsg, setClearBannerMsg] = useState('')
  const [clearErrorMsg, setClearErrorMsg] = useState('')

  useEffect(() => {
    if (initialLocationFilter) {
      setLocationFilter(initialLocationFilter)
    }
  }, [initialLocationFilter])

  useEffect(() => {
    if (initialTerritoryFilter) {
      setTerritoryFilter(initialTerritoryFilter)
      setPeriodPreset('all')
      setHistoryView('confirmed')
    }
  }, [initialTerritoryFilter])

  const todayIso = useMemo(() => isoFromDate(new Date()), [])

  const territoriesById = useMemo(
    () => new Map(territories.map((t) => [t.id, t])),
    [territories],
  )

  const assignmentsById = useMemo(
    () => new Map(assignments.map((a) => [a.id, a])),
    [assignments],
  )

  const segmentsById = useMemo(
    () => new Map(segments.map((s) => [s.id, s])),
    [segments],
  )

  const workSessionsById = useMemo(
    () => new Map(workSessions.map((ws) => [ws.id, ws])),
    [workSessions],
  )

  const allHistory = useMemo(
    () =>
      buildTerritoryTimeline({
        assignments,
        workSessions,
        territoriesById,
      }),
    [assignments, workSessions, territoriesById],
  )

  // If all entries are older than 30 days (e.g. historical dataset), auto-widen nicely when initial load has 0 in 30d
  useEffect(() => {
    if (periodPreset === '30d' && allHistory.length > 0) {
      const minIso = addDays(todayIso, -30)
      const hasRecent = allHistory.some((h) => h.isoDate >= minIso)
      if (!hasRecent) {
        setPeriodPreset('all')
      }
    }
  }, [allHistory, periodPreset, todayIso])

  const uniqueLocations = useMemo(() => {
    const set = new Set<string>()
    for (const h of allHistory) {
      if (h.locationName.trim()) set.add(h.locationName.trim())
    }
    return [...set].sort((a, b) => a.localeCompare(b, 'pt-BR'))
  }, [allHistory])

  const uniqueConductors = useMemo(() => {
    const set = new Set<string>()
    for (const h of allHistory) {
      for (const name of h.conductorNames) {
        if (name.trim()) set.add(name.trim())
      }
    }
    return [...set].sort((a, b) => a.localeCompare(b, 'pt-BR'))
  }, [allHistory])

  const filteredTerritoriesForDropdown = useMemo(() => {
    return territories.filter((t) => !regionFilter || t.regionName === regionFilter)
  }, [territories, regionFilter])

  const filteredRows = useMemo(() => {
    let minIso = ''
    let maxIso = ''
    if (periodPreset === '15d') minIso = addDays(todayIso, -15)
    else if (periodPreset === '30d') minIso = addDays(todayIso, -30)
    else if (periodPreset === '60d') minIso = addDays(todayIso, -60)
    else if (periodPreset === '90d') minIso = addDays(todayIso, -90)
    else if (periodPreset === 'custom') {
      minIso = customFrom
      maxIso = customTo
    }

    return allHistory.filter((entry) => {
      if (minIso && entry.isoDate < minIso) return false
      if (maxIso && entry.isoDate > maxIso) return false
      if (locationFilter && entry.locationName !== locationFilter) return false
      if (
        conductorFilter &&
        !entry.conductorNames.some((n) => n.toLowerCase() === conductorFilter.toLowerCase())
      ) {
        return false
      }
      if (regionFilter) {
        const matchesRegion = entry.territoryIds.some((tid) => {
          const live = territoriesById.get(tid)
          if (live?.regionName === regionFilter) return true
          const assignment = assignmentsById.get(entry.id)
          const snap = assignment?.territorySnapshots.find((s) => s.id === tid)
          return snap?.regionName === regionFilter
        })
        if (!matchesRegion) return false
      }
      if (territoryFilter) {
        if (!entry.territoryIds.includes(territoryFilter)) return false
      }
      return true
    })
  }, [
    allHistory,
    periodPreset,
    todayIso,
    customFrom,
    customTo,
    locationFilter,
    conductorFilter,
    regionFilter,
    territoryFilter,
    territoriesById,
    assignmentsById,
  ])

  const confirmedRows = useMemo(
    () => filteredRows.filter((entry) => entry.kind === 'workSession'),
    [filteredRows],
  )

  const assignmentRows = useMemo(
    () => filteredRows.filter((entry) => entry.kind === 'assignment'),
    [filteredRows],
  )

  const visibleRows = historyView === 'assignments' ? assignmentRows : confirmedRows

  const hasActiveFilters =
    Boolean(locationFilter) ||
    Boolean(conductorFilter) ||
    Boolean(regionFilter) ||
    Boolean(territoryFilter) ||
    periodPreset === 'custom'

  const selectedEntry = selectedEntryId
    ? (allHistory.find((e) => e.id === selectedEntryId) ?? null)
    : null
  const selectedAssignment: TerritoryAssignmentRecord | null =
    selectedEntry && selectedEntry.kind === 'assignment'
      ? (assignmentsById.get(selectedEntry.id) ?? null)
      : null

  async function handleConfirmClearHistory() {
    setClearingBusy(true)
    setClearErrorMsg('')
    try {
      const res = await clearHistory({
        clearWorkSessions: clearWorkSessionsChecked,
        clearAssignments: clearAssignmentsChecked,
        resetSegments: resetSegmentsChecked,
      })
      setClearModalOpen(false)
      setSelectedEntryId(null)
      setClearBannerMsg(
        `Histórico limpo com sucesso: ${res.deletedCount} registro(s) removido(s)${
          res.segmentsResetCount > 0
            ? ` e ${res.segmentsResetCount} segmento(s) redefinido(s)`
            : ''
        }.`,
      )
      setTimeout(() => setClearBannerMsg(''), 5000)
    } catch (err) {
      setClearErrorMsg(
        err instanceof Error && err.message
          ? err.message
          : 'Não foi possível limpar o histórico.',
      )
    } finally {
      setClearingBusy(false)
    }
  }

  async function handleDeleteEntry(entry: {
    id: string
    kind: 'assignment' | 'workSession'
    workSessionIds?: string[]
    isoDate: string
  }) {
    const label = entry.kind === 'workSession' ? 'execução confirmada' : 'designação'
    if (
      typeof window !== 'undefined' &&
      !window.confirm(`Deseja excluir esta ${label} de ${formatShortDayMonth(entry.isoDate)}?`)
    ) {
      return
    }
    setFeedbackErrorMsg('')
    try {
      if (entry.kind === 'workSession') {
        const ids =
          entry.workSessionIds && entry.workSessionIds.length > 0
            ? entry.workSessionIds
            : [entry.id.replace(/^ws-/, '')]
        for (const wsId of ids) {
          await deleteWorkSession(wsId)
        }
      } else {
        await deleteAssignment(entry.id)
      }
      if (selectedEntryId === entry.id) {
        setSelectedEntryId(null)
      }
      setFeedbackBannerMsg('Registro excluído do histórico.')
    } catch (err) {
      setFeedbackErrorMsg(
        err instanceof Error && err.message
          ? err.message
          : 'Não foi possível excluir o registro.',
      )
    }
  }

  function handleExportCsv() {
    const csv = buildTerritoryHistoryCsv({
      entries: visibleRows,
      territoriesById,
      segmentsById,
      assignmentsById,
      workSessionsById,
    })
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `historico_territorios_${todayIso}.csv`
    link.click()
    URL.revokeObjectURL(url)
  }

  function handleExportTxt() {
    const txt = buildTerritoryHistoryTxt({
      entries: visibleRows,
      territoriesById,
      segmentsById,
      assignmentsById,
      workSessionsById,
    })
    const blob = new Blob([txt], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `historico_territorios_${todayIso}.txt`
    link.click()
    URL.revokeObjectURL(url)
  }

  function feedbackKey(assignmentId: string, territoryId: string) {
    return `${assignmentId}::${territoryId}`
  }

  const finalizedAssignments = useMemo(() => {
    const sessionsByDateTerritory = new Set(
      workSessions.map((ws) => `${ws.isoDate}::${ws.territoryId}`),
    )
    return assignments
      .filter((a) => a.status === 'assigned' && a.territoryIds.length > 0)
      .map((a) => {
        const skippedSet = new Set(a.skippedTerritoryIds ?? [])
        const pendingCount = a.territoryIds.filter(
          (tid) =>
            !sessionsByDateTerritory.has(`${a.isoDate}::${tid}`) &&
            !skippedSet.has(tid),
        ).length
        return {
          assignment: a,
          hasPending: !a.feedbackConfirmed && pendingCount > 0,
          pendingCount,
        }
      })
      .sort((a, b) => {
        if (a.assignment.isoDate !== b.assignment.isoDate) {
          return b.assignment.isoDate.localeCompare(a.assignment.isoDate)
        }
        return b.assignment.startTime.localeCompare(a.assignment.startTime)
      })
  }, [assignments, workSessions])

  const pendingFeedbackCount = useMemo(
    () => finalizedAssignments.filter((item) => item.hasPending).length,
    [finalizedAssignments],
  )

  const visibleFeedbackAssignments = useMemo(
    () =>
      feedbackFilter === 'pending'
        ? finalizedAssignments.filter((item) => item.hasPending)
        : finalizedAssignments,
    [finalizedAssignments, feedbackFilter],
  )

  const workSessionByDateTerritory = useMemo(() => {
    const map = new Map<string, (typeof workSessions)[number]>()
    for (const ws of workSessions) {
      map.set(`${ws.isoDate}::${ws.territoryId}`, ws)
    }
    return map
  }, [workSessions])

  function getAssignedSegmentIds(
    assignment: TerritoryAssignmentRecord,
    territoryId: string,
  ) {
    const terrSegments = segments.filter((s) => s.territoryId === territoryId)
    const assigned = assignment.assignedSegmentsByTerritory?.[territoryId]
    if (assigned && assigned.length > 0) return assigned
    return terrSegments.map((s) => s.id)
  }

  async function handleConfirmDepartureFeedback(assignment: TerritoryAssignmentRecord) {
    const resolved = resolveConductors(assignment.conductorNames)
    setSavingAssignmentId(assignment.id)
    setFeedbackErrorMsg('')
    let savedCount = 0
    const skippedIds: string[] = []
    try {
      for (const tid of assignment.territoryIds) {
        const territory = territoriesById.get(tid)
        if (!territory) continue
        const key = feedbackKey(assignment.id, territory.id)
        const existingSession = workSessionByDateTerritory.get(
          `${assignment.isoDate}::${territory.id}`,
        )
        const wasSkipped = (assignment.skippedTerritoryIds ?? []).includes(territory.id)
        const defaultOutcome: 'completed' | 'partial' | 'skipped' = wasSkipped
          ? 'skipped'
          : existingSession?.completionState === 'partial'
            ? 'partial'
            : 'completed'
        const outcome = execOutcomeByKey[key] ?? defaultOutcome
        if (outcome === 'skipped') {
          skippedIds.push(territory.id)
          continue
        }

        const terrSegments = segments.filter((s) => s.territoryId === territory.id)
        const assignedIds = getAssignedSegmentIds(assignment, territory.id)

        const doneIds =
          outcome === 'completed'
            ? assignedIds
            : execDoneByKey[key] ??
              (existingSession ? existingSession.segmentsWorked : assignedIds)

        const doneSet = new Set(doneIds)
        const pendingIds = terrSegments
          .filter((s) => !doneSet.has(s.id) && !doneSet.has(s.description))
          .map((s) => s.id)

        const isPartialFlag =
          outcome === 'partial' &&
          (execPartialByKey[key] ?? existingSession?.completionState === 'partial')
        const completionState =
          outcome === 'partial' && (isPartialFlag || pendingIds.length > 0 || terrSegments.length === 0)
            ? 'partial'
            : pendingIds.length > 0 && terrSegments.length === 0
              ? 'partial'
              : pendingIds.length > 0 && terrSegments.length > 0
                ? 'partial'
                : 'completed'

        const comment = (execCommentByKey[key] ?? existingSession?.notes ?? '').trim()
        const workedSegLabels = doneIds
          .map((id) => segmentsById.get(id)?.description ?? id)
          .filter(Boolean)
        const territoryCodeRaw =
          terrSegments.length > 0 && workedSegLabels.length > 0 && workedSegLabels.length < terrSegments.length
            ? workedSegLabels.join(', ')
            : territory.code

        await recordTerritoryExecution({
          territoryId: territory.id,
          isoDate: assignment.isoDate,
          conductorName: assignment.conductorNames.join(', '),
          conductorUserId: resolved.userIds[0] ?? null,
          conductorPublisherId: resolved.publisherIds[0] ?? null,
          completedSegmentIds: doneIds,
          pendingSegmentIds: pendingIds,
          completionState,
          notes: comment,
          periodType: assignment.periodType,
          locationName: assignment.locationName,
          assignmentId: assignment.id,
          regionId: territory.regionId,
          regionName: territory.regionName,
          territoryCodeRaw,
        })
        savedCount += 1
      }

      await markAssignmentFeedback(assignment.id, skippedIds)

      setFeedbackBannerMsg(
        savedCount > 0
          ? `Retorno confirmado para a saída de ${formatShortDayMonth(
              assignment.isoDate,
            )} (${savedCount} trabalhado(s)${
              skippedIds.length > 0 ? `, ${skippedIds.length} não feito(s)` : ''
            }).`
          : `Retorno confirmado para a saída de ${formatShortDayMonth(
              assignment.isoDate,
            )} (nenhum território trabalhado).`,
      )
    } catch (err) {
      setFeedbackErrorMsg(
        err instanceof Error && err.message
          ? err.message
          : 'Não foi possível confirmar o retorno da saída.',
      )
    } finally {
      setSavingAssignmentId(null)
    }
  }

  return (
    <div className="space-y-4">
      {/* Sub-tab Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line bg-white px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setHistoryView('confirmed')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
              historyView === 'confirmed'
                ? 'bg-indigo text-white shadow-xs'
                : 'text-muted hover:bg-[#F8FAFC] hover:text-ink'
            }`}
          >
            <CheckCircle2 size={14} />
            Confirmados (Campo)
            <span
              className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                historyView === 'confirmed'
                  ? 'bg-white/20 text-white'
                  : 'bg-[#F1F5F9] text-ink'
              }`}
            >
              {confirmedRows.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setHistoryView('assignments')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
              historyView === 'assignments'
                ? 'bg-indigo text-white shadow-xs'
                : 'text-muted hover:bg-[#F8FAFC] hover:text-ink'
            }`}
          >
            <CalendarDays size={14} />
            Designações
            <span
              className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                historyView === 'assignments'
                  ? 'bg-white/20 text-white'
                  : 'bg-[#F1F5F9] text-ink'
              }`}
            >
              {assignmentRows.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setHistoryView('feedback')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
              historyView === 'feedback'
                ? 'bg-indigo text-white shadow-xs'
                : 'text-muted hover:bg-[#F8FAFC] hover:text-ink'
            }`}
          >
            <ClipboardCheck size={14} />
            Retorno do dirigente
            {pendingFeedbackCount > 0 ? (
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                  historyView === 'feedback'
                    ? 'bg-[#FEF08A] text-[#854D0E]'
                    : 'bg-[#FEF3C7] text-[#92400E]'
                }`}
              >
                {pendingFeedbackCount}
              </span>
            ) : null}
          </button>
        </div>
      </div>

      {clearBannerMsg ? (
        <div className="flex items-center justify-between rounded-2xl border border-[#BBF7D0] bg-[#F0FDF4] px-4 py-3 text-xs font-semibold text-[#166534]">
          <span>{clearBannerMsg}</span>
          <button type="button" onClick={() => setClearBannerMsg('')}>
            <X size={15} />
          </button>
        </div>
      ) : null}

      {feedbackBannerMsg ? (
        <div className="flex items-center justify-between rounded-2xl border border-[#BBF7D0] bg-[#F0FDF4] px-4 py-3 text-xs font-semibold text-[#166534]">
          <span>{feedbackBannerMsg}</span>
          <button type="button" onClick={() => setFeedbackBannerMsg('')}>
            <X size={15} />
          </button>
        </div>
      ) : null}

      {feedbackErrorMsg ? (
        <div className="flex items-center justify-between rounded-2xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-xs font-semibold text-[#B91C1C]">
          <span>{feedbackErrorMsg}</span>
          <button type="button" onClick={() => setFeedbackErrorMsg('')}>
            <X size={15} />
          </button>
        </div>
      ) : null}

      {historyView !== 'feedback' ? (
        <>
          {/* Filters Card */}
      <div className="rounded-2xl border border-line bg-white p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
          <div>
            <span className="text-xs font-semibold text-ink">
              Filtros de consulta ({visibleRows.length}{' '}
              {visibleRows.length === 1 ? 'registro' : 'registros'})
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {canManage && allHistory.length > 0 ? (
              <button
                type="button"
                onClick={() => {
                  setClearErrorMsg('')
                  setClearModalOpen(true)
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 text-xs font-semibold text-[#B91C1C] transition hover:bg-[#FEE2E2]"
              >
                <Trash2 size={14} />
                Limpar histórico
              </button>
            ) : null}
            <button
              type="button"
              disabled={visibleRows.length === 0}
              onClick={handleExportCsv}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-line bg-white px-3.5 text-xs font-semibold text-ink transition hover:bg-[#F8FAFC] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Download size={14} />
              Exportar CSV
            </button>
            <button
              type="button"
              disabled={visibleRows.length === 0}
              onClick={handleExportTxt}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-line bg-white px-3.5 text-xs font-semibold text-ink transition hover:bg-[#F8FAFC] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <FileText size={14} />
              Exportar TXT
            </button>
            <button
              type="button"
              onClick={() => setImportModalOpen(true)}
              className="inline-flex h-9 items-center gap-2 rounded-xl border border-line bg-white px-3.5 text-xs font-semibold text-ink transition hover:bg-[#F8FAFC]"
            >
              <FileJson size={15} />
              Importar histórico
            </button>
            {canManage ? (
              <button
                type="button"
                onClick={() => setManualModalOpen(true)}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-indigo px-4 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo/90"
              >
                <Plus size={15} />
                Registro manual
              </button>
            ) : null}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <label className="mb-1 block text-xs font-medium text-muted">Período</label>
            <select
              value={periodPreset}
              onChange={(e) => setPeriodPreset(e.target.value as PeriodPreset)}
              className="h-10 w-full rounded-xl border border-line bg-white px-3 text-sm text-ink outline-none focus:border-indigo"
            >
              <option value="15d">Últimos 15 dias</option>
              <option value="30d">Últimos 30 dias</option>
              <option value="60d">Últimos 60 dias</option>
              <option value="90d">Últimos 90 dias</option>
              <option value="all">Todo o período</option>
              <option value="custom">Período personalizado</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-muted">Local</label>
            <select
              value={locationFilter}
              onChange={(e) => setLocationFilter(e.target.value)}
              className="h-10 w-full rounded-xl border border-line bg-white px-3 text-sm text-ink outline-none focus:border-indigo"
            >
              <option value="">Todos os locais</option>
              {uniqueLocations.map((loc) => (
                <option key={loc} value={loc}>
                  {loc}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-muted">Dirigente</label>
            <select
              value={conductorFilter}
              onChange={(e) => setConductorFilter(e.target.value)}
              className="h-10 w-full rounded-xl border border-line bg-white px-3 text-sm text-ink outline-none focus:border-indigo"
            >
              <option value="">Todos</option>
              {uniqueConductors.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-muted">Região</label>
            <select
              value={regionFilter}
              onChange={(e) => {
                setRegionFilter(e.target.value)
                setTerritoryFilter('')
              }}
              className="h-10 w-full rounded-xl border border-line bg-white px-3 text-sm text-ink outline-none focus:border-indigo"
            >
              <option value="">Todas as regiões</option>
              {regions.map((r) => (
                <option key={r.id} value={r.name}>
                  {r.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-muted">Território</label>
            <select
              value={territoryFilter}
              onChange={(e) => setTerritoryFilter(e.target.value)}
              className="h-10 w-full rounded-xl border border-line bg-white px-3 text-sm text-ink outline-none focus:border-indigo"
            >
              <option value="">Todos</option>
              {filteredTerritoriesForDropdown.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.code} — {t.regionName}
                </option>
              ))}
            </select>
          </div>
        </div>

        {periodPreset === 'custom' ? (
          <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-line pt-3">
            <div className="flex items-center gap-2">
              <label className="text-xs font-medium text-muted">De:</label>
              <input
                type="date"
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
                className="h-9 rounded-xl border border-line bg-white px-3 text-xs text-ink outline-none focus:border-indigo"
              />
            </div>
            <div className="flex items-center gap-2">
              <label className="text-xs font-medium text-muted">Até:</label>
              <input
                type="date"
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
                className="h-9 rounded-xl border border-line bg-white px-3 text-xs text-ink outline-none focus:border-indigo"
              />
            </div>
          </div>
        ) : null}

        {hasActiveFilters ? (
          <div className="mt-3 flex justify-end">
            <button
              type="button"
              onClick={() => {
                setLocationFilter('')
                setConductorFilter('')
                setRegionFilter('')
                setTerritoryFilter('')
                setPeriodPreset('all')
                setCustomFrom('')
                setCustomTo('')
              }}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo hover:underline"
            >
              <RotateCcw size={13} />
              Limpar filtros
            </button>
          </div>
        ) : null}
      </div>

      {/* History Table */}
      <div className="overflow-hidden rounded-2xl border border-line bg-white">
        {visibleRows.length === 0 ? (
          <div className="p-10 text-center">
            <History size={32} className="mx-auto mb-2 text-muted" />
            <p className="text-base font-semibold text-ink">
              {historyView === 'confirmed'
                ? 'Nenhum trabalho confirmado no período'
                : 'Nenhuma designação encontrada no período'}
            </p>
            <p className="mt-1 text-sm text-muted">
              {historyView === 'confirmed'
                ? 'Confirme o retorno do dirigente na aba "Retorno do dirigente" ou importe o histórico.'
                : 'Ajuste os filtros acima ou salve designações na aba "Designações".'}
            </p>
          </div>
        ) : (() => {
          const enrichedRows = visibleRows.map((row) => {
            const dayKey = weekdayKeyFromIso(row.isoDate)
            const sessionKeys =
              row.kind === 'workSession'
                ? row.workSessionIds && row.workSessionIds.length > 0
                  ? row.workSessionIds.map((id) => `ws-${id}`)
                  : [row.id]
                : []
            const rowSessions = sessionKeys
              .map((key) => workSessionsById.get(key))
              .filter((s): s is NonNullable<typeof s> => Boolean(s))
            const assignment =
              row.kind === 'assignment' ? assignmentsById.get(row.id) : undefined
            const resolvedSegmentCodes: string[] = []
            const missingSegmentCodes: string[] = []
            if (rowSessions.length > 0) {
              for (const ws of rowSessions) {
                const terrSegs = segments.filter((s) => s.territoryId === ws.territoryId)
                const workedSet = new Set(ws.segmentsWorked)
                if (ws.segmentsWorked.length > 0) {
                  for (const sid of ws.segmentsWorked) {
                    const desc = segmentsById.get(sid)?.description
                    if (desc && !resolvedSegmentCodes.includes(desc)) {
                      resolvedSegmentCodes.push(desc)
                    }
                  }
                } else {
                  const fallbackCode =
                    territoriesById.get(ws.territoryId)?.code ?? ws.territoryCodeRaw?.trim()
                  if (fallbackCode && !resolvedSegmentCodes.includes(fallbackCode)) {
                    resolvedSegmentCodes.push(fallbackCode)
                  }
                }
                const pendingIds =
                  ws.segmentsPending && ws.segmentsPending.length > 0
                    ? ws.segmentsPending
                    : ws.completionState === 'partial' && terrSegs.length > 0 && ws.segmentsWorked.length > 0
                      ? terrSegs
                          .filter((s) => !workedSet.has(s.id) && !workedSet.has(s.description))
                          .map((s) => s.id)
                      : []
                for (const pid of pendingIds) {
                  const desc = segmentsById.get(pid)?.description ?? pid
                  if (desc && !missingSegmentCodes.includes(desc)) {
                    missingSegmentCodes.push(desc)
                  }
                }
              }
            } else if (assignment) {
              for (const snap of assignment.territorySnapshots) {
                if (snap.assignedSegmentCodes && snap.assignedSegmentCodes.length > 0) {
                  for (const desc of snap.assignedSegmentCodes) {
                    if (desc && !resolvedSegmentCodes.includes(desc)) {
                      resolvedSegmentCodes.push(desc)
                    }
                  }
                }
              }
            }
            const territoryBadgeText =
              resolvedSegmentCodes.length > 0
                ? resolvedSegmentCodes.join(', ')
                : row.territoryCodeRaw?.trim() || row.territoryCodes.join(', ')
            const statusBadge =
              row.kind === 'workSession' ? (
                row.completionState === 'partial' ? (
                  <span className="rounded-full bg-[#DBEAFE] px-2 py-0.5 text-[10px] font-semibold text-[#1E40AF]">
                    Parcial (parte)
                  </span>
                ) : row.completionState === 'incomplete' ? (
                  <span className="rounded-full bg-[#FEF3C7] px-2 py-0.5 text-[10px] font-semibold text-[#92400E]">
                    Incompleto
                  </span>
                ) : (
                  <span className="rounded-full bg-[#DCFCE7] px-2 py-0.5 text-[10px] font-semibold text-[#166534]">
                    Trabalhado
                  </span>
                )
              ) : row.executedTerritoryIds.length > 0 ? (
                <span className="rounded-full bg-[#DCFCE7] px-2 py-0.5 text-[10px] font-semibold text-[#166534]">
                  Execução registrada
                </span>
              ) : (
                <span className="rounded-full bg-[#F1F5F9] px-2 py-0.5 text-[10px] font-medium text-[#475569]">
                  Designado
                </span>
              )
            return { row, dayKey, territoryBadgeText, missingSegmentCodes, statusBadge }
          })

          return (
            <>
              {/* Mobile card list (< md) */}
              <div className="divide-y divide-line md:hidden">
                {enrichedRows.map(({ row, dayKey, territoryBadgeText, missingSegmentCodes, statusBadge }) => (
                  <div
                    key={row.id}
                    onClick={() => setSelectedEntryId(row.id)}
                    className="cursor-pointer space-y-2.5 p-4 transition active:bg-[#F8FAFC]"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-sm font-semibold text-ink" title={formatFullDateBr(row.isoDate)}>
                            {formatShortDayMonth(row.isoDate)}
                            <span className="text-xs font-normal text-muted">/{row.isoDate.slice(0, 4)}</span>
                          </span>
                          <span className="text-xs text-muted">· {weekdayLabelShort(dayKey)}</span>
                          {row.periodType ? (
                            <span className="rounded-full bg-[#F8FAFC] px-2 py-0.5 text-[10px] font-medium text-muted">
                              {periodTypeLabel(row.periodType)}
                            </span>
                          ) : null}
                        </div>
                        <p className="mt-1 truncate text-sm font-medium text-ink">{row.locationName}</p>
                        <p className="truncate text-xs text-muted">
                          Dirigente: {row.conductorNames.length > 0 ? row.conductorNames.join(', ') : '—'}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            setSelectedEntryId(row.id)
                          }}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-[#EEF2FF] hover:text-indigo"
                          aria-label="Ver detalhes da designação"
                        >
                          <Eye size={16} />
                        </button>
                        {canManage ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation()
                              void handleDeleteEntry(row)
                            }}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-[#FEE2E2] hover:text-[#DC2626]"
                            aria-label="Excluir registro"
                            title="Excluir registro"
                          >
                            <Trash2 size={15} />
                          </button>
                        ) : null}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center rounded-full border border-[#C7D2FE] bg-[#EEF2FF] px-2.5 py-0.5 text-xs font-semibold text-[#4338CA]">
                        {territoryBadgeText}
                      </span>
                      {statusBadge}
                      {missingSegmentCodes.length > 0 ? (
                        <span className="rounded-full bg-[#FEF3C7] px-2 py-0.5 text-[10px] font-semibold text-[#92400E]">
                          Falta: {missingSegmentCodes.join(', ')}
                        </span>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>

              {/* Tablet & Desktop table (md+) */}
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-line bg-[#F8FAFC] text-xs font-semibold text-muted">
                      <th className="px-5 py-3">Data</th>
                      <th className="px-3 py-3">Dia</th>
                      <th className="px-3 py-3">
                        {historyView === 'confirmed' ? 'Região / Local' : 'Local da saída'}
                      </th>
                      <th className="px-3 py-3">Dirigente(s)</th>
                      <th className="px-3 py-3">
                        {historyView === 'confirmed' ? 'Territórios feitos' : 'Territórios designados'}
                      </th>
                      <th className="px-5 py-3 text-right">Detalhes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {enrichedRows.map(({ row, dayKey, territoryBadgeText, missingSegmentCodes, statusBadge }) => (
                      <tr
                        key={row.id}
                        onClick={() => setSelectedEntryId(row.id)}
                        className="cursor-pointer transition hover:bg-[#F8FAFC]"
                      >
                        <td className="px-5 py-3.5 font-medium whitespace-nowrap text-ink">
                          <span title={formatFullDateBr(row.isoDate)}>
                            {formatShortDayMonth(row.isoDate)}
                          </span>
                          <span className="ml-1.5 text-xs text-muted">
                            /{row.isoDate.slice(0, 4)}
                          </span>
                        </td>
                        <td className="px-3 py-3.5 whitespace-nowrap text-[#475569]">
                          {weekdayLabelShort(dayKey)}
                        </td>
                        <td className="px-3 py-3.5 font-medium text-ink">
                          {row.locationName}
                        </td>
                        <td className="px-3 py-3.5 text-[#334155]">
                          {row.conductorNames.length > 0
                            ? row.conductorNames.join(', ')
                            : '—'}
                        </td>
                        <td className="px-3 py-3.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="inline-flex items-center rounded-full border border-[#C7D2FE] bg-[#EEF2FF] px-2.5 py-0.5 text-xs font-semibold text-[#4338CA]">
                              {territoryBadgeText}
                            </span>
                            {statusBadge}
                            {missingSegmentCodes.length > 0 ? (
                              <span className="rounded-full bg-[#FEF3C7] px-2 py-0.5 text-[10px] font-semibold text-[#92400E]">
                                Falta: {missingSegmentCodes.join(', ')}
                              </span>
                            ) : null}
                            {row.periodType ? (
                              <span className="rounded-full bg-[#F8FAFC] px-2 py-0.5 text-[10px] font-medium text-muted">
                                {periodTypeLabel(row.periodType)}
                              </span>
                            ) : null}
                          </div>
                        </td>
                        <td className="px-5 py-3.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation()
                                setSelectedEntryId(row.id)
                              }}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-[#EEF2FF] hover:text-indigo"
                              aria-label="Ver detalhes da designação"
                            >
                              <Eye size={16} />
                            </button>
                            {canManage ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  void handleDeleteEntry(row)
                                }}
                                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-[#FEE2E2] hover:text-[#DC2626]"
                                aria-label="Excluir registro"
                                title="Excluir registro"
                              >
                                <Trash2 size={15} />
                              </button>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )
        })()}
      </div>
        </>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-white p-4">
            <div>
              <h3 className="text-sm font-semibold text-ink">
                Retorno do dirigente — O que foi feito no campo
              </h3>
              <p className="mt-0.5 text-xs text-muted">
                Registre os segmentos trabalhados e observações das saídas já finalizadas.
              </p>
            </div>

            <div className="inline-flex items-center gap-1 rounded-xl border border-line bg-[#F8FAFC] p-1 text-xs">
              <button
                type="button"
                onClick={() => setFeedbackFilter('pending')}
                className={`rounded-lg px-3 py-1.5 font-semibold transition ${
                  feedbackFilter === 'pending'
                    ? 'bg-white text-ink shadow-2xs'
                    : 'text-muted hover:text-ink'
                }`}
              >
                Pendentes ({pendingFeedbackCount})
              </button>
              <button
                type="button"
                onClick={() => setFeedbackFilter('all')}
                className={`rounded-lg px-3 py-1.5 font-semibold transition ${
                  feedbackFilter === 'all'
                    ? 'bg-white text-ink shadow-2xs'
                    : 'text-muted hover:text-ink'
                }`}
              >
                Todas ({finalizedAssignments.length})
              </button>
            </div>
          </div>

          {visibleFeedbackAssignments.length === 0 ? (
            <div className="rounded-2xl border border-line bg-white px-6 py-12 text-center">
              <CheckCircle2 size={28} className="mx-auto text-[#16A34A]" />
              <p className="mt-3 text-sm font-semibold text-ink">
                {feedbackFilter === 'pending'
                  ? 'Nenhuma designação pendente de retorno'
                  : 'Nenhuma designação finalizada encontrada'}
              </p>
              <p className="mt-1 text-xs text-muted">
                {feedbackFilter === 'pending'
                  ? 'Todas as saídas finalizadas já tiveram o retorno registrado.'
                  : 'Finalize uma saída na aba Designações para registrar o retorno aqui.'}
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {visibleFeedbackAssignments.map(({ assignment }) => {
                let confirmableCount = 0
                let skippedCount = 0
                for (const tid of assignment.territoryIds) {
                  const key = feedbackKey(assignment.id, tid)
                  const existingSession = workSessionByDateTerritory.get(
                    `${assignment.isoDate}::${tid}`,
                  )
                  const wasSkipped = (assignment.skippedTerritoryIds ?? []).includes(tid)
                  const defaultOutcome = wasSkipped
                    ? 'skipped'
                    : existingSession?.completionState === 'partial'
                      ? 'partial'
                      : 'completed'
                  const outcome = execOutcomeByKey[key] ?? defaultOutcome
                  if (outcome === 'skipped') skippedCount += 1
                  else confirmableCount += 1
                }

                return (
                  <div
                    key={assignment.id}
                    className="rounded-2xl border border-line bg-white p-5"
                  >
                    {/* Departure Header */}
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-ink">
                          {formatFullDateBr(assignment.isoDate)}
                        </span>
                        <span className="text-xs font-medium text-muted">
                          ({weekdayLabelLong(weekdayKeyFromIso(assignment.isoDate))})
                        </span>
                        <DeparturePeriodBadge periodType={assignment.periodType} />
                        <span className="rounded-full border border-line bg-[#F8FAFC] px-2.5 py-0.5 text-xs font-medium text-ink">
                          {assignment.locationName} • {assignment.startTime}
                        </span>
                        {assignment.groupName ? (
                          <span className="rounded-full border border-[#C7D2FE] bg-[#EEF2FF] px-2.5 py-0.5 text-xs font-semibold text-[#4338CA]">
                            {assignment.groupName}
                          </span>
                        ) : null}
                      </div>
                      <span className="text-xs font-medium text-muted">
                        Dirigentes:{' '}
                        <strong className="text-ink">
                          {assignment.conductorNames.length > 0
                            ? assignment.conductorNames.join(', ')
                            : 'Não definido'}
                        </strong>
                      </span>
                    </div>

                    {/* Territories List */}
                    <div className="mt-4 space-y-3">
                      {assignment.territoryIds.map((tid) => {
                        const t = territoriesById.get(tid)
                        if (!t) return null
                        const key = feedbackKey(assignment.id, t.id)
                        const terrSegments = segments.filter((s) => s.territoryId === t.id)
                        const existingSession = workSessionByDateTerritory.get(
                          `${assignment.isoDate}::${t.id}`,
                        )

                        const assignedIds = getAssignedSegmentIds(assignment, t.id)
                        const assignedLabels = assignedIds
                          .map((id) => segmentsById.get(id)?.description ?? id)
                          .filter(Boolean)

                        const wasSkipped = (assignment.skippedTerritoryIds ?? []).includes(t.id)
                        const defaultOutcome: 'completed' | 'partial' | 'skipped' = wasSkipped
                          ? 'skipped'
                          : existingSession?.completionState === 'partial'
                            ? 'partial'
                            : 'completed'
                        const outcome = execOutcomeByKey[key] ?? defaultOutcome

                        const defaultDoneIds = existingSession
                          ? existingSession.segmentsWorked
                          : assignedIds
                        const doneIds = execDoneByKey[key] ?? defaultDoneIds
                        const doneSet = new Set(doneIds)

                        const isHalfFlag =
                          execPartialByKey[key] ??
                          existingSession?.completionState === 'partial'
                        const comment =
                          execCommentByKey[key] ?? existingSession?.notes ?? ''

                        return (
                          <div
                            key={t.id}
                            className={`rounded-xl border p-4 transition ${
                              outcome === 'skipped'
                                ? 'border-line bg-[#F8FAFC]/60 opacity-75'
                                : outcome === 'partial'
                                  ? 'border-[#FDE68A] bg-[#FFFBEB]/40'
                                  : 'border-[#BBF7D0] bg-[#F0FDF4]/35'
                            }`}
                          >
                            {/* Territory Header + Compact Outcome Segmented Control */}
                            <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                              <div className="min-w-0 space-y-1.5">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-base font-bold text-ink">
                                    Território {t.code}
                                  </span>
                                  <span className="text-xs font-medium text-muted">
                                    {t.regionName}
                                  </span>
                                  {existingSession ? (
                                    <span
                                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                        existingSession.completionState === 'partial'
                                          ? 'bg-[#FEF3C7] text-[#92400E]'
                                          : 'bg-[#DCFCE7] text-[#166534]'
                                      }`}
                                    >
                                      {existingSession.completionState === 'partial'
                                        ? 'Já registrado (Parcial)'
                                        : 'Já registrado'}
                                    </span>
                                  ) : (
                                    <span className="rounded-full bg-[#FEF3C7] px-2 py-0.5 text-[10px] font-semibold text-[#92400E]">
                                      Pendente
                                    </span>
                                  )}
                                </div>

                                {assignedLabels.length > 0 ? (
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="text-xs font-medium text-muted">
                                      Designado:
                                    </span>
                                    {assignedLabels.map((lbl) => (
                                      <span
                                        key={lbl}
                                        className="rounded-md border border-[#C7D2FE] bg-white px-2 py-0.5 text-xs font-semibold text-[#4338CA]"
                                      >
                                        {lbl}
                                      </span>
                                    ))}
                                  </div>
                                ) : null}
                              </div>

                              {/* Compact 3-Option Outcome Selector */}
                              <div className="inline-flex shrink-0 items-center gap-1 self-start rounded-xl border border-line bg-white p-1 md:self-center">
                                <button
                                  type="button"
                                  disabled={!canManage}
                                  onClick={() =>
                                    setExecOutcomeByKey((prev) => ({
                                      ...prev,
                                      [key]: 'completed',
                                    }))
                                  }
                                  className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition ${
                                    outcome === 'completed'
                                      ? 'bg-[#16A34A] text-white shadow-2xs'
                                      : 'text-muted hover:bg-[#F8FAFC] hover:text-ink'
                                  }`}
                                >
                                  Concluído
                                </button>
                                <button
                                  type="button"
                                  disabled={!canManage}
                                  onClick={() =>
                                    setExecOutcomeByKey((prev) => ({
                                      ...prev,
                                      [key]: 'partial',
                                    }))
                                  }
                                  className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition ${
                                    outcome === 'partial'
                                      ? 'bg-[#D97706] text-white shadow-2xs'
                                      : 'text-muted hover:bg-[#F8FAFC] hover:text-ink'
                                  }`}
                                >
                                  Parcial
                                </button>
                                <button
                                  type="button"
                                  disabled={!canManage}
                                  onClick={() =>
                                    setExecOutcomeByKey((prev) => ({
                                      ...prev,
                                      [key]: 'skipped',
                                    }))
                                  }
                                  className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition ${
                                    outcome === 'skipped'
                                      ? 'bg-[#64748B] text-white shadow-2xs'
                                      : 'text-muted hover:bg-[#F8FAFC] hover:text-ink'
                                  }`}
                                >
                                  Não feito
                                </button>
                              </div>
                            </div>

                            {/* Segment selector shown when Parcial is selected */}
                            {outcome === 'partial' ? (
                              <div className="mt-3 space-y-2.5 rounded-xl border border-[#FDE68A] bg-white p-3">
                                {terrSegments.length > 0 ? (
                                  <div>
                                    <span className="mb-1.5 block text-[11px] font-semibold text-ink">
                                      Marque os segmentos que foram feitos:
                                    </span>
                                    <div className="flex flex-wrap gap-1.5">
                                      {terrSegments.map((seg) => {
                                        const isDone =
                                          doneSet.has(seg.id) ||
                                          doneSet.has(seg.description)
                                        return (
                                          <button
                                            key={seg.id}
                                            type="button"
                                            disabled={!canManage}
                                            onClick={() => {
                                              setExecDoneByKey((prev) => {
                                                const base = prev[key] ?? defaultDoneIds
                                                return {
                                                  ...prev,
                                                  [key]: isDone
                                                    ? base.filter(
                                                        (id) =>
                                                          id !== seg.id &&
                                                          id !== seg.description,
                                                      )
                                                    : [...new Set([...base, seg.id])],
                                                }
                                              })
                                            }}
                                            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                                              isDone
                                                ? 'border-[#16A34A] bg-[#DCFCE7] text-[#166534]'
                                                : 'border-line bg-[#F8FAFC] text-muted hover:border-[#CBD5E1]'
                                            }`}
                                          >
                                            {isDone ? <Check size={12} /> : null}
                                            {seg.description}
                                          </button>
                                        )
                                      })}
                                    </div>
                                  </div>
                                ) : null}

                                {terrSegments.length === 0 ? (
                                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-[#92400E]">
                                    <input
                                      type="checkbox"
                                      disabled={!canManage}
                                      checked={isHalfFlag}
                                      onChange={(e) =>
                                        setExecPartialByKey((prev) => ({
                                          ...prev,
                                          [key]: e.target.checked,
                                        }))
                                      }
                                      className="h-3.5 w-3.5 accent-[#D97706]"
                                    />
                                    Ficou pela metade / incompleto
                                  </label>
                                ) : null}
                              </div>
                            ) : null}

                            {/* Optional comment */}
                            {outcome !== 'skipped' ? (
                              <div className="mt-3">
                                <input
                                  type="text"
                                  disabled={!canManage}
                                  value={comment}
                                  onChange={(e) =>
                                    setExecCommentByKey((prev) => ({
                                      ...prev,
                                      [key]: e.target.value,
                                    }))
                                  }
                                  placeholder="Observação opcional (ex.: paramos na metade da rua X)"
                                  className="h-9 w-full rounded-lg border border-line bg-white px-3 text-xs text-ink outline-none focus:border-indigo disabled:bg-[#F1F5F9]"
                                />
                              </div>
                            ) : (
                              <p className="mt-3 text-[11px] text-muted">
                                Este território não será registrado como trabalhado nesta saída.
                              </p>
                            )}
                          </div>
                        )
                      })}
                    </div>

                    {/* Single Footer Action for the whole departure */}
                    {canManage ? (
                      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3.5">
                        <span className="text-xs text-muted">
                          {confirmableCount > 0
                            ? `${confirmableCount} território(s) serão confirmados${
                                skippedCount > 0 ? ` • ${skippedCount} marcado(s) como não feito` : ''
                              }`
                            : 'Nenhum território marcado para confirmar nesta saída.'}
                        </span>

                        <button
                          type="button"
                          disabled={savingAssignmentId === assignment.id}
                          onClick={() => void handleConfirmDepartureFeedback(assignment)}
                          className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-[#16A34A] px-5 text-xs font-semibold text-white shadow-xs transition hover:bg-[#15803D] disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          <Check size={15} />
                          {savingAssignmentId === assignment.id
                            ? 'Confirmando retorno...'
                            : 'Confirmar retorno da saída'}
                        </button>
                      </div>
                    ) : null}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}

      {/* Details Drawer */}
      {selectedEntry ? (
        <HistoryDetailDrawer
          entry={selectedEntry}
          assignment={selectedAssignment}
          territoriesById={territoriesById}
          workSessionsById={workSessionsById}
          segments={segments}
          segmentsById={segmentsById}
          onClose={() => setSelectedEntryId(null)}
          onOpenDateInPlanner={onOpenDateInPlanner}
          onDelete={canManage ? () => void handleDeleteEntry(selectedEntry) : undefined}
        />
      ) : null}

      {/* JSON History Import Modal */}
      {importModalOpen ? (
        <HistoryImportModal
          onClose={() => setImportModalOpen(false)}
          onImportedSuccess={() => setPeriodPreset('all')}
        />
      ) : null}

      {/* Manual Work Session Modal */}
      {manualModalOpen ? (
        <ManualWorkSessionModal
          defaultIsoDate={todayIso}
          locations={locations}
          territories={territories}
          segments={segments}
          conductorOptions={conductorOptions}
          onClose={() => setManualModalOpen(false)}
          onSave={async (payload) => {
            const resolved = resolveConductors(payload.conductorNames)
            await recordTerritoryExecution({
              territoryId: payload.territory.id,
              isoDate: payload.isoDate,
              conductorName: payload.conductorNames.join(', '),
              conductorUserId: resolved.userIds[0] ?? null,
              conductorPublisherId: resolved.publisherIds[0] ?? null,
              completedSegmentIds: payload.completedSegmentIds,
              pendingSegmentIds: payload.pendingSegmentIds,
              completionState: payload.completionState,
              notes: payload.notes,
              periodType: payload.periodType,
              locationName: payload.locationName,
              regionId: payload.territory.regionId,
              regionName: payload.territory.regionName,
              territoryCodeRaw: payload.territory.code,
            })
            setManualModalOpen(false)
            setHistoryView('confirmed')
            setFeedbackBannerMsg(
              `Registro salvo para o território ${payload.territory.code} em ${formatShortDayMonth(
                payload.isoDate,
              )}.`,
            )
          }}
        />
      ) : null}

      {/* Clear History Confirmation Modal */}
      {clearModalOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-md overflow-hidden rounded-3xl border border-line bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-line px-6 py-4">
              <div className="flex items-center gap-2.5">
                <span className="grid h-9 w-9 place-items-center rounded-xl bg-[#FEF2F2] text-[#DC2626]">
                  <AlertTriangle size={18} />
                </span>
                <div>
                  <h3 className="text-sm font-bold text-ink">Limpar histórico</h3>
                  <p className="text-[11px] text-muted">
                    Escolha quais registros do histórico deseja remover.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setClearModalOpen(false)}
                className="grid h-8 w-8 place-items-center rounded-lg text-muted hover:bg-[#F3F5FB]"
              >
                <X size={16} />
              </button>
            </div>

            <div className="space-y-3 p-6 text-xs">
              {clearErrorMsg ? (
                <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-3 text-[#991B1B]">
                  {clearErrorMsg}
                </div>
              ) : null}

              <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-line bg-[#F8FAFC] p-3.5">
                <input
                  type="checkbox"
                  checked={clearWorkSessionsChecked}
                  onChange={(e) => setClearWorkSessionsChecked(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[#DC2626]"
                />
                <div>
                  <span className="block font-semibold text-ink">
                    Sessões de execução / histórico importado ({workSessions.length})
                  </span>
                  <span className="mt-0.5 block text-muted">
                    Remove os registros de trabalho em campo (<code className="font-mono">workSessions</code>).
                  </span>
                </div>
              </label>

              <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-line bg-[#F8FAFC] p-3.5">
                <input
                  type="checkbox"
                  checked={resetSegmentsChecked}
                  onChange={(e) => setResetSegmentsChecked(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[#DC2626]"
                />
                <div>
                  <span className="block font-semibold text-ink">
                    Redefinir progresso dos segmentos para pendente
                  </span>
                  <span className="mt-0.5 block text-muted">
                    Marca os segmentos dos territórios novamente como disponíveis/pendentes.
                  </span>
                </div>
              </label>

              <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-line bg-[#F8FAFC] p-3.5">
                <input
                  type="checkbox"
                  checked={clearAssignmentsChecked}
                  onChange={(e) => setClearAssignmentsChecked(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[#DC2626]"
                />
                <div>
                  <span className="block font-semibold text-ink">
                    Designações salvas ({assignments.length})
                  </span>
                  <span className="mt-0.5 block text-muted">
                    Remove também as saídas planejadas na aba Designações (<code className="font-mono">assignments</code>).
                  </span>
                </div>
              </label>
            </div>

            <div className="flex items-center justify-end gap-2.5 border-t border-line bg-[#F8FAFC] px-6 py-4">
              <button
                type="button"
                disabled={clearingBusy}
                onClick={() => setClearModalOpen(false)}
                className="h-9 rounded-xl border border-line bg-white px-4 text-xs font-semibold text-ink hover:bg-[#F1F5F9]"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={
                  clearingBusy ||
                  (!clearWorkSessionsChecked &&
                    !clearAssignmentsChecked &&
                    !resetSegmentsChecked)
                }
                onClick={() => void handleConfirmClearHistory()}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#DC2626] px-4 text-xs font-semibold text-white hover:bg-[#B91C1C] disabled:opacity-50"
              >
                <Trash2 size={14} />
                {clearingBusy ? 'Limpando...' : 'Confirmar limpeza'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}

function HistoryDetailDrawer({
  entry,
  assignment,
  territoriesById,
  workSessionsById,
  segments,
  segmentsById,
  onClose,
  onOpenDateInPlanner,
  onDelete,
}: {
  entry: ReturnType<typeof buildTerritoryTimeline>[number]
  assignment: TerritoryAssignmentRecord | null
  territoriesById: Map<string, { code: string; regionName: string }>
  workSessionsById: Map<string, WorkSessionRecord>
  segments: TerritorySegmentRecord[]
  segmentsById: Map<string, TerritorySegmentRecord>
  onClose: () => void
  onOpenDateInPlanner?: (isoDate: string) => void
  onDelete?: () => void
}) {
  const [copied, setCopied] = useState(false)
  const dayKey = weekdayKeyFromIso(entry.isoDate)

  const whatsappPreview = useMemo(() => {
    const periodType = assignment?.periodType ?? entry.periodType ?? 'morning'
    return buildTerritoryWhatsappMessage({
      isoDate: entry.isoDate,
      periodType,
      startTime: assignment?.startTime ?? '09:00',
      locationName: entry.locationName,
      groupName: assignment?.groupName,
      conductorNames: entry.conductorNames,
      territoryCodes: entry.territoryCodes,
    })
  }, [assignment, entry])

  async function copyMessage() {
    await navigator.clipboard.writeText(whatsappPreview)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/25 backdrop-blur-[1px]">
      <div className="flex h-full w-full max-w-md flex-col border-l border-line bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-line px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-ink">Detalhes da saída</h2>
            <p className="text-xs text-muted">
              {weekdayLabelLong(dayKey)}, {formatFullDateBr(entry.isoDate)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="grid h-8 w-8 place-items-center rounded-lg text-muted hover:bg-[#F3F5FB]"
          >
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5 text-sm">
          <div className="flex items-center justify-between">
            {entry.periodType ? (
              <DeparturePeriodBadge periodType={entry.periodType} />
            ) : (
              <span className="rounded-full bg-[#F1F5F9] px-2.5 py-1 text-xs font-medium text-[#475569]">
                Sessão registrada no aplicativo
              </span>
            )}
            {assignment?.startTime ? (
              <span className="text-xs font-semibold text-[#475569]">
                Horário: {assignment.startTime}
              </span>
            ) : null}
          </div>

          <div className="space-y-3 rounded-2xl border border-line bg-[#F8FAFC] p-4 text-xs">
            <div>
              <span className="block text-muted">Local da saída</span>
              <span className="mt-0.5 block text-sm font-semibold text-ink">
                {entry.locationName}
              </span>
            </div>

            {assignment?.groupName ? (
              <div>
                <span className="block text-muted">Grupo de domingo</span>
                <span className="mt-0.5 block font-semibold text-ink">
                  {assignment.groupName}
                </span>
              </div>
            ) : null}

            <div>
              <span className="block text-muted">Dirigentes</span>
              <span className="mt-0.5 block font-semibold text-ink">
                {entry.conductorNames.length > 0
                  ? entry.conductorNames.join(', ')
                  : 'Não informado'}
              </span>
            </div>

            <div>
              <span className="mb-1.5 block text-muted">
                {entry.kind === 'workSession' ? 'Territórios trabalhados' : 'Territórios designados'}
              </span>
              <div className="flex flex-wrap gap-1.5">
                {entry.territoryIds.map((tid, idx) => {
                  const snap = assignment?.territorySnapshots.find((s) => s.id === tid)
                  const live = territoriesById.get(tid)
                  const code = snap?.code ?? entry.territoryCodes[idx] ?? live?.code ?? tid
                  const region = snap?.regionName ?? live?.regionName ?? ''
                  const wasExecuted = entry.executedTerritoryIds.includes(tid)
                  const sessionIds =
                    entry.kind === 'workSession'
                      ? entry.workSessionIds && entry.workSessionIds.length > 0
                        ? entry.workSessionIds.map((id) => `ws-${id}`)
                        : [entry.id]
                      : []
                  const wsForTerr = sessionIds
                    .map((key) => workSessionsById.get(key))
                    .find((s) => s?.territoryId === tid)
                  const terrSegs = segments.filter((s) => s.territoryId === tid)
                  const workedLabels = wsForTerr
                    ? wsForTerr.segmentsWorked
                        .map((sid) => segmentsById.get(sid)?.description ?? sid)
                        .filter(Boolean)
                    : []
                  const workedSet = new Set(wsForTerr?.segmentsWorked ?? [])
                  const missingIds = wsForTerr
                    ? wsForTerr.segmentsPending && wsForTerr.segmentsPending.length > 0
                      ? wsForTerr.segmentsPending
                      : wsForTerr.completionState === 'partial' && terrSegs.length > 0 && wsForTerr.segmentsWorked.length > 0
                        ? terrSegs
                            .filter((s) => !workedSet.has(s.id) && !workedSet.has(s.description))
                            .map((s) => s.id)
                        : []
                    : []
                  const missingLabels = missingIds
                    .map((pid) => segmentsById.get(pid)?.description ?? pid)
                    .filter(Boolean)

                  return (
                    <div key={`${tid}-${idx}`} className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 rounded-full border border-[#C7D2FE] bg-[#EEF2FF] px-2.5 py-1 text-xs font-semibold text-[#4338CA]">
                        {workedLabels.length > 0 ? workedLabels.join(', ') : code}
                        {region ? (
                          <span className="font-normal text-[#6366F1]">({region})</span>
                        ) : null}
                        {entry.kind === 'assignment' ? (
                          <span
                            className={`ml-1 rounded-full px-1.5 py-0.2 text-[10px] font-semibold ${
                              wasExecuted
                                ? 'bg-[#DCFCE7] text-[#166534]'
                                : 'bg-white/80 text-[#475569]'
                            }`}
                          >
                            {wasExecuted ? 'Trabalhado' : 'Designado'}
                          </span>
                        ) : null}
                      </span>
                      {missingLabels.length > 0 ? (
                        <span className="inline-flex items-center rounded-full bg-[#FEF3C7] px-2.5 py-0.5 text-[11px] font-semibold text-[#92400E]">
                          Falta: {missingLabels.join(', ')}
                        </span>
                      ) : null}
                    </div>
                  )
                })}
              </div>
            </div>

            {entry.kind === 'workSession' && entry.completionState ? (
              <div>
                <span className="block text-muted">Estado de conclusão</span>
                <span
                  className={`mt-1 inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                    entry.completionState === 'partial'
                      ? 'bg-[#DBEAFE] text-[#1E40AF]'
                      : entry.completionState === 'incomplete'
                        ? 'bg-[#FEF3C7] text-[#92400E]'
                        : 'bg-[#DCFCE7] text-[#166534]'
                  }`}
                >
                  {entry.completionState === 'partial'
                    ? 'Trabalho parcial (parte)'
                    : entry.completionState === 'incomplete'
                      ? 'Território não concluído (Incompleto)'
                      : 'Concluído'}
                </span>
              </div>
            ) : null}

            {entry.territoryCodeRaw ? (
              <div>
                <span className="block text-muted">Anotação do território na lista</span>
                <span className="mt-0.5 block font-mono font-semibold text-ink">
                  {entry.territoryCodeRaw}
                </span>
              </div>
            ) : null}

            {entry.dateEndIso || entry.dateNote ? (
              <div>
                <span className="block text-muted">Intervalo de datas</span>
                {entry.dateEndIso ? (
                  <p className="mt-0.5 font-semibold text-ink">
                    {formatFullDateBr(entry.isoDate)} até {formatFullDateBr(entry.dateEndIso)}
                  </p>
                ) : null}
                {entry.dateNote ? (
                  <p className="mt-0.5 text-muted">{entry.dateNote}</p>
                ) : null}
              </div>
            ) : null}

            {entry.notes ? (
              <div>
                <span className="block text-muted">Observações</span>
                <p className="mt-0.5 text-ink">{entry.notes}</p>
              </div>
            ) : null}

            {entry.raw ? (
              <div>
                <span className="block text-muted">Registro original (raw)</span>
                <p className="mt-1 rounded-xl border border-line bg-white px-3 py-2 font-mono text-xs text-[#334155]">
                  {entry.raw}
                </p>
              </div>
            ) : null}
          </div>

          {entry.kind === 'assignment' ? (
            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-semibold text-[#334155]">
                  Mensagem de WhatsApp desta designação
                </span>
                <button
                  type="button"
                  onClick={() => void copyMessage()}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-indigo hover:underline"
                >
                  {copied ? <Check size={13} /> : <Copy size={13} />}
                  {copied ? 'Copiada!' : 'Copiar'}
                </button>
              </div>
              <div className="rounded-xl border border-line bg-[#F8FAFC] p-3.5 whitespace-pre-line text-xs leading-relaxed text-ink">
                {whatsappPreview}
              </div>
            </div>
          ) : null}
        </div>

        <div className="flex items-center justify-between border-t border-line px-6 py-4">
          {onOpenDateInPlanner ? (
            <button
              type="button"
              onClick={() => {
                onClose()
                onOpenDateInPlanner(entry.isoDate)
              }}
              className="text-xs font-semibold text-indigo hover:underline"
            >
              Abrir data em Designações ({periodTypeLabel(entry.periodType ?? 'morning')})
            </button>
          ) : (
            <span />
          )}
          <div className="flex items-center gap-2">
            {onDelete ? (
              <button
                type="button"
                onClick={onDelete}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 text-xs font-semibold text-[#B91C1C] hover:bg-[#FEE2E2]"
              >
                <Trash2 size={14} />
                Excluir registro
              </button>
            ) : null}
            <button
              type="button"
              onClick={onClose}
              className="h-9 rounded-xl border border-line bg-white px-4 text-xs font-semibold text-ink hover:bg-[#F8FAFC]"
            >
              Fechar
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

function ManualWorkSessionModal({
  defaultIsoDate,
  locations,
  territories,
  segments,
  conductorOptions,
  onClose,
  onSave,
}: {
  defaultIsoDate: string
  locations: MeetingLocationRecord[]
  territories: TerritoryRecord[]
  segments: TerritorySegmentRecord[]
  conductorOptions: ConductorOption[]
  onClose: () => void
  onSave: (payload: {
    isoDate: string
    periodType: DeparturePeriodType
    locationName: string
    conductorNames: string[]
    territory: TerritoryRecord
    completedSegmentIds: string[]
    pendingSegmentIds: string[]
    completionState: 'completed' | 'partial'
    notes: string
  }) => Promise<void>
}) {
  const [isoDate, setIsoDate] = useState(defaultIsoDate)
  const [periodType, setPeriodType] = useState<DeparturePeriodType>('morning')
  const [locationName, setLocationName] = useState(locations[0]?.name ?? '')
  const [conductorInput, setConductorInput] = useState('')
  const [territoryId, setTerritoryId] = useState(territories[0]?.id ?? '')
  const [completionState, setCompletionState] = useState<'completed' | 'partial'>('completed')
  const [selectedSegIds, setSelectedSegIds] = useState<string[]>([])
  const [notes, setNotes] = useState('')
  const [saving, setSaving] = useState(false)
  const [errMsg, setErrMsg] = useState('')

  const selectedTerritory = useMemo(
    () => territories.find((t) => t.id === territoryId) ?? null,
    [territories, territoryId],
  )

  const terrSegments = useMemo(
    () => segments.filter((s) => s.territoryId === territoryId),
    [segments, territoryId],
  )

  useEffect(() => {
    setSelectedSegIds(terrSegments.map((s) => s.id))
  }, [territoryId, terrSegments])

  async function handleSubmit() {
    if (!isoDate) {
      setErrMsg('Informe a data.')
      return
    }
    if (!selectedTerritory) {
      setErrMsg('Selecione um território.')
      return
    }
    const conductorNames = conductorInput
      .split(/[,/]+/)
      .map((s) => s.trim())
      .filter(Boolean)

    const completedSegmentIds =
      completionState === 'completed'
        ? terrSegments.map((s) => s.id)
        : selectedSegIds
    const doneSet = new Set(completedSegmentIds)
    const pendingSegmentIds = terrSegments
      .filter((s) => !doneSet.has(s.id))
      .map((s) => s.id)

    setSaving(true)
    setErrMsg('')
    try {
      await onSave({
        isoDate,
        periodType,
        locationName: locationName.trim() || 'Saída manual',
        conductorNames,
        territory: selectedTerritory,
        completedSegmentIds,
        pendingSegmentIds,
        completionState,
        notes,
      })
    } catch (err) {
      setErrMsg(
        err instanceof Error && err.message
          ? err.message
          : 'Não foi possível salvar o registro manual.',
      )
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4 backdrop-blur-[2px]">
      <div className="w-full max-w-lg overflow-hidden rounded-3xl border border-line bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-line px-6 py-4">
          <div>
            <h3 className="text-base font-semibold text-ink">
              Adicionar registro manual
            </h3>
            <p className="mt-0.5 text-xs text-muted">
              Se já existir registro para a mesma data, período e território, ele será atualizado.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-muted hover:bg-[#F8FAFC] hover:text-ink"
          >
            <X size={16} />
          </button>
        </div>

        <div className="space-y-3.5 p-6">
          {errMsg ? (
            <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs font-medium text-[#B91C1C]">
              {errMsg}
            </div>
          ) : null}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-muted">Data</label>
              <input
                type="date"
                value={isoDate}
                onChange={(e) => setIsoDate(e.target.value)}
                className="h-10 w-full rounded-xl border border-line bg-white px-3 text-sm text-ink outline-none focus:border-indigo"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-muted">Período</label>
              <select
                value={periodType}
                onChange={(e) => setPeriodType(e.target.value as DeparturePeriodType)}
                className="h-10 w-full rounded-xl border border-line bg-white px-3 text-sm text-ink outline-none focus:border-indigo"
              >
                <option value="morning">Saída da manhã</option>
                <option value="afternoon">Saída da tarde</option>
                <option value="sunday">Saída de domingo</option>
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-muted">
              Local da saída
            </label>
            <input
              type="text"
              list="manual-location-suggestions"
              value={locationName}
              onChange={(e) => setLocationName(e.target.value)}
              placeholder="Ex.: Salão do Reino ou Casa do irmão..."
              className="h-10 w-full rounded-xl border border-line bg-white px-3 text-sm text-ink outline-none focus:border-indigo"
            />
            <datalist id="manual-location-suggestions">
              {locations.map((loc) => (
                <option key={loc.id} value={loc.name} />
              ))}
            </datalist>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-muted">
              Dirigente(s)
            </label>
            <input
              type="text"
              list="manual-conductor-suggestions"
              value={conductorInput}
              onChange={(e) => setConductorInput(e.target.value)}
              placeholder="Ex.: Marcos Fernandes, Eber"
              className="h-10 w-full rounded-xl border border-line bg-white px-3 text-sm text-ink outline-none focus:border-indigo"
            />
            <datalist id="manual-conductor-suggestions">
              {conductorOptions.map((c) => (
                <option key={c.id} value={c.name} />
              ))}
            </datalist>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-muted">
                Território
              </label>
              <select
                value={territoryId}
                onChange={(e) => setTerritoryId(e.target.value)}
                className="h-10 w-full rounded-xl border border-line bg-white px-3 text-sm text-ink outline-none focus:border-indigo"
              >
                {territories.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.code} — {t.regionName}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-muted">Estado</label>
              <select
                value={completionState}
                onChange={(e) =>
                  setCompletionState(e.target.value as 'completed' | 'partial')
                }
                className="h-10 w-full rounded-xl border border-line bg-white px-3 text-sm text-ink outline-none focus:border-indigo"
              >
                <option value="completed">Trabalhado (concluído)</option>
                <option value="partial">Parcial</option>
              </select>
            </div>
          </div>

          {completionState === 'partial' && terrSegments.length > 0 ? (
            <div>
              <span className="mb-1.5 block text-xs font-medium text-muted">
                Segmentos trabalhados:
              </span>
              <div className="flex flex-wrap gap-1.5">
                {terrSegments.map((seg) => {
                  const checked = selectedSegIds.includes(seg.id)
                  return (
                    <button
                      key={seg.id}
                      type="button"
                      onClick={() =>
                        setSelectedSegIds((prev) =>
                          checked
                            ? prev.filter((id) => id !== seg.id)
                            : [...prev, seg.id],
                        )
                      }
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                        checked
                          ? 'border-[#16A34A] bg-[#DCFCE7] text-[#166534]'
                          : 'border-line bg-[#F8FAFC] text-muted'
                      }`}
                    >
                      {checked ? <Check size={12} /> : null}
                      {seg.description}
                    </button>
                  )
                })}
              </div>
            </div>
          ) : null}

          <div>
            <label className="mb-1 block text-xs font-medium text-muted">
              Observações
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Opcional"
              className="h-10 w-full rounded-xl border border-line bg-white px-3 text-sm text-ink outline-none focus:border-indigo"
            />
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-line px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            className="h-9 rounded-xl border border-line bg-white px-4 text-xs font-semibold text-ink hover:bg-[#F8FAFC]"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSubmit()}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-indigo px-4 text-xs font-semibold text-white hover:bg-indigo/90 disabled:opacity-50"
          >
            <Check size={14} />
            {saving ? 'Salvando...' : 'Salvar registro'}
          </button>
        </div>
      </div>
    </div>
  )
}
