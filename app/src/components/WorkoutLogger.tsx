import {
  Lightbulb,
  Pause,
  Play,
  TrendingUp,
  ArrowUpDown,
  Calculator,
  Check,
  ChevronUp,
  Flame,
  Heart,
  Link2,
  ListChecks,
  MoreHorizontal,
  Pin,
  Plus,
  RefreshCw,
  Scissors,
  StickyNote,
  Timer,
  Trash2,
  Trophy,
  Watch,
  Weight,
} from 'lucide-react';
import { ask } from '../dialog';
import { useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { MUSCLE_LABELS } from '../../../shared/exercises';
import { isExerciseFinished, nextPendingSet, toggleSet } from '../../../shared/session';
import { alignPrevious, estimate1RM, exerciseHistory, formatDuration, formatSeconds, lastSessionSets, workoutSetCount, workoutVolume } from '../../../shared/stats';
import { platesFor, warmupSets } from '../../../shared/tools';
import type { Exercise, SetType, Workout, WorkoutExercise, WorkoutSet } from '../../../shared/types';
import { uid } from '../../../shared/types';
import { rest, useRest } from '../rest';
import { repTarget, suggestNext } from '../../../shared/progression';
import { plannedDurationSec, shouldNotifyTarget, stopwatchElapsedSec, stopwatchMatches, stopwatchTarget } from '../../../shared/stopwatch';
import { stopwatch, useStopwatch } from '../stopwatch';
import { createDeloadSuggestion, deloadPendingSets, evaluateStagnation } from '../../../shared/deload';
import { useHeartRate } from '../hr';
import { toast } from '../toast';
import { clock, useNow, useStore, useWakeLock } from '../store';
import RestPicker from './RestPicker';
import DevicesSheet from './DevicesSheet';
import ExercisePicker from './ExercisePicker';
import ExerciseInfo from './ExerciseInfo';
import { ExerciseMedia, NumberField, Sheet, WeightField } from './ui';
import { DEFAULT_BAR_LB, DEFAULT_PLATES_LB, fmtMass, fmtWeight, fromUnit, toUnit, weightUnit } from '../../../shared/units';
import { ReorderSheet, moveItem } from './Reorder';
import './WorkoutLogger.css';
import { SET_LABEL, SET_NAMES, SET_TYPES } from '../../../shared/set-types';

import { EFFORT_OPTIONS, effortFromRpe, effortToRpe, type EffortScale } from '../../../shared/effort';

type Edit = (fn: (w: Workout) => void) => void;

// Registro de un entrenamiento. mode="live": en curso (cronómetro, descansos). mode="edit": editar uno ya guardado.
export default function WorkoutLogger({
  workout: w,
  edit,
  mode,
  onFinish,
  onDiscard,
  onExercise,
}: {
  workout: Workout;
  edit: Edit;
  mode: 'live' | 'edit';
  onFinish: () => void;
  onDiscard: () => void;
  onExercise?: (id: string) => void;
}) {
  const { data, settings } = useStore();
  const targets = useRef({ id: w.id, exercises: structuredClone(w.exercises) });
  if (targets.current.id !== w.id) targets.current = { id: w.id, exercises: structuredClone(w.exercises) };
  const [dismissed, setDismissed] = useState<Set<string>>(new Set());
  // Ejercicios terminados que se han vuelto a desplegar y ejercicios con el campo de nota abierto.
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [noteOpen, setNoteOpen] = useState<Set<string>>(new Set());
  const toggleIn = (set: Set<string>, key: string, on: boolean) => {
    const out = new Set(set);
    if (on) out.add(key);
    else out.delete(key);
    return out;
  };
  const now = useNow();
  const restState = useRest();
  const [picker, setPicker] = useState<{ replace?: number } | null>(null);
  const [menu, setMenu] = useState<number | null>(null);
  const [reorder, setReorder] = useState(false);
  const [info, setInfo] = useState<string | null>(null);
  const [plates, setPlates] = useState<number | null>(null);
  const exMap = useMemo(() => new Map(data.exercises.map((e) => [e.id, e])), [data.exercises]);
  const exerciseIds = JSON.stringify([...new Set(w.exercises.map((e) => e.exerciseId))]);
  const stagnationData = useRef(data);
  stagnationData.current = data;
  const stagnation = useMemo(() => {
    const priorData = { ...stagnationData.current, workouts: data.workouts.filter((x) => x.id !== w.id && x.startedAt < w.startedAt) };
    return new Map(
      (JSON.parse(exerciseIds) as string[]).map((id) => {
        const report = mode === 'live' ? evaluateStagnation(priorData, id, w.startedAt) : null;
        return [id, { report, recommendation: report && createDeloadSuggestion(report, exMap.get(id)) }];
      }),
    );
  }, [data.workouts, w.id, w.startedAt, exerciseIds, exMap, mode]);
  useWakeLock(mode === 'live' && settings.keepAwake);

  // El cronómetro solo existe en el entreno en curso; al editar uno pasado el tiempo se escribe a mano.
  const storedStopwatch = useStopwatch();
  const sw = mode === 'live' && storedStopwatch && stopwatchMatches(storedStopwatch, w) ? storedStopwatch : null;
  const routine = data.routines.find((r) => r.id === w.routineId);
  useEffect(() => {
    if (mode === 'live' && storedStopwatch && !sw) stopwatch.clear();
  }, [mode, storedStopwatch, sw]);
  useEffect(() => {
    if (!sw || !shouldNotifyTarget(sw, now)) return;
    stopwatch.markNotified();
    if (settings.vibrate) navigator.vibrate?.(60);
  }, [sw, now, settings.vibrate]);
  // Para el cronómetro y devuelve cómo apuntar su tiempo, antes de que un cambio mueva las series de sitio.
  const flushStopwatch = () => {
    if (!sw) return () => {};
    const { ei, si } = sw;
    const durationSec = stopwatchElapsedSec(sw, Date.now());
    stopwatch.clear();
    return (n: Workout) => {
      if (durationSec > 0 && n.exercises[ei]?.sets[si]) n.exercises[ei].sets[si].durationSec = durationSec;
    };
  };
  const latestFinish = useRef(onFinish);
  latestFinish.current = onFinish;
  // El tiempo en marcha se apunta antes de terminar, para que el aviso de series sin marcar lo tenga en cuenta.
  const finish = () => {
    if (sw) flushSync(() => edit(flushStopwatch()));
    latestFinish.current();
  };

  const restLeft = restState.end ? Math.ceil((restState.end - now) / 1000) : 0;
  const hr = useHeartRate();
  const [devices, setDevices] = useState(false);

  // Historial previo (excluye el propio entrenamiento si se está editando).
  const history = useMemo(() => {
    const others = { ...data, workouts: data.workouts.filter((x) => x.id !== w.id && x.startedAt < w.startedAt) };
    const out = new Map<string, { prev: WorkoutSet[]; best1RM: number; bestWeight: number; maxReps: number }>();
    for (const id of new Set(w.exercises.map((e) => e.exerciseId))) {
      const h = exerciseHistory(others, id);
      out.set(id, {
        prev: lastSessionSets(data, id, w.startedAt, w.id),
        best1RM: Math.max(0, ...h.map((s) => s.best1RM)),
        bestWeight: Math.max(0, ...h.map((s) => s.bestWeight)),
        maxReps: Math.max(0, ...h.map((s) => s.maxReps)),
      });
    }
    return out;
  }, [data, w.id, w.startedAt, w.exercises]);

  const setField = (ei: number, si: number, patch: Partial<WorkoutSet>) => edit((n) => void Object.assign(n.exercises[ei].sets[si], patch));

  // Serie cuyo ✓ arrancó el descanso actual: si se desmarca, el descanso se cancela.
  const restFrom = useRef<string | null>(null);
  const toggleDone = (ei: number, si: number) => {
    const wasDone = w.exercises[ei].sets[si].done;
    if (!wasDone && settings.vibrate) navigator.vibrate?.(25);
    // Si el cronómetro de esta serie está activo, su tiempo es el de la serie.
    const timed = sw?.ei === ei && sw.si === si ? stopwatchElapsedSec(sw, Date.now()) : 0;
    const running = timed > 0 ? { durationSec: timed } : {};
    if (sw?.ei === ei && sw.si === si) stopwatch.clear();
    const r = toggleSet(data, w, ei, si, running);
    edit((n) => void Object.assign(n, structuredClone(r.workout)));
    const key = `${ei}:${si}`;
    if (mode === 'live' && r.restSec > 0) {
      rest.start(r.restSec);
      restFrom.current = key;
    } else if (mode === 'live' && wasDone && restFrom.current === key && rest.get().end) {
      rest.stop();
      restFrom.current = null;
    }
    // Lleva la vista a la siguiente serie pendiente.
    const nx = nextPendingSet(r.workout);
    if (mode === 'live' && nx && !w.exercises[ei].sets[si].done) setTimeout(() => document.getElementById(`set-${nx.ei}-${nx.si}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 80);
  };
  const cursor = mode === 'live' ? nextPendingSet(w) : null;
  const next = (() => {
    if (!cursor) return null;
    const we = w.exercises[cursor.ei];
    const s = we.sets[cursor.si];
    const prev = alignPrevious(we.sets, history.get(we.exerciseId)?.prev ?? [])[cursor.si];
    const wt = s.weight ?? prev?.weight;
    const reps = s.reps ?? prev?.reps;
    const sec = s.durationSec ?? prev?.durationSec;
    const dist = s.distanceM ?? prev?.distanceM;
    const exercise = exMap.get(we.exerciseId);
    const kind = exercise?.kind ?? 'weight_reps';
    const timed = kind === 'duration' || kind === 'distance';
    const value = timed ? (sec ? formatSeconds(sec) : '') : wt || reps ? `${wt ? `${fmtWeight(wt)} × ` : ''}${reps ?? ''}` : '';
    // Con un toque solo se completa si ya se sabe qué apuntar; si no, la barra lleva a la serie para escribirlo.
    const running = sw?.ei === cursor.ei && sw.si === cursor.si;
    const ready = running || (kind === 'duration' ? !!sec : kind === 'distance' ? !!sec || !!dist : kind === 'weight_reps' ? wt !== undefined && reps !== undefined : reps !== undefined);
    const work = we.sets.filter((x) => x.type !== 'warmup');
    const step = s.type === 'warmup' ? 'Calentamiento' : `Serie ${work.indexOf(s) + 1} de ${work.length}`;
    return { name: exercise?.name ?? '', value, ready, step };
  })();
  const nextLabel = next ? `${next.name}${next.value ? ` · ${next.value}` : ''}` : '';
  const goToNext = (write: boolean) => {
    if (!cursor) return;
    const row = document.getElementById(`set-${cursor.ei}-${cursor.si}`);
    row?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    if (write) row?.querySelector('input')?.focus({ preventScroll: true });
  };

  const isPr = (we: WorkoutExercise, s: WorkoutSet, ex?: Exercise) => {
    const h = history.get(we.exerciseId);
    if (!s.done || s.type === 'warmup' || !h || (!h.best1RM && !h.maxReps)) return false;
    if (!ex || ex.kind === 'weight_reps') return estimate1RM(s.weight ?? 0, s.reps ?? 0) > h.best1RM || (s.weight ?? 0) > h.bestWeight;
    if (ex.kind === 'reps' || ex.kind === 'assisted') return (s.reps ?? 0) > h.maxReps;
    return false;
  };

  const addExercises = (es: Exercise[], superset: boolean) => {
    const sid = superset ? uid() : undefined;
    edit((n) => {
      for (const e of es) {
        const prev = lastSessionSets(data, e.id);
        const sets: WorkoutSet[] = (prev.length ? prev : [{ type: 'normal' as SetType }, { type: 'normal' as SetType }, { type: 'normal' as SetType }]).map((p) => ({ type: p.type, done: false }));
        n.exercises.push({ exerciseId: e.id, sets, supersetId: sid, restSec: settings.defaultRestSec });
      }
    });
  };

  const replaceExercise = (ei: number, e: Exercise) => {
    // Se conservan las series (y las ya hechas): reemplazar sirve sobre todo para corregir el ejercicio elegido.
    const applyTime = flushStopwatch();
    edit((n) => {
      applyTime(n);
      n.exercises[ei] = { ...n.exercises[ei], exerciseId: e.id };
    });
  };

  const elapsed = Math.round((now - Date.parse(w.startedAt)) / 1000);
  const totals = { sets: workoutSetCount(w), planned: w.exercises.reduce((n, e) => n + e.sets.length, 0), volume: workoutVolume(w, data.exercises) };

  const resting = mode === 'live' && !!restState.end && restLeft > 0;
  return (
    <section className={`active ${resting || next ? 'docked' : ''}`}>
      <div className="sticky">
        <div className="row">
          <input className="title grow" aria-label="Nombre del entrenamiento" value={w.name} onChange={(e) => edit((n) => void (n.name = e.target.value))} />
          <button className="primary" onClick={finish}>
            {mode === 'live' ? 'Terminar' : 'Guardar'}
          </button>
        </div>
        <div className="row live-stats small muted">
          {mode === 'live' && (
            <div className="live-stat icon-btn">
              <b className="live-stat-val live-time">{formatDuration(elapsed)}</b>
              <span className="live-stat-lbl muted small">
                <Timer size={12} aria-hidden="true" /> duración
              </span>
            </div>
          )}
          {mode === 'live' && hr.live && (
            <div className="live-stat hr-live">
              <b className="live-stat-val">{hr.bpm}</b>
              <span className="live-stat-lbl small">
                <Heart size={12} className="ico" aria-hidden="true" /> ppm
              </span>
            </div>
          )}
          <div className="live-stat icon-btn">
            <b className="live-stat-val">{fmtMass(totals.volume)}</b>
            <span className="live-stat-lbl muted small">
              <Weight size={12} aria-hidden="true" /> volumen
            </span>
          </div>
          <div className="live-stat icon-btn">
            <b className="live-stat-val">{mode === 'live' && totals.planned ? `${totals.sets}/${totals.planned}` : totals.sets}</b>
            <span className="live-stat-lbl muted small">
              <ListChecks size={12} aria-hidden="true" /> series
            </span>
          </div>
          {mode === 'live' && (
            <button className="ghost small devices-btn" onClick={() => setDevices(true)} aria-label="Reloj y sensores">
              <Watch size={18} />
            </button>
          )}
        </div>
        {mode === 'live' && totals.planned > 0 && (
          <div className="wprog" role="progressbar" aria-label="Series completadas" aria-valuemin={0} aria-valuemax={totals.planned} aria-valuenow={totals.sets}>
            <i style={{ width: `${(totals.sets / totals.planned) * 100}%` }} />
          </div>
        )}
      </div>

      {mode === 'edit' && <EditTimes w={w} edit={edit} />}

      {!w.exercises.length && <p className="muted center-text">Añade tu primer ejercicio para empezar.</p>}

      {w.exercises.map((we, ei) => {
        const ex = exMap.get(we.exerciseId);
        const h = history.get(we.exerciseId);
        const aligned = alignPrevious(we.sets, h?.prev ?? []);
        const targetExercise = targets.current.exercises.find((e) => e.exerciseId === we.exerciseId);
        const { report, recommendation } = stagnation.get(we.exerciseId) ?? {};
        // Los principales de un programa siguen su prescripción: ni sugerencia de progresión ni aviso de descarga.
        const programLift = !!w.program?.lifts.includes(we.exerciseId);
        const noticeKey = `${w.id}:${we.exerciseId}`;
        const ssPrev = ei > 0 && we.supersetId && w.exercises[ei - 1].supersetId === we.supersetId;
        const ssNext = we.supersetId && w.exercises[ei + 1]?.supersetId === we.supersetId;
        const kind = ex?.kind ?? 'weight_reps';
        const u = weightUnit();
        const cardKey = `${we.exerciseId}#${w.exercises.slice(0, ei).filter((x) => x.exerciseId === we.exerciseId).length}`;
        const finished = mode === 'live' && isExerciseFinished(w, ei);
        if (finished && !expanded.has(cardKey))
          return (
            <div key={ei} className={`card excard excollapsed ${we.supersetId ? 'superset' : ''} ${ssPrev ? 'ss-mid' : ''} ${ssNext ? 'ss-next' : ''}`}>
              <button className="plain row grow left" aria-expanded={false} onClick={() => setExpanded((old) => toggleIn(old, cardKey, true))}>
                <ExerciseMedia exercise={ex} size="thumb" />
                <span className="grow excollapsed-text">
                  <b>{ex?.name ?? we.exerciseId}</b>
                  <small className="muted">{finishedSummary(we, kind)}</small>
                </span>
                <Check size={20} strokeWidth={3} className="excollapsed-ok" aria-hidden="true" />
              </button>
            </div>
          );
        const [c1, c2] = kind === 'duration' ? [u, 'Tiempo'] : kind === 'distance' ? ['Metros', 'Tiempo'] : kind === 'reps' ? [`+${u}`, 'Reps'] : kind === 'assisted' ? [`-${u}`, 'Reps'] : [u, 'Reps'];
        return (
          <div key={ei} className={`card excard ${we.supersetId ? 'superset' : ''} ${ssPrev ? 'ss-mid' : ''} ${ssNext ? 'ss-next' : ''}`}>
            {we.supersetId && !ssPrev && <div className="ss-label">Superserie</div>}
            <div className="row">
              <button className="plain row grow left exinfo-open" aria-label={`Ver cómo se hace ${ex?.name ?? ''}`} disabled={!ex} onClick={() => setInfo(we.exerciseId)}>
                <ExerciseMedia exercise={ex} size="thumb" />
                <b className="grow">{ex?.name ?? we.exerciseId}</b>
              </button>
              {finished && (
                <button className="ghost" onClick={() => setExpanded((old) => toggleIn(old, cardKey, false))} aria-label={`Plegar ${ex?.name ?? 'ejercicio'}`}>
                  <ChevronUp size={20} />
                </button>
              )}
              <button className="ghost" onClick={() => setMenu(ei)} aria-label="Opciones">
                <MoreHorizontal size={20} />
              </button>
            </div>
            {ex?.stickyNote && (
              <p className="sticky-note small">
                <Pin size={16} className="ico" /> {ex.stickyNote}
              </p>
            )}
            {mode === 'live' && !programLift && (
              <SuggestionChip
                target={targetExercise?.sets.find((s) => s.repsMin !== undefined && s.type !== 'warmup' && s.type !== 'drop')}
                targetSec={
                  kind === 'duration'
                    ? plannedDurationSec(
                        routine,
                        ei,
                        we.exerciseId,
                        Math.max(
                          0,
                          we.sets.findIndex((s) => !s.done && s.type !== 'warmup'),
                        ),
                      )
                    : undefined
                }
                we={we}
                ex={ex}
                prev={h?.prev ?? []}
                onApply={(p) => edit((n) => n.exercises[ei].sets.forEach((s) => !s.done && s.type !== 'warmup' && Object.assign(s, p)))}
              />
            )}
            {recommendation && !programLift && !dismissed.has(noticeKey) && (
              <div className="stagnation small muted">
                <details>
                  <summary>Rendimiento de las últimas sesiones</summary>
                  <p>{recommendation.userMessage}</p>
                  {report?.type === 'estancamiento_esfuerzo' && we.sets.some((s) => !s.done && s.type !== 'warmup') && (
                    <button
                      className="ghost small"
                      onClick={() => {
                        const kept = deloadPendingSets(we.sets);
                        const removed = we.sets.map((s, index) => ({ s: structuredClone(s), index })).filter(({ index }) => !kept.includes(we.sets[index]));
                        const applyTime = flushStopwatch();
                        edit((n) => {
                          applyTime(n);
                          n.exercises[ei].sets = deloadPendingSets(n.exercises[ei].sets);
                        });
                        setDismissed((old) => new Set(old).add(noticeKey));
                        toast.undo('Descarga aplicada', () => {
                          edit((n) => {
                            const target = n.exercises[ei]?.exerciseId === we.exerciseId ? n.exercises[ei] : n.exercises.find((e) => e.exerciseId === we.exerciseId);
                            removed.forEach(({ s, index }) => target?.sets.splice(Math.min(index, target.sets.length), 0, s));
                          });
                          setDismissed((old) => new Set([...old].filter((key) => key !== noticeKey)));
                        });
                      }}
                    >
                      Aplicar descarga
                    </button>
                  )}
                  <button className="ghost small" onClick={() => setDismissed((old) => new Set(old).add(noticeKey))}>
                    Descartar aviso para esta sesión
                  </button>
                </details>
              </div>
            )}
            <div className="exmeta">
              {mode === 'live' && <RestPicker value={we.restSec ?? settings.defaultRestSec} onChange={(v) => edit((n) => void (n.exercises[ei].restSec = v))} />}
              {!we.notes && !noteOpen.has(cardKey) && (
                <button className="ghost small icon-btn exmeta-note" onClick={() => setNoteOpen((old) => toggleIn(old, cardKey, true))}>
                  <StickyNote size={16} aria-hidden="true" /> Nota
                </button>
              )}
            </div>
            {(we.notes || noteOpen.has(cardKey)) && (
              <input
                className="notes"
                aria-label={`Notas de ${ex?.name ?? 'este ejercicio'}`}
                placeholder="Notas…"
                autoFocus={!we.notes}
                value={we.notes ?? ''}
                onFocus={() => setNoteOpen((old) => (old.has(cardKey) ? old : toggleIn(old, cardKey, true)))}
                onChange={(e) => edit((n) => void (n.exercises[ei].notes = e.target.value || undefined))}
              />
            )}
            <div className="exprog" role="progressbar" aria-label="Series completadas" aria-valuemin={0} aria-valuemax={we.sets.length} aria-valuenow={we.sets.filter((x) => x.done).length}>
              <div style={{ width: `${we.sets.length ? (100 * we.sets.filter((x) => x.done).length) / we.sets.length : 0}%` }} />
            </div>
            <div className={`sets ${settings.showRpe ? 'rpe' : ''}`}>
              <div className="set head">
                <span>Serie</span>
                <span>Anterior</span>
                <span>{c1}</span>
                <span>{c2}</span>
                {settings.showRpe && <span>{(settings.effortScale ?? 'rpe').toUpperCase()}</span>}
                <span>
                  <Check size={14} aria-label="Hecha" />
                </span>
              </div>
              {we.sets.map((s, si) => (
                <SetRow
                  key={si}
                  id={`set-${ei}-${si}`}
                  isNext={cursor?.ei === ei && cursor.si === si}
                  n={we.sets.slice(0, si + 1).filter((x) => x.type !== 'warmup').length}
                  s={s}
                  target={targetExercise?.sets[si]}
                  prev={aligned[si]}
                  ex={ex}
                  pr={isPr(we, s, ex)}
                  showRpe={settings.showRpe}
                  effortScale={settings.effortScale ?? 'rpe'}
                  canTime={mode === 'live'}
                  timer={sw?.ei === ei && sw.si === si ? { sec: stopwatchElapsedSec(sw, now), running: sw.startedAt !== null, targetSec: sw.targetSec } : undefined}
                  onStopwatch={() => {
                    if (sw?.ei === ei && sw.si === si) return void stopwatch.toggle();
                    // Solo hay un cronómetro: empezar otro guarda antes el tiempo del que estuviera activo.
                    if (sw) edit(flushStopwatch());
                    stopwatch.start(
                      { workoutId: w.id, exerciseId: we.exerciseId, ei, si },
                      kind === 'duration' ? stopwatchTarget(plannedDurationSec(routine, ei, we.exerciseId, si), s.durationSec) : undefined,
                    );
                  }}
                  onSaveStopwatch={() => edit(flushStopwatch())}
                  onDiscardStopwatch={stopwatch.clear}
                  onChange={(p) => setField(ei, si, p)}
                  onToggle={() => toggleDone(ei, si)}
                  onRemove={() => {
                    // Deshacer vuelve a meter solo esa serie (no revierte lo que hayas hecho después).
                    const removed = structuredClone(we.sets[si]);
                    const exId = we.exerciseId;
                    const applyTime = flushStopwatch();
                    edit((n) => {
                      applyTime(n);
                      n.exercises[ei].sets.splice(si, 1);
                    });
                    toast.undo('Serie borrada', () =>
                      edit((n) => {
                        const target = n.exercises[ei]?.exerciseId === exId ? n.exercises[ei] : n.exercises.find((x) => x.exerciseId === exId);
                        target?.sets.splice(Math.min(si, target.sets.length), 0, removed);
                      }),
                    );
                  }}
                  onPlates={() => setPlates(s.weight ?? aligned[si]?.weight ?? 0)}
                />
              ))}
            </div>
            <button
              className="ghost full icon-btn"
              onClick={() =>
                edit((n) => {
                  const last = n.exercises[ei].sets.at(-1);
                  n.exercises[ei].sets.push({
                    type: last?.type === 'warmup' ? 'normal' : (last?.type ?? 'normal'),
                    weight: last?.weight,
                    reps: last?.reps,
                    durationSec: last?.durationSec,
                    distanceM: last?.distanceM,
                    done: false,
                  });
                })
              }
            >
              <Plus size={16} /> Añadir serie
            </button>
          </div>
        );
      })}

      <textarea
        className="notes"
        rows={1}
        aria-label="Notas del entrenamiento"
        placeholder="Notas del entrenamiento…"
        value={w.notes ?? ''}
        onChange={(e) => edit((n) => void (n.notes = e.target.value || undefined))}
      />
      <button className="primary full icon-btn touch-target" onClick={() => setPicker({})}>
        <Plus size={18} strokeWidth={2.6} /> Añadir ejercicio
      </button>
      <button
        className={`danger full touch-target${mode === 'live' && !w.exercises.some((e) => e.sets.some((x) => x.done)) ? ' discard-apart' : ''}`}
        onClick={async () => (await ask.confirm(mode === 'live' ? '¿Descartar este entrenamiento?' : '¿Descartar los cambios?', { ok: 'Descartar', danger: true })) && onDiscard()}
      >
        {mode === 'live' ? 'Descartar entrenamiento' : 'Descartar cambios'}
      </button>

      {!resting && next && (
        <div className="nextdock" role="group" aria-label="Siguiente serie">
          <button className="plain nextdock-info" onClick={() => goToNext(false)}>
            <small>{next.step}</small>
            <b>{next.name}</b>
          </button>
          {next.value && <span className="nextdock-value">{next.value}</span>}
          {next.ready ? (
            <button className="nextdock-go on" onClick={() => cursor && toggleDone(cursor.ei, cursor.si)} aria-label="Completar siguiente serie">
              <Check size={26} strokeWidth={3} aria-hidden="true" />
            </button>
          ) : (
            <button className="nextdock-go" onClick={() => goToNext(true)}>
              Anotar
            </button>
          )}
        </div>
      )}

      {resting && (
        <div className="rest" role="timer" aria-label="Descanso">
          <div className="rest-progress" style={{ width: `${(restLeft / Math.max(1, restState.total)) * 100}%` }} />
          <div className="rest-main">
            <span>Descanso</span>
            <b>{clock(restLeft)}</b>
            {nextLabel && <small className="rest-next">Siguiente: {nextLabel}</small>}
          </div>
          <button onClick={() => rest.add(-15)} aria-label="Quitar 15 segundos">
            −15
          </button>
          <button onClick={() => rest.add(15)} aria-label="Añadir 15 segundos">
            +15
          </button>
          <button className="rest-skip" onClick={rest.stop}>
            Saltar
          </button>
        </div>
      )}

      {picker && (
        <ExercisePicker
          title={picker.replace !== undefined ? 'Reemplazar ejercicio' : 'Añadir ejercicio'}
          single={picker.replace !== undefined}
          onClose={() => setPicker(null)}
          onPick={(es, ss) => {
            if (picker.replace !== undefined) replaceExercise(picker.replace, es[0]);
            else addExercises(es, ss);
            setPicker(null);
          }}
        />
      )}
      {info && <ExerciseInfo id={info} onClose={() => setInfo(null)} onFull={onExercise && ((id) => (setInfo(null), onExercise(id)))} />}
      {menu !== null && w.exercises[menu] && (
        <ExerciseMenu
          w={w}
          ei={menu}
          edit={(fn) => {
            const applyTime = flushStopwatch();
            edit((n) => {
              applyTime(n);
              fn(n);
            });
          }}
          onClose={() => setMenu(null)}
          onReplace={() => (setPicker({ replace: menu }), setMenu(null))}
          onReorder={() => (setMenu(null), setReorder(true))}
        />
      )}
      {reorder && (
        <ReorderSheet
          items={w.exercises}
          keyOf={(we, i) => `${we.exerciseId}-${w.exercises.slice(0, i).filter((x) => x.exerciseId === we.exerciseId).length}`}
          render={(we) => {
            const e = data.exercises.find((x) => x.id === we.exerciseId);
            return (
              <span className="row">
                <ExerciseMedia exercise={e} size="thumb" />
                <span className="grow">
                  <b>{e?.name ?? we.exerciseId}</b>
                  <small className="muted">
                    {' '}
                    · {we.sets.length} {we.sets.length === 1 ? 'serie' : 'series'}
                  </small>
                </span>
              </span>
            );
          }}
          onMove={(from, to) => {
            const applyTime = flushStopwatch();
            edit((n) => {
              applyTime(n);
              n.exercises = moveItem(n.exercises, from, to);
            });
          }}
          onClose={() => setReorder(false)}
        />
      )}
      {plates !== null && <PlateCalculator initial={plates} onClose={() => setPlates(null)} />}
      {devices && <DevicesSheet onClose={() => setDevices(false)} />}
    </section>
  );
}

// Resumen de un ejercicio terminado y plegado: número de series y la mejor.
function finishedSummary(we: WorkoutExercise, kind: Exercise['kind']): string {
  const work = we.sets.filter((s) => s.done && s.type !== 'warmup');
  const count = `${work.length} ${work.length === 1 ? 'serie' : 'series'}`;
  if (!work.length) return count;
  if (kind === 'duration' || kind === 'distance') return `${count} · mejor ${formatSeconds(Math.max(...work.map((s) => s.durationSec ?? 0)))}`;
  const best = work.reduce((a, b) => ((b.weight ?? 0) > (a.weight ?? 0) || ((b.weight ?? 0) === (a.weight ?? 0) && (b.reps ?? 0) > (a.reps ?? 0)) ? b : a));
  return `${count} · mejor ${best.weight ? `${fmtWeight(best.weight)} × ` : ''}${best.reps ?? 0}`;
}

function EditTimes({ w, edit }: { w: Workout; edit: Edit }) {
  const local = (iso: string) => {
    const d = new Date(iso);
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  };
  const dur = w.endedAt ? Math.round((Date.parse(w.endedAt) - Date.parse(w.startedAt)) / 60000) : 60;
  return (
    <div className="row">
      <label className="grow">
        Fecha y hora
        <input
          type="datetime-local"
          value={local(w.startedAt)}
          onChange={(e) =>
            e.target.value &&
            edit((n) => {
              const start = new Date(e.target.value);
              n.startedAt = start.toISOString();
              n.endedAt = new Date(start.getTime() + dur * 60000).toISOString();
            })
          }
        />
      </label>
      <label className="dur-field">
        Duración (min)
        <input inputMode="numeric" value={dur} onChange={(e) => edit((n) => void (n.endedAt = new Date(Date.parse(n.startedAt) + (Number(e.target.value) || 0) * 60000).toISOString()))} />
      </label>
    </div>
  );
}

function ExerciseMenu({ w, ei, edit, onClose, onReplace, onReorder }: { w: Workout; ei: number; edit: Edit; onClose: () => void; onReplace: () => void; onReorder: () => void }) {
  const { data, settings } = useStore();
  const we = w.exercises[ei];
  const ex = data.exercises.find((e) => e.id === we.exerciseId);
  const next = w.exercises[ei + 1];
  const work = we.sets.find((s) => s.type !== 'warmup');
  const workWeight = work?.weight ?? exerciseHistory(data, we.exerciseId).at(-1)?.bestWeight ?? 0;
  return (
    <Sheet title={ex?.name} onClose={onClose}>
      <p className="muted small">{ex && MUSCLE_LABELS[ex.muscle]}</p>
      <RestPicker value={we.restSec ?? settings.defaultRestSec} onChange={(v) => edit((n) => void (n.exercises[ei].restSec = v))} />
      <div className="list">
        {ex?.kind === 'weight_reps' && workWeight > 0 && (
          <button
            className="item icon-btn"
            onClick={() => {
              // Se calcula en la unidad visible (redondeo a 2,5 kg o 5 lb) y se guarda en kg.
              const lb = weightUnit() === 'lb';
              const ws = warmupSets(toUnit(workWeight), lb ? (settings.barLb ?? DEFAULT_BAR_LB) : settings.barKg, lb ? 5 : 2.5);
              edit((n) => void n.exercises[ei].sets.unshift(...ws.map((s) => ({ type: 'warmup' as SetType, weight: fromUnit(s.weight), reps: s.reps, done: false }))));
              onClose();
            }}
          >
            <Flame size={16} /> Añadir series de calentamiento (hasta {fmtWeight(workWeight)})
          </button>
        )}
        {next && (
          <button
            className="item icon-btn"
            onClick={() => {
              edit((n) => {
                const id = n.exercises[ei].supersetId ?? n.exercises[ei + 1].supersetId ?? uid();
                n.exercises[ei].supersetId = id;
                n.exercises[ei + 1].supersetId = id;
              });
              onClose();
            }}
          >
            <Link2 size={16} /> Hacer superserie con el siguiente
          </button>
        )}
        {we.supersetId && (
          <button className="item icon-btn" onClick={() => (edit((n) => void (n.exercises[ei].supersetId = undefined)), onClose())}>
            <Scissors size={16} /> Quitar de la superserie
          </button>
        )}
        <button className="item icon-btn" onClick={onReplace}>
          <RefreshCw size={16} /> Reemplazar ejercicio
        </button>
        <button className="item icon-btn" disabled={w.exercises.length < 2} onClick={onReorder}>
          <ArrowUpDown size={16} /> Reordenar ejercicios
        </button>
        <button
          className="item danger icon-btn"
          onClick={() => {
            const removed = structuredClone(we);
            edit((n) => void n.exercises.splice(ei, 1));
            toast.undo(`${ex?.name ?? 'Ejercicio'} quitado`, () => edit((n) => void n.exercises.splice(Math.min(ei, n.exercises.length), 0, removed)));
            onClose();
          }}
        >
          <Trash2 size={16} /> Quitar ejercicio
        </button>
      </div>
    </Sheet>
  );
}

export function PlateCalculator({ initial, onClose }: { initial: number; onClose: () => void }) {
  const { settings } = useStore();
  // Trabaja en la unidad visible: en lb usa barra de 45 y discos en libras.
  const u = weightUnit();
  const lb = u === 'lb';
  const [target, setTarget] = useState<number | undefined>(initial ? toUnit(initial) : undefined);
  const [bar, setBar] = useState(lb ? (settings.barLb ?? DEFAULT_BAR_LB) : settings.barKg);
  const r = platesFor(target ?? 0, bar, lb ? (settings.platesLb ?? DEFAULT_PLATES_LB) : settings.platesKg);
  const asKg = (p: number) => fromUnit(p, u);
  return (
    <Sheet title="Calculadora de discos" onClose={onClose}>
      <div className="row plate-form">
        <label className="grow">
          Peso total ({u})
          <NumberField value={target} onChange={setTarget} autoFocus />
        </label>
        <label>
          Barra
          <select value={bar} onChange={(e) => setBar(Number(e.target.value))}>
            {(lb ? [45, 35, 25, 15, 0] : [20, 15, 10, 7, 0]).map((b) => (
              <option key={b} value={b}>
                {b} {u}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="plates">
        <div className="barbell" />
        {r.perSide.map((p, i) => {
          const k = asKg(p); // el color y el tamaño siguen el estándar en kg
          return (
            <div key={i} className={`plate p${k >= 24 ? 25 : k >= 19 ? 20 : k >= 14 ? 15 : k >= 9 ? 10 : k >= 5 ? 5 : k >= 2 ? 2 : 1}`} style={{ height: `${40 + k * 3}px` }}>
              {String(p).replace('.', ',')}
            </div>
          );
        })}
      </div>
      <p>
        Por lado: <b>{r.perSide.length ? r.perSide.map((p) => String(p).replace('.', ',')).join(' + ') : '—'}</b>
      </p>
      <p className="muted small">
        Total cargado: {String(r.achieved).replace('.', ',')} {u}
        {r.remainder ? ` (faltan ${String(r.remainder).replace('.', ',')} ${u} con tus discos)` : ''}. Configura tus discos en Ajustes.
      </p>
    </Sheet>
  );
}

function SetRow(props: {
  id: string;
  isNext: boolean;
  n: number;
  s: WorkoutSet;
  target?: WorkoutSet;
  prev?: WorkoutSet;
  ex?: Exercise;
  pr: boolean;
  showRpe: boolean;
  effortScale: EffortScale;
  canTime: boolean;
  timer?: { sec: number; running: boolean; targetSec?: number };
  onStopwatch: () => void;
  onSaveStopwatch: () => void;
  onDiscardStopwatch: () => void;
  onChange: (p: Partial<WorkoutSet>) => void;
  onToggle: () => void;
  onRemove: () => void;
  onPlates: () => void;
}) {
  const { id, isNext, n, s, prev, ex, pr, showRpe, effortScale, canTime, timer, onStopwatch, onSaveStopwatch, onDiscardStopwatch, onChange, onToggle, onRemove, onPlates } = props;
  const [typeMenu, setTypeMenu] = useState(false);
  const swipe = useSwipeSet(onRemove, onToggle);
  const swButton = useRef<HTMLButtonElement>(null);
  // Al cerrarse el panel, el foco vuelve al botón del cronómetro en vez de perderse.
  const closePanel = (action: () => void) => () => {
    action();
    swButton.current?.focus({ preventScroll: true });
  };
  const reached = !!timer?.targetSec && timer.sec >= timer.targetSec;
  const kind = ex?.kind ?? 'weight_reps';
  const prevTxt = prev
    ? kind === 'duration'
      ? formatSeconds(prev.durationSec ?? 0)
      : kind === 'distance'
        ? `${prev.distanceM ?? '-'}m`
        : `${prev.weight ? `${String(toUnit(prev.weight)).replace('.', ',')} × ` : ''}${prev.reps ?? 0}`
    : '—';
  const weightInput = (
    <WeightField
      aria-label={kind === 'assisted' ? `Asistencia (${weightUnit()})` : `Peso (${weightUnit()})`}
      placeholder={prev?.weight ? String(toUnit(prev.weight)).replace('.', ',') : ''}
      kg={s.weight}
      onChange={(weight) => onChange({ weight })}
      onDoubleClick={kind === 'weight_reps' ? onPlates : undefined}
    />
  );
  return (
    <>
      <div className={`swipe ${swipe.armed ? `armed ${swipe.armed}` : ''} ${swipe.dir ?? ''}`}>
        <div className="swipe-bg" aria-hidden="true">
          <Trash2 size={18} /> Borrar
        </div>
        <div className="swipe-bg to-done" aria-hidden="true">
          <Check size={18} strokeWidth={3} /> {s.done ? 'Desmarcar' : 'Hecha'}
        </div>
        <div id={id} className={`set ${s.done ? 'done' : ''} ${isNext ? 'next' : ''} ${showRpe ? 'rpe' : ''}`} {...swipe.handlers} style={swipe.style}>
          <button className={`settype ${s.type}`} onClick={() => setTypeMenu(true)} title="Tipo de serie">
            {SET_LABEL[s.type] || n}
            {pr && (
              <span className="pr-badge" role="img" aria-label="Récord" title="Récord">
                <Trophy size={12} aria-hidden />
              </span>
            )}
          </button>
          <span className="muted small prev" onClick={() => prev && onChange({ weight: prev.weight, reps: prev.reps, durationSec: prev.durationSec, distanceM: prev.distanceM })}>
            {prevTxt}
          </span>
          {kind === 'distance' ? (
            <NumberField aria-label="Distancia (m)" placeholder={prev?.distanceM?.toString() ?? ''} value={s.distanceM} onChange={(distanceM) => onChange({ distanceM })} />
          ) : (
            weightInput
          )}
          {kind === 'duration' || kind === 'distance' ? (
            <div className="dur">
              <NumberField
                decimals={false}
                aria-label="Tiempo (s)"
                placeholder={prev?.durationSec ? `${prev.durationSec}s` : 's'}
                value={timer ? timer.sec : s.durationSec}
                readOnly={!!timer}
                onChange={(durationSec) => onChange({ durationSec })}
              />
              {canTime && !s.done && (
                <button
                  ref={swButton}
                  type="button"
                  className={`plain sw ${timer?.running ? 'on' : ''}`}
                  onClick={onStopwatch}
                  aria-label={`${!timer ? 'Iniciar' : timer.running ? 'Pausar' : 'Reanudar'} cronómetro, serie ${n}`}
                >
                  {timer?.running ? <Pause size={16} fill="currentColor" aria-hidden="true" /> : <Play size={16} fill="currentColor" aria-hidden="true" />}
                </button>
              )}
            </div>
          ) : (
            <NumberField
              decimals={false}
              aria-label="Repeticiones"
              placeholder={!s.done && props.target?.repsMin !== undefined ? `${props.target.repsMin}-${props.target.reps}` : (prev?.reps?.toString() ?? '')}
              value={s.reps}
              onChange={(reps) => onChange({ reps })}
            />
          )}
          {showRpe && (
            <select
              aria-label={effortScale.toUpperCase()}
              className="rpe-select"
              value={effortFromRpe(s.rpe, effortScale) ?? ''}
              onChange={(e) => onChange({ rpe: effortToRpe(e.target.value === '' ? undefined : Number(e.target.value), effortScale) })}
            >
              <option value="">–</option>
              {EFFORT_OPTIONS[effortScale].map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          )}
          <button className={`check ${s.done ? 'on' : ''}`} onClick={onToggle} aria-label="Completar serie" aria-pressed={!!s.done}>
            <Check size={20} strokeWidth={3} />
          </button>
          {typeMenu && (
            <Sheet title="Tipo de serie" onClose={() => setTypeMenu(false)}>
              <div className="list">
                {SET_TYPES.map((t) => (
                  <button key={t} className={`item settype-item ${t}`} onClick={() => (onChange({ type: t }), setTypeMenu(false))}>
                    <b>{SET_LABEL[t] || '1'}</b> {SET_NAMES[t]}
                  </button>
                ))}
                {kind === 'weight_reps' && (
                  <button className="item icon-btn" onClick={() => (setTypeMenu(false), onPlates())}>
                    <Calculator size={16} /> Calculadora de discos
                  </button>
                )}
                <button className="item danger icon-btn" onClick={() => (onRemove(), setTypeMenu(false))}>
                  <Trash2 size={16} /> Borrar serie
                </button>
              </div>
            </Sheet>
          )}
        </div>
      </div>
      {timer && (
        <div className={`sw-panel ${reached ? 'reached' : ''}`} role="group" aria-label={`Cronómetro de la serie ${n}`}>
          <b className="sw-time" role="timer" aria-label="Tiempo de la serie">
            {clock(timer.sec)}
          </b>
          <span className="sw-info small">
            <span className="muted">
              {timer.running ? 'En marcha' : 'En pausa'}
              {timer.targetSec ? ` · objetivo ${formatSeconds(timer.targetSec)}` : ''}
            </span>
            <span className="sw-goal" role="status">
              {reached ? 'Objetivo alcanzado' : ''}
            </span>
          </span>
          <span className="sw-actions">
            <button type="button" className="ghost small gray" onClick={closePanel(onDiscardStopwatch)}>
              Descartar
            </button>
            <button type="button" className="ghost small" onClick={closePanel(onSaveStopwatch)}>
              Guardar tiempo
            </button>
          </span>
        </div>
      )}
    </>
  );
}

// Deslizar una serie a la izquierda la borra (como en Hevy) y a la derecha la marca como hecha (o la desmarca).
// Solo actúa en gestos horizontales, así que el scroll vertical y escribir en los campos siguen funcionando igual.
const SWIPE_DELETE_PX = 96;
const SWIPE_DONE_PX = 72;
function useSwipeSet(onDelete: () => void, onToggle: () => void) {
  const [dx, setDx] = useState(0);
  const [dragging, setDragging] = useState(false);
  const g = useRef<{ x: number; y: number; id: number; active: boolean } | null>(null);
  const swiped = useRef(false);
  const armed = dx <= -SWIPE_DELETE_PX ? 'delete' : dx >= SWIPE_DONE_PX ? 'done' : null;
  useEffect(() => {
    if (armed) navigator.vibrate?.(12);
  }, [armed]);
  const end = () => {
    const active = g.current?.active;
    g.current = null;
    if (!active) return;
    setDragging(false);
    swiped.current = true;
    setTimeout(() => (swiped.current = false), 50);
    if (armed === 'delete') {
      setDx(-window.innerWidth);
      setTimeout(() => (onDelete(), setDx(0)), 180);
    } else {
      if (armed === 'done') onToggle();
      setDx(0);
    }
  };
  return {
    armed,
    dir: dx > 0 ? 'right' : dx < 0 ? 'left' : null,
    style: dx ? { transform: `translateX(${dx}px)`, transition: dragging ? 'none' : 'transform 0.18s var(--ease)' } : undefined,
    handlers: {
      onPointerDown: (e: React.PointerEvent) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        g.current = { x: e.clientX, y: e.clientY, id: e.pointerId, active: false };
      },
      onPointerMove: (e: React.PointerEvent<HTMLElement>) => {
        const st = g.current;
        if (!st || st.id !== e.pointerId) return;
        const mx = e.clientX - st.x;
        const my = e.clientY - st.y;
        if (!st.active) {
          if (Math.abs(my) > 10) return void (g.current = null); // es scroll vertical
          if (Math.abs(mx) < 12 || Math.abs(mx) < Math.abs(my) * 1.5) return;
          st.active = true;
          setDragging(true);
          e.currentTarget.setPointerCapture(e.pointerId);
        }
        // Hacia la derecha se frena pasado el umbral: basta con armarlo.
        setDx(mx > 0 ? Math.min(mx, SWIPE_DONE_PX + (mx - SWIPE_DONE_PX) * 0.25) : mx);
      },
      onPointerUp: end,
      onPointerCancel: end,
      // Tras deslizar no se dispara el clic del botón o campo donde empezó el gesto.
      onClickCapture: (e: React.MouseEvent) => swiped.current && e.stopPropagation(),
    },
  };
}

// "Hoy: 82,5 kg × 8" (o en lb) — sobrecarga progresiva según la última sesión. Un toque lo aplica a las series pendientes.
function SuggestionChip({
  we,
  ex,
  prev,
  target,
  targetSec,
  onApply,
}: {
  target?: WorkoutSet;
  targetSec?: number;
  we: WorkoutExercise;
  ex?: Exercise;
  prev: WorkoutSet[];
  onApply: (p: Partial<WorkoutSet>) => void;
}) {
  const [open, setOpen] = useState(false);
  const pending = we.sets.filter((s) => !s.done && s.type !== 'warmup');
  if (!pending.length) return null;
  const planned = we.sets.filter((s) => s.type !== 'warmup' && s.type !== 'drop').length;
  const sug = suggestNext(prev, ex, repTarget(target ?? pending[0], planned), targetSec);
  if (!sug) return null;
  const range = target?.repsMin !== undefined && target.reps !== undefined ? target : undefined;
  const next =
    range &&
    suggestNext(
      Array.from({ length: planned }, () => ({
        type: 'normal' as const,
        done: true,
        weight: Math.max(...prev.filter((s) => s.done && s.type !== 'warmup' && s.type !== 'drop').map((s) => s.weight ?? 0)),
        reps: range.reps,
      })),
      ex,
      repTarget(range, planned),
    );
  const label = sug.durationSec ? formatSeconds(sug.durationSec) : `${sug.weight ? `${fmtWeight(sug.weight)} × ` : ''}${sug.reps ?? ''}`;
  const applied = pending.every(
    (s) => (sug.weight === undefined || s.weight === sug.weight) && (sug.reps === undefined || s.reps === sug.reps) && (sug.durationSec === undefined || s.durationSec === sug.durationSec),
  );
  return (
    <div className={`suggestion ${sug.action}`}>
      <button className="plain grow left" aria-expanded={open} onClick={() => setOpen(!open)}>
        {sug.action === 'up' ? <TrendingUp size={16} className="ico" /> : <Lightbulb size={16} className="ico" />} Hoy: <b>{label}</b>
        {open && (
          <div className="small muted">
            {sug.reason}
            {range && (
              <div>
                Objetivo: {range.repsMin}-{range.reps} reps
                {next?.weight && ex?.kind === 'weight_reps' ? ` · Si haces ${planned}×${range.reps}, la próxima vez subes a ${fmtWeight(next.weight)}.` : '.'}
              </div>
            )}
          </div>
        )}
      </button>
      <button
        className="ghost small"
        disabled={applied}
        onClick={() => (onApply({ weight: sug.weight, reps: sug.reps, durationSec: sug.durationSec }), toast.show('Sugerencia aplicada a las series pendientes'))}
      >
        {applied ? <Check size={16} aria-label="Aplicada" /> : 'Aplicar'}
      </button>
    </div>
  );
}
