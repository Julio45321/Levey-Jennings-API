'use strict';
const assert=require('node:assert/strict');
const {caso,documento}=require('./fixtures/graficasCCE_V2');
const {prepararRevisionEstrategiaCCE}=require('../utils/criteriosEstrategiaCCE_V2');
const p=require('../utils/propuestasEstrategiaCCE_V2');
function evid(n,opts={}){
    const x=caso(n,{meta:18,...opts},'Nivel '+n),e=documento(x,n);
    return {x,e:{evaluacion:e,resultadoVigente:x.resultado,ultimaEvaluacion:{_id:e._id,version:e.version}}};
}
const a=evid(1),b=evid(2);
const cuerpo={evaluacionesIds:[a.e.evaluacion._id,b.e.evaluacion._id],
    planificacion:{metodoSeleccion:'sigma',nivelesControl:['Nivel 1','Nivel 2'],justificacionSeleccion:'Ensayo ficticio'}};
const preview=(body=cuerpo,ev=[a.e,b.e])=>{
    const sol=p.validarSolicitud(body);return p.vista(prepararRevisionEstrategiaCCE({procedimiento:a.x.procedimiento,evidencias:ev,solicitud:sol.planificacion}),0);
};
const v=preview();
assert.equal(v.plan.estado,'evidencia_para_revision_tecnica');
assert.ok(v.opcionesComunes.length>0);assert.equal(v.seleccionAutomatica,false);
const opcion=v.opcionesComunes[0];
const body={...cuerpo,confirmar:true,huellaPlan:v.huellaPlan,versionAnterior:0,seleccion:{reglas:opcion.reglas,numeroMediciones:opcion.numeroMediciones,
    referencia:'Documento ficticio, tabla de trabajo',justificacion:'Propuesta manual ficticia'}};
const sol=p.validarSolicitud(body,true),d=p.crearDato(v,sol,'uid-ficticio',null);
assert.equal(d.estado,'propuesta');assert.equal(d.version,1);assert.equal(p.verificarPropuesta(d).aplicaReglasCCI,false);
assert.throws(()=>p.verificarPropuesta({...d,numeroMediciones:999}));assert.throws(()=>p.verificarPropuesta({...d,planificacionJSON:d.planificacionJSON+' '}));
assert.throws(()=>p.validarSolicitud({...body,cv:2},true));
assert.throws(()=>p.validarSolicitud({...body,confirmar:false},true));
assert.throws(()=>p.validarSolicitud({...body,seleccion:{...body.seleccion,reglas:['inventada']}},true));
assert.throws(()=>p.crearDato(v,{...sol,huellaPlan:'0'.repeat(64)},'uid-ficticio',null));
assert.throws(()=>p.crearDato(v,{...sol,seleccion:{...sol.seleccion,numeroMediciones:4}},'uid-ficticio',null));
const c=evid(2,{positivoCCI:false}),w=preview(cuerpo,[a.e,c.e]);
assert.equal(w.plan.estado,'requiere_revision_adicional');
assert.throws(()=>p.crearDato(w,{...sol,huellaPlan:w.huellaPlan},'uid-ficticio',null));
const cp={...cuerpo,planificacion:{...cuerpo.planificacion,metodoSeleccion:'opspecs'}},ov=preview(cp);
const os={...body,...cp,huellaPlan:ov.huellaPlan,seleccion:{...body.seleccion,aqaObjetivo:90,confirmarCartaConsultada:true}};
assert.throws(()=>p.validarSolicitud({...os,seleccion:{...os.seleccion,confirmarCartaConsultada:false}},true));
assert.throws(()=>p.validarSolicitud({...os,seleccion:{...os.seleccion,aqaObjetivo:50}},true));
assert.equal(p.crearDato(ov,p.validarSolicitud(os,true),'uid-ficticio',null).estado,'propuesta');
console.log('CORRECTO: seleccion manual, coincidencia documental por evaluacion, confirmacion de carta y bloqueo de evidencia insuficiente.');
console.log('CORRECTO: huella, versiones, campos estrictos, indicadores inalterados y propuesta sin autorizacion.');
console.log('PRUEBAS DE PROPUESTAS CCE V2 APROBADAS. Datos ficticios. Sin red ni MongoDB.');
