export type ResultadoRendicion = 'CONFORME'|'DANADO'|'FALTANTE'|'CONSUMIDO';
export function unidadDiscreta(unidad?:string):boolean {
  return ['UND','UNIDAD','CAJA','PAQUETE','PAR'].includes((unidad??'').trim().toUpperCase());
}
export function mil(value:unknown):number|null {
  if(typeof value!=='number'||!Number.isFinite(value)||value<0||!Number.isSafeInteger(Math.round(value*1000)))return null;
  const n=Math.round(value*1000);
  return Math.abs(value*1000-n)<=Math.max(1e-7,Number.EPSILON*Math.abs(value*1000)*2)?n:null;
}
export function rendicion(saldo:number,devuelta:unknown,danada:unknown,consumo:unknown,unidad?:string){
  const s=mil(saldo),d=mil(devuelta),a=mil(danada),c=mil(consumo);
  if(s===null||d===null||a===null||c===null||d>s||a>d||c>s-d||
    (unidadDiscreta(unidad)&&[s,d,a,c].some(x=>x%1000!==0)))return null;
  const falta=s-d-c;
  const resultado:ResultadoRendicion=a>0?'DANADO':falta>0?'FALTANTE':c>0?'CONSUMIDO':'CONFORME';
  return {cantidadDevuelta:d/1000,cantidadApta:(d-a)/1000,consumoAdicional:c/1000,
    danada:a/1000,faltante:falta/1000,resultado};
}

export type UsoRecurso = ''|'SI'|'NO';
export type ModoDevolucion = ''|'TODO'|'PARTE'|'NADA';
export type CondicionDevolucion = ''|'APTO'|'DANADO'|'MIXTO';
export type DestinoNoDevuelto = ''|'CONSUMIDO'|'FALTANTE'|'MIXTO';
export interface RendicionGuiada {
  uso:UsoRecurso;
  devolucion:ModoDevolucion;
  devuelta:number|null;
  condicion:CondicionDevolucion;
  danada:number|null;
  destino:DestinoNoDevuelto;
  consumo:number|null;
}
export const rendicionVacia=():RendicionGuiada=>({uso:'',devolucion:'',devuelta:null,
  condicion:'',danada:null,destino:'',consumo:null});
export function pasoCantidad(unidad?:string):number {return unidadDiscreta(unidad)?1:0.001;}
export function cantidadEnRango(value:unknown,min:number,max:number,unidad?:string):boolean {
  const n=mil(value),lo=mil(min),hi=mil(max);
  return n!==null&&lo!==null&&hi!==null&&n>=lo&&n<=hi&&(!unidadDiscreta(unidad)||n%1000===0);
}
export function restarCantidad(a:unknown,b:unknown):number {
  const x=mil(a),y=mil(b);return x===null||y===null?0:Math.max(0,x-y)/1000;
}
export function cantidadParcialPosible(total:number,unidad?:string):boolean {
  return (mil(total)??0)>=2*(mil(pasoCantidad(unidad))??1);
}
export function cantidadRetornada(saldo:number,unidad:string|undefined,g:RendicionGuiada):number|null {
  if(!cantidadEnRango(saldo,0,saldo,unidad))return null;
  if(saldo===0)return 0;
  if(!g.uso)return null;
  if(g.devolucion==='TODO')return saldo;
  if(g.devolucion==='NADA')return 0;
  const paso=pasoCantidad(unidad);
  return g.devolucion==='PARTE'&&cantidadParcialPosible(saldo,unidad)&&
    cantidadEnRango(g.devuelta,paso,restarCantidad(saldo,paso),unidad)?g.devuelta:null;
}
export function resolverRendicionGuiada(saldo:number,unidad:string|undefined,g:RendicionGuiada){
  const devuelta=cantidadRetornada(saldo,unidad,g);
  if(devuelta===null)return null;
  if(saldo===0)return rendicion(0,0,0,0,unidad);
  const restante=restarCantidad(saldo,devuelta),paso=pasoCantidad(unidad);
  let danada=0,consumo=0;
  if(devuelta>0){
    if(g.condicion==='DANADO')danada=devuelta;
    else if(g.condicion==='MIXTO'){
      if(!cantidadEnRango(g.danada,paso,restarCantidad(devuelta,paso),unidad))return null;
      danada=g.danada!;
    }else if(g.condicion!=='APTO')return null;
  }
  if(restante>0&&g.uso==='SI'){
    if(g.destino==='CONSUMIDO')consumo=restante;
    else if(g.destino==='MIXTO'){
      if(!cantidadEnRango(g.consumo,paso,restarCantidad(restante,paso),unidad))return null;
      consumo=g.consumo!;
    }else if(g.destino!=='FALTANTE')return null;
  }
  return rendicion(saldo,devuelta,danada,consumo,unidad);
}
