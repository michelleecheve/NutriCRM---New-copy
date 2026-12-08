import React, { useState } from 'react';
import { X, RotateCcw, Loader2 } from 'lucide-react';

export const FIELD_LABEL: Record<string, string> = {
  // Paciente
  first_name: 'Nombre', last_name: 'Apellido', age: 'Edad', birthdate: 'Fecha de nacimiento', sex: 'Sexo',
  email: 'Correo', phone: 'Teléfono', cui: 'CUI', occupation: 'Ocupación', study: 'Estudios', status: 'Estado',
  consultmotive: 'Motivo de consulta', clinicalbackground: 'Antecedentes clínicos', diagnosis: 'Diagnóstico',
  family_history: 'Antecedentes familiares', medications: 'Medicamentos', supplements: 'Suplementos',
  allergies: 'Alergias', dietary_preferences: 'Preferencias y aversiones',
  regular_period: 'Ciclo regular', period_duration: 'Duración del ciclo', first_period_age: 'Edad primer ciclo',
  menstrual_others: 'Otros (ciclo)', categ_discipline: 'Disciplina', sport_age: 'Edad deportiva',
  competencia: 'Competencia', sports_profile: 'Perfil deportivo', sleep_hours: 'Horas de sueño',
  others_notes: 'Otras notas',
  // Evaluación y general
  title: 'Título', date: 'Fecha', notes: 'Notas', weight: 'Peso', height: 'Talla', imc: 'IMC', gender: 'Sexo',
  // Antropometría
  biceps: 'Bíceps', triceps: 'Tríceps', subscapular: 'Subescapular', supraspinal: 'Supraespinal',
  abdomen: 'Abdomen', thigh: 'Muslo', calf: 'Pantorrilla', iliac_crest: 'Cresta ilíaca',
  skinfold_sum: 'Suma de pliegues', humerus: 'Húmero', femur: 'Fémur', wrist: 'Muñeca',
  arm_relaxed: 'Brazo relajado', arm_contracted: 'Brazo contraído', waist: 'Cintura', umbilical: 'Umbilical',
  hip: 'Cadera', abdominal_low: 'Abdomen bajo', thigh_right: 'Muslo derecho', thigh_left: 'Muslo izquierdo',
  calf_girth: 'Pantorrilla (perímetro)', body_fat_pct: '% Grasa', lean_mass_pct: '% Masa magra',
  lean_mass_kg: 'Masa magra (kg)', fat_kg: 'Grasa (kg)', muscle_mass_kg: 'Masa muscular (kg)',
  bone_mass: 'Masa ósea', residual_mass: 'Masa residual', endomorfo: 'Endomorfo', mesomorfo: 'Mesomorfo',
  ectomorfo: 'Ectomorfo', x: 'X', y: 'Y', aks: 'AKS', meta_complied: 'Meta cumplida',
  // Bioimpedancia (camelCase en BD)
  thighLeft: 'Muslo izquierdo', thighRight: 'Muslo derecho', abdominalLow: 'Abdomen bajo',
  calfGirth: 'Pantorrilla (perímetro)', armRelaxed: 'Brazo relajado', armContracted: 'Brazo contraído',
  water_pct: '% Agua', muscle_mass: 'Masa muscular', visceral_fat: 'Grasa visceral', bmr: 'TMB',
  metabolic_age: 'Edad metabólica', physique_rating: 'Complexión',
  // Dieta
  meals_per_day: 'Comidas por día', excluded_foods: 'Alimentos excluidos',
  recall_24h: 'Recordatorio 24 horas', food_frequency: 'Frecuencia alimentaria',
};

type Section = { title: string; fields: string[] };

const MEASURE_SECTIONS: Section[] = [
  { title: 'Datos generales', fields: ['date', 'weight', 'height', 'imc', 'age', 'gender'] },
  { title: 'Pliegues', fields: ['biceps', 'triceps', 'subscapular', 'supraspinal', 'abdomen', 'thigh', 'calf', 'iliac_crest', 'skinfold_sum'] },
  { title: 'Diámetros', fields: ['humerus', 'femur', 'wrist'] },
  { title: 'Perímetros', fields: ['arm_relaxed', 'arm_contracted', 'waist', 'umbilical', 'hip', 'abdominal_low', 'thigh_right', 'thigh_left', 'calf_girth'] },
  { title: 'Composición corporal', fields: ['body_fat_pct', 'lean_mass_pct', 'lean_mass_kg', 'fat_kg', 'muscle_mass_kg', 'bone_mass', 'residual_mass'] },
  { title: 'Somatotipo', fields: ['endomorfo', 'mesomorfo', 'ectomorfo', 'x', 'y', 'aks'] },
  { title: 'Notas', fields: ['meta_complied', 'notes'] },
];

const SECTIONS: Record<string, Section[]> = {
  patients: [
    { title: 'Datos personales', fields: ['first_name', 'last_name', 'age', 'birthdate', 'sex', 'email', 'phone', 'cui', 'occupation', 'study', 'status'] },
    { title: 'Clínico', fields: ['consultmotive', 'clinicalbackground', 'diagnosis', 'family_history', 'medications', 'supplements', 'allergies', 'dietary_preferences'] },
    { title: 'Ciclo menstrual', fields: ['regular_period', 'period_duration', 'first_period_age', 'menstrual_others'] },
    { title: 'Perfil deportivo', fields: ['categ_discipline', 'sport_age', 'competencia', 'sports_profile'] },
    { title: 'Otros', fields: ['sleep_hours', 'others_notes'] },
  ],
  evaluations: [{ title: 'Evaluación', fields: ['title', 'date', 'notes'] }],
  measurements: MEASURE_SECTIONS,
  bioimpedancia_measurements: [
    { title: 'Datos generales', fields: ['date', 'weight', 'height', 'imc', 'age', 'gender'] },
    { title: 'Composición', fields: ['body_fat_pct', 'water_pct', 'muscle_mass', 'bone_mass', 'visceral_fat', 'bmr', 'metabolic_age', 'physique_rating'] },
    { title: 'Perímetros', fields: ['waist', 'umbilical', 'hip', 'thighLeft', 'thighRight', 'abdominalLow', 'calfGirth', 'armRelaxed', 'armContracted'] },
    { title: 'Notas', fields: ['meta_complied', 'notes'] },
  ],
  dietary_evaluations: [
    { title: 'Datos generales', fields: ['date', 'meals_per_day', 'excluded_foods', 'notes'] },
    { title: 'Recordatorio 24 horas', fields: ['recall_24h'] },
    { title: 'Frecuencia alimentaria', fields: ['food_frequency'] },
  ],
};

// Campos que nunca se muestran (ids, sesión, portal)
const HIDDEN = new Set(['id', 'owner_id', 'patient_id', 'evaluation_id', 'created_at', 'registered_at', 'access_token', 'access_code']);
// Cualquier campo que sea un identificador interno ("id", "menu_id", "linkedEvaluationId", ...)
export const isIdKey = (k: string) =>
  k.toLowerCase() === 'id' ||
  /(^|_)id$/i.test(k) ||                                                        // menu_id, owner_id
  /[a-z]Id$/.test(k) ||                                                         // dietaryEvaluationId
  /(evaluation|patient|dietary|menu|owner|measurement|template|meal|food)\w*id$/i.test(k); // dietaryevaluationid
const isHidden = (k: string) => HIDDEN.has(k) || isIdKey(k) || k.startsWith('portal_');

const isEmpty = (v: any) =>
  v === null || v === undefined || v === '' || (Array.isArray(v) && v.length === 0) ||
  (typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === 0);

const label = (k: string) => FIELD_LABEL[k] || k.replace(/_/g, ' ');

const plain = (v: any): string => {
  if (v === true) return 'Sí';
  if (v === false) return 'No';
  if (v === null || v === undefined || v === '') return '(vacío)';
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
};

// Texto corrido para valores anidados, sin identificadores internos
const inlineText = (v: any): string => {
  if (Array.isArray(v)) return v.map(inlineText).join(', ');
  if (typeof v === 'object' && v !== null) {
    return Object.entries(v)
      .filter(([k, val]) => !isIdKey(k) && !isEmpty(val))
      .map(([k, val]) => `${label(k)}: ${inlineText(val)}`)
      .join(' · ');
  }
  return plain(v);
};

const renderValue = (v: any): React.ReactNode => {
  if (Array.isArray(v)) {
    return (
      <div className="space-y-2">
        {v.map((item, i) => (
          <div key={i} className="rounded-md bg-white border border-slate-100 px-2.5 py-1.5">
            {typeof item === 'object' && item !== null ? (
              <div className="space-y-0.5">
                {Object.entries(item)
                  .filter(([k, val]) => !isIdKey(k) && !isEmpty(val))
                  .map(([k, val]) => (
                    <p key={k} className="text-sm text-slate-700">
                      <span className="text-slate-500">{label(k)}:</span>{' '}
                      {typeof val === 'object' ? inlineText(val) : plain(val)}
                    </p>
                  ))}
              </div>
            ) : (
              <p className="text-sm text-slate-700">{plain(item)}</p>
            )}
          </div>
        ))}
      </div>
    );
  }
  if (typeof v === 'object' && v !== null) {
    return (
      <div className="space-y-0.5">
        {Object.entries(v).filter(([k, val]) => !isIdKey(k) && !isEmpty(val)).map(([k, val]) => (
          <p key={k} className="text-sm text-slate-700">
            <span className="text-slate-500">{label(k)}:</span> {typeof val === 'object' ? inlineText(val) : plain(val)}
          </p>
        ))}
      </div>
    );
  }
  return <span className="text-sm text-slate-800 whitespace-pre-wrap break-words">{plain(v)}</span>;
};

const sameVal = (a: any, b: any) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

type Props = {
  table: string;
  tableLabel: string;
  data: any;                 // versión guardada (row_data)
  current?: any;             // fila actual, para resaltar lo que cambió
  changedAt: string;
  onClose: () => void;
  onRestore?: () => Promise<void>;
};

export const HistoryVersionModal: React.FC<Props> = ({ table, tableLabel, data, current, changedAt, onClose, onRestore }) => {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  const sections = SECTIONS[table] || [];
  const known = new Set(sections.flatMap(s => s.fields));
  const leftover = Object.keys(data).filter(k => !known.has(k) && !isHidden(k) && !isEmpty(data[k]));
  const allSections: Section[] = [...sections, ...(leftover.length ? [{ title: 'Otros datos', fields: leftover }] : [])];

  const when = new Date(changedAt).toLocaleString('es-GT', { day: '2-digit', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });

  const doRestore = async () => {
    if (!onRestore) return;
    setBusy(true);
    try { await onRestore(); } finally { setBusy(false); }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={() => !busy && onClose()}>
      <div className="bg-white rounded-2xl w-full max-w-2xl max-h-[85vh] flex flex-col shadow-xl" onClick={e => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-4 p-5 border-b border-slate-100">
          <div>
            <h3 className="text-lg font-bold text-slate-800">{tableLabel}</h3>
            <p className="text-xs text-slate-500 mt-0.5">Así estaba antes del cambio del {when}</p>
            <p className="text-xs text-slate-400 mt-1">Los datos que hoy son distintos aparecen resaltados.</p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400"><X className="w-5 h-5" /></button>
        </div>

        <div className="overflow-y-auto p-5 space-y-5">
          {allSections.map(sec => {
            const rows = sec.fields.filter(k => !isEmpty(data[k]) || (current && !isEmpty(current[k]) && !sameVal(data[k], current[k])));
            if (rows.length === 0) return null;
            return (
              <div key={sec.title}>
                <p className="text-xs font-bold text-slate-400 uppercase tracking-wide mb-2">{sec.title}</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {rows.map(k => {
                    const changed = current ? !sameVal(data[k], current[k]) : false;
                    const wide = Array.isArray(data[k]) || (typeof data[k] === 'object' && data[k] !== null) || String(data[k] ?? '').length > 60;
                    return (
                      <div
                        key={k}
                        className={`rounded-lg px-3 py-2 border ${wide ? 'sm:col-span-2' : ''} ${
                          changed ? 'bg-amber-50 border-amber-200' : 'bg-slate-50 border-slate-100'
                        }`}
                      >
                        <p className="text-[11px] font-semibold text-slate-500">{label(k)}</p>
                        <div className="mt-0.5">{isEmpty(data[k]) ? <span className="text-sm text-slate-400">(vacío)</span> : renderValue(data[k])}</div>
                        {changed && (
                          <p className="text-[11px] text-amber-700 mt-1">
                            Ahora: {isEmpty(current?.[k]) ? '(vacío)' : typeof current?.[k] === 'object' ? 'ver ficha actual' : plain(current?.[k])}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        <div className="flex items-center justify-end gap-2 p-4 border-t border-slate-100">
          <button onClick={onClose} disabled={busy} className="px-4 py-2 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-50">
            Cerrar
          </button>
          {onRestore && (
            confirming ? (
              <>
                <button onClick={() => setConfirming(false)} disabled={busy} className="px-4 py-2 rounded-xl text-sm font-medium text-slate-500 hover:bg-slate-50">
                  Cancelar
                </button>
                <button
                  onClick={doRestore}
                  disabled={busy}
                  className="flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-50"
                >
                  {busy && <Loader2 className="w-4 h-4 animate-spin" />} Confirmar restauración
                </button>
              </>
            ) : (
              <button
                onClick={() => setConfirming(true)}
                className="flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700"
              >
                <RotateCcw className="w-4 h-4" /> Restaurar esta versión
              </button>
            )
          )}
        </div>
      </div>
    </div>
  );
};
