import React, { useEffect, useMemo, useState } from 'react';
import { Trash2, Search, ArrowLeft, RotateCcw, FolderOpen, AlertTriangle, Loader2, User } from 'lucide-react';
import { supabaseService } from '../services/supabaseService';
import { authStore } from '../services/authStore';
import { store } from '../services/store';
import { HistoryPanel } from '../components/HistoryPanel';

type TrashItem = {
  id: string;
  source_table: string;
  row_id: string | null;
  row_data: any;
  patient_id: string | null;
  evaluation_id: string | null;
  deleted_at: string;
};

const NO_PATIENT = '__none__';

const TABLE_LABEL: Record<string, string> = {
  patients: 'Ficha del paciente',
  evaluations: 'Evaluación',
  measurements: 'Antropometría',
  bioimpedancia_measurements: 'Bioimpedancia',
  dietary_evaluations: 'Evaluación dietética',
  somatotypes: 'Somatotipo',
  menus: 'Menú',
  menu_templates: 'Plantilla de menú',
  menu_references: 'Referencia de menú',
  menu_recommendations: 'Recomendación de menú',
  patient_digital_tracking: 'Seguimiento digital',
  patient_files: 'Archivo',
  appointments: 'Cita',
  invoices: 'Pago',
};

const fmtDateTime = (iso: string) =>
  new Date(iso).toLocaleString('es-GT', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

const itemDetail = (i: TrashItem): string => {
  const d = i.row_data || {};
  switch (i.source_table) {
    case 'patients': return `${d.first_name || ''} ${d.last_name || ''}`.trim();
    case 'evaluations': return [d.title, d.date].filter(Boolean).join(' · ');
    case 'menus': return [d.name, d.date].filter(Boolean).join(' · ');
    case 'patient_files': return [d.name, d.folder].filter(Boolean).join(' · ');
    case 'appointments': return [d.patient_name, d.date, d.time].filter(Boolean).join(' · ');
    case 'invoices': return [d.description || d.category, d.amount != null ? `${d.amount}` : '', d.date].filter(Boolean).join(' · ');
    case 'menu_templates':
    case 'menu_recommendations': return d.name || '';
    case 'menu_references': return [d.type, d.kcal ? `${d.kcal} kcal` : ''].filter(Boolean).join(' · ');
    default: return d.date || '';
  }
};

export const Trash: React.FC = () => {
  const [tab, setTab] = useState<'deleted' | 'history'>('deleted');
  return (
    <div>
      <div className="max-w-5xl mx-auto px-4 md:px-8 pt-4 md:pt-8">
        <div className="inline-flex p-1 rounded-xl bg-slate-100 gap-1">
          {([['deleted', 'Eliminados'], ['history', 'Historial de cambios']] as const).map(([key, label]) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              className={`px-4 py-1.5 rounded-lg text-sm font-semibold transition-colors ${
                tab === key ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {tab === 'deleted' ? <TrashPanel /> : <HistoryPanel />}
    </div>
  );
};

const TrashPanel: React.FC = () => {
  const [items, setItems] = useState<TrashItem[]>([]);
  const [patientNames, setPatientNames] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [openPatient, setOpenPatient] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [confirmPurge, setConfirmPurge] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [trash, patients] = await Promise.all([
        supabaseService.getTrashItems(),
        supabaseService.getPatients().catch(() => [] as any[]),
      ]);
      const names: Record<string, string> = {};
      (patients as any[]).forEach(p => {
        names[p.id] = `${p.firstName || ''} ${p.lastName || ''}`.trim();
      });
      trash.forEach(t => {
        if (t.source_table === 'patients') {
          names[t.row_id as string] = `${t.row_data.first_name || ''} ${t.row_data.last_name || ''}`.trim();
        }
      });
      setItems(trash);
      setPatientNames(names);
    } catch (e: any) {
      setError(e?.message || 'No se pudo cargar la papelera.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  // Agrupar por paciente
  const groups = useMemo(() => {
    const map = new Map<string, TrashItem[]>();
    items.forEach(i => {
      const key = i.patient_id || NO_PATIENT;
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(i);
    });
    return Array.from(map.entries()).map(([pid, list]) => ({
      pid,
      name: pid === NO_PATIENT ? 'Plantillas y referencias (sin paciente)' : (patientNames[pid] || 'Paciente sin nombre'),
      list,
      patientDeleted: list.some(i => i.source_table === 'patients'),
      lastDeleted: list.reduce((m, i) => (i.deleted_at > m ? i.deleted_at : m), ''),
    })).sort((a, b) => b.lastDeleted.localeCompare(a.lastDeleted));
  }, [items, patientNames]);

  const filteredGroups = groups.filter(g => g.name.toLowerCase().includes(search.trim().toLowerCase()));
  const current = groups.find(g => g.pid === openPatient) || null;

  // Dentro de un paciente: agrupar por evaluación
  const sections = useMemo(() => {
    if (!current) return [];

    // Carpeta sin paciente: una categoría por tipo de elemento
    if (current.pid === NO_PATIENT) {
      const CATEGORY_ORDER: [string, string][] = [
        ['appointments', 'Citas'],
        ['invoices', 'Pagos'],
        ['menu_templates', 'Plantillas de menú'],
        ['menu_references', 'Referencias de menú'],
        ['menu_recommendations', 'Recomendaciones de menú'],
      ];
      const known = new Set(CATEGORY_ORDER.map(([t]) => t));
      const cats = CATEGORY_ORDER
        .map(([table, title]) => ({
          key: table,
          title,
          list: current.list.filter(i => i.source_table === table),
        }))
        .filter(c => c.list.length > 0);
      const other = current.list.filter(i => !known.has(i.source_table));
      if (other.length) cats.push({ key: 'other', title: 'Otros', list: other });
      return cats;
    }

    const evalRows = new Map<string, TrashItem>();
    current.list.forEach(i => { if (i.source_table === 'evaluations') evalRows.set(i.row_id as string, i); });

    const out: { key: string; title: string; subtitle?: string; list: TrashItem[] }[] = [];
    const patientRows = current.list.filter(i => i.source_table === 'patients');
    if (patientRows.length) out.push({ key: 'patient', title: 'Ficha del paciente', list: patientRows });

    const byEval = new Map<string, TrashItem[]>();
    const loose: TrashItem[] = [];
    current.list.forEach(i => {
      if (i.source_table === 'patients') return;
      const evId = i.source_table === 'evaluations' ? (i.row_id as string) : i.evaluation_id;
      if (evId) {
        if (!byEval.has(evId)) byEval.set(evId, []);
        byEval.get(evId)!.push(i);
      } else loose.push(i);
    });
    byEval.forEach((list, evId) => {
      const ev = evalRows.get(evId);
      out.push({
        key: evId,
        title: ev ? `Evaluación: ${itemDetail(ev) || 'sin título'}` : 'Evaluación existente (solo se eliminaron algunos datos)',
        subtitle: ev ? undefined : 'La evaluación sigue activa; se restaurarán estos datos dentro de ella.',
        list: list.sort((a, b) => (a.source_table === 'evaluations' ? -1 : b.source_table === 'evaluations' ? 1 : 0)),
      });
    });
    if (loose.length) out.push({ key: 'loose', title: 'Otros elementos', list: loose });
    return out;
  }, [current]);

  const toggle = (id: string) => {
    setSelected(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };
  const toggleMany = (list: TrashItem[]) => {
    setSelected(prev => {
      const next = new Set(prev);
      const allIn = list.every(i => next.has(i.id));
      list.forEach(i => (allIn ? next.delete(i.id) : next.add(i.id)));
      return next;
    });
  };

  const selectedItems = items.filter(i => selected.has(i.id));

  // Padres que siguen en la papelera y que hay que restaurar junto con lo seleccionado
  const computeExtras = (sel: TrashItem[]): TrashItem[] => {
    const inSel = new Set(sel.map(i => i.id));
    const extras = new Map<string, TrashItem>();
    const addIf = (table: string, rowId: string | null | undefined) => {
      if (!rowId) return;
      const found = items.find(t => t.source_table === table && t.row_id === rowId);
      if (found && !inSel.has(found.id)) extras.set(found.id, found);
    };
    const visit = (i: TrashItem) => {
      if (i.source_table !== 'patients') addIf('patients', i.patient_id);
      if (i.source_table !== 'evaluations') addIf('evaluations', i.evaluation_id);
      if (i.source_table === 'patient_digital_tracking') addIf('menus', i.row_data?.menu_id);
    };
    sel.forEach(visit);
    // La evaluación agregada también necesita su paciente
    Array.from(extras.values()).forEach(visit);
    return Array.from(extras.values());
  };

  const [pendingRestore, setPendingRestore] = useState<{ all: TrashItem[]; extras: TrashItem[] } | null>(null);

  const startRestore = () => {
    if (!selectedItems.length) return;
    const extras = computeExtras(selectedItems);
    if (extras.length > 0) {
      setPendingRestore({ all: [...selectedItems, ...extras], extras });
    } else {
      handleRestore(selectedItems);
    }
  };

  const handleRestore = async (toRestore: TrashItem[]) => {
    if (!toRestore.length) return;
    setBusy(true); setError(null); setMessage(null);
    try {
      // El seguimiento digital depende del menú: va en una segunda llamada
      const first = toRestore.filter(i => i.source_table !== 'patient_digital_tracking');
      const last = toRestore.filter(i => i.source_table === 'patient_digital_tracking');
      let n = 0;
      if (first.length) n += await supabaseService.restoreTrashItems(first.map(i => i.id));
      if (last.length) n += await supabaseService.restoreTrashItems(last.map(i => i.id));
      // Refrescar el store local (pacientes, evaluaciones, citas, pagos) para que lo restaurado aparezca ya
      const uid = authStore.getCurrentUser()?.id;
      if (uid) await store.initForUser(uid);
      setMessage(`Se restauraron ${n} elemento(s). Ya puedes verlos en la app.`);
      setSelected(new Set());
      setPendingRestore(null);
      await load();
    } catch (e: any) {
      setPendingRestore(null);
      setError(`No se pudo restaurar: ${e?.message || 'error desconocido'}`);
    } finally {
      setBusy(false);
    }
  };

  const handlePurge = async () => {
    if (!selectedItems.length) return;
    setBusy(true); setError(null); setMessage(null);
    try {
      await supabaseService.purgeTrashItems(selectedItems);
      setMessage(`Se eliminaron ${selectedItems.length} elemento(s) de forma permanente.`);
      setSelected(new Set());
      setConfirmPurge(false);
      await load();
    } catch (e: any) {
      setError(`No se pudo eliminar: ${e?.message || 'error desconocido'}`);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (openPatient && !groups.some(g => g.pid === openPatient)) setOpenPatient(null);
  }, [groups, openPatient]);

  return (
    <div className="max-w-5xl mx-auto p-4 md:p-8">
      <div className="flex items-center gap-3 mb-2">
        <div className="w-10 h-10 rounded-xl bg-emerald-50 flex items-center justify-center">
          <Trash2 className="w-5 h-5 text-emerald-600" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-slate-800">Papelera</h1>
          <p className="text-sm text-slate-500">Lo que elimines se guarda aquí. Puedes restaurarlo o borrarlo de forma definitiva.</p>
        </div>
      </div>

      {error && (
        <div className="mt-4 p-3 rounded-xl bg-red-50 border border-red-100 text-sm text-red-700">{error}</div>
      )}
      {message && (
        <div className="mt-4 p-3 rounded-xl bg-emerald-50 border border-emerald-100 text-sm text-emerald-700">{message}</div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-20 text-slate-400">
          <Loader2 className="w-6 h-6 animate-spin" />
        </div>
      ) : !current ? (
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

          {filteredGroups.length === 0 ? (
            <div className="text-center py-20 text-slate-400">
              <Trash2 className="w-10 h-10 mx-auto mb-3 opacity-40" />
              <p className="text-sm">{items.length === 0 ? 'La papelera está vacía.' : 'Sin resultados.'}</p>
            </div>
          ) : (
            <div className="mt-4 grid gap-2">
              {filteredGroups.map(g => (
                <button
                  key={g.pid}
                  onClick={() => { setOpenPatient(g.pid); setSelected(new Set()); setMessage(null); setConfirmPurge(false); }}
                  className="flex items-center gap-3 p-4 bg-white rounded-xl border border-slate-100 hover:border-emerald-200 hover:bg-emerald-50/30 text-left transition-colors"
                >
                  {g.pid === NO_PATIENT
                    ? <FolderOpen className="w-5 h-5 text-slate-400" />
                    : <User className="w-5 h-5 text-slate-400" />}
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-slate-800 truncate">{g.name}</p>
                    <p className="text-xs text-slate-500">
                      {g.list.length} elemento(s) · último: {fmtDateTime(g.lastDeleted)}
                    </p>
                  </div>
                  {g.patientDeleted && (
                    <span className="text-xs font-medium text-red-600 bg-red-50 px-2 py-1 rounded-lg">Paciente eliminado</span>
                  )}
                </button>
              ))}
            </div>
          )}
        </>
      ) : (
        <>
          <button
            onClick={() => { setOpenPatient(null); setSelected(new Set()); setConfirmPurge(false); }}
            className="mt-6 flex items-center gap-2 text-sm font-medium text-slate-500 hover:text-slate-800"
          >
            <ArrowLeft className="w-4 h-4" /> Volver a la papelera
          </button>
          <h2 className="mt-2 text-xl font-bold text-slate-800">{current.name}</h2>

          <div className="mt-4 space-y-4">
            {sections.map(sec => {
              const allSelected = sec.list.every(i => selected.has(i.id));
              return (
                <div key={sec.key} className="bg-white rounded-xl border border-slate-100 overflow-hidden">
                  <div className="flex items-center gap-3 px-4 py-3 bg-slate-50/60 border-b border-slate-100">
                    <input
                      type="checkbox"
                      checked={allSelected}
                      onChange={() => toggleMany(sec.list)}
                      className="w-4 h-4 accent-emerald-600"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-800 truncate">{sec.title}</p>
                      {sec.subtitle && <p className="text-xs text-slate-500">{sec.subtitle}</p>}
                    </div>
                  </div>
                  <ul className="divide-y divide-slate-50">
                    {sec.list.map(i => (
                      <li key={i.id} className="flex items-center gap-3 px-4 py-2.5">
                        <input
                          type="checkbox"
                          checked={selected.has(i.id)}
                          onChange={() => toggle(i.id)}
                          className="w-4 h-4 accent-emerald-600"
                        />
                        <div className="flex-1 min-w-0">
                          <p className="text-sm text-slate-700 truncate">
                            <span className="font-medium">{TABLE_LABEL[i.source_table] || i.source_table}</span>
                            {itemDetail(i) && <span className="text-slate-500"> · {itemDetail(i)}</span>}
                          </p>
                        </div>
                        <span className="text-xs text-slate-400 whitespace-nowrap">{fmtDateTime(i.deleted_at)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>

          {/* Barra de acciones */}
          <div className="sticky bottom-4 mt-6">
            <div className="bg-white border border-slate-200 shadow-lg rounded-2xl p-3 flex flex-wrap items-center gap-3">
              <span className="text-sm text-slate-600 flex-1">
                {selectedItems.length} seleccionado(s)
              </span>
              <button
                onClick={startRestore}
                disabled={busy || selectedItems.length === 0}
                className="flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-40"
              >
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <RotateCcw className="w-4 h-4" />} Restaurar
              </button>
              <button
                onClick={() => setConfirmPurge(true)}
                disabled={busy || selectedItems.length === 0}
                className="flex items-center gap-2 px-4 py-2 rounded-xl bg-white border border-red-200 text-red-600 text-sm font-semibold hover:bg-red-50 disabled:opacity-40"
              >
                <Trash2 className="w-4 h-4" /> Eliminar permanentemente
              </button>
            </div>
          </div>
        </>
      )}

      {pendingRestore && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={() => !busy && setPendingRestore(null)}>
          <div className="bg-white rounded-2xl p-6 max-w-md w-full shadow-xl" onClick={e => e.stopPropagation()}>
            <div className="flex items-center gap-3 mb-3">
              <div className="w-10 h-10 rounded-full bg-emerald-50 flex items-center justify-center">
                <RotateCcw className="w-5 h-5 text-emerald-600" />
              </div>
              <h3 className="text-lg font-bold text-slate-800">Se restaurará también</h3>
            </div>
            <p className="text-sm text-slate-600 mb-3">
              Para restaurar lo que seleccionaste, también hay que recuperar lo siguiente, porque depende de ello:
            </p>
            <ul className="space-y-1.5 mb-2">
              {pendingRestore.extras.map(e => (
                <li key={e.id} className="text-sm text-slate-700 bg-slate-50 rounded-lg px-3 py-2">
                  <span className="font-medium">{TABLE_LABEL[e.source_table] || e.source_table}</span>
                  {itemDetail(e) && <span className="text-slate-500"> · {itemDetail(e)}</span>}
                </li>
              ))}
            </ul>
            <div className="flex justify-end gap-2 mt-6">
              <button
                onClick={() => setPendingRestore(null)}
                disabled={busy}
                className="px-4 py-2 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-50"
              >
                Cancelar
              </button>
              <button
                onClick={() => handleRestore(pendingRestore.all)}
                disabled={busy}
                className="flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-50"
              >
                {busy && <Loader2 className="w-4 h-4 animate-spin" />} Restaurar todo
              </button>
            </div>
          </div>
        </div>
      )}

      {confirmPurge && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={() => !busy && setConfirmPurge(false)}>
          <div className="bg-white rounded-2xl p-6 max-w-md w-full shadow-xl" onClick={e => e.stopPropagation()}>
            <div className="flex items-center gap-3 mb-3">
              <div className="w-10 h-10 rounded-full bg-red-50 flex items-center justify-center">
                <AlertTriangle className="w-5 h-5 text-red-600" />
              </div>
              <h3 className="text-lg font-bold text-slate-800">Eliminar permanentemente</h3>
            </div>
            <p className="text-sm text-slate-600">
              Vas a eliminar {selectedItems.length} elemento(s) de forma definitiva. Esta acción no se puede deshacer
              y los archivos adjuntos también se borrarán.
            </p>
            <div className="flex justify-end gap-2 mt-6">
              <button
                onClick={() => setConfirmPurge(false)}
                disabled={busy}
                className="px-4 py-2 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-50"
              >
                Cancelar
              </button>
              <button
                onClick={handlePurge}
                disabled={busy}
                className="flex items-center gap-2 px-4 py-2 rounded-xl bg-red-600 text-white text-sm font-semibold hover:bg-red-700 disabled:opacity-50"
              >
                {busy && <Loader2 className="w-4 h-4 animate-spin" />} Eliminar definitivamente
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
