import { canFinalize, canRegister, diagnosisLabel, errorMessage, percentValue, suggestedMode, validationMessage } from './inteligencia-presentacion';
import type { IaFrame, IaReport, IaValidation } from './inteligencia.model';

const rejected = (codigo: string, normalized?: string): IaValidation => ({ aceptada: false, codigo, codigo_normalizado: normalized, mensaje: 'Detalle interno' });
const frame = (aceptada: boolean, count: number, allowed: boolean): IaFrame => ({
  ancho: 640, alto: 480, fotograma: 1, validacion: { aceptada, codigo: aceptada ? 'aceptado' : 'organo_no_reconocido', mensaje: '' },
  organos: [], detecciones: [], latencia_ms: 100,
  resumen: { fotogramas_autorizados: count, fotogramas_bloqueados: 0, organos: {}, organos_detallados: 0, latencia_media_ms: 100 },
  acciones: { puede_finalizar: allowed, puede_registrar: false },
});

describe('Presentación de análisis inteligente', () => {
  it('distingue los cuatro modos cuando no se reconoce el palto', () => {
    const v = rejected('organo_no_reconocido', 'palto_no_reconocido');
    expect(validationMessage(v, 'general')).toBe('No se identificó un árbol de palto.');
    expect(validationMessage(v, 'hojas')).toContain('hojas de palto');
    expect(validationMessage(v, 'tallos')).toContain('tallos de palto');
    expect(validationMessage(v, 'frutos')).toContain('frutos de palto');
  });
  it('conserva compatibilidad con los códigos anteriores', () => {
    expect(validationMessage(rejected('organo_no_reconocido'), 'frutos')).toContain('frutos de palto');
    expect(validationMessage(rejected('calidad_insuficiente'), 'hojas')).toContain('enfoque');
    expect(validationMessage(rejected('confianza_insuficiente'), 'hojas')).toContain('verificar');
  });
  it('solo sugiere un cambio de modo explícitamente autorizado como sugerencia', () => {
    const v = { ...rejected('modo_incompatible', 'organo_incorrecto'), modo_sugerido: 'hojas' as const };
    expect(suggestedMode(v, 'general')).toBe('hojas');
    expect(suggestedMode(v, 'hojas')).toBeNull();
    expect(suggestedMode({ ...v, aceptada: true }, 'general')).toBeNull();
  });
  it('bloquea finalizar una captura rechazada incluso si hay capturas anteriores', () => {
    expect(canFinalize(null)).toBeFalse();
    expect(canFinalize(frame(false, 0, false))).toBeFalse();
    expect(canFinalize(frame(false, 1, true))).toBeFalse();
    expect(canFinalize(frame(true, 0, true))).toBeFalse();
    expect(canFinalize(frame(true, 1, false))).toBeFalse();
    expect(canFinalize(frame(true, 1, true))).toBeTrue();
  });
  it('exige comprobante y autorización de registro', () => {
    const r: IaReport = { modo: 'hojas', resumen: frame(true, 1, true).resumen, elementos: [], hallazgos_sin_atribucion: [], evidencias: [], estado: '', nota: '', comprobante: 'firma', acciones: { puede_finalizar: false, puede_registrar: true } };
    expect(canRegister(r)).toBeTrue();
    expect(canRegister({ ...r, comprobante: '' })).toBeFalse();
    expect(canRegister({ ...r, acciones: { puede_finalizar: false, puede_registrar: false } })).toBeFalse();
    expect(canRegister({ ...r, resumen: frame(true, 0, false).resumen })).toBeFalse();
  });
  it('no multiplica porcentajes normalizados ni inventa valores inválidos', () => {
    expect(percentValue(94.58, .1)).toBe(94.58);
    expect(percentValue(undefined, .5)).toBe(50);
    expect(percentValue(NaN, 1.5)).toBeNull();
    expect(percentValue(0, .5)).toBe(0);
  });
  it('no muestra códigos ni detalles técnicos al usuario', () => {
    expect(errorMessage(409, 'sin_capturas_autorizadas')).toBe('Realice una captura válida.');
    expect(errorMessage(503, 'error_inferencia')).toBe('No se pudo analizar la imagen.');
    expect(errorMessage(500, 'stack trace')).not.toContain('stack trace');
    expect(diagnosisLabel('ambiguo')).toBe('Hallazgos en conflicto');
    expect(diagnosisLabel('sin_hallazgos')).toBe('Sin hallazgos concluyentes');
    expect(diagnosisLabel('sin_sintomas_detectados')).toBe('Sin síntomas reconocidos');
  });
});
