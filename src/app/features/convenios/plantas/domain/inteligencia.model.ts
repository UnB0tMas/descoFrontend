import type { AmbitoE3 } from './planta-paltera.model';
export type IaMode = 'general' | 'hojas' | 'tallos' | 'frutos';
export const IA_MODES: Record<IaMode, string> = { general: 'Análisis general', hojas: 'Hojas', tallos: 'Tallos', frutos: 'Frutos' };
export interface IaScope { ambito: AmbitoE3; plantaId: number; }
export interface IaActions { puede_finalizar: boolean; puede_registrar: boolean; }
export interface IaValidation {
  aceptada: boolean; mensaje: string; codigo: string; codigo_normalizado?: string;
  estado_nombre?: string; accion_sugerida?: string; organo_esperado?: string;
  organo_esperado_nombre?: string; modo_solicitado?: IaMode; validador_ejecutado?: boolean;
  candidatos?: number; confianza_maxima?: number; confianza_pct?: number; umbral?: number; umbral_pct?: number;
  organos_alternativos?: { organo: string; organo_nombre: string; modo: IaMode; confianza: number; confianza_pct: number }[];
  modo_sugerido?: IaMode | null; confianza_modo_sugerido?: number | null; confianza_modo_sugerido_pct?: number | null;
}
export interface IaFinding { clase: string; nombre: string; confianza_maxima: number; consistente: boolean; confianza_pct?: number; nivel_confianza?: string; estado_hallazgo?: string; alternativas_en_conflicto?: string[]; }
export interface IaOrgan { id: string; organo: string; organo_nombre?: string; caja?: number[]; hallazgos: IaFinding[]; estado: string; estado_nombre?: string; confianza_validador?: number; confianza_validador_pct?: number; }
export interface IaDetection { clase: string; nombre: string; confianza: number; confianza_pct?: number; nivel_confianza?: string; caja: number[]; organo_id: string | null; compatible?: boolean; estado_hallazgo?: string; alternativas_en_conflicto?: string[]; }
export interface IaDiagnosisFinding { clase: string; nombre: string; categoria: string; descripcion: string; recomendacion_revision: string; organos_compatibles: string[]; confianza: number; confianza_pct: number; nivel_confianza: string; estado: string; estado_nombre: string; elementos: number; sin_atribucion: number; alternativas_en_conflicto: string[]; }
export interface IaDiagnosis { version: string; alcance: 'captura' | 'sesion'; estado: string; estado_nombre: string; hallazgo_principal: string | null; hallazgos: IaDiagnosisFinding[]; requiere_revision: boolean; nota: string; }
export interface IaSummary { fotogramas_autorizados: number; fotogramas_bloqueados: number; organos: Record<string, number>; organos_detallados: number; latencia_media_ms: number; }
export interface IaFrame { modo?: IaMode; ancho: number; alto: number; fotograma: number; validacion: IaValidation; organos: IaOrgan[]; detecciones: IaDetection[]; resumen: IaSummary; latencia_ms: number; diagnostico?: IaDiagnosis; acciones?: IaActions; refinamiento?: { estado: string }; repetida?: boolean; }
export interface IaReport { modo: IaMode; resumen: IaSummary; elementos: IaOrgan[]; hallazgos_sin_atribucion: { nombre: string; confianza: number; confianza_pct?: number; estado_hallazgo?: string }[]; evidencias: { fotograma: number; confianza: number }[]; estado: string; nota: string; comprobante: string; diagnostico?: IaDiagnosis; acciones?: IaActions; }
export interface IaHistory { analisisId: string; modo: IaMode; resultado: string; fechaRegistro: string; usuarioId: number; }
