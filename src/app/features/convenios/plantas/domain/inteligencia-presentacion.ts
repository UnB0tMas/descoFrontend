import { IA_MODES, type IaFrame, type IaMode, type IaReport, type IaValidation, type IaDiagnosis, type IaOrgan } from './inteligencia.model';

// Códigos de contrato 1.1; los anteriores se conservan durante la transición.
const VALIDATION_CODES: Record<string, string> = {
  aceptado: 'palto_reconocido', organo_no_reconocido: 'palto_no_reconocido', modo_incompatible: 'organo_incorrecto',
};
const TARGETS: Record<IaMode, string> = { general: 'un árbol de palto', hojas: 'hojas de palto', tallos: 'tallos de palto', frutos: 'frutos de palto' };
export function validationCode(v: IaValidation): string {
  return v.codigo_normalizado ?? VALIDATION_CODES[v.codigo] ?? v.codigo;
}
export function suggestedMode(v: IaValidation, mode: IaMode): IaMode | null {
  const next = v.modo_sugerido;
  return !v.aceptada && validationCode(v) === 'organo_incorrecto' && next && next !== mode && Object.prototype.hasOwnProperty.call(IA_MODES, next) ? next : null;
}
export function validationMessage(v: IaValidation, mode: IaMode): string {
  const code = validationCode(v);
  if (v.aceptada) return 'Captura válida.';
  switch (code) {
    case 'palto_no_reconocido': return 'No se pudo identificar un palto. Intente con otra imagen.';
    case 'organo_incorrecto': {
      const next = suggestedMode(v, mode);
      return next ? `Seleccione ${IA_MODES[next].toLowerCase()} para analizar esta imagen.` : `Enfoque ${TARGETS[mode]}.`;
    }
    case 'confianza_insuficiente': return 'No se pudo identificar un palto. Intente con otra imagen.';
    case 'calidad_insuficiente': return 'Mejore la iluminación o el enfoque.';
    default: return 'No se pudo validar la captura.';
  }
}
const ERRORS: Record<string, string> = {
  solicitud_invalida: 'Revise los datos e intente nuevamente.', imagen_invalida: 'Seleccione otra imagen.',
  sesion_no_autorizada: 'Vuelva a ingresar para continuar.', acceso_denegado: 'No tiene permiso para esta acción.',
  analisis_no_disponible: 'El análisis ya no está disponible. Inicie otro.', ruta_no_disponible: 'Operación no disponible.',
  evidencia_no_disponible: 'Imagen no disponible.', metodo_no_permitido: 'Operación no disponible.',
  fuente_incompatible: 'Inicie otro análisis para cambiar la captura.', analisis_finalizado: 'El análisis ya finalizó.',
  analisis_en_curso: 'Espere a que termine el análisis.', sin_capturas_autorizadas: 'Realice una captura válida.',
  imagen_demasiado_grande: 'Seleccione una imagen más pequeña.', analisis_ocupado: 'Análisis ocupado. Intente nuevamente.',
  capacidad_agotada: 'Análisis ocupado. Intente nuevamente.', error_inferencia: 'No se pudo analizar la imagen.',
  servicio_no_disponible: 'El análisis no está disponible.', error_operacion: 'No se pudo completar la acción.',
};
export function errorMessage(status?: number, code?: string): string {
  if (code && Object.prototype.hasOwnProperty.call(ERRORS, code)) return ERRORS[code];
  switch (status) {
    case 401: return ERRORS['sesion_no_autorizada'];
    case 403: return ERRORS['acceso_denegado'];
    case 404: return ERRORS['analisis_no_disponible'];
    case 409: return ERRORS['analisis_en_curso'];
    case 413: return ERRORS['imagen_demasiado_grande'];
    case 422: return ERRORS['solicitud_invalida'];
    case 429: return ERRORS['analisis_ocupado'];
    case 503: return ERRORS['servicio_no_disponible'];
    default: return 'No se pudo completar la acción. Intente nuevamente.';
  }
}
const STATES: Record<string, string> = {
  no_evaluado: 'Captura no válida', sin_hallazgos: 'Sin hallazgos concluyentes',
  sin_sintomas_detectados: 'Sin síntomas reconocidos', incierto: 'Hallazgo incierto',
  ambiguo: 'Posibles afecciones', preliminar: 'Hallazgo preliminar', consistente: 'Hallazgo persistente',
};
export function diagnosisLabel(state?: string): string { return state && Object.prototype.hasOwnProperty.call(STATES, state) ? STATES[state] : 'Hallazgo preliminar'; }
export function percentValue(value?: number, fraction?: number): number | null {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100) return value;
  return typeof fraction === 'number' && Number.isFinite(fraction) && fraction >= 0 && fraction <= 1 ? fraction * 100 : null;
}
export function percentText(value?: number, fraction?: number): string {
  const result = percentValue(value, fraction);
  return result === null ? '—' : `${new Intl.NumberFormat('es-PE', { maximumFractionDigits: 2 }).format(result)} %`;
}
// Protección de la ventana: una zona aislada no acredita un árbol de palto.
// No se usa el estado del diagnóstico ni se cambia el umbral del modelo.
export function isolatedGeneralOrgan(frame: IaFrame, mode: IaMode): boolean {
  if (mode !== 'general' || !frame.validacion.aceptada) return false;
  if (frame.organos.some(o => o.organo === 'arbol')) return false;
  const v = frame.validacion;
  const threshold = percentValue(v.umbral_pct, v.umbral);
  if (threshold !== null && threshold > 0 && v.organos_alternativos?.some(o => {
    const confidence = percentValue(o.confianza_pct, o.confianza);
    return o.organo === 'arbol' && confidence !== null && confidence >= threshold;
  })) return false;
  const isDetail = (organo: string) => organo === 'hoja' || organo === 'tallo' || organo === 'fruto';
  if (frame.organos.length === 1 && isDetail(frame.organos[0].organo)) return true;
  // El resumen también puede identificar un único elemento rastreado aunque
  // la captura contenga varias regiones de inferencia del mismo elemento.
  const counted = Object.entries(frame.resumen.organos).filter(([, count]) => count > 0);
  return counted.length === 1 && counted[0][1] === 1 && isDetail(counted[0][0])
    && frame.organos.every(o => o.organo === counted[0][0]);
}
export function canFinalize(frame: IaFrame | null): boolean {
  // Política de la ventana: la última captura debe ser válida. El servidor permite cerrar
  // capturas anteriores, pero aquí se requiere volver a enfocar antes de avanzar.
  return !!frame?.validacion.aceptada && frame.resumen.fotogramas_autorizados > 0 && (frame.acciones?.puede_finalizar ?? true);
}
export function canRegister(report: IaReport | null): boolean {
  return !!report && report.resumen.fotogramas_autorizados > 0 && !!report.comprobante && (report.acciones?.puede_registrar ?? true);
}

// Proyección de presentación: no altera el diagnóstico ni el comprobante firmado.
export interface IaDisplayFinding {
  clase: string;
  nombre: string;
  confianza_pct: number | null;
}

export function displayFindings(diagnosis?: IaDiagnosis, organs: readonly IaOrgan[] = []): IaDisplayFinding[] {
  const byClass = new Map<string, IaDisplayFinding>();
  const add = (clase: string, nombre: string, pct?: number, fraction?: number): void => {
    const name = nombre.trim();
    if (clase === 'healthy' || !clase || !name) return;
    const score = percentValue(pct, fraction);
    const previous = byClass.get(clase);
    if (!previous || (score ?? -1) > (previous.confianza_pct ?? -1)) {
      byClass.set(clase, { clase, nombre: name, confianza_pct: score });
    }
  };
  // El agregado de Python es autoritativo incluso si está vacío. No rescatar
  // candidatos descartados por Python ni observaciones sin órgano de auditoría.
  if (diagnosis) {
    for (const f of diagnosis.hallazgos ?? []) add(f.clase, f.nombre, f.confianza_pct, f.confianza);
  } else {
    for (const o of organs) {
      for (const f of o.hallazgos ?? []) add(f.clase, f.nombre, f.confianza_pct, f.confianza_maxima);
    }
  }
  return [...byClass.values()].sort((a, b) => (b.confianza_pct ?? -1) - (a.confianza_pct ?? -1)
    || a.clase.localeCompare(b.clase));
}

export function emptyFindingText(diagnosis?: IaDiagnosis): string {
  return diagnosis?.estado === 'sin_sintomas_detectados' ? 'Sin síntomas reconocidos'
    : diagnosis?.estado === 'no_evaluado' ? 'Captura no válida' : 'Sin hallazgos concluyentes';
}

export function draftReview(report: IaReport): string {
  const names = displayFindings(report.diagnostico, report.elementos).map(f => f.nombre.toLocaleLowerCase('es-PE'));
  if (!names.length) {
    if (report.diagnostico?.estado === 'sin_sintomas_detectados') return 'Palto sin síntomas reconocidos en las zonas evaluadas.';
    if (report.diagnostico?.estado === 'no_evaluado') return 'Evaluación no realizada.';
    return 'Evaluación fitosanitaria sin hallazgos concluyentes.';
  }
  // Es un borrador editable, no una confirmación de enfermedad por el modelo.
  return `Palto con posibles indicios de: ${names.join(', ')}.`.slice(0, 12000);
}
