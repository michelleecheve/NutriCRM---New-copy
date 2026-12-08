import React, { useEffect, useMemo, useState } from 'react';
import { History, Search, ArrowLeft, RotateCcw, Loader2, User } from 'lucide-react';
import { supabaseService } from '../services/supabaseService';
import { authStore } from '../services/authStore';
import { store } from '../services/store';
import { HistoryVersionModal } from './HistoryVersionModal';

type Version = {
  id: string;
  source_table: string;
  row_id: string;
  row_data: any;
  evaluation_id: string | null;
  changed_at: string;
};

const TABLE_LABEL: Record<string, string> = {
  patients: 'Ficha del paciente',
  evaluations: 'Evaluación',
  measurements: 'Antropometría',
  bioimpedancia_measurements: 'Bioimpedancia',
  dietary_evaluations: 'Evaluación dietética',
};

const fmtDateTime = (iso: string) =>
  new Date(iso).toLocaleString('es-GT', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

const rowTitle = (v: Version): string => {
  const d = v.row_data || {};
  if (v.source_table === 'patients') return `${d.first_name || ''} ${d.last_name || ''}`.trim();
  if (v.source_table === 'evaluations') return [d.title, d.date].filter(Boolean).join(' · ');
  return d.date || '';
};

export const HistoryPanel: React.FC = () => {
  const [summary, setSummary] = useState<Array<{ patient_id: string | null; changed_at: string }>>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [openPatient, setOpenPatient] = useState<string | null>(null);
  const [versions, setVersions] = useState<Version[]>([]);
  const [current, setCurrent] = useState<Record<string, Record<string, any>>>({});
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [viewing, setViewing] = useState<Version | null>(null);

  const loadSummary = async () => {
    setLoading(true);
    setError(null);
    try {
      const [sum, patients] = await Promise.all([
        supabaseService.getHistorySummary(),
        supabaseService.getPatients().catch(() => [] as any[]),
      ]);
      const n: Record<string, string> = {};
      (patients as any[]).forEach(p => { n[p.id] = `${p.firstName || ''} ${p.lastName || ''}`.trim(); });
      setSummary(sum);
      setNames(n);
    } catch (e: any) {
      setError(e?.message || 'No se pudo cargar el historial.');
    } finally {
      setLoading(false);
    }
  };

  const loadDetail = async (patientId: string) => {
    setLoadingDetail(true);
    setError(null);
    try {
      const vs = await supabaseService.getHistoryForPatient(patientId);
      const byTable = new Map<string, Set<string>>();
      vs.forEach(v => {
        if (!byTable.has(v.source_table)) byTable.set(v.source_table, new Set());
        byTable.get(v.source_table)!.add(v.row_id);
      });
      const cur: Record<string, Record<string, any>> = {};
      await Promise.all(Array.from(byTable.entries()).map(async ([t, ids]) => {
        cur[t] = await supabaseService.getCurrentRows(t, Array.from(ids));
      }));
      setVersions(vs);
      setCurrent(cur);
    } catch (e: any) {
      setError(e?.message || 'No se pudo cargar el detalle.');
    } finally {
      setLoadingDetail(false);
    }
  };

  useEffect(() => { loadSummary(); }, []);

  const groups = useMemo(() => {
    const map = new Map<string, { count: number; last: string }>();
    summary.forEach(s => {
      if (!s.patient_id) return;
      const g = map.get(s.patient_id);
      if (!g) map.set(s.patient_id, { count: 1, last: s.changed_at });
      else { g.count++; if (s.changed_at > g.last) g.last = s.changed_at; }
    });
    return Array.from(map.entries())
      .map(([pid, g]) => ({ pid, name: names[pid] || 'Paciente sin nombre', ...g }))
      .sort((a, b) => b.last.localeCompare(a.last));
  }, [summary, names]);

  const filtered = groups.filter(g => g.name.toLowerCase().includes(search.trim().toLowerCase()));

  // Dentro de un paciente: agrupar por tipo y por fila (registro)
  const sections = useMemo(() => {
    const byTable = new Map<string, Map<string, Version[]>>();
    versions.forEach(v => {
      if (!byTable.has(v.source_table)) byTable.set(v.source_table, new Map());
      const rows = byTable.get(v.source_table)!;
      if (!rows.has(v.row_id)) rows.set(v.row_id, []);
      rows.get(v.row_id)!.push(v);
    });
    return Array.from(byTable.entries()).map(([table, rows]) => ({
      table,
      rows: Array.from(rows.entries()).map(([rowId, vs]) => ({ rowId, vs })),
    }));
  }, [versions]);

  const handleRestore = async (id: string) => {
    setBusy(true); setError(null); setMessage(null);
    try {
      await supabaseService.restoreHistoryVersion(id);
      const uid = authStore.getCurrentUser()?.id;
      if (uid) await store.initForUser(uid);
      setMessage('Versión restaurada. Si te equivocas, puedes volver a la versión anterior desde esta misma lista.');
      setConfirmId(null);
      if (openPatient) await loadDetail(openPatient);
      await loadSummary();
    } catch (e: any) {
      setError(`No se pudo restaurar: ${e?.message || 'error desconocido'}`);
      setConfirmId(null);
    } finally {
      setBusy(false);
    }
  };

  const openGroup = (pid: string) => {
    setOpenPatient(pid);
    setMessage(null);
    setConfirmId(null);
    loadDetail(pid);
  };

  return (
    <div className="max-w-5xl mx-auto p-4 md:p-8">
      <div className="flex items-center gap-3 mb-2">
        <div className="w-10 h-10 rounded-xl bg-emerald-50 flex items-center justify-center">
          <History className="w-5 h-5 text-emerald-600" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-slate-800">Historial de cambios</h1>
          <p className="text-sm text-slate-500">Cada vez que se edita una ficha, evaluación, medida o dieta se guarda la versión anterior (últimas 20 por registro).</p>
        </div>
      </div>

      {error && <div className="mt-4 p-3 rounded-xl bg-red-50 border border-red-100 text-sm text-red-700">{error}</div>}
      {message && <div className="mt-4 p-3 rounded-xl bg-emerald-50 border border-emerald-100 text-sm text-emerald-700">{message}</div>}

      {loading ? (
        <div className="flex items-center justify-center py-20 text-slate-400"><Loader2 className="w-6 h-6 animate-spin" /></div>
      ) : !openPatient ? (
        <>
          <div className="relative mt-6">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Buscar paciente"
              className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-200"
            />
          </div>
          {filtered.length === 0 ? (
            <div className="text-center py-20 text-slate-400">
              <History className="w-10 h-10 mx-auto mb-3 opacity-40" />
              <p className="text-sm">{groups.length === 0 ? 'Aún no hay cambios registrados.' : 'Sin resultados.'}</p>
            </div>
          ) : (
            <div className="mt-4 grid gap-2">
              {filtered.map(g => (
                <button
                  key={g.pid}
                  onClick={() => openGroup(g.pid)}
                  className="flex items-center gap-3 p-4 bg-white rounded-xl border border-slate-100 hover:border-emerald-200 hover:bg-emerald-50/30 text-left transition-colors"
                >
                  <User className="w-5 h-5 text-slate-400" />
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-slate-800 truncate">{g.name}</p>
                    <p className="text-xs text-slate-500">{g.count} versión(es) guardada(s) · último cambio: {fmtDateTime(g.last)}</p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </>
      ) : (
        <>
          <button
            onClick={() => { setOpenPatient(null); setVersions([]); setConfirmId(null); }}
            className="mt-6 flex items-center gap-2 text-sm font-medium text-slate-500 hover:text-slate-800"
          >
            <ArrowLeft className="w-4 h-4" /> Volver al historial
          </button>
          <h2 className="mt-2 text-xl font-bold text-slate-800">{names[openPatient] || 'Paciente'}</h2>

          {loadingDetail ? (
            <div className="flex items-center justify-center py-16 text-slate-400"><Loader2 className="w-6 h-6 animate-spin" /></div>
          ) : (
            <div className="mt-4 space-y-4">
              {sections.map(sec => (
                <div key={sec.table} className="bg-white rounded-xl border border-slate-100 overflow-hidden">
                  <div className="px-4 py-3 bg-slate-50/60 border-b border-slate-100">
                    <p className="text-sm font-semibold text-slate-800">{TABLE_LABEL[sec.table] || sec.table}</p>
                  </div>
                  <div className="divide-y divide-slate-100">
                    {sec.rows.map(row => {
                      const cur = current[sec.table]?.[row.rowId];
                      return (
                        <div key={row.rowId} className="px-4 py-3">
                          <p className="text-sm font-medium text-slate-700 mb-2">
                            {rowTitle(row.vs[0]) || 'Registro'}
                            {!cur && <span className="ml-2 text-xs font-medium text-red-600">(ya no existe; búscalo en Eliminados)</span>}
                          </p>
                          <ul className="space-y-2">
                            {row.vs.map(v => {
                              return (
                                <li key={v.id} className="rounded-lg border border-slate-100 p-3">
                                  <div className="flex items-center gap-3">
                                    <div className="flex-1 min-w-0">
                                      <p className="text-sm font-medium text-slate-700">Versión anterior al {fmtDateTime(v.changed_at)}</p>
                                    </div>
                                    <button
                                      onClick={() => setViewing(v)}
                                      className="shrink-0 px-3 py-1.5 rounded-lg border border-slate-200 text-slate-600 text-xs font-bold hover:bg-slate-50"
                                    >
                                      Ver versión
                                    </button>
                                    {cur && (
                                      confirmId === v.id ? (
                                        <div className="flex items-center gap-2 shrink-0">
                                          <button
                                            onClick={() => handleRestore(v.id)}
                                            disabled={busy}
                                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 disabled:opacity-50"
                                          >
                                            {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Confirmar
                                          </button>
                                          <button
                                            onClick={() => setConfirmId(null)}
                                            disabled={busy}
                                            className="px-3 py-1.5 rounded-lg text-xs font-medium text-slate-500 hover:bg-slate-50"
                                          >
                                            Cancelar
                                          </button>
                                        </div>
                                      ) : (
                                        <button
                                          onClick={() => setConfirmId(v.id)}
                                          className="shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-200 text-emerald-700 text-xs font-bold hover:bg-emerald-50"
                                        >
                                          <RotateCcw className="w-3.5 h-3.5" /> Restaurar esta versión
                                        </button>
                                      )
                                    )}
                                  </div>
                                </li>
                              );
                            })}
                          </ul>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {viewing && (
        <HistoryVersionModal
          table={viewing.source_table}
          tableLabel={TABLE_LABEL[viewing.source_table] || viewing.source_table}
          data={viewing.row_data}
          current={current[viewing.source_table]?.[viewing.row_id]}
          changedAt={viewing.changed_at}
          onClose={() => setViewing(null)}
          onRestore={
            current[viewing.source_table]?.[viewing.row_id]
              ? async () => { await handleRestore(viewing.id); setViewing(null); }
              : undefined
          }
        />
      )}
    </div>
  );
};
